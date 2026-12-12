/* ArcherStudio — queue dock for the Control Panel.
 * Adds a QR + FIFO queue to control.html and lets the customer's phone drive
 * the booth. It works by operating the Control Panel's own buttons, so normal
 * (walk-in) mode is untouched: while a walk-in session is running the queue
 * simply waits, then calls the next number when the panel is back on intake.
 *
 * Full-size files use the photo upload path. Supabase relays small shot previews
 * and booth actions over a ticket-specific channel. */
(() => {
  const cfg = window.ARCHER_SUPABASE;
  if (!cfg || !window.supabase) return console.warn('[queue] Supabase not configured');
  const sb = supabase.createClient(cfg.url, cfg.anonKey);
  const booth = cfg.boothId;
  const POS_URL = new URL('/functions/v1/queue-pos', cfg.url).toString();
  const PUSH_URL = new URL('/functions/v1/queue-push', cfg.url).toString();
  const SHOT_COUNT = 6;
  const RESET_AFTER_MS = 10000;
  const $ = (s) => document.querySelector(s);

  let pin = sessionStorage.getItem('archer-pin');
  let entries = [];
  let auto = localStorage.getItem('archer-auto') !== 'off';
  let active = null;
  let ticketChannel = null;
  let latestUploadStatus = null;
  let lastAnnouncedCallId = null;
  let posOrder = null;
  let posError = '';
  let posBusy = false;
  let couponsLoaded = false;
  let coupons = [];

  function chooseAnnouncementVoice(voices) {
    const englishVoices = voices.filter((voice) => /^en([_-]|$)/i.test(voice.lang));
    const candidates = englishVoices.length ? englishVoices : voices;
    const femaleVoice = /female|aria|jenny|samantha|zira|ava|allison|susan|victoria|karen|moira|tessa|serena/i;
    const naturalVoice = /natural|online/i;
    return candidates.find((voice) => femaleVoice.test(voice.name) && naturalVoice.test(voice.name))
      || candidates.find((voice) => femaleVoice.test(voice.name))
      || candidates.find((voice) => naturalVoice.test(voice.name))
      || candidates[0]
      || null;
  }

  function announceCalledTicket(ticket) {
    const synthesis = window.speechSynthesis;
    if (!synthesis || !window.SpeechSynthesisUtterance) return false;
    const ticketDigits = formatTicket(ticket).split('').join(' ');
    let completed = false;
    let voiceTimeout;
    const speak = () => {
      if (completed) return;
      completed = true;
      synthesis.removeEventListener('voiceschanged', speak);
      clearTimeout(voiceTimeout);
      const utterance = new SpeechSynthesisUtterance(
        `Now calling number ${ticketDigits}. Please come to the booth.`
      );
      const voice = chooseAnnouncementVoice(synthesis.getVoices());
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = 'en-US';
      }
      utterance.rate = 0.92;
      utterance.pitch = 1.05;
      utterance.onerror = (event) => console.warn('[queue] Number announcement failed:', event.error);
      synthesis.cancel();
      synthesis.speak(utterance);
    };

    if (synthesis.getVoices().length) {
      speak();
      return true;
    }
    synthesis.addEventListener('voiceschanged', speak);
    voiceTimeout = setTimeout(speak, 500);
    return true;
  }

  async function notifyCustomerCalled(entry) {
    if (!pin) return;
    const response = await fetch(PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey
      },
      body: JSON.stringify({
        action: 'notify-called',
        booth,
        pin,
        id: entry.id
      })
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 403) {
        pin = null;
        sessionStorage.removeItem('archer-pin');
        askPin();
      }
      throw new Error(result?.error || `Push service returned HTTP ${response.status}.`);
    }
    if (result?.sent > 0) {
      console.info(`[queue] Sent ${result.sent} push call notification(s).`);
      toast(`Push notification sent to ${result.sent} phone${result.sent === 1 ? '' : 's'}.`);
    } else {
      console.warn('[queue] No push subscription was found for this ticket.');
      toast('No active phone notification is registered for this ticket. Ask the customer to enable notifications.');
    }
  }

  async function cleanupCustomerPush(entry) {
    if (!pin || !entry?.id) return;
    const response = await fetch(PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey
      },
      body: JSON.stringify({
        action: 'cleanup-ticket',
        booth,
        pin,
        id: entry.id
      })
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 403) {
        pin = null;
        sessionStorage.removeItem('archer-pin');
        askPin();
      }
      throw new Error(result?.error || `Push service returned HTTP ${response.status}.`);
    }
  }

  const ACTIONS = {
    preview({ index }) {
      const card = frameCards()[index];
      if (card && !card.classList.contains('is-selected')) card.click();
    },
    filter({ filter }) { applyFilter(filter); },
    frame({ index, filter }) {
      if (active.framed) return;
      const card = frameCards()[index];
      if (!card?.dataset.frameId) {
        return toast('The selected frame is unavailable. Please choose another frame.');
      }
      active.framed = true;
      remote('select-frame', { frameId: card.dataset.frameId });
      applyFilter(filter);
      setTimeout(() => $('#btn-continue-to-capture')?.click(), 300);
    },
    selectPhotos({ indices }) {
      if (!active || active.completed || !Array.isArray(indices)) return;
      remote('select-photos', { indices });
    },
    shoot() {
      const start = $('#btn-start');
      if (!active.started && start && !start.disabled) {
        active.started = true;
        start.click();
        setTimeout(() => $('#btn-force-ready')?.click(), 120);
      } else {
        $('#btn-force-ready')?.click();
      }
    },
    continue() { $('#btn-force-ready')?.click(); },
    retakeShot({ index }) { remote('retake-shot', { index }); },
    previews() { sendCaptureProgress(); }
  };

  function remote(action, detail = {}) {
    window.dispatchEvent(new CustomEvent('archer:remote', { detail: { action, ...detail } }));
  }
  window.addEventListener('archer:progress', (event) => {
    if (!active || !ticketChannel) return;
    const { preview, previewIndex } = event.detail || {};
    if (preview && Number.isInteger(previewIndex) && previewIndex >= 0 && previewIndex < SHOT_COUNT) {
      active.previewShots[previewIndex] = preview;
    }
    sendCaptureProgress(event.detail?.shot);
  });

  window.addEventListener('archer:retake-ready', (event) => {
    if (!active || !ticketChannel) return;
    ticketChannel.send({
      type: 'broadcast',
      event: 'retake-ready',
      payload: { id: active.id, shot: event.detail?.shot }
    }).then((status) => {
      if (status !== 'ok') console.error('Could not notify the customer that the retake is ready:', status);
    });
  });

  function sendCaptureProgress(shot = null) {
    if (!active || !ticketChannel) return;
    const captured = active.previewShots.filter(Boolean).length;
    ticketChannel.send({
      type: 'broadcast',
      event: 'capture-progress',
      payload: { id: active.id, shot: shot ?? captured, previews: active.previewShots }
    }).then((status) => {
      if (status !== 'ok') console.error('Could not send shot previews to the customer phone:', status);
    });
  }

  function connectTicketChannel(entry) {
    return new Promise((resolve) => {
      const scoped = sb.channel(`booth:${booth}:ticket:${entry.id}:${entry.token}`)
        .on('broadcast', { event: 'cmd' }, ({ payload }) => {
          if (active !== entry || payload.id !== entry.id || payload.token !== entry.token) return;
          ACTIONS[payload.action]?.(payload.data || {});
        });
      let settled = false;
      scoped.subscribe((status) => {
        if (status === 'SUBSCRIBED' && !settled) {
          settled = true;
          ticketChannel = scoped;
          resolve(true);
        } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status) && !settled) {
          settled = true;
          sb.removeChannel(scoped);
          resolve(false);
        }
      });
    });
  }

  function disconnectTicketChannel() {
    if (!ticketChannel) return;
    sb.removeChannel(ticketChannel);
    ticketChannel = null;
  }
  function applyFilter(filter) {
    document.body.dataset.filter = filter || 'none';
    remote('filter', { filter: filter || 'none' });
  }
  const frameCards = () => [...document.querySelectorAll('#frame-grid > *')];
  const formatTicket = (ticket) => {
    const value = Number(String(ticket ?? '').replace(/^#/, ''));
    return Number.isInteger(value) && value >= 1 && value <= 9999
      ? String(value).padStart(4, '0')
      : null;
  };
  const cardName = (c, i) =>
    (c.querySelector('.frame-option__name, h3, h4, .frame-card__name, figcaption')?.textContent || c.textContent || `Frame ${i + 1}`).trim().slice(0, 40);
  const isBusy = () => !$('#screen-intake')?.classList.contains('is-active');
  const current = () => entries.find((e) => ['called', 'in_session', 'generating'].includes(e.status));
  const waitFor = (fn, ms = 10000) => new Promise((ok, no) => {
    const t0 = Date.now();
    (function loop() { if (fn()) return ok(); if (Date.now() - t0 > ms) return no(new Error('timeout')); setTimeout(loop, 150); })();
  });

  const channel = sb.channel(`booth:${booth}`)
    .on('broadcast', { event: 'joined' }, () => load())
    .subscribe();
  const ping = () => channel.send({ type: 'broadcast', event: 'ping', payload: {} });

  window.addEventListener('archer:upload-status', (event) => {
    latestUploadStatus = event.detail;
    if (!active || !active.code || event.detail.locateCode !== active.code) return;
    handleUploadStatus(event.detail).catch((error) => {
      console.error('Could not update the queue after saving photos:', error);
      toast('Could not update the queue. Please try again.');
    });
  });

  async function op(fn, args = {}) {
    if (!pin) throw new Error('no pin');
    const { data, error } = await sb.rpc(fn, { p_booth: booth, p_pin: pin, ...args });
    if (error) {
      if (/bad pin/i.test(error.message)) { pin = null; sessionStorage.removeItem('archer-pin'); askPin(); }
      throw error;
    }
    return data;
  }
  async function patch(id, p) { await op('op_update', { p_id: id, p_patch: p }); ping(); }

  async function posRequest(payload) {
    await window.ARCHER_PRICING_READY;
    const response = await fetch(POS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey
      },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(result?.error || `POS service returned HTTP ${response.status}.`);
    }
    return result;
  }

  const formatPHP = (cents) => `PHP ${((Number(cents) || 0) / 100).toFixed(2)}`;
  const extraUnitCents = (order) => order?.extraPrintUnitCents != null
    && Number.isSafeInteger(Number(order.extraPrintUnitCents))
    ? Number(order.extraPrintUnitCents)
    : window.ARCHER_PRICING.extraPrintUnitCents;

  async function load() {
    try { entries = (await op('op_list')) || []; setOnline(true); }
    catch (e) {
      if (e.message !== 'no pin') setOnline(false);
      posOrder = null;
      posError = e.message === 'no pin' ? '' : 'Queue data is unavailable.';
    }
    const called = current();
    if (pin && called?.status === 'called') {
      try {
        const result = await posRequest({
          action: 'cashier-order',
          booth,
          pin,
          id: called.id
        });
        posOrder = result.order;
        posError = '';
      } catch (error) {
        posOrder = null;
        posError = error.message;
      }
    } else {
      posOrder = null;
      posError = '';
    }
    if (pin && !couponsLoaded) await loadCoupons();
    draw();
    tick();
  }

  async function callNext() {
    if (current()) return;
    const next = entries.find((e) => e.status === 'waiting');
    if (next) { await patch(next.id, { status: 'called' }); await load(); }
  }
  async function skip() {
    const c = current();
    if (c?.status === 'called') {
      await patch(c.id, { status: 'skipped' });
      cleanupCustomerPush(c).catch((error) => console.warn('Could not clear skipped-ticket push settings:', error));
      await load();
    }
  }
  function recall() {
    const called = current();
    if (called?.status !== 'called') return;
    if (!announceCalledTicket(called.ticket)) {
      return toast('Speech announcements are not supported in this browser.');
    }
    toast(`Repeating number ${formatTicket(called.ticket)}.`);
  }
  async function start() {
    const c = current();
    if (!c || c.status !== 'called') return;
    if (isBusy()) return toast('Finish the current session first.');
    try {
      const result = await posRequest({
        action: 'cashier-order',
        booth,
        pin,
        id: c.id
      });
      posOrder = result.order;
      posError = '';
    } catch (error) {
      posOrder = null;
      posError = error.message;
      draw();
      return toast(`Could not verify payment: ${error.message}`);
    }
    if (posOrder?.paymentStatus !== 'paid') {
      draw();
      return toast('Payment must be recorded before frame selection.');
    }
    window.dispatchEvent(new CustomEvent('archer:payment-details', { detail: posOrder }));
    const queueNumber = formatTicket(c.ticket);
    if (!queueNumber) return toast(`Queue number ${c.ticket} is outside the supported range (0001–9999).`);
    active = { ...c, queueNumber, code: null, previewShots: Array(SHOT_COUNT).fill(null) };
    latestUploadStatus = null;
    disconnectTicketChannel();
    if (!await connectTicketChannel(active)) {
      toast('Phone controls are unavailable. Use the booth display instead.');
    }
    $('#input-name').value = c.name;
    $('#input-section').value = c.section;
    $('#intake-form').dataset.queueNumber = queueNumber;
    $('#intake-form').dataset.queuePaymentApproved = 'true';
    $('#intake-form').requestSubmit();
    try {
      await waitFor(() => $('#screen-frames')?.classList.contains('is-active') && frameCards().length);
    } catch {
      active = null;
      disconnectTicketChannel();
      delete $('#intake-form').dataset.queuePaymentApproved;
      return toast('The panel didn’t reach frame selection. Is the display connected?');
    }
    await patch(c.id, { status: 'in_session', frames: frameCards().map(cardName) });
    await load();
  }
  function tick() {
    if (auto && !active && !isBusy() && !current()) callNext();
  }

  new MutationObserver(() => {
    if (!active) return;
    if (!$('#generating-overlay').hidden && !active.gen) {
      active.gen = true;
      patch(active.id, { status: 'generating' });
    }
    if (!$('#access-overlay').hidden && !active.finishStarted) {
      active.finishStarted = true;
      finish(active).catch((error) => {
        console.error('Could not prepare the customer photo link:', error);
        toast('Could not prepare the photos. Please try again.');
      });
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'src'] });

  async function finish(entry) {
    const photoCode = $('#access-code-value').textContent.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(photoCode)) throw new Error('The photo access code is invalid.');
    entry.code = photoCode;
    const job = {
      id: entry.id,
      code: photoCode,
      png: $('#result-png').src,
      gif: $('#result-gif').src
    };
    entry.code = job.code;
    entry.result = job;
    entry.uploadState = 'uploading';
    showResult(job);
    draw();
    if (latestUploadStatus?.locateCode === entry.code) {
      await handleUploadStatus(latestUploadStatus);
    }
  }

  async function handleUploadStatus(status) {
    if (status.state === 'uploading') {
      active.uploadState = 'uploading';
      draw();
      await sendCustomerUploadStatus('uploading');
      return;
    }
    if (status.state === 'offline-queued') {
      active.uploadState = 'offline-queued';
      active.uploadError = status.message || '';
      draw();
      await sendCustomerUploadStatus('offline-queued');
      return;
    }
    if (status.state === 'error') {
      active.uploadState = 'error';
      active.uploadError = status.message || 'Photo save failed.';
      draw();
      await sendCustomerUploadStatus('error');
      await patch(active.id, { status: 'skipped' });
      cleanupCustomerPush(active).catch((error) => console.warn('Could not clear failed-ticket push settings:', error));
      scheduleReset(active);
      return;
    }
    if (status.state !== 'success' || active.completed) return;

    const appsScriptUrl = status.appsScriptUrl;
    const viewerUrl = status.viewerUrl;
    if (!appsScriptUrl || !viewerUrl) throw new Error('Photo links were not returned.');
    await patch(active.id, {
      status: 'done',
      access_code: active.code,
      png_url: viewerUrl,
      gif_url: viewerUrl
    });
    cleanupCustomerPush(active).catch((error) => console.warn('Could not clear completed-ticket push settings:', error));
    active.uploadState = 'success';
    active.completed = true;
    showResult(active.result, appsScriptUrl, viewerUrl);
    draw();
    scheduleReset(active);
  }

  function sendCustomerUploadStatus(state) {
    if (!ticketChannel) {
      console.error('Could not send photo status to the customer phone: ticket channel is not connected.');
      return Promise.resolve(false);
    }
    return ticketChannel.send({
      type: 'broadcast',
      event: 'upload-status',
      payload: { id: active.id, state }
    }).then((status) => {
      if (status !== 'ok') console.error('Could not send photo status to the customer phone:', status);
      return status === 'ok';
    });
  }

  function scheduleReset(entry) {
    setTimeout(async () => {
      if (active !== entry) return;
      $('#btn-close-access')?.click();
      $('#btn-reset')?.click();
      active = null;
      disconnectTicketChannel();
      latestUploadStatus = null;
      try {
        await waitFor(() => !isBusy(), 5000);
      } catch (error) {
        toast(`Control panel reset was not confirmed: ${error.message}`);
      }
      load();
    }, RESET_AFTER_MS);
  }
  window.addEventListener('online', load);

  const dock = $('#control-queue-panel');
  if (!dock) {
    console.error('[queue] The control queue panel is missing');
    return;
  }
  const run = { call: callNext, skip, start, recall };
  dock.querySelectorAll('[data-a]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try { await run[b.dataset.a](); }
      catch (error) {
        console.error('Queue action failed:', error);
        toast('Could not update the queue. Please try again.');
      }
      draw();
    };
  });
  $('#qd-auto').checked = auto;
  $('#qd-auto').onchange = (e) => { auto = e.target.checked; localStorage.setItem('archer-auto', auto ? 'on' : 'off'); tick(); };

  const joinUrl = new URL(cfg.customerUrl);
  joinUrl.searchParams.set('booth', booth);
  $('#qd-link').textContent = joinUrl.toString().replace(/^https?:\/\//, '');
  if (window.QRCode) {
    new QRCode($('#qd-qr'), { text: joinUrl.toString(), width: 220, height: 220 });
  } else {
    $('#qd-qr').textContent = 'QR code unavailable';
    console.error('[queue] QR code library is unavailable');
  }

  let online = true;
  function setOnline(v) { online = v; draw(); }

  function showResult(job, appsScriptUrl, viewerUrl) {
    const results = $('#qd-results');
    const photoUrl = viewerUrl || appsScriptUrl;
    $('#qd-png').src = job.png;
    $('#qd-png-link').href = photoUrl || job.png;
    $('#qd-gif').src = job.gif;
    $('#qd-gif-link').href = photoUrl || job.gif;
    results.hidden = false;
  }

  function draw() {
    const waiting = entries.filter((e) => e.status === 'waiting');
    const c = current();
    if (c?.status === 'called' && c.id !== lastAnnouncedCallId) {
      lastAnnouncedCallId = c.id;
      announceCalledTicket(c.ticket);
      notifyCustomerCalled(c).catch((error) => {
        console.warn('Could not send queue push notification:', error);
        toast('Push call notification could not be sent. The on-page call alert is still active.');
      });
    }
    $('#qd-count').textContent = `${waiting.length} waiting`;
    const label = { called: 'Called — waiting at booth?', in_session: 'In session', generating: 'Generating' };
    $('#qd-now').innerHTML = c
      ? `<b>#${formatTicket(c.ticket) || esc(c.ticket)}</b>${esc(c.name)} · ${esc(c.section)}<br>${label[c.status]}`
      : `<b>—</b>${isBusy() ? 'Walk-in session running' : 'No one called'}`;
    $('#qd-list').innerHTML = waiting.slice(0, 8).map((e) => `<li>#${formatTicket(e.ticket) || esc(e.ticket)} ${esc(e.name)}</li>`).join('') +
      (waiting.length > 8 ? `<li>+${waiting.length - 8} more</li>` : '');
    dock.querySelector('[data-a=call]').disabled = !!c || !waiting.length;
    dock.querySelector('[data-a=skip]').disabled = c?.status !== 'called';
    dock.querySelector('[data-a=start]').disabled = c?.status !== 'called' || isBusy();
    dock.querySelector('[data-a=recall]').disabled = c?.status !== 'called';
    renderPos();
    $('#qd-status').textContent = [
      online ? 'Queue ready' : 'Queue paused. Trying to reconnect',
      active?.uploadState === 'uploading' ? 'Saving photos…' : '',
      active?.uploadState === 'offline-queued' ? 'Photos saved here; they’ll upload when the connection returns' : '',
      active?.uploadState === 'error' ? 'Couldn’t save photos. Ask the attendant to try again.' : ''
    ].filter(Boolean).join('. ');
    window.dispatchEvent(new CustomEvent('archer:queue-state', {
      detail: {
        current: c ? { ticket: formatTicket(c.ticket) || c.ticket, name: c.name, status: c.status } : null,
        waitingCount: waiting.length,
        walkInInProgress: isBusy() && !c
      }
    }));
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

  function toast(msg) {
    const stack = $('#toast-stack');
    if (!stack) return alert(msg);
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    stack.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }

  let posEditingTicketId = null;
  function renderPos() {
    const c = current();
    const order = posOrder;
    const paid = order?.paymentStatus === 'paid';
    const isCalled = c?.status === 'called';
    const total = Number(order?.totalCents) || 0;
    const method = $('#pos-method');
    const cashInput = $('#pos-cash-received');
    const gcashInput = $('#pos-gcash-reference');
    const markButton = $('#pos-mark-paid');
    const startButton = dock.querySelector('[data-a=start]');

    if (c?.id !== posEditingTicketId) {
      posEditingTicketId = c?.id || null;
      cashInput.value = '';
      gcashInput.value = '';
    }

    if (!paid) {
      method.value = total === 0 && order ? 'coupon' : method.value === 'coupon' ? 'cash' : method.value;
    } else {
      method.value = order.paymentMethod;
    }
    method.disabled = !isCalled || !order || paid || posBusy || total === 0;
    $('#pos-cash-row').hidden = method.value !== 'cash' || total === 0;
    $('#pos-gcash-row').hidden = method.value !== 'gcash' || total === 0;
    cashInput.disabled = method.disabled || method.value !== 'cash';
    gcashInput.disabled = method.disabled || method.value !== 'gcash';

    if (order) {
      const unitCents = extraUnitCents(order);
      const extraTotalCents = order.extraPrintTotalCents != null
        && Number.isSafeInteger(Number(order.extraPrintTotalCents))
        ? Number(order.extraPrintTotalCents)
        : Number(order.extraPrints) * unitCents;
      $('#pos-extra-print-total').textContent =
        `${order.extraPrints} × ${formatPHP(unitCents)} = ${formatPHP(extraTotalCents)}`;
      $('#pos-subtotal').textContent = formatPHP(order.subtotalCents);
      $('#pos-discount').textContent = order.couponCode
        ? `${order.couponCode} · -${formatPHP(order.discountCents)}`
        : 'None';
      $('#pos-total').textContent = formatPHP(order.totalCents);
    } else {
      const unitCents = window.ARCHER_PRICING?.extraPrintUnitCents;
      $('#pos-extra-print-total').textContent =
        `0 × ${unitCents ? formatPHP(unitCents) : 'PHP …'}`;
      $('#pos-subtotal').textContent = '—';
      $('#pos-discount').textContent = '—';
      $('#pos-total').textContent = '—';
    }

    const cashReceived = Number(cashInput.value);
    const cashValid = Number.isFinite(cashReceived) && cashInput.value !== ''
      && Math.round(cashReceived * 100) >= total;
    if (method.value === 'cash' && cashInput.value !== '') {
      const change = Math.round(cashReceived * 100) - total;
      $('#pos-change').textContent = change >= 0
        ? `Change: ${formatPHP(change)}`
        : `Short by ${formatPHP(Math.abs(change))}`;
    } else {
      $('#pos-change').textContent = 'Change: —';
    }

    if (!c) $('#pos-status').textContent = 'Call a ticket to open checkout.';
    else if (c.status !== 'called') $('#pos-status').textContent = `Ticket #${formatTicket(c.ticket)} is already in session.`;
    else if (posError) $('#pos-status').textContent = `POS unavailable: ${posError}`;
    else if (paid) $('#pos-status').textContent = `Paid · receipt ${order.receiptNo}. Start is unlocked.`;
    else if (order) $('#pos-status').textContent = `Collect ${formatPHP(total)} for ticket #${formatTicket(c.ticket)} before starting.`;
    else $('#pos-status').textContent = 'Loading the ticket order…';

    markButton.disabled = !isCalled || !order || paid || posBusy
      || (total > 0 && method.value === 'cash' && !cashValid)
      || (total > 0 && method.value === 'gcash' && !gcashInput.value.trim())
      || (total === 0 && method.value !== 'coupon');
    markButton.textContent = paid ? 'Payment confirmed' : total === 0
      ? 'Confirm coupon payment'
      : 'Confirm payment received';
    startButton.disabled = !isCalled || isBusy() || !paid;
  }

  function renderCoupons() {
    const list = $('#pos-coupon-list');
    list.replaceChildren();
    coupons.forEach((coupon) => {
      const item = document.createElement('li');
      const details = document.createElement('span');
      const value = coupon.discount_type === 'percent'
        ? `${coupon.discount_value}% off`
        : `${formatPHP(coupon.discount_value)} off`;
      const limit = coupon.max_redemptions === null
        ? `${coupon.redemption_count} used`
        : `${coupon.redemption_count}/${coupon.max_redemptions} used`;
      const expiry = coupon.expires_at
        ? ` · expires ${new Date(coupon.expires_at).toLocaleDateString()}`
        : '';
      details.textContent = `${coupon.code} · ${value} · ${limit}${expiry}`;
      item.appendChild(details);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = coupon.active ? 'Disable' : 'Disabled';
      button.disabled = !coupon.active;
      button.addEventListener('click', () => disableCoupon(coupon.code, button));
      item.appendChild(button);
      list.appendChild(item);
    });
    if (!coupons.length) {
      const item = document.createElement('li');
      item.textContent = 'No coupons created.';
      list.appendChild(item);
    }
  }

  async function loadCoupons() {
    try {
      const result = await posRequest({ action: 'list-coupons', booth, pin });
      coupons = result.coupons || [];
      couponsLoaded = true;
      $('#pos-coupon-status').textContent = '';
      renderCoupons();
    } catch (error) {
      couponsLoaded = true;
      $('#pos-coupon-status').textContent = `Coupon manager unavailable: ${error.message}`;
      console.error('Could not load POS coupons:', error);
    }
  }

  async function markPaid() {
    const c = current();
    if (!c || c.status !== 'called' || !posOrder || posOrder.paymentStatus === 'paid' || posBusy) return;
    const total = Number(posOrder.totalCents) || 0;
    const method = total === 0 ? 'coupon' : $('#pos-method').value;
    posBusy = true;
    renderPos();
    try {
      const result = await posRequest({
        action: 'mark-paid',
        booth,
        pin,
        id: c.id,
        method,
        reference: method === 'gcash' ? $('#pos-gcash-reference').value.trim() : null,
        cashReceived: method === 'cash' ? $('#pos-cash-received').value : null
      });
      posOrder = result.order;
      posError = '';
      toast(`Payment recorded. Receipt ${posOrder.receiptNo}.`);
      ping();
      await load();
    } catch (error) {
      posError = error.message;
      console.error('Could not record POS payment:', error);
      toast(`Payment was not recorded: ${error.message}`);
    } finally {
      posBusy = false;
      draw();
    }
  }

  async function createCoupon(event) {
    event.preventDefault();
    const type = $('#pos-coupon-type').value;
    const expiryValue = $('#pos-coupon-expiry').value;
    const limitValue = $('#pos-coupon-limit').value;
    const button = event.currentTarget.querySelector('button[type=submit]');
    button.disabled = true;
    $('#pos-coupon-status').textContent = 'Creating coupon…';
    try {
      await posRequest({
        action: 'create-coupon',
        booth,
        pin,
        code: $('#pos-coupon-code').value.trim(),
        discountType: type,
        discountValue: $('#pos-coupon-value').value,
        maxRedemptions: limitValue || null,
        expiresAt: expiryValue ? new Date(expiryValue).toISOString() : null
      });
      $('#pos-coupon-status').textContent = 'Coupon created.';
      $('#pos-coupon-form').reset();
      syncCouponValueInput();
      couponsLoaded = false;
      await loadCoupons();
    } catch (error) {
      $('#pos-coupon-status').textContent = error.message;
      console.error('Could not create POS coupon:', error);
    } finally {
      button.disabled = false;
    }
  }

  async function disableCoupon(code, button) {
    button.disabled = true;
    try {
      await posRequest({ action: 'disable-coupon', booth, pin, code });
      couponsLoaded = false;
      await loadCoupons();
    } catch (error) {
      button.disabled = false;
      $('#pos-coupon-status').textContent = error.message;
      console.error('Could not disable POS coupon:', error);
    }
  }

  function syncCouponValueInput() {
    const percent = $('#pos-coupon-type').value === 'percent';
    const input = $('#pos-coupon-value');
    input.min = percent ? '1' : '0.01';
    input.max = percent ? '100' : '100000';
    input.step = percent ? '1' : '0.01';
    input.placeholder = percent ? '1 to 100' : 'PHP amount';
  }

  $('#pos-method').addEventListener('change', renderPos);
  $('#pos-cash-received').addEventListener('input', renderPos);
  $('#pos-gcash-reference').addEventListener('input', renderPos);
  $('#pos-mark-paid').addEventListener('click', markPaid);
  $('#pos-coupon-form').addEventListener('submit', createCoupon);
  $('#pos-coupon-type').addEventListener('change', syncCouponValueInput);
  syncCouponValueInput();

  function askPin() {
    const v = prompt('Queue operator PIN (set in Supabase schema.sql):');
    if (v) { pin = v.trim(); sessionStorage.setItem('archer-pin', pin); load(); }
  }

  if (!pin) askPin();
  load();
  setInterval(load, 5000);
})();
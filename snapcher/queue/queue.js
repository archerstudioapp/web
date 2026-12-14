/* ArcherStudio — customer phone page.
 * Uses Supabase for queue state, ticket-scoped booth actions, and small photo
 * previews; full-size photo files use the booth's existing upload path.
 * Reads: get_ticket RPC (polled + refreshed on "ping" broadcasts from the booth).
 * Writes: join_queue / choose_frame RPCs, and "cmd" broadcasts to the booth. */
(() => {
  const cfg = window.ARCHER_SUPABASE;
  const sb = supabase.createClient(cfg.url, cfg.anonKey);
  const booth = new URLSearchParams(location.search).get('booth') || cfg.boothId;
  const KEY = `archer-ticket-${booth}`;
  const POS_URL = new URL('/functions/v1/queue-pos', cfg.url).toString();
  const SHOT_COUNT = 6;
  const FILTERS = ArcherFrames.FILTER_PRESETS.map(({ id, label }) => [id, label]);
  const $ = (s) => document.querySelector(s);
  const formatTicket = (ticket) => {
    const value = Number(String(ticket ?? '').replace(/^#/, ''));
    return Number.isInteger(value) && value >= 1 && value <= 9999
      ? String(value).padStart(4, '0')
      : String(ticket ?? '—');
  };

  let me = null;
  try { me = JSON.parse(localStorage.getItem(KEY)); } catch { /* fresh visitor */ }
  let state = null, lastStatus = null, shots = 0, uploadFailure = null, uploadWaiting = false;
  let shotPreviews = Array(SHOT_COUNT).fill(null);
  let selectedPhoneShotIndices = new Set(), phoneSelectionSubmitted = false;
  let phoneSelectionConfirmed = false, phoneSelectionError = '';
  let ticketChannel = null, ticketChannelName = '', ticketChannelReady = false, pendingCommands = [];
  let callAlertTimer = null, callAudioContext = null;
  let pushRegistration = null, pushSubscription = null, pushBusy = false;
  let posOrder = null, posLoadError = '', posEditError = '', posBusy = false;
  let couponDirty = false; // typed but not yet applied
  const pick = { frame: null, frameId: null, filter: 'none', filterChosen: false };
  let activeFrameCategory = 'All';

  const show = (v) => document.querySelectorAll('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== v; });
  const fail = (m) => { $('#error').textContent = m || ''; $('#error').hidden = !m; };
  const canVibrate = () => typeof navigator.vibrate === 'function'
    && (!navigator.userActivation || navigator.userActivation.hasBeenActive);
  const buzz = (p) => {
    if (!canVibrate()) return;
    try { navigator.vibrate(p); } catch { /* ignore blocked vibration */ }
  };
  const termsDialog = $('#terms-dialog');
  const pushToggle = $('#push-toggle');
  const pushStatus = $('#push-status');

  function pushEndpoint() {
    return new URL('/functions/v1/queue-push', cfg.url).toString();
  }

  async function callPushService(payload) {
    const response = await fetch(pushEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey
      },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(result?.error || `Push service returned HTTP ${response.status}.`);
    }
    return result;
  }

  async function callPosService(payload) {
    // The server is the pricing authority; a missing local pricing.json must not block checkout.
    await Promise.resolve(window.ARCHER_PRICING_READY)
      .catch((error) => console.warn('Local pricing.json is unavailable:', error));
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

  async function updatePickExtraPrints() {
    if (!me || posBusy || posOrder?.paymentStatus !== 'unpaid') return;
    const maxExtraPrints = window.ARCHER_PRICING?.maxExtraPrints ?? 10;
    const rawPrints = Number.parseInt($('#pick-extra-prints').value, 10);
    const extraPrints = Number.isFinite(rawPrints)
      ? Math.max(0, Math.min(maxExtraPrints, rawPrints))
      : 0;
    $('#pick-extra-prints').value = String(extraPrints);
    $('#pos-extra-prints').value = String(extraPrints);
    posBusy = true;
    posEditError = '';
    try {
      const result = await callPosService({
        action: 'quote',
        booth,
        id: me.id,
        token: me.token,
        extraPrints,
        couponCode: $('#pos-coupon-code').value.trim(),
        frameFormat: selectedFrameFormat()
      });
      posOrder = result.order;
      couponDirty = false;
      posLoadError = '';
    } catch (error) {
      console.error('Could not update the extra-print quantity:', error);
      posEditError = error.message;
    } finally {
      posBusy = false;
      renderPaymentPanel();
    }
  }

  function shouldHidePaymentPanel() {
    const activeView = document.querySelector('[data-view]:not([hidden])')?.dataset.view || '';
    return !state
      || state.status === 'waiting'
      || state.status === 'in_session'
      || state?.status === 'skipped'
      || activeView === 'pick'
      || activeView === 'shoot'
      || activeView === 'skipped';
  }

  function selectedFrameFormat() {
    if (hasLook() && phoneLook.frameId) {
      return ArcherFrames.getFrameFormat(phoneLook.frameId);
    }
    // Still browsing: price the frame being previewed so the total follows the choice.
    if (pick.frameId) return ArcherFrames.getFrameFormat(pick.frameId);
    if (state?.frame_index != null && Array.isArray(state.frames)) {
      const frame = state.frames[state.frame_index];
      const frameId = typeof frame === 'object' ? frame.id : null;
      if (frameId) return ArcherFrames.getFrameFormat(frameId);
    }
    return null;
  }

  function updateExtraPrintPricingLabel(format) {
    const effectiveFormat = format || selectedFrameFormat();
    const pricing = window.ARCHER_PRICING?.forFormat?.(effectiveFormat);
    const unitCents = pricing?.extraUnitCents;
    if (!unitCents) return;
    document.querySelectorAll('.pick-extra-print-label [data-pricing="extra-unit"]')
      .forEach((element) => {
        element.textContent = formatPHP(unitCents);
      });
  }

  function renderSteps() {
    let step = 'queue';
    if (me && state) {
      if (state.status === 'called') step = hasLook() || posOrder?.paymentStatus === 'paid' ? 'payment' : 'frame';
      else if (state.status === 'in_session') step = state.frame_index == null ? 'frame' : 'shoot';
      else if (state.status === 'generating') step = 'generate';
      else if (state.status === 'done') step = 'done';
    }
    const list = $('#steps');
    list.hidden = !!me && state?.status === 'skipped';
    const items = [...list.children];
    const current = items.findIndex((item) => item.dataset.step === step);
    items.forEach((item, i) => {
      item.classList.toggle('is-done', i < current || step === 'done');
      if (i === current) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
  }

  function renderPaymentPanel() {
    renderSteps();
    const panel = $('#customer-pos-card');
    if (!panel) return;
    const hideCompletely = !me || shouldHidePaymentPanel();
    panel.hidden = hideCompletely;
    if (!me) couponDirty = false;
    if (hideCompletely) return;

    const status = $('#pos-customer-status');
    const error = $('#pos-customer-error');
    const controls = panel.querySelector('.pos-customer-controls');
    const totals = panel.querySelector('.pos-customer-totals');
    const extraPrints = $('#pos-extra-prints');
    const pickExtraPrints = $('#pick-extra-prints');
    const couponCode = $('#pos-coupon-code');
    const updateButton = $('#pos-update-order');
    const receipt = $('#pos-customer-receipt');
    const isPaid = posOrder?.paymentStatus === 'paid';
    const editable = posOrder?.paymentStatus === 'unpaid'
      && ['waiting', 'called'].includes(state?.status)
      && !posBusy;
    const quoteDirty = !!posOrder && (
      Number(extraPrints.value) !== Number(posOrder.extraPrints)
      || couponCode.value.trim().toUpperCase() !== String(posOrder.couponCode || '').toUpperCase()
    );

    if (controls) controls.hidden = isPaid;
    if (totals) totals.hidden = isPaid;
    extraPrints.disabled = !editable;
    couponCode.disabled = !editable;
    pickExtraPrints.disabled = posBusy || isPaid;
    updateButton.disabled = !editable;
    if (document.activeElement !== extraPrints && posOrder) {
      extraPrints.value = String(posOrder.extraPrints ?? 0);
    }
    if (document.activeElement !== pickExtraPrints && posOrder) {
      pickExtraPrints.value = String(posOrder.extraPrints ?? 0);
    }
    if (!couponDirty && posOrder) {
      couponCode.value = posOrder.couponCode || '';
    }

    error.textContent = posEditError || posLoadError;
    error.hidden = !posEditError && !posLoadError;

    if (!posOrder) {
      status.textContent = posLoadError
        ? 'The payment service is not ready. Please ask the booth attendant for help.'
        : 'Loading your order…';
      updateExtraPrintPricingLabel();
      $('#pos-customer-subtotal').textContent = '—';
      $('#pos-customer-discount').textContent = '—';
      $('#pos-customer-total').textContent = '—';
      receipt.hidden = true;
      return;
    }

    if (posOrder.baseAmountCents != null) {
      panel.querySelector('.pos-customer-totals [data-pricing="base"]').textContent = formatPHP(posOrder.baseAmountCents);
    }
    $('#pos-customer-subtotal').textContent = formatPHP(posOrder.subtotalCents);
    const extraUnitCents = posOrder.extraPrintUnitCents != null
      && Number.isSafeInteger(Number(posOrder.extraPrintUnitCents))
      ? Number(posOrder.extraPrintUnitCents)
      : window.ARCHER_PRICING?.extraPrintUnitCents ?? 0;
    updateExtraPrintPricingLabel();
    const unitLabel = panel.querySelector('label [data-pricing="extra-unit"]');
    if (unitLabel) unitLabel.textContent = formatPHP(extraUnitCents);
    const extraTotalCents = posOrder.extraPrintTotalCents != null
      && Number.isSafeInteger(Number(posOrder.extraPrintTotalCents))
      ? Number(posOrder.extraPrintTotalCents)
      : Number(posOrder.extraPrints) * extraUnitCents;
    $('#pos-customer-extra-print-total').textContent =
      `${posOrder.extraPrints} × ${formatPHP(extraUnitCents)} = ${formatPHP(extraTotalCents)}`;
    $('#pos-customer-discount').textContent = posOrder.couponCode
      ? `${posOrder.couponCode} · -${formatPHP(posOrder.discountCents)}`
      : 'None';
    $('#pos-customer-total').textContent = formatPHP(posOrder.totalCents);
    if (isPaid) {
      status.textContent = 'Payment received. Your receipt is below.';
      receipt.hidden = false;
      $('#pos-customer-receipt-no').textContent = posOrder.receiptNo || '—';
      $('#pos-customer-receipt-base').textContent = formatPHP(posOrder.baseAmountCents);
      $('#pos-customer-receipt-extra-qty').textContent =
        `${posOrder.extraPrints} × ${formatPHP(extraUnitCents)}`;
      $('#pos-customer-receipt-extra').textContent =
        formatPHP(extraTotalCents);
      $('#pos-customer-receipt-extra-row').hidden = !posOrder.extraPrints;
      $('#pos-customer-receipt-subtotal').textContent = formatPHP(posOrder.subtotalCents);
      $('#pos-customer-receipt-total').textContent = formatPHP(posOrder.totalCents);
      const hasCoupon = !!posOrder.couponCode;
      $('#pos-customer-receipt-discount-row').hidden = !hasCoupon;
      $('#pos-customer-receipt-coupon').textContent = hasCoupon ? `(${posOrder.couponCode})` : '';
      $('#pos-customer-receipt-discount').textContent =
        hasCoupon ? `-${formatPHP(posOrder.discountCents)}` : '';
      $('#pos-customer-method').textContent = ({
        cash: 'Cash',
        gcash: 'GCash',
        coupon: 'Coupon (fully discounted)'
      })[posOrder.paymentMethod] || '—';
      const cashPaid = posOrder.paymentMethod === 'cash';
      $('#pos-customer-tender-row').hidden = !cashPaid;
      $('#pos-customer-change-row').hidden = !cashPaid;
      $('#pos-customer-tender').textContent = formatPHP(posOrder.cashTenderedCents);
      $('#pos-customer-change').textContent = formatPHP(posOrder.changeCents);
      const hasReference = posOrder.paymentMethod === 'gcash' && posOrder.paymentReference;
      $('#pos-customer-reference-row').hidden = !hasReference;
      $('#pos-customer-reference').textContent = hasReference ? posOrder.paymentReference : '';
      const paidAt = $('#pos-customer-paid-at');
      paidAt.dateTime = posOrder.paidAt || '';
      paidAt.textContent = posOrder.paidAt
        ? new Date(posOrder.paidAt).toLocaleString()
        : '—';
    } else {
      status.textContent = quoteDirty
        ? 'Order details changed. Apply the coupon or update the order before payment.'
        : (!hasLook() && ['waiting', 'called'].includes(state?.status))
        ? 'Your total depends on the frame you choose. Pick your frame when your number is called, then pay the cashier.'
        : 'Awaiting payment at the booth. Pay the cashier at the booth by cash or GCash.';
      receipt.hidden = true;
    }
  }

  async function refreshPosOrder() {
    if (!me) {
      posOrder = null;
      posLoadError = '';
      posEditError = '';
      renderPaymentPanel();
      return;
    }
    try {
      const result = await callPosService({
        action: 'receipt',
        booth,
        id: me.id,
        token: me.token,
        frameFormat: selectedFrameFormat()
      });
      posOrder = result.order || null;
      posLoadError = '';
    } catch (error) {
      console.error('Could not load the customer POS receipt:', error);
      posLoadError = error.message;
    }
    renderPaymentPanel();
  }

  async function updatePosOrder() {
    if (!me || posBusy || posOrder?.paymentStatus !== 'unpaid') return;
    const rawPrints = Number.parseInt($('#pos-extra-prints').value, 10);
    const maxExtraPrints = window.ARCHER_PRICING?.maxExtraPrints ?? 10;
    const extraPrints = Number.isFinite(rawPrints)
      ? Math.max(0, Math.min(maxExtraPrints, rawPrints))
      : 0;
    $('#pos-extra-prints').value = String(extraPrints);
    // Read before re-rendering, which can overwrite the input.
    const enteredCoupon = $('#pos-coupon-code').value.trim();
    posBusy = true;
    posEditError = '';
    renderPaymentPanel();
    try {
      const result = await callPosService({
        action: 'quote',
        booth,
        id: me.id,
        token: me.token,
        extraPrints,
        couponCode: enteredCoupon,
        frameFormat: selectedFrameFormat()
      });
      posOrder = result.order;
      couponDirty = false;
      posLoadError = '';
    } catch (error) {
      console.error('Could not update the customer POS order:', error);
      posEditError = error.message;
    } finally {
      posBusy = false;
      renderPaymentPanel();
    }
  }

  $('#pos-extra-prints').addEventListener('change', updatePosOrder);
  $('#pick-extra-prints').addEventListener('change', updatePickExtraPrints);
  $('#pos-update-order').addEventListener('click', updatePosOrder);
  $('#pos-coupon-code').addEventListener('input', (event) => {
    event.target.value = event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    couponDirty = true;
    renderPaymentPanel();
  });
  $('#pos-coupon-code').addEventListener('change', updatePosOrder);
  $('#pos-coupon-code').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      updatePosOrder();
    }
  });

  // ---------- Status notifications ----------
  const NOTIFY_KEY = 'archer-notify';
  let notifiedKey = null, promptedTicket = null;
  const notifyModal = $('#notify-dialog');

  function readPref() { try { return localStorage.getItem(NOTIFY_KEY); } catch { return null; } }
  function savePref(on) { try { localStorage.setItem(NOTIFY_KEY, on ? '1' : '0'); } catch { /* storage blocked */ } }
  function alertsOn() {
    return 'Notification' in window && Notification.permission === 'granted'
      && (readPref() === '1' || (readPref() === null && !!pushSubscription));
  }

  async function showStatusNotification(title, body) {
    if (!alertsOn() || !('serviceWorker' in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration('./');
      await registration?.showNotification(title, {
        body,
        tag: 'archerstudio-queue-status',
        renotify: true,
        icon: './icon-192.png',
        badge: './badge-96.png',
        data: { url: './queue.html' }
      });
    } catch (error) {
      console.warn('Could not show the status notification:', error);
    }
  }

  function notifyStatusChange(s) {
    const next = s.status === 'waiting' && !(Number(s.ahead) > 0);
    const failed = s.status === 'generating' && !!uploadFailure;
    const key = `${s.status}:${next}:${failed}`;
    const previous = notifiedKey;
    notifiedKey = key;
    if (previous === null || previous === key) return;
    const number = `Queue number ${formatTicket(s.ticket)}`;
    let message = null;
    if (next) message = ['You’re next', `${number}, please stay near the booth.`];
    // The server push already announces the call when this phone is subscribed.
    else if (s.status === 'called' && !pushSubscription) message = ['Your turn at ArcherStudio', `${number} is being called. Please come to the booth.`];
    else if (s.status === 'in_session') message = ['Your session is starting', 'Head to the booth and look at the big screen.'];
    else if (failed) message = ['Your photos need attention', 'Open the queue page to try again.'];
    else if (s.status === 'generating') message = ['Creating your photos', 'We’ll tell you when they’re ready.'];
    else if (s.status === 'done') message = ['Your photos are ready', 'Open the queue page to get your photo code.'];
    else if (s.status === 'skipped') message = ['We missed you', `${number} was skipped. Get a new number to rejoin.`];
    if (message) showStatusNotification(...message);
  }

  function offerNotifications() {
    if (!me || promptedTicket === me.id || !['waiting', 'called'].includes(state?.status)) return;
    if (!('serviceWorker' in navigator) || !('Notification' in window)) return;
    if (Notification.permission !== 'default' || readPref() === '0' || notifyModal.open) return;
    promptedTicket = me.id;
    notifyModal.showModal();
  }

  $('#notify-later').addEventListener('click', () => notifyModal.close());
  $('#notify-allow').addEventListener('click', () => {
    notifyModal.close();
    unlockCallAudio();
    togglePushNotifications();
  });

  function updatePushControls(message) {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    pushToggle.hidden = !supported || !me;
    pushToggle.disabled = !supported || !me || pushBusy;
    if (!supported) {
      pushStatus.textContent = 'Push notifications are not supported by this browser.';
      return;
    }
    if (Notification.permission === 'denied') {
      pushStatus.textContent = 'Notifications are blocked in this browser’s site settings.';
      pushToggle.hidden = true;
      return;
    }
    if (alertsOn()) {
      const label = '<i class="ri-notification-off-line" aria-hidden="true"></i>Turn off notifications';
      if (pushToggle.innerHTML !== label) pushToggle.innerHTML = label;
      pushStatus.textContent = message || 'Notifications are on for this device.';
    } else {
      const label = '<i class="ri-notification-3-line" aria-hidden="true"></i>Enable notifications';
      if (pushToggle.innerHTML !== label) pushToggle.innerHTML = label;
      pushStatus.textContent = message || 'Get alerts when you’re called, and when your photos are ready.';
    }
  }

  async function initializePushState() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      updatePushControls();
      return;
    }
    try {
      pushRegistration = await navigator.serviceWorker.getRegistration('./');
      pushSubscription = pushRegistration
        ? await pushRegistration.pushManager.getSubscription()
        : null;
      updatePushControls();
    } catch (error) {
      console.error('Could not restore queue push notifications:', error);
      updatePushControls('Could not check notification status. Try again.');
    }
  }

  function decodeVapidKey(value) {
    const padding = '='.repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  }

  async function togglePushNotifications() {
    if (!me || pushBusy) return;
    pushBusy = true;
    pushToggle.disabled = true;
    try {
      if (alertsOn()) {
        savePref(false);
        if (!pushSubscription) {
          updatePushControls('Notifications are off on this device.');
          return;
        }
        await callPushService({
          action: 'unsubscribe',
          booth,
          id: me.id,
          token: me.token,
          endpoint: pushSubscription.endpoint
        });
        await pushSubscription.unsubscribe();
        pushSubscription = null;
        updatePushControls('Call notifications are off on this device.');
        return;
      }

      // An existing push subscription only needs the preference switched back on.
      const permission = Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== 'granted') {
        updatePushControls('Allow notifications in your browser to get a call alert.');
        return;
      }

      pushRegistration = await navigator.serviceWorker.register('./service-worker.js');
      pushRegistration = await navigator.serviceWorker.ready;
      savePref(true);
      if (pushSubscription) return;
      const { publicKey } = await callPushService({ action: 'public-key' });
      if (!publicKey) throw new Error('Push notifications are not configured yet.');
      const subscription = await pushRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey)
      });
      try {
        await callPushService({
          action: 'subscribe',
          booth,
          id: me.id,
          token: me.token,
          subscription: subscription.toJSON()
        });
      } catch (error) {
        await subscription.unsubscribe();
        throw error;
      }
      pushSubscription = subscription;
      updatePushControls('Notifications enabled. You can leave this page open or close it.');
    } catch (error) {
      console.error('Could not update queue push notifications:', error);
      fail(`Could not enable call notifications: ${error.message}`);
      updatePushControls('Could not enable notifications. Please try again.');
    } finally {
      const statusMessage = pushStatus.textContent;
      pushBusy = false;
      updatePushControls(statusMessage);
    }
  }

  pushToggle.addEventListener('click', togglePushNotifications);

  const channel = sb.channel(`booth:${booth}`)
    .on('broadcast', { event: 'ping' }, () => refresh())
    .subscribe();
  const send = (event, payload) => channel.send({ type: 'broadcast', event, payload });
  // Frame chosen on this phone while 'called'. Resent until the booth starts the
  // session, because the booth only listens after the attendant presses Start.
  // The chosen look is kept in localStorage so a reload or an app switch (for example to pay by
  // GCash) does not lose it. `applied` is set once the booth confirms it applied the frame + filter.
  const LOOK_KEY = `archer-look-${booth}`;
  let phoneLook = null, lookTimer = null;
  try { phoneLook = JSON.parse(localStorage.getItem(LOOK_KEY)); } catch { /* no saved look */ }
  const hasLook = () => !!me && phoneLook?.ticketId === me.id;
  function persistLook() {
    try { localStorage.setItem(LOOK_KEY, JSON.stringify(phoneLook)); } catch { /* storage blocked */ }
  }
  function saveLook(look) {
    phoneLook = look;
    persistLook();
  }
  function clearLook() {
    phoneLook = null;
    clearInterval(lookTimer);
    lookTimer = null;
    try { localStorage.removeItem(LOOK_KEY); } catch { /* storage blocked */ }
  }
  // Resent until the booth confirms, because the booth only listens after Start is pressed.
  function ensureLookTimer() {
    if (lookTimer || !hasLook() || phoneLook.applied || state?.status !== 'called') return;
    lookTimer = setInterval(sendLook, 3000);
    sendLook();
  }
  function sendLook() {
    if (!hasLook() || phoneLook.applied || state?.status !== 'called') {
      clearInterval(lookTimer);
      lookTimer = null;
      return;
    }
    cmd('frame', { frameId: phoneLook.frameId, filter: phoneLook.filter });
  }
  function renderLookSummary() {
    const summary = $('#look-summary');
    const change = $('#change-look');
    if (!summary) return;
    if (!hasLook()) {
      summary.hidden = true;
      summary.dataset.pending = 'false';
      if (change) change.hidden = true;
      return;
    }
    summary.dataset.pending = String(!phoneLook.applied);
    const filterEntry = FILTERS.find(([id]) => id === phoneLook.filter);
    const filterLabel = filterEntry ? filterEntry[1] : 'Original';
    summary.textContent = phoneLook.applied
      ? `${phoneLook.frameName} · ${filterLabel} is set at the booth. Pay the cashier to continue.`
      : `${phoneLook.frameName} · ${filterLabel}. Sending your choice to the booth…`;
    summary.hidden = false;
    if (change) change.hidden = !!phoneLook.applied;
  }

  const cmd = (action, data = {}) => {
    if (!me) return;
    const payload = { id: me.id, token: me.token, action, data };
    if (!ticketChannel || !ticketChannelReady) {
      // Only the newest frame choice matters; avoid flooding the queue while offline.
      if (action === 'frame') pendingCommands = pendingCommands.filter((item) => item.action !== 'frame');
      pendingCommands.push(payload);
      return;
    }
    sendTicketCommand(payload);
  };

  function sendTicketCommand(payload) {
    ticketChannel.send({ type: 'broadcast', event: 'cmd', payload }).then((status) => {
      if (status !== 'ok') console.error('Could not send a booth action:', status);
    });
  }

  function closeTicketChannel() {
    if (ticketChannel) sb.removeChannel(ticketChannel);
    ticketChannel = null;
    ticketChannelName = '';
    ticketChannelReady = false;
    pendingCommands = [];
  }

  function updateTicketChannel() {
    if (!me || !['called', 'in_session'].includes(state?.status)) {
      closeTicketChannel();
      return;
    }
    const name = `booth:${booth}:ticket:${me.id}:${me.token}`;
    if (name === ticketChannelName) return;
    closeTicketChannel();
    ticketChannelName = name;
    const scoped = sb.channel(name)
      .on('broadcast', { event: 'look-applied' }, ({ payload }) => {
        if (!me || payload.id !== me.id || !hasLook()) return;
        phoneLook.applied = true;
        persistLook();
        clearInterval(lookTimer);
        lookTimer = null;
        if (state) render();
      })
      .on('broadcast', { event: 'booth-ready' }, ({ payload }) => {
        // The booth just opened this ticket: send it whatever was chosen so far.
        if (!me || payload.id !== me.id || state?.status !== 'called') return;
        if (hasLook() && !phoneLook.applied) sendLook();
        else if (!hasLook() && pick.frameId) {
          cmd('preview', { frameId: pick.frameId, filter: pick.filter });
          cmd('filter', { filter: pick.filter });
        }
      })
      .on('broadcast', { event: 'look-sync' }, ({ payload }) => {
        // The attendant chose or changed the look on the control panel.
        if (!me || payload.id !== me.id || state?.status !== 'called') return;
        const frame = ArcherFrames.FRAMES.find((item) => item.id === payload.frameId);
        if (!frame) return;
        const filter = FILTERS.some(([id]) => id === payload.filter) ? payload.filter : 'none';
        pick.frame = ArcherFrames.FRAMES.findIndex((item) => item.id === frame.id);
        pick.frameId = frame.id;
        pick.filter = filter;
        pick.filterChosen = true;
        refreshFramePreviews();
        saveLook({ ticketId: me.id, frameId: frame.id, frameName: frame.name, filter, applied: true });
        clearInterval(lookTimer);
        lookTimer = null;
        refreshPosOrder().finally(() => { if (state) render(); });
      })
      .on('broadcast', { event: 'photo-selection-error' }, ({ payload }) => {
        if (!me || payload.id !== me.id) return;
        phoneSelectionSubmitted = false;
        phoneSelectionConfirmed = false;
        phoneSelectionError =
          `The booth could not apply your photo selection: ${String(payload.message || 'please review your selection and try again.').slice(0, 180)}`;
        renderPhonePhotoSelection();
      })
      .on('broadcast', { event: 'photo-selection' }, ({ payload }) => {
        if (!me || payload.id !== me.id || !Array.isArray(payload.indices)) return;
        const requiredCount = requiredPhonePrintCount();
        const indices = Array.from(new Set(payload.indices));
        if (!requiredCount || indices.length !== requiredCount
          || indices.some((index) => !Number.isInteger(index) || index < 0 || index >= SHOT_COUNT)) return;
        selectedPhoneShotIndices = new Set(indices);
        phoneSelectionSubmitted = true;
        phoneSelectionConfirmed = true;
        renderPhonePhotoSelection();
        if (state) render();
      })
      .on('broadcast', { event: 'capture-progress' }, ({ payload }) => {
        if (!me || payload.id !== me.id) return;
        setShots(payload.shot);
        if (Array.isArray(payload.previews)) renderShotPreviews(payload.previews);
        if (payload.shot > 0) flashPage();
      })
      .on('broadcast', { event: 'upload-status' }, ({ payload }) => {
        if (!me || payload.id !== me.id) return;
        if (payload.state === 'error') {
          uploadFailure = 'We couldn’t save your photos. Please ask the booth attendant for help.';
        } else {
          uploadWaiting = payload.state === 'offline-queued';
        }
        if (state) render();
      });
    ticketChannel = scoped;
    scoped.subscribe((status) => {
      if (ticketChannel !== scoped) return;
      if (status === 'SUBSCRIBED') {
        ticketChannelReady = true;
        pendingCommands.splice(0).forEach(sendTicketCommand);
        cmd('previews');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        ticketChannelReady = false;
        ticketChannelName = '';
        sb.removeChannel(scoped);
        fail('Your photos are not showing yet. Please ask the attendant for help.');
      }
    });
  }

  async function refresh() {
    if (!me) {
      show('join');
      renderPaymentPanel();
      return;
    }
    const { data, error } = await sb.rpc('get_ticket', { p_id: me.id, p_token: me.token });
    if (error) return fail('Can’t reach the queue right now. Check your connection — your spot is safe.');
    fail('');
    if (!data) { forget(); show('join'); renderPaymentPanel(); return; }
    state = data;
    updateTicketChannel();
    await refreshPosOrder();
    // The ticket may have been forgotten (or replaced) while the order was loading.
    if (!state || !me) return;
    render();
  }

  function render() {
    const s = state;
    if (!s) return;
    updatePushControls();
    notifyStatusChange(s);
    offerNotifications();
    const changed = s.status !== lastStatus;
    lastStatus = s.status;
    if (changed && s.status === 'in_session') {
      shotPreviews = Array(SHOT_COUNT).fill(null);
      selectedPhoneShotIndices.clear();
      phoneSelectionSubmitted = false;
      phoneSelectionConfirmed = false;
      phoneSelectionError = '';
      renderShotPreviews(shotPreviews);
    }
    if (s.status !== 'called') stopCallAlert();
    document.querySelectorAll('.js-num').forEach((el) => { el.textContent = formatTicket(s.ticket); });

    if (s.status === 'waiting') {
      const ahead = Math.max(0, Number(s.ahead) || 0);
      $('#ahead').textContent = ahead === 0
        ? 'You’re next · queue position #0001'
        : `${ahead} ${ahead === 1 ? 'person' : 'people'} ahead · queue position #${formatTicket(ahead + 1)}`;
      $('#serving').textContent = s.serving ? `Now serving #${formatTicket(s.serving)}` : 'The booth is free.';
      show('wait');
    } else if (s.status === 'called') {
      if (changed) startCallAlert();
      if (posOrder?.paymentStatus === 'paid') {
        stopCallAlert();
        if (changed) setShots(0);
        show('shoot');
      } else if (!hasLook()) {
        if (changed || !$('#frame-list').children.length) {
          buildPicker(ArcherFrames.FRAMES.map((frame) => ({ id: frame.id, name: frame.name })));
        }
        show('pick');
      } else {
        ensureLookTimer();
        renderLookSummary();
        show('called');
      }
    } else if (s.status === 'in_session') {
      stopCallAlert();
      if (s.frame_index == null && !hasLook()) { if (changed) buildPicker(s.frames || []); show('pick'); }
      else {
        if (changed) setShots(0);
        show('shoot');
      }
    } else if (s.status === 'generating') {
      stopCallAlert();
      const error = uploadFailure;
      const failed = !!error;
      $('#gen-title').textContent = failed ? 'Photos need attention' : 'Saving your photos';
      $('#gen-message').textContent = failed
        ? `${error} You can join the line again to try once more.`
        : uploadWaiting
          ? 'Your photos are saved here. We’ll try again when the connection returns.'
          : 'Saving your photos. We’ll show the link here when they’re ready.';
      $('#upload-requeue').hidden = !failed;
      show('gen');
    } else if (s.status === 'done') {
      if (changed) buzz([80, 60, 80]);
      clearLook();
      uploadFailure = null;
      uploadWaiting = false;
      stopCallAlert();
      $('#photo-access-code').textContent = s.access_code || '—';
      $('#open-photos').href = s.png_url || '#';
      $('#open-photos').setAttribute('aria-disabled', String(!s.png_url));
      show('done');
    } else if (s.status === 'skipped') {
      stopCallAlert();
      clearLook();
      if (uploadFailure) {
        $('#gen-title').textContent = 'Photos need attention';
        $('#gen-message').textContent = `${uploadFailure} You can join the line again to try once more.`;
        $('#upload-requeue').hidden = false;
        show('gen');
      } else {
        show('skipped');
      }
    } else {
      stopCallAlert();
    }

    renderPaymentPanel();
    renderPhonePhotoSelection();
  }

  function unlockCallAudio() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || callAudioContext) return;
    callAudioContext = new AudioContextClass();
    callAudioContext.resume().catch((error) => console.warn('Call alert audio is unavailable:', error));
  }

  function playCallTone() {
    if (!callAudioContext || callAudioContext.state !== 'running') return;
    const now = callAudioContext.currentTime;
    [880, 660].forEach((frequency, index) => {
      const start = now + index * 0.28;
      const oscillator = callAudioContext.createOscillator();
      const gain = callAudioContext.createGain();
      oscillator.frequency.value = frequency;
      oscillator.connect(gain);
      gain.connect(callAudioContext.destination);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      oscillator.start(start);
      oscillator.stop(start + 0.23);
    });
  }

  function notifyCalled() {
    buzz([350, 160, 350, 160, 650]);
    playCallTone();
  }

  function startCallAlert() {
    stopCallAlert();
    notifyCalled();
    callAlertTimer = window.setInterval(() => {
      if (state?.status === 'called') notifyCalled();
      else stopCallAlert();
    }, 3500);
  }

  function stopCallAlert() {
    if (callAlertTimer) window.clearInterval(callAlertTimer);
    callAlertTimer = null;
    if (canVibrate()) {
      try { navigator.vibrate(0); } catch { /* ignore blocked vibration */ }
    }
  }

  // ---------- Join ----------
  $('#join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    unlockCallAudio();
    const name = $('#f-name').value.trim(), section = $('#f-section').value.trim();
    if (!name || !section) return fail('Enter your name and section.');
    if (!$('#terms-accepted').checked) {
      $('#terms-accepted').reportValidity();
      return;
    }
    $('#join-btn').disabled = true;
    const { data, error } = await sb.rpc('join_queue', { p_booth: booth, p_name: name, p_section: section });
    $('#join-btn').disabled = false;
    if (error || !data?.[0]) return fail('Couldn’t get a number. Try again in a moment.');
    me = { id: data[0].id, token: data[0].token };
    localStorage.setItem(KEY, JSON.stringify(me));
    updatePushControls();
    await refreshPosOrder();
    send('joined', {});
    await refresh();
  });
  $('#terms-open').addEventListener('click', () => termsDialog.showModal());
  $('#terms-close').addEventListener('click', () => termsDialog.close());
  document.addEventListener('pointerdown', unlockCallAudio, { once: true });

  function forget() {
    if (pushSubscription && me) {
      callPushService({
        action: 'unsubscribe',
        booth,
        id: me.id,
        token: me.token,
        endpoint: pushSubscription.endpoint
      }).catch((error) => console.error('Could not remove the old queue push subscription:', error));
      pushSubscription.unsubscribe().catch((error) => console.error('Could not unsubscribe this device from push notifications:', error));
      pushSubscription = null;
    }
    closeTicketChannel();
    clearLook();
    localStorage.removeItem(KEY);
    pick.frame = null; pick.frameId = null; pick.filter = 'none'; pick.filterChosen = false;
    me = null; state = null; lastStatus = null; notifiedKey = null; shots = 0; uploadFailure = null; uploadWaiting = false;
    posOrder = null; posLoadError = ''; posEditError = '';
    updatePushControls();
    renderPaymentPanel();
    shotPreviews = Array(SHOT_COUNT).fill(null);
    selectedPhoneShotIndices.clear();
    phoneSelectionSubmitted = false;
    phoneSelectionConfirmed = false;
    phoneSelectionError = '';
    renderShotPreviews(shotPreviews);
  }
  document.querySelectorAll('.js-again').forEach((b) => b.addEventListener('click', () => { forget(); show('join'); renderPaymentPanel(); }));

  // ---------- Frame + filter ----------
  function framePriceLabel(format) {
    const price = window.ARCHER_PRICING?.forFormat?.(format);
    return price ? formatPHP(price.baseCents) : '';
  }

  function fillFramePrices() {
    document.querySelectorAll('[data-price-format]').forEach((element) => {
      element.textContent = framePriceLabel(element.dataset.priceFormat);
    });
  }
  Promise.resolve(window.ARCHER_PRICING_READY).then(() => {
    fillFramePrices();
    updateExtraPrintPricingLabel();
  }).catch(() => { /* prices stay blank */ });

  // `frames` holds { id, name } objects. Plain names are accepted for the old in-session picker.
  function frameCategory(frame) {
    const explicit = String(frame?.category || '').trim();
    if (explicit) return explicit;
    return String(frame?.id || '').startsWith('classic-') ? 'Classic' : 'Custom';
  }

  function incrementFrameUsage(frameId) {
    if (!frameId) return;
    fetch(`/api/frames/${encodeURIComponent(frameId)}/use`, { method: 'POST' })
      .catch((error) => console.error('Could not update frame usage:', error));
  }

  function buildPicker(frames) {
    pick.frame = null;
    pick.frameId = null;
    const list = $('#frame-list');
    list.innerHTML = '';
    const categoryTabs = $('#frame-category-tabs');
    if (categoryTabs) {
      const remaining = Array.from(new Set(ArcherFrames.FRAMES.map(frameCategory)))
        .filter((category) => category !== 'Classic')
        .sort((a, b) => a.localeCompare(b));
      const hasPopularFrames = ArcherFrames.FRAMES.some((frame) => (Number(frame.usage) || 0) > 0);
      const categories = ['All', ...(hasPopularFrames ? ['Most Popular'] : []), 'Classic', ...remaining];
      if (!categories.includes(activeFrameCategory)) activeFrameCategory = 'All';
      categoryTabs.replaceChildren();
      categories.forEach((category) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = category;
        button.classList.toggle('is-active', activeFrameCategory === category);
        button.addEventListener('click', () => {
          activeFrameCategory = category;
          categoryTabs.querySelectorAll('button').forEach((item) => item.classList.remove('is-active'));
          button.classList.add('is-active');
          list.querySelectorAll('.frame-choice').forEach((card) => {
            card.hidden = category !== 'All'
              && !(category === 'Most Popular'
                ? card.dataset.popular === 'true'
                : card.dataset.category === category);
          });
        });
        categoryTabs.appendChild(button);
      });
    }
    let choices = ArcherFrames.FRAMES.length
      ? (frames.length ? frames : ['Booth default'])
      : [];
    if (frames.length) {
      choices = [...choices].sort((a, b) => {
        const aId = typeof a === 'object' ? a.id : null;
        const bId = typeof b === 'object' ? b.id : null;
        const aFrame = ArcherFrames.FRAMES.find((item) => item.id === aId)
          || ArcherFrames.FRAMES.find((item) => item.name === a.name);
        const bFrame = ArcherFrames.FRAMES.find((item) => item.id === bId)
          || ArcherFrames.FRAMES.find((item) => item.name === b.name);
        return (Number(bFrame?.usage) || 0) - (Number(aFrame?.usage) || 0);
      });
    }
    if (choices.length === 0) {
      const emptyState = document.createElement('p');
      emptyState.className = 'muted';
      emptyState.textContent = 'No frames are available yet. Please ask staff to create one before continuing.';
      list.appendChild(emptyState);
    }
    choices.forEach((frame, i) => {
      const b = document.createElement('button');
      const frameData = typeof frame === 'string' ? { name: frame } : frame;
      const name = frameData.name || `Frame ${i + 1}`;
      // Match by id first; names can repeat and differ between booth and phone.
      const frameDefinition = (frameData.id && ArcherFrames.FRAMES.find((item) => item.id === frameData.id))
        || ArcherFrames.FRAMES.find((item) => item.name === name);
      const photoCount = frameDefinition?.slots.length;
      const format = frameDefinition ? ArcherFrames.getFrameFormat(frameDefinition.id) : null;
      const formatLabel = format === '4r'
        ? 'full 4R print'
        : format === 'horizontal-strip'
          ? '6×2 horizontal strip'
          : format ? '2×6 strip' : '';
      const photoLabel = photoCount
        ? `${photoCount} photo${photoCount === 1 ? '' : 's'} · ${formatLabel}`
        : '';
      b.className = 'choice frame-choice'; b.setAttribute('aria-pressed', 'false');
      b.dataset.frameId = frameDefinition?.id || '';
      b.dataset.category = frameCategory(frameDefinition);
      b.dataset.popular = String((Number(frameDefinition?.usage) || 0) > 0);
      b.hidden = activeFrameCategory !== 'All'
        && !(activeFrameCategory === 'Most Popular'
          ? b.dataset.popular === 'true'
          : b.dataset.category === activeFrameCategory);
      if (photoCount) b.setAttribute('aria-label', `${name}, ${photoLabel}`);
      const preview = document.createElement('span');
      preview.className = 'frame-choice__preview';
      preview.setAttribute('aria-hidden', 'true');
      const previewImage = document.createElement('img');
      preview.appendChild(previewImage);
      if (frameData.preview) previewImage.src = frameData.preview;
      else if (frameDefinition) {
        renderFramePreview(previewImage, frameDefinition.id, pick.filter).catch((error) => {
          console.error('Could not render queue frame preview:', error);
          previewImage.remove();
          preview.classList.add('frame-choice__placeholder');
        });
      } else {
        previewImage.remove();
        preview.classList.add('frame-choice__placeholder');
      }
      b.appendChild(preview);
      const title = document.createElement('span');
      title.className = 'frame-choice__name';
      title.textContent = name;
      b.appendChild(title);
      if (photoCount) {
        const count = document.createElement('span');
        count.className = 'frame-choice__count';
        count.textContent = photoLabel;
        b.appendChild(count);
        const price = document.createElement('span');
        price.className = 'frame-choice__count frame-choice__price';
        price.dataset.priceFormat = format;
        price.textContent = framePriceLabel(format);
        b.appendChild(price);
      }
      b.onclick = () => {
        const sourceIndex = frames.findIndex((sourceFrame) => {
          const sourceId = typeof sourceFrame === 'object' ? sourceFrame.id : null;
          const sourceName = typeof sourceFrame === 'object' ? sourceFrame.name : sourceFrame;
          return (frameDefinition?.id && sourceId === frameDefinition.id)
            || (!!sourceName && sourceName === name);
        });
        pick.frame = sourceIndex >= 0 ? sourceIndex : i;
        pick.frameId = frameDefinition?.id || null;
        list.querySelectorAll('.choice').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        $('#lock-btn').disabled = !pick.frameId;
        updateExtraPrintPricingLabel(format);
        // Live preview on the display, by id so booth and phone registries can differ.
        if (pick.frameId) {
          cmd('preview', { frameId: pick.frameId, filter: pick.filter });
          cmd('filter', { filter: pick.filter });
          // Re-price this frame right away (4R costs more than strips).
          refreshPosOrder().catch((error) => console.error('Could not re-price the frame:', error));
        }
      };
      list.appendChild(b);
    });
    const fl = $('#filter-list');
    fl.replaceChildren();
    [
      { kind: 'photo', label: 'Photo presets' },
      { kind: 'webgl', label: 'Live WebGL effects' }
    ].forEach((group) => {
      const presets = ArcherFrames.FILTER_PRESETS.filter((preset) => preset.kind === group.kind);
      const section = document.createElement('details');
      section.className = 'filter-choice-group';
      section.open = group.kind === 'photo';
      const heading = document.createElement('summary');
      heading.className = 'filter-choice-group__title';
      heading.textContent = group.label;
      const options = document.createElement('div');
      options.className = 'filter-choice-group__options';
      presets.forEach((preset) => {
        const b = document.createElement('button');
        b.className = 'choice filter-choice';
        b.dataset.filter = preset.id;
        b.setAttribute('aria-label', preset.label);
        b.setAttribute('aria-pressed', String(pick.filterChosen && preset.id === pick.filter));
        b.title = preset.kind === 'webgl'
          ? 'Live preview and captured photos use this WebGL effect.'
          : 'Applied to the live preview and finished photos.';
        const swatch = document.createElement('span');
        swatch.className = 'filter-choice__swatch';
        swatch.style.background = preset.swatch;
        swatch.setAttribute('aria-hidden', 'true');
        const selectedIcon = document.createElement('i');
        selectedIcon.className = 'ri-check-line filter-choice__check';
        selectedIcon.setAttribute('aria-hidden', 'true');
        swatch.appendChild(selectedIcon);
        const caption = document.createElement('span');
        caption.textContent = preset.label;
        b.append(swatch, caption);
        b.onclick = () => {
          pick.filter = preset.id;
          pick.filterChosen = true;
          $('#filter-required-status').hidden = true;
          fl.querySelectorAll('.choice').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
          cmd('filter', { filter: preset.id });
          if (pick.frameId) cmd('preview', { frameId: pick.frameId, filter: preset.id });
          refreshFramePreviews();
        };
        options.appendChild(b);
      });
      section.append(heading, options);
      fl.appendChild(section);
    });
    $('#lock-btn').disabled = true;
    fillFramePrices();
    updateExtraPrintPricingLabel();
  }

  async function renderFramePreview(img, frameId, filter = pick.filter) {
    const frame = ArcherFrames.getFrame(frameId);
    const canvas = document.createElement('canvas');
    const dimensions = ArcherFrames.getFrameDimensions(ArcherFrames.getFrameFormat(frameId));
    const scale = 540 / Math.max(dimensions.width, dimensions.height);
    canvas.width = Math.round(dimensions.width * scale);
    canvas.height = Math.round(dimensions.height * scale);
    const ctx = canvas.getContext('2d');
    await ArcherFrames.drawBackground(ctx, frameId, canvas.width, canvas.height);
    const placeholder = ArcherFrames.getPlaceholderImage();
    for (let i = 0; i < frame.slots.length; i++) {
      ArcherFrames.drawSlot(ctx, frameId, i, placeholder, canvas.width, canvas.height, filter);
    }
    await ArcherFrames.drawOverlay(ctx, frameId, canvas.width, canvas.height);
    ArcherFrames.drawStamp(ctx, frameId, canvas.width, canvas.height, { sessionNumber: 'PREVIEW' });
    img.src = canvas.toDataURL('image/jpeg', 0.65);
  }

  function refreshFramePreviews() {
    document.querySelectorAll('#frame-list .frame-choice[data-frame-id]').forEach((button) => {
      const image = button.querySelector('.frame-choice__preview img');
      if (!image) return;
      renderFramePreview(image, button.dataset.frameId, pick.filter).catch((error) => {
        console.error('Could not update the filtered frame preview:', error);
      });
    });
  }

  $('#lock-btn').addEventListener('click', async () => {
    if (pick.frame == null || !pick.frameId) return;
    if (!pick.filterChosen) {
      const filterList = $('#filter-list');
      $('#filter-required-status').hidden = false;
      filterList.scrollIntoView({ behavior: 'smooth', block: 'center' });
      filterList.querySelector('[data-filter]')?.focus({ preventScroll: true });
      return;
    }
    $('#lock-btn').disabled = true;
    if (state?.status === 'called') {
      const frame = ArcherFrames.FRAMES.find((item) => item.id === pick.frameId);
      if (!frame) {
        $('#lock-btn').disabled = false;
        return fail('That frame is unavailable. Please choose another.');
      }
      incrementFrameUsage(frame.id);
      clearInterval(lookTimer);
      lookTimer = null;
      saveLook({ ticketId: me.id, frameId: frame.id, frameName: frame.name, filter: pick.filter, applied: false });
      refreshPosOrder().catch((error) => {
        console.error('Could not refresh the look price:', error);
      });
      ensureLookTimer();
      render();
      return;
    }
    const lockButton = $('#lock-btn');
    lockButton.classList.add('is-processing');
    lockButton.setAttribute('aria-busy', 'true');
    lockButton.textContent = 'Saving your look…';
    try {
      const { error } = await sb.rpc('choose_frame', {
        p_id: me.id,
        p_token: me.token,
        p_frame: pick.frame,
        p_filter: pick.filter
      });
      if (error) throw error;
    } catch (error) {
      lockButton.disabled = false;
      fail(`Couldn’t save your choice: ${error.message || 'please try again.'}`);
      return;
    } finally {
      lockButton.classList.remove('is-processing');
      lockButton.setAttribute('aria-busy', 'false');
      lockButton.textContent = 'Use this look';
    }
    incrementFrameUsage(pick.frameId);
    cmd('frame', { index: pick.frame, filter: pick.filter });
    state.frame_index = pick.frame;
    lastStatus = null; // force shoot-view reset
    render();
  });

  // ---------- Shooting ----------
  function setShots(n) {
    shots = Math.max(0, Math.min(SHOT_COUNT, n));
    document.querySelectorAll('#counter span').forEach((s, i) => s.classList.toggle('on', i < shots));
    $('#shot-label').textContent = shots >= SHOT_COUNT
      ? 'Select photos for your print below.'
      : shots > 0
        ? `Shot ${shots} captured. Continue when you’re ready for shot ${shots + 1}.`
        : 'Tap the button to take shot 1 of 6.';
    $('#shutter').disabled = shots >= SHOT_COUNT;
    $('#continue').disabled = shots === 0 || shots >= SHOT_COUNT;
    renderPhonePhotoSelection();
  }

  function renderShotPreviews(previews) {
    shotPreviews = Array.from({ length: SHOT_COUNT }, (_, index) => {
      const preview = previews[index];
      return typeof preview === 'string'
        && preview.startsWith('data:image/jpeg;base64,')
        && preview.length <= 24000
        ? preview
        : null;
    });
    document.querySelectorAll('[data-shot-preview]').forEach((button) => {
      const index = Number(button.dataset.shotPreview);
      const preview = shotPreviews[index];
      let image = button.querySelector('img');
      if (!preview) {
        image?.remove();
        button.classList.remove('has-photo');
        button.disabled = true;
        return;
      }
      if (!image) {
        image = document.createElement('img');
        image.alt = '';
        button.appendChild(image);
      }
      image.src = preview;
      button.classList.add('has-photo');
      button.disabled = false;
    });
    renderPhonePhotoSelection();
  }

  function requiredPhonePrintCount() {
    const selected = state?.frames?.[state.frame_index];
    const name = typeof selected === 'string' ? selected : selected?.name;
    let frame = ArcherFrames.FRAMES.find((item) => item.name === name);
    // Fall back to the look chosen on this phone when the booth's frame name is unknown here.
    if (!frame && hasLook()) frame = ArcherFrames.FRAMES.find((item) => item.id === phoneLook.frameId);
    return frame ? frame.slots.length : null;
  }

  $('#change-look')?.addEventListener('click', () => {
    // Only possible until the booth has applied the look and moved on to payment.
    if (!hasLook() || phoneLook.applied) return;
    clearLook();
    buildPicker(ArcherFrames.FRAMES.map((frame) => ({ id: frame.id, name: frame.name })));
    show('pick');
    renderPaymentPanel();
  });

  document.querySelectorAll('[data-shot-preview]').forEach((button) => {
    button.addEventListener('click', () => togglePhoneShotSelection(Number(button.dataset.shotPreview)));
  });
  $('#use-selected-photos').addEventListener('click', () => {
    const requiredCount = requiredPhonePrintCount();
    const indices = Array.from(selectedPhoneShotIndices).sort((a, b) => a - b);
    if (shots !== SHOT_COUNT || !requiredCount || indices.length !== requiredCount
      || phoneSelectionSubmitted) return;
    phoneSelectionSubmitted = true;
    phoneSelectionConfirmed = false;
    phoneSelectionError = '';
    renderPhonePhotoSelection();
    cmd('selectPhotos', { indices });
  });

  function togglePhoneShotSelection(index) {
    if (!shotPreviews[index] || phoneSelectionSubmitted) return;
    const requiredCount = requiredPhonePrintCount();
    if (!requiredCount) {
      $('#phone-selection-status').textContent = 'Photo count unavailable. Please choose on the display.';
      return;
    }
    if (selectedPhoneShotIndices.has(index)) {
      selectedPhoneShotIndices.delete(index);
    } else if (selectedPhoneShotIndices.size < requiredCount) {
      selectedPhoneShotIndices.add(index);
    } else {
      $('#phone-selection-status').textContent =
        `Choose ${requiredCount} photos. Remove one before choosing another.`;
      return;
    }
    phoneSelectionError = '';
    renderPhonePhotoSelection();
  }

  function renderPhonePhotoSelection() {
    const requiredCount = requiredPhonePrintCount();
    const selectedCount = selectedPhoneShotIndices.size;
    document.querySelectorAll('[data-shot-preview]').forEach((button) => {
      const selected = selectedPhoneShotIndices.has(Number(button.dataset.shotPreview));
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.disabled = phoneSelectionSubmitted || !shotPreviews[Number(button.dataset.shotPreview)];
    });

    const status = $('#phone-selection-status');
    const useButton = $('#use-selected-photos');
    if (phoneSelectionConfirmed) {
      status.textContent = 'Photo selection confirmed on the display.';
    } else if (phoneSelectionSubmitted) {
      status.textContent = 'Selection sent. Finish editing and continue on the display.';
    } else if (phoneSelectionError) {
      status.textContent = phoneSelectionError;
    } else if (!requiredCount) {
      status.textContent = 'Choose a frame first to see how many photos go in the print.';
    } else {
      status.textContent = `Select ${requiredCount} photos for your print · ${selectedCount} of ${requiredCount} selected.`;
    }
    useButton.hidden = shots < SHOT_COUNT;
    useButton.textContent = phoneSelectionConfirmed
      ? 'Selection confirmed'
      : phoneSelectionSubmitted
      ? 'Selection sent'
      : requiredCount
      ? `Use ${requiredCount} selected photos`
      : 'Use selected photos';
    useButton.classList.remove('is-processing');
    useButton.setAttribute('aria-busy', 'false');
    useButton.disabled = !requiredCount
      || shots < SHOT_COUNT
      || selectedCount !== requiredCount
      || phoneSelectionSubmitted;
    $('#continue').hidden = shots >= SHOT_COUNT;
    $('#shutter').hidden = shots >= SHOT_COUNT;
  }

  function flashPage() {
    const f = $('#flash');
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  }
  $('#shutter').addEventListener('click', () => {
    buzz(40);
    cmd('shoot');
    $('#shot-label').textContent = `Taking shot ${Math.min(shots + 1, SHOT_COUNT)} of ${SHOT_COUNT}…`;
  });
  $('#continue').addEventListener('click', () => {
    if (shots > 0 && shots < SHOT_COUNT) {
      cmd('continue');
      $('#shot-label').textContent = `Preparing shot ${shots + 1} of ${SHOT_COUNT}…`;
    }
  });
  $('#copy-url').addEventListener('click', async () => {
    if (!state?.png_url) return fail('Your photo link is not ready yet.');
    try {
      await navigator.clipboard.writeText(state.png_url);
      $('#copy-url').textContent = 'Copied!';
      setTimeout(() => { $('#copy-url').textContent = 'Copy photo link'; }, 1800);
    } catch (error) {
      console.error('Could not copy the photo link:', error);
      fail('Could not copy the link. Open your photos to share them instead.');
    }
  });

  refresh();
  initializePushState();
  setInterval(() => { if (!state || state.status !== 'done' || !state.png_url) refresh(); }, 4000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (state?.status === 'called') notifyCalled();
      refresh();
    }
  });
})();
/* ArcherStudio — customer phone page.
 * Talks only to Supabase (no local server), so it works over mobile data.
 * Reads: get_ticket RPC (polled + refreshed on "ping" broadcasts from the booth).
 * Writes: join_queue / choose_frame RPCs, and "cmd" broadcasts to the booth. */
(() => {
  const cfg = window.ARCHER_SUPABASE;
  const sb = supabase.createClient(cfg.url, cfg.anonKey);
  const booth = new URLSearchParams(location.search).get('booth') || cfg.boothId;
  const KEY = `archer-ticket-${booth}`;
  const FILTERS = [['none', 'Original'], ['bw', 'Black & white'], ['sepia', 'Sepia'], ['warm', 'Warm'], ['cool', 'Cool']];
  const $ = (s) => document.querySelector(s);

  let me = null;
  try { me = JSON.parse(localStorage.getItem(KEY)); } catch { /* fresh visitor */ }
  let state = null, lastStatus = null, shots = 0, printed = false;
  const pick = { frame: null, filter: 'none' };

  const show = (v) => document.querySelectorAll('[data-view]').forEach((el) => { el.hidden = el.dataset.view !== v; });
  const fail = (m) => { $('#error').textContent = m || ''; $('#error').hidden = !m; };
  const buzz = (p) => navigator.vibrate && navigator.vibrate(p);

  const channel = sb.channel(`booth:${booth}`)
    .on('broadcast', { event: 'ping' }, () => refresh())
    .subscribe();
  const send = (event, payload) => channel.send({ type: 'broadcast', event, payload });
  const cmd = (action, data = {}) => me && send('cmd', { id: me.id, token: me.token, action, data });

  async function refresh() {
    if (!me) return show('join');
    const { data, error } = await sb.rpc('get_ticket', { p_id: me.id, p_token: me.token });
    if (error) return fail('Can’t reach the queue right now. Check your connection — your spot is safe.');
    fail('');
    if (!data) { forget(); return show('join'); }
    state = data;
    render();
  }

  function render() {
    const s = state;
    const changed = s.status !== lastStatus;
    lastStatus = s.status;
    document.querySelectorAll('.js-num').forEach((el) => { el.textContent = s.ticket; });

    if (s.status === 'waiting') {
      $('#ahead').textContent = s.ahead === 0 ? 'You’re next.' : `${s.ahead} ${s.ahead === 1 ? 'person' : 'people'} ahead of you`;
      $('#serving').textContent = s.serving ? `Now serving #${s.serving}` : 'The booth is free.';
      show('wait');
    } else if (s.status === 'called') {
      if (changed) buzz([250, 120, 250, 120, 250]);
      show('called');
    } else if (s.status === 'in_session') {
      if (s.frame_index == null) { if (changed) buildPicker(s.frames || []); show('pick'); }
      else { if (changed) setShots(0); show('shoot'); }
    } else if (s.status === 'generating') {
      show('gen');
    } else if (s.status === 'done') {
      $('#code').textContent = s.access_code || '—';
      $('#upload-note').hidden = !!s.png_url;
      if (s.png_url && !printed) printStrip(s);
      show('done');
    } else if (s.status === 'skipped') {
      show('skipped');
    }
  }

  // ---------- Join ----------
  $('#join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#f-name').value.trim(), section = $('#f-section').value.trim();
    if (!name || !section) return fail('Enter your name and section.');
    $('#join-btn').disabled = true;
    const { data, error } = await sb.rpc('join_queue', { p_booth: booth, p_name: name, p_section: section });
    $('#join-btn').disabled = false;
    if (error || !data?.[0]) return fail('Couldn’t get a number. Try again in a moment.');
    me = { id: data[0].id, token: data[0].token };
    localStorage.setItem(KEY, JSON.stringify(me));
    send('joined', {});
    refresh();
  });

  function forget() {
    localStorage.removeItem(KEY);
    me = null; state = null; lastStatus = null; printed = false;
  }
  document.querySelectorAll('.js-again').forEach((b) => b.addEventListener('click', () => { forget(); show('join'); }));

  // ---------- Frame + filter ----------
  function buildPicker(frames) {
    pick.frame = null;
    const list = $('#frame-list');
    list.innerHTML = '';
    (frames.length ? frames : ['Booth default']).forEach((name, i) => {
      const b = document.createElement('button');
      b.className = 'choice'; b.textContent = name; b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        pick.frame = i;
        list.querySelectorAll('.choice').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        $('#lock-btn').disabled = false;
        cmd('preview', { index: i }); // live preview on the display
      };
      list.appendChild(b);
    });
    const fl = $('#filter-list');
    fl.innerHTML = '';
    FILTERS.forEach(([id, label]) => {
      const b = document.createElement('button');
      b.className = 'choice'; b.textContent = label; b.setAttribute('aria-pressed', String(id === pick.filter));
      b.onclick = () => {
        pick.filter = id;
        fl.querySelectorAll('.choice').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        cmd('filter', { filter: id });
      };
      fl.appendChild(b);
    });
    $('#lock-btn').disabled = true;
  }

  $('#lock-btn').addEventListener('click', async () => {
    if (pick.frame == null) return;
    $('#lock-btn').disabled = true;
    const { error } = await sb.rpc('choose_frame', { p_id: me.id, p_token: me.token, p_frame: pick.frame, p_filter: pick.filter });
    if (error) { $('#lock-btn').disabled = false; return fail('Couldn’t save your choice. Tap again.'); }
    cmd('frame', { index: pick.frame, filter: pick.filter });
    state.frame_index = pick.frame;
    lastStatus = null; // force shoot-view reset
    render();
  });

  // ---------- Shooting ----------
  function setShots(n) {
    shots = Math.max(0, Math.min(4, n));
    document.querySelectorAll('#counter span').forEach((s, i) => s.classList.toggle('on', i < shots));
    $('#shot-label').textContent = shots >= 4 ? 'All 4 shots taken. Tap Continue to print.' : `Tap the button to take shot ${shots + 1} of 4.`;
    $('#shutter').disabled = shots >= 4;
  }
  $('#shutter').addEventListener('click', () => {
    const f = $('#flash');
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    buzz(40);
    cmd('shoot');
    setShots(shots + 1);
  });
  $('#retake').addEventListener('click', () => { if (shots) { cmd('retake'); setShots(shots - 1); } });
  $('#continue').addEventListener('click', () => cmd('continue'));

  // ---------- Result ----------
  function printStrip(s) {
    printed = true;
    const img = $('#strip');
    img.onload = () => $('#printer').classList.add('printing');
    img.src = s.png_url;
    $('#dl-png').href = s.png_url; $('#dl-png').hidden = false;
    if (s.gif_url) { $('#dl-gif').href = s.gif_url; $('#dl-gif').hidden = false; }
    buzz([60, 60, 60]);
  }

  refresh();
  setInterval(() => { if (!state || state.status !== 'done' || !state.png_url) refresh(); }, 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
})();
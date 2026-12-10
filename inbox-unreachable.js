// "🛒 Can't reach" list — Business Suite inbox, extension (isolated world).
// Customers the worker's unpaid-cart reminder could not reach: Meta refused it
// with 551 because the customer never wrote to the page (spec 2026-12-05 §13).
// Their chat never moves up, so a tag on the row would never be seen: a pill
// floats at the bottom-left of the conversation list, "🛒 Can't reach (N)",
// hidden at 0. Click → one line per customer; the name opens that chat
// (Business Suite's own URL with the customer's UID from Baserow 749 — no
// searching). No UID yet (nobody linked them) → "Search by hand" + Copy name;
// not in 749 → the PSID + Copy PSID.
// A name opens the chat in a NEW tab (host, 2026-12-10), so this tab and its
// list stay put; the line then says "Opened in new tab ✓". (Opening it in this
// tab without a reload was tried and cannot work: Business Suite ignores a URL
// change, and ignores the clicks an extension makes on its search — host's tests.)
// Data: background.js GET_CART_UNREACHABLE → worker GET /cart-unreachable
// (Bearer analysisApiToken; empty token = off) + names from 749 (10 min cache),
// polled every pollMs while the tab is visible. A staff message drops the
// customer on the worker side → gone within one poll. A failed poll keeps the
// last list. Customer names are set as text only.
(() => {
  if (window.__cimUnreach) return;
  window.__cimUnreach = true;

  const cfg = Object.assign({ pollMs: 30000, replyTimeoutMs: 20000 }, window.__cimUnreachCfg || {});
  const PAGE_ID = '103550019254847';
  const BUSINESS_ID = '487628509312324';
  const TZ = 'Asia/Kuala_Lumpur';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let enabled = false;
  let items = [];
  let timer = 0;
  let busy = false;
  let root = null;
  let btn = null;
  let panel = null;
  let drawn = '';
  const opened = new Set();     // psids whose chat was opened from here (survives redraws)   // the items the open panel shows — redrawn only when they change (keeps scroll)

  // ── helpers ──
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function idParam(p, key, dflt) {
    const v = p.get(key) || '';
    return /^\d{5,25}$/.test(v) ? v : dflt;
  }
  function chatUrl(uid) {
    let p;
    try { p = new URLSearchParams(location.search); } catch (e) { p = new URLSearchParams(); }
    // Always the DD page: the list holds its customers, even when another page's inbox is open.
    const biz = idParam(p, 'business_id', BUSINESS_ID);
    return `https://business.facebook.com/latest/inbox/all?asset_id=${PAGE_ID}&business_id=${biz}` +
      `&selected_item_id=${uid}&mailbox_id=${PAGE_ID}&thread_type=FB_MESSAGE`;
  }
  function dayLabel(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : '';
  }
  function triedLabel(ms) {
    if (!ms) return '';
    const p = {};
    for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))) p[x.type] = x.value;
    return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]} ${p.hour}:${p.minute}`;
  }
  function copy(value, b) {
    const flash = () => { b.textContent = 'Copied ✓'; };
    try {
      navigator.clipboard.writeText(value).then(flash, () => { fallbackCopy(value); flash(); });
    } catch (e) { fallbackCopy(value); flash(); }
  }
  function fallbackCopy(value) {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.append(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* nothing more to try */ }
    ta.remove();
  }

  // ── UI ──
  function ensureRoot() {
    if (root && root.isConnected) return;
    root = el('div');
    root.id = 'cim-unreach';
    btn = el('button', 'cim-unreach-btn');
    btn.type = 'button';
    btn.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!isOpen()); });
    panel = el('div', 'cim-unreach-panel');
    panel.hidden = true;
    panel.addEventListener('click', (e) => e.stopPropagation());
    root.append(panel, btn);
    (document.body || document.documentElement).append(root);
  }
  const isOpen = () => !!panel && !panel.hidden;
  function setOpen(on) {
    if (!panel) return;
    panel.hidden = !on;
    drawn = '';
    if (on) { place(); renderPanel(); }
  }
  function place() {
    if (!root) return;
    const list = document.querySelector('[data-pagelet="GenericThreadListView"]');
    const r = list && list.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) {
      root.style.left = Math.round(r.left + 12) + 'px';
      root.style.bottom = Math.round(Math.max(window.innerHeight - r.bottom, 0) + 12) + 'px';
    } else {
      root.style.left = '16px';
      root.style.bottom = '16px';
    }
    // The panel opens upward: never taller than the room above the pill.
    const room = window.innerHeight - parseFloat(root.style.bottom) - (btn ? btn.offsetHeight : 30) - 8 - 12;
    if (panel) panel.style.maxHeight = Math.max(Math.min(room, window.innerHeight * 0.6), 120) + 'px';
  }
  function line(it) {
    const row = el('div', 'cim-unreach-row');
    const who = it.name || `PSID ${it.psid}`;
    const uid = /^\d{5,25}$/.test(String(it.uid || '')) ? String(it.uid) : '';
    let name;
    if (it.name && uid) {
      name = el('a', 'cim-unreach-name', who);
      name.href = chatUrl(uid);
      name.target = '_blank';
      name.rel = 'noopener';
      name.title = 'Open this chat in a new tab';
      name.addEventListener('click', () => { opened.add(it.psid); status.textContent = 'Opened in new tab ✓'; });
    } else {
      name = el('span', 'cim-unreach-name cim-unreach-nolink', who);
    }
    row.append(name);
    const meta = [it.kind === 'final' ? 'Final' : 'Reminder 1', dayLabel(it.cart_date) && 'cart ' + dayLabel(it.cart_date), triedLabel(it.tried_ts) && 'tried ' + triedLabel(it.tried_ts)].filter(Boolean).join(' · ');
    row.append(el('div', 'cim-unreach-meta', meta));
    if (!(it.name && uid)) {
      // A PSID finds exactly one person through "Search in Messenger and Instagram conversations".
      const tools = el('div', 'cim-unreach-tools');
      tools.append(el('span', 'cim-unreach-hint', (it.name ? 'Not linked yet' : 'Not in Baserow') + ' — paste the PSID in Search → Search in Messenger'));
      const b = el('button', 'cim-unreach-copy', 'Copy PSID');
      b.type = 'button';
      b.addEventListener('click', () => copy(it.psid, b));
      tools.append(b);
      row.append(tools);
    }
    const status = el('div', 'cim-unreach-status cim-unreach-ok', opened.has(it.psid) ? 'Opened in new tab ✓' : '');
    row.append(status);
    return row;
  }
  function renderPanel() {
    if (!panel) return;
    const key = JSON.stringify(items);
    if (key === drawn) return;
    drawn = key;
    const head = el('div', 'cim-unreach-head');
    head.append(el('b', null, "🛒 Can't reach"));
    const x = el('button', 'cim-unreach-x', '×');
    x.type = 'button';
    x.title = 'Close';
    x.addEventListener('click', () => setOpen(false));
    head.append(x);
    const note = el('div', 'cim-unreach-note', 'Messenger refused the cart reminder (customer never wrote to us). Send the cart list by hand — click a name to open the chat.');
    const rows = el('div', 'cim-unreach-rows');
    for (const it of items) rows.append(line(it));
    panel.replaceChildren(head, note, rows);
  }
  // {"<uid>": [kind, lang]} for the chase pop-up (inbox-chase.js).
  function writeUids() {
    const h = document.documentElement;
    const map = {};
    for (const it of enabled ? items : []) if (/^\d{5,25}$/.test(String(it.uid || ''))) map[it.uid] = [it.kind === 'final' ? 'final' : 'r1', it.lang || null];
    const v = Object.keys(map).length ? JSON.stringify(map) : null;
    if (v === h.getAttribute('data-cim-unreach')) return;
    if (v) h.setAttribute('data-cim-unreach', v); else h.removeAttribute('data-cim-unreach');
  }
  function render() {
    writeUids();
    if (!enabled || !items.length) {
      if (root) { root.remove(); root = btn = panel = null; }
      return;
    }
    ensureRoot();
    const text = `🛒 Can't reach (${items.length})`;
    if (btn.textContent !== text) btn.textContent = text;
    place();
    if (isOpen()) renderPanel();
  }

  // ── data ──
  function ask() {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'GET_CART_UNREACHABLE' }, (res) => {
          void chrome.runtime.lastError;
          resolve(res && res.ok && Array.isArray(res.items) ? res.items : null);
        });
      } catch (e) {
        resolve(null);   // extension reloaded while the tab stayed open
      }
    });
  }
  function poll() {
    clearTimeout(timer);
    if (!enabled) { items = []; render(); return; }
    timer = setTimeout(poll, cfg.pollMs);
    if (document.hidden || busy) return;
    busy = true;
    const backstop = setTimeout(() => { busy = false; }, cfg.replyTimeoutMs);
    ask().then((list) => {
      clearTimeout(backstop);
      busy = false;
      if (!enabled || !list) return;
      items = list.filter((it) => it && it.psid);
      render();
    });
  }
  function setEnabled(on) {
    if (enabled === on) return;
    enabled = on;
    poll();
  }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) setOpen(false); });
  document.addEventListener('click', () => { if (isOpen()) setOpen(false); });
  window.addEventListener('resize', place);
  chrome.storage.local.get('analysisApiToken', (r) => setEnabled(!!(r && r.analysisApiToken)));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.analysisApiToken) setEnabled(!!changes.analysisApiToken.newValue);
  });
})();

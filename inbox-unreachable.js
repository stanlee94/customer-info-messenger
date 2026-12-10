// "🛒 Can't reach" list — Business Suite inbox, extension (isolated world).
// Customers the worker's unpaid-cart reminder could not reach: Meta refused it
// with 551 because the customer never wrote to the page (spec 2026-12-05 §13).
// Their chat never moves up, so a tag on the row would never be seen: a pill
// floats at the bottom-left of the conversation list, "🛒 Can't reach (N)",
// hidden at 0. Click → one line per customer; the name opens that chat
// (Business Suite's own URL with the customer's UID from Baserow 749 — no
// searching). No UID yet (nobody linked them) → "Search by hand" + Copy name;
// not in 749 → the PSID + Copy PSID.
// Opening without a reload (host, 2026-12-10): Business Suite ignores a URL
// change (pushState + popstate: address bar moved, chat stayed — host's test),
// so a click drives Business Suite's own search instead, the way staff do it:
// the PSID into the Search box (input[role=combobox], placeholder "Search") →
// "Search in Messenger and Instagram conversations" → the one result (a PSID
// finds exactly one person) → click. Business Suite switches the chat itself.
// Then a check: the URL's selected_item_id must become the customer's UID
// (Baserow 749), else the chat header must show the name and the URL must
// have changed. Not confirmed within openMs → "Couldn't open" + the normal
// link (full load). Never reloads by itself.
// Data: background.js GET_CART_UNREACHABLE → worker GET /cart-unreachable
// (Bearer analysisApiToken; empty token = off) + names from 749 (10 min cache),
// polled every pollMs while the tab is visible. A staff message drops the
// customer on the worker side → gone within one poll. A failed poll keeps the
// last list. Customer names are set as text only.
(() => {
  if (window.__cimUnreach) return;
  window.__cimUnreach = true;

  const cfg = Object.assign({ pollMs: 30000, replyTimeoutMs: 20000, openMs: 8000 }, window.__cimUnreachCfg || {});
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
  const rowState = new Map();   // psid → [state, text] of the last open attempt, survives redraws
  let opening = 0;              // id of the open attempt in progress; a newer click cancels it   // the items the open panel shows — redrawn only when they change (keeps scroll)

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
    row.dataset.psid = it.psid;
    const who = it.name || `PSID ${it.psid}`;
    const uid = /^\d{5,25}$/.test(String(it.uid || '')) ? String(it.uid) : '';
    let name;
    if (it.name) {
      name = el('a', 'cim-unreach-name', who);
      if (uid) name.href = chatUrl(uid);   // cmd/ctrl-click = new tab, the normal way
      name.title = 'Open this chat';
      name.addEventListener('click', (e) => {
        if (uid && (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0)) return;
        e.preventDefault();
        openChat(it, uid);
      });
    } else {
      name = el('span', 'cim-unreach-name cim-unreach-nolink', who);
    }
    row.append(name);
    const meta = [it.kind === 'final' ? 'Final' : 'Reminder 1', dayLabel(it.cart_date) && 'cart ' + dayLabel(it.cart_date), triedLabel(it.tried_ts) && 'tried ' + triedLabel(it.tried_ts)].filter(Boolean).join(' · ');
    row.append(el('div', 'cim-unreach-meta', meta));
    if (!it.name) {
      const tools = el('div', 'cim-unreach-tools');
      tools.append(el('span', 'cim-unreach-hint', 'Not in Baserow — Search by hand'));
      const b = el('button', 'cim-unreach-copy', 'Copy PSID');
      b.type = 'button';
      b.addEventListener('click', () => copy(it.psid, b));
      tools.append(b);
      row.append(tools);
    }
    row.append(el('div', 'cim-unreach-status'));
    paintState(row, it.psid, uid);
    return row;
  }
  function paintState(row, psid, uid) {
    const box = row.querySelector('.cim-unreach-status');
    if (!box) return;
    const st = rowState.get(psid);
    box.replaceChildren();
    box.className = 'cim-unreach-status' + (st ? ' cim-unreach-' + st[0] : '');
    if (!st) return;
    box.append(st[1]);
    if (st[0] === 'fail') {
      if (uid) {
        box.append(' ');
        const a = el('a', 'cim-unreach-reload', 'Open (reloads page)');
        a.href = chatUrl(uid);
        box.append(a);
      } else {
        box.append(' Search by hand: ');
        const b = el('button', 'cim-unreach-copy', 'Copy PSID');
        b.type = 'button';
        b.addEventListener('click', () => copy(psid, b));
        box.append(b);
      }
    }
  }
  function setState(psid, uid, state, text) {
    rowState.set(psid, [state, text]);
    if (!panel) return;
    for (const row of panel.querySelectorAll('.cim-unreach-row')) if (row.dataset.psid === psid) paintState(row, psid, uid);
  }

  // ── open a chat through Business Suite's own search ──
  const outside = (n) => !(root && root.contains(n));
  // Elements by their OWN text: Business Suite's "Search in Messenger and Instagram
  // conversations" is a DIV with its text plus one child element (probe 2026-12-10),
  // so "no children" would miss it.
  function ownText(n) {
    let t = '';
    for (const c of n.childNodes) if (c.nodeType === 3) t += c.textContent;
    return t.trim();
  }
  function leaves(pred) {
    const out = [];
    for (const n of document.querySelectorAll('span, div, a')) {
      const t = ownText(n);
      if (t && outside(n) && pred(t, n)) out.push(n);
    }
    return out;
  }
  function press(n) {
    const o = { bubbles: true, cancelable: true, view: window, button: 0 };
    n.dispatchEvent(new PointerEvent('pointerdown', o));
    n.dispatchEvent(new MouseEvent('mousedown', o));
    n.dispatchEvent(new PointerEvent('pointerup', o));
    n.dispatchEvent(new MouseEvent('mouseup', o));
    n.click();
  }
  function typeInto(input, value) {
    input.focus();
    // The prototype's setter: React keeps its own copy of the value and only sees
    // a change made past its instance setter.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const selectedId = () => { try { return new URLSearchParams(location.search).get('selected_item_id') || ''; } catch (e) { return ''; } };
  function headerShows(name) {
    return leaves((t, n) => {
      if (t !== name || n.closest('[role="presentation"], [role="combobox"]')) return false;
      for (let c = n.parentElement, d = 0; c && d < 4; c = c.parentElement, d++) {
        if (/Assign(ed to| this conversation)/.test(c.textContent)) return true;
      }
      return false;
    }).length > 0;
  }
  function waitFor(fn, my, deadline) {
    return new Promise((resolve, reject) => {
      const tick = () => {
        if (my !== opening) return reject(new Error('cancelled'));
        let v = null;
        try { v = fn(); } catch (e) { return reject(e); }
        if (v) return resolve(v);
        if (Date.now() > deadline) return reject(new Error('timeout'));
        setTimeout(tick, 100);
      };
      tick();
    });
  }
  async function openChat(it, uid) {
    const my = ++opening;
    const deadline = Date.now() + (window.__cimUnreachOpenMs || cfg.openMs);
    const before = selectedId();
    setState(it.psid, uid, 'busy', 'Opening…');
    try {
      const input = document.querySelector('input[role="combobox"][placeholder="Search"]');
      if (!input) throw new Error('no_search');
      typeInto(input, it.psid);
      // A same-name row already on screen (another customer) is never the result.
      const old = new Set(leaves((t) => t === it.name));
      const conv = await waitFor(() => leaves((t) => t.startsWith('Search in Messenger'))[0], my, deadline);
      press(conv.closest('[role="button"]') || conv);
      const hit = await waitFor(() => leaves((t, n) => t === it.name && !old.has(n) && !!n.closest('[role="presentation"]'))[0], my, deadline);
      press(hit);
      await waitFor(() => {
        const now = selectedId();
        // Another customer's chat opened: say so at once, never "Opened".
        if (uid && now !== before && now !== uid) throw new Error('wrong_chat');
        return uid ? now === uid : now !== before && headerShows(it.name);
      }, my, deadline);
      setState(it.psid, uid, 'ok', 'Opened ✓');
    } catch (e) {
      if (my !== opening) return;   // a newer click took over
      setState(it.psid, uid, 'fail', "Couldn't open.");
    }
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
  function render() {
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
  // Only a real click outside closes the panel — the clicks the extension makes in
  // Business Suite's search (untrusted) must leave it open.
  document.addEventListener('click', (e) => { if (e.isTrusted && isOpen()) setOpen(false); });
  window.addEventListener('resize', place);
  chrome.storage.local.get('analysisApiToken', (r) => setEnabled(!!(r && r.analysisApiToken)));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.analysisApiToken) setEnabled(!!changes.analysisApiToken.newValue);
  });
})();

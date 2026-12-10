// "🛒 Cart reminder" tag in the conversation list — UI test, no network.
// Same machinery as the 🧾 Slip tag (slip-ui-test.js): loads inbox-receipts-main.js
// + inbox-receipts.js + styles.css into unread-ui-fixture.html with chrome.*
// stubbed. GET_CART_REMINDERS answers from window.__cart.items ({last_ts, kind,
// reminded_ts}, worker GET /cart-reminders), GET_PENDING_SLIPS from
// window.__sl.items. Rows are matched on thread.timestamp = last_ts.
// Proves logic only — check a real tab after any change.
// Run: node cart-ui-test.js
const path = require('path');
const { chromium } = require('/Users/stanleemok/Documents/Personal/claude-code/temporary/ocbcsg/node_modules/playwright');

const EXT = __dirname;
const OUT = process.env.OUT_DIR || path.join(require('os').tmpdir(), 'cart-ui-shots');
require('fs').mkdirSync(OUT, { recursive: true });
const T1 = 1796700000111, T2 = 1796690000222, T3 = 1796680000333, T4 = 1796670000444;
const GREEN = 'rgb(187, 247, 208)';   // option C (host, 2026-12-09): pale green pill, dark green text, thin green edge

const stub = `
(() => {
  const store = Object.assign({}, window.__seed || {});
  const listeners = [];
  const local = {
    get(keys, cb) {
      const out = {};
      (Array.isArray(keys) ? keys : [keys]).forEach((k) => { if (k in store) out[k] = store[k]; });
      setTimeout(() => cb && cb(out), 0);
    },
    set(obj, cb) {
      const changes = {};
      for (const k in obj) { changes[k] = { oldValue: store[k], newValue: obj[k] }; store[k] = obj[k]; }
      setTimeout(() => { listeners.forEach((l) => l(changes, 'local')); cb && cb(); }, 0);
    },
  };
  window.__sl = { items: [], fail: '', calls: 0 };
  window.__cart = { items: [], fail: '', calls: 0 };
  window.chrome = { storage: { local, onChanged: { addListener: (l) => listeners.push(l) } }, runtime: { lastError: undefined } };
  chrome.runtime.sendMessage = (msg, cb) => {
    const src = msg.type === 'GET_PENDING_SLIPS' ? window.__sl : msg.type === 'GET_CART_REMINDERS' ? window.__cart : null;
    if (!src) { cb && cb({ ok: false }); return; }
    src.calls++;
    setTimeout(() => cb && cb(src.fail ? { ok: false, error: src.fail } : { ok: true, items: JSON.parse(JSON.stringify(src.items)) }), 30);
  };
})();
`;

const results = [];
const check = (name, cond, extra) => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 400 } });
  page.on('pageerror', (e) => results.push('PAGEERROR ' + e.message));
  await page.addInitScript((s) => { window.__seed = s; window.__cimRcptCfg = { slipPollMs: 300 }; }, { analysisApiToken: 'tok' });
  await page.addInitScript(stub);
  await page.goto('file://' + path.join(EXT, 'unread-ui-fixture.html') + '?selected_item_id=999');
  await page.evaluate(([t1, t2, t3, t4]) => {
    window.setThreads([
      { threadFBID: '111', isRead: true, title: 'A', timestamp: t1 },
      { threadFBID: '222', isRead: true, title: 'B', timestamp: String(t2) },
      { threadFBID: '333', isRead: true, title: 'C', timestamp: t3 },
      { threadFBID: '444', isRead: true, title: 'D', timestamp: t4 },
    ]);
    window.__cart.items = [
      { last_ts: t1, kind: 'r1', reminded_ts: t1 },
      { last_ts: t2, kind: 'final', reminded_ts: t2 - 5000, lang: 'en' },
      { last_ts: t3, kind: 'r1', reminded_ts: t3 - 9000 },
      { last_ts: 2222, kind: 'r1', reminded_ts: 2222 },   // a chat not loaded in the list
    ];
    // C also has a slip waiting: the slip pill wins.
    window.__sl.items = [{ last_ts: t3, n: 1, amount: 50, currency: 'MYR', flagged: false }];
  }, [T1, T2, T3, T4]);
  await page.evaluate(() => {
    window.__fillRows = (chips) => document.querySelectorAll('#rows [role="presentation"]').forEach((row, i) => {
      const labels = chips[i] || [];
      row.style.height = '79px';
      row.innerHTML = '<span style="display:contents"><div style="display:flex;padding:12px 0 12px 12px;background:#fff">' +
        '<div style="width:41px;height:41px;border-radius:999px;background:#f1f4f7;flex:none"></div>' +
        '<div style="display:flex;flex-wrap:wrap;width:239px;margin-left:8px">' +
          '<div style="width:183px;height:33px;padding-right:56px"><div style="font:700 14px/17px sans-serif">Customer ' + i + '</div><div style="font:12px/15px sans-serif">snippet text</div></div>' +
          (labels.length ? '<div style="display:flex;width:239px;height:26px"><div><div style="display:flex">' +
            labels.map((l) => '<div style="display:flex;padding-right:7px"><div style="display:flex"><div><div class="mchip" style="display:flex;background:#f1f4f7;border-radius:4px;padding:4px 8px;font:12px/14px sans-serif;color:#1c2b33"><div>' + l + '</div></div></div></div></div>').join('') +
          '</div></div></div>' : '') +
        '</div></div></span>';
    });
  });
  await page.evaluate(() => window.__fillRows({ 0: ['Ordered'] }));
  await page.addStyleTag({ path: path.join(EXT, 'styles.css') });
  await page.addScriptTag({ path: path.join(EXT, 'inbox-receipts-main.js') });
  await page.addScriptTag({ path: path.join(EXT, 'inbox-receipts.js') });

  const tags = () => page.evaluate(() => [...document.querySelectorAll('#rows [role="presentation"]')].map((r) => {
    const host = r.querySelector('[data-cim-slip-chip]') || r;
    const pill = getComputedStyle(host, '::before');
    const tint = getComputedStyle(r, '::after');
    return { label: r.getAttribute('data-cim-slip'), flag: r.getAttribute('data-cim-slip-flag'), content: pill.content, bg: pill.backgroundColor, fg: pill.color, edge: pill.boxShadow, tint: tint.content === 'none' ? null : tint.backgroundColor };
  }));
  await page.waitForTimeout(700);
  let t = await tags();
  check('reminder 1: green "🛒 Reminder 1" pill first in the chip line', t[0].label === '🛒 Reminder 1' && t[0].flag === 'cart' && t[0].content === '"🛒 Reminder 1"' && t[0].bg === GREEN, JSON.stringify(t[0]));
  check('cart pill: dark green text #14532d and a thin #4ade80 edge', t[0].fg === 'rgb(20, 83, 45)' && /rgb\(74, 222, 128\) 0px 0px 0px 1px inset/.test(t[0].edge || ''), JSON.stringify(t[0]));
  check('reminder 1: whole row tinted green', /^rgba\(34, 197, 94, 0\.1/.test(t[0].tint || ''), JSON.stringify(t[0]));
  check('final (row time as a string, no labels): green "🛒 Final" pill + green row', t[1].label === '🛒 Final' && t[1].content === '"🛒 Final"' && t[1].bg === GREEN && /^rgba\(34, 197, 94/.test(t[1].tint || ''), JSON.stringify(t[1]));
  check('slip and cart reminder on one chat → the slip pill, no green', t[2].label === '🧾 Slip RM50.00' && t[2].flag === '0' && !t[2].tint, JSON.stringify(t[2]));
  check('no reminder → no tag, no tint', t[3].label === null && t[3].content === 'none' && !t[3].tint, JSON.stringify(t[3]));
  const calls = await page.evaluate(() => [window.__sl.calls, window.__cart.calls]);
  check('both lists asked on the same poll', calls[0] >= 1 && calls[1] >= 1 && Math.abs(calls[0] - calls[1]) <= 1, JSON.stringify(calls));
  await page.screenshot({ path: path.join(OUT, 'cart-tags.png'), clip: { x: 0, y: 0, width: 320, height: 330 } });

  // Chase pop-up input: the OPEN chat (selected_item_id = threadFBID) with a green tag → html[data-cim-chase].
  const chase = () => page.evaluate(() => document.documentElement.getAttribute('data-cim-chase'));
  check('open chat without a green tag (999) → no data-cim-chase', (await chase()) === null, await chase());
  await page.evaluate(() => history.replaceState({}, '', location.pathname + '?selected_item_id=222'));
  await page.waitForTimeout(1300);
  check('open chat = green Final row → data-cim-chase {uid, kind, lang}', (await chase()) === JSON.stringify({ uid: '222', kind: 'final', lang: 'en' }), await chase());
  await page.evaluate(() => history.replaceState({}, '', location.pathname + '?selected_item_id=111'));
  await page.waitForTimeout(1300);
  check('Reminder 1 row with no language → lang null', (await chase()) === JSON.stringify({ uid: '111', kind: 'r1', lang: null }), await chase());
  await page.evaluate(() => history.replaceState({}, '', location.pathname + '?selected_item_id=333'));
  await page.waitForTimeout(1300);
  check('chat with a slip (slip wins) → no chase', (await chase()) === null, await chase());
  await page.evaluate(() => history.replaceState({}, '', location.pathname + '?selected_item_id=999'));

  // Unread / waiting chat (keep-unread's red tint) with a reminder: green wins.
  await page.evaluate(() => document.querySelectorAll('#rows [role="presentation"]')[0].setAttribute('data-cim-pending', '1'));
  await page.waitForTimeout(100);
  t = await tags();
  check('pending (red) row with a reminder → green tint wins', /^rgba\(34, 197, 94/.test(t[0].tint || ''), JSON.stringify(t[0]));
  await page.evaluate(() => document.querySelectorAll('#rows [role="presentation"]')[3].setAttribute('data-cim-pending', '1'));
  await page.waitForTimeout(100);
  t = await tags();
  check('pending row without a reminder stays red', /^rgba\(239, 68, 68/.test(t[3].tint || ''), JSON.stringify(t[3]));

  // Staff reply in chat A: row time changes → green gone at once.
  await page.evaluate((t1) => { window.__threads[0].timestamp = t1 + 9000; }, T1);
  await page.waitForTimeout(1300);
  t = await tags();
  check('row time changes (staff reply) → green gone within ~1 s', t[0].label === null && !/^rgba\(34, 197, 94/.test(t[0].tint || '') && t[1].label === '🛒 Final', JSON.stringify(t[0]));

  // Customer replies: the worker returns the new last_ts on the next poll → green again.
  await page.evaluate((t1) => { window.__cart.items[0].last_ts = t1 + 9000; }, T1);
  await page.waitForTimeout(800);
  t = await tags();
  check('worker sends the new time (customer replied) → green again', t[0].label === '🛒 Reminder 1', JSON.stringify(t[0]));

  // Slip disappears for C (staff verified) → its cart reminder shows.
  await page.evaluate(() => { window.__sl.items = []; });
  await page.waitForTimeout(800);
  t = await tags();
  check('slip gone → the chat\'s cart reminder shows', t[2].label === '🛒 Reminder 1' && t[2].flag === 'cart', JSON.stringify(t[2]));

  // Cart worker fails: last cart tags kept, slips still update.
  await page.evaluate((t4) => { window.__cart.fail = 'network'; window.__sl.items = [{ last_ts: t4, n: 2, amount: 1, currency: 'MYR', flagged: false }]; }, T4);
  await page.waitForTimeout(800);
  t = await tags();
  check('cart list fails → last cart tags kept, slip list still updates', t[1].label === '🛒 Final' && t[3].label === '🧾 2 slips', JSON.stringify([t[1], t[3]]));

  // Slip worker fails, cart works: cart changes still arrive.
  await page.evaluate((t2) => { window.__cart.fail = ''; window.__sl.fail = 'timeout'; window.__cart.items = window.__cart.items.filter((i) => String(i.last_ts) !== String(t2)); }, T2);
  await page.waitForTimeout(800);
  t = await tags();
  check('slip list fails → slip tags kept, cart drop still applied', t[1].label === null && t[3].label === '🧾 2 slips', JSON.stringify([t[1], t[3]]));

  // Token removed: everything goes.
  await page.evaluate(() => { window.__sl.fail = ''; chrome.storage.local.set({ analysisApiToken: '' }); });
  await page.waitForTimeout(400);
  t = await tags();
  const attr = await page.evaluate(() => document.documentElement.hasAttribute('data-cim-slips'));
  check('token off → all tags and tints go', t.every((x) => x.label === null && !/^rgba\(34, 197, 94/.test(x.tint || '')) && !attr, JSON.stringify(t));

  // Older worker without /cart-reminders (404 → error): slips work as before.
  {
    const op = await browser.newPage({ viewport: { width: 900, height: 400 } });
    op.on('pageerror', (e) => results.push('PAGEERROR ' + e.message));
    await op.addInitScript((s) => { window.__seed = s; window.__cimRcptCfg = { slipPollMs: 300 }; }, { analysisApiToken: 'tok' });
    await op.addInitScript(stub);
    await op.goto('file://' + path.join(EXT, 'unread-ui-fixture.html') + '?selected_item_id=999&rows=deep');
    await op.evaluate(([t1, t2]) => {
      window.setThreads([
        { threadFBID: '111', isRead: true, title: 'A', timestamp: t1 },
        { threadFBID: '222', isRead: true, title: 'B', timestamp: t2 },
      ]);
      window.__cart.fail = 'server_404';
      window.__sl.items = [{ last_ts: t1, n: 1, amount: 9, currency: 'MYR', flagged: false }];
    }, [T1, T2]);
    await op.addStyleTag({ path: path.join(EXT, 'styles.css') });
    await op.addScriptTag({ path: path.join(EXT, 'inbox-receipts-main.js') });
    await op.addScriptTag({ path: path.join(EXT, 'inbox-receipts.js') });
    await op.waitForTimeout(700);
    const ot = await op.evaluate(() => [...document.querySelectorAll('#rows > [role="presentation"]')].map((r) => r.getAttribute('data-cim-slip')));
    check('cart list never answers → slip tags unaffected (new row shape)', ot[0] === '🧾 Slip RM9.00' && ot.slice(1).every((x) => x === null), JSON.stringify(ot));
    await op.close();
  }

  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter((r) => !r.startsWith('PASS')).length;
  console.log(failed ? `${failed} FAILED` : `ALL ${results.length} PASS`);
  console.log('screenshot:', path.join(OUT, 'cart-tags.png'));
  process.exit(failed ? 1 : 0);
})();

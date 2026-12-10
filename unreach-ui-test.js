// "🛒 Can't reach" list — UI test, no network. Loads inbox-unreachable.js + styles.css into
// unread-ui-fixture.html with chrome.* stubbed: GET_CART_UNREACHABLE answers from window.__un
// (items as background.js returns them: worker /cart-unreachable + Baserow 749 name/uid).
// Proves logic only — check a real tab after any change.
// Run: node unreach-ui-test.js
const path = require('path');
const { chromium } = require('/Users/stanleemok/Documents/Personal/claude-code/temporary/ocbcsg/node_modules/playwright');

const EXT = __dirname;
const OUT = process.env.OUT_DIR || path.join(require('os').tmpdir(), 'unreach-ui-shots');
require('fs').mkdirSync(OUT, { recursive: true });
const TRIED = Date.parse('2026-12-09T15:31:00+08:00');

const stub = `
(() => {
  const store = Object.assign({}, window.__seed || {});
  const listeners = [];
  const local = {
    get(keys, cb) { const out = {}; (Array.isArray(keys) ? keys : [keys]).forEach((k) => { if (k in store) out[k] = store[k]; }); setTimeout(() => cb && cb(out), 0); },
    set(obj, cb) { const changes = {}; for (const k in obj) { changes[k] = { oldValue: store[k], newValue: obj[k] }; store[k] = obj[k]; } setTimeout(() => { listeners.forEach((l) => l(changes, 'local')); cb && cb(); }, 0); },
  };
  window.__un = { items: [], fail: '', calls: 0 };
  window.chrome = { storage: { local, onChanged: { addListener: (l) => listeners.push(l) } }, runtime: { lastError: undefined } };
  chrome.runtime.sendMessage = (msg, cb) => {
    if (msg.type !== 'GET_CART_UNREACHABLE') { cb && cb({ ok: false }); return; }
    window.__un.calls++;
    setTimeout(() => cb && cb(window.__un.fail ? { ok: false, error: window.__un.fail } : { ok: true, items: JSON.parse(JSON.stringify(window.__un.items)) }), 30);
  };
})();
`;

const results = [];
const check = (name, cond, extra) => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
const ITEMS = [
  { psid: '29263194900010670', kind: 'final', cart_date: '2026-11-30', tried_ts: TRIED, name: 'Angie Ng', uid: '100000981776893' },
  { psid: '29379305885067722', kind: 'r1', cart_date: '2026-12-07', tried_ts: TRIED - 60000, name: 'Annie <b>Lee</b>', uid: '' },
  { psid: '33333333333333333', kind: 'final', cart_date: '2026-12-02', tried_ts: TRIED - 120000, name: '', uid: '' },
];

async function load(browser, query) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  page.on('pageerror', (e) => results.push('PAGEERROR ' + e.message));
  await page.addInitScript((s) => { window.__seed = s; window.__cimUnreachCfg = { pollMs: 300 }; }, { analysisApiToken: 'tok' });
  await page.addInitScript(stub);
  await page.goto('file://' + path.join(EXT, 'unread-ui-fixture.html') + query);
  await page.evaluate(() => window.setThreads([{ threadFBID: '111', isRead: true, title: 'A', timestamp: 1 }]));
  await page.addStyleTag({ path: path.join(EXT, 'styles.css') });
  return page;
}
const state = (page) => page.evaluate(() => {
  const root = document.getElementById('cim-unreach');
  const btn = root && root.querySelector('.cim-unreach-btn');
  const panel = root && root.querySelector('.cim-unreach-panel');
  const vis = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getBoundingClientRect().height > 0;
  return {
    shown: vis(btn), text: btn ? btn.textContent : null, open: vis(panel),
    rows: panel ? [...panel.querySelectorAll('.cim-unreach-row')].map((r) => ({
      name: r.querySelector('.cim-unreach-name')?.textContent, href: r.querySelector('a.cim-unreach-name')?.getAttribute('href') || null,
      target: r.querySelector('a.cim-unreach-name')?.getAttribute('target') || null,
      meta: r.querySelector('.cim-unreach-meta')?.textContent, hint: r.querySelector('.cim-unreach-hint')?.textContent || null,
      copy: r.querySelector('.cim-unreach-copy')?.textContent || null, bold: !!r.querySelector('b'),
    })) : [],
    btnBox: btn ? btn.getBoundingClientRect().toJSON() : null,
    list: document.querySelector('[data-pagelet="GenericThreadListView"]').getBoundingClientRect().toJSON(),
  };
});

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await load(browser, '?selected_item_id=999&asset_id=111111&business_id=222222');
  await page.addScriptTag({ path: path.join(EXT, 'inbox-unreachable.js') });
  await page.waitForTimeout(500);
  let s = await state(page);
  check('empty list → no pill', !s.shown, JSON.stringify(s.text));

  await page.evaluate((it) => { window.__un.items = it; }, ITEMS);
  await page.waitForTimeout(500);
  s = await state(page);
  check('3 customers → pill "🛒 Can\'t reach (3)"', s.shown && s.text === "🛒 Can't reach (3)", s.text);
  check('pill sits at the bottom-left of the conversation list', s.btnBox && Math.abs(s.btnBox.left - (s.list.left + 12)) <= 1 && s.btnBox.bottom <= s.list.bottom - 11 && s.btnBox.bottom >= s.list.bottom - 40, JSON.stringify([s.btnBox && s.btnBox.left, s.btnBox && s.btnBox.bottom, s.list.left, s.list.bottom]));
  check('panel closed until clicked', !s.open);

  await page.click('.cim-unreach-btn');
  await page.waitForTimeout(100);
  s = await state(page);
  check('click → panel with 3 lines, newest first', s.open && s.rows.length === 3 && s.rows[0].name === 'Angie Ng', JSON.stringify(s.rows.map((r) => r.name)));
  const want = 'https://business.facebook.com/latest/inbox/all?asset_id=103550019254847&business_id=222222&selected_item_id=100000981776893&mailbox_id=103550019254847&thread_type=FB_MESSAGE';
  check('UID → name is a link that opens the chat (always the DD page — the list is its customers; business id from the URL)', s.rows[0].href === want, s.rows[0].href);
  check('link opens in the same tab (no target)', s.rows[0].target === null);
  check('line says Final · cart 30 Nov · tried 9 Dec 15:31', s.rows[0].meta === 'Final · cart 30 Nov · tried 9 Dec 15:31', s.rows[0].meta);
  check('no UID → name still clickable (no href, opens through the search), no hint', s.rows[1].href === null && s.rows[1].hint === null && s.rows[1].copy === null, JSON.stringify(s.rows[1]));
  check('Reminder 1 label', /^Reminder 1 · cart 7 Dec/.test(s.rows[1].meta || ''), s.rows[1].meta);
  check('a name with markup is shown as text', s.rows[1].name === 'Annie <b>Lee</b>' && !s.rows[1].bold, JSON.stringify(s.rows[1]));
  check('not in Baserow → PSID shown + Copy PSID', /33333333333333333/.test(s.rows[2].name || '') && s.rows[2].copy === 'Copy PSID', JSON.stringify(s.rows[2]));
  const pb = await page.evaluate(() => document.querySelector('.cim-unreach-panel').getBoundingClientRect().top);
  check('panel stays on screen (opens upward, capped to the room above the pill)', pb >= 0, String(pb));
  await page.screenshot({ path: path.join(OUT, 'unreach-open.png') });

  await page.click('.cim-unreach-row:nth-child(3) .cim-unreach-copy');
  await page.waitForTimeout(100);
  s = await state(page);
  check('Copy PSID → "Copied ✓"', s.rows[2].copy === 'Copied ✓', s.rows[2].copy);

  await page.evaluate(() => { const p = document.querySelector('.cim-unreach-panel'); window.__keep = p.querySelector('.cim-unreach-row'); });
  await page.waitForTimeout(500);
  check('same list on the next poll → panel not redrawn (scroll, Copied ✓ kept)', await page.evaluate(() => window.__keep.isConnected && document.querySelectorAll('.cim-unreach-copy')[0].textContent === 'Copied ✓'));

  await page.evaluate(() => { window.__un.fail = 'timeout'; });
  await page.waitForTimeout(500);
  s = await state(page);
  check('worker not answering → last list kept, panel stays open', s.shown && s.open && s.rows.length === 3);

  await page.evaluate((it) => { window.__un.fail = ''; window.__un.items = it.slice(0, 1); }, ITEMS);
  await page.waitForTimeout(500);
  s = await state(page);
  check('staff sent the list to 2 → next poll shows (1), panel updated', s.text === "🛒 Can't reach (1)" && s.open && s.rows.length === 1, JSON.stringify([s.text, s.rows.length]));

  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  check('Escape closes the panel', !(await state(page)).open);
  await page.click('.cim-unreach-btn');
  await page.mouse.click(600, 300);
  await page.waitForTimeout(100);
  check('click outside closes the panel', !(await state(page)).open);

  await page.evaluate(() => { window.__un.items = []; });
  await page.waitForTimeout(500);
  check('list empty → pill gone', !(await state(page)).shown);

  await page.evaluate((it) => { window.__un.items = it; }, ITEMS);
  await page.waitForTimeout(500);
  await page.evaluate(() => chrome.storage.local.set({ analysisApiToken: '' }));
  await page.waitForTimeout(200);
  check('token removed → pill gone', !(await state(page)).shown);
  await page.close();

  const p2 = await load(browser, '?selected_item_id=999');
  await p2.evaluate((it) => { window.__un.items = it; }, ITEMS);
  await p2.addScriptTag({ path: path.join(EXT, 'inbox-unreachable.js') });
  await p2.waitForTimeout(500);
  await p2.click('.cim-unreach-btn');
  s = await state(p2);
  check('URL without ids → the DD page / business ids', s.rows[0].href === 'https://business.facebook.com/latest/inbox/all?asset_id=103550019254847&business_id=487628509312324&selected_item_id=100000981776893&mailbox_id=103550019254847&thread_type=FB_MESSAGE', s.rows[0].href);
  await p2.evaluate(() => Object.defineProperty(document, 'hidden', { value: true, configurable: true }));
  const c1 = await p2.evaluate(() => window.__un.calls);
  await p2.waitForTimeout(700);
  check('tab hidden → no polling', (await p2.evaluate(() => window.__un.calls)) === c1);
  await p2.close();

  // ── click a name → Business Suite's own PSID search opens the chat, no reload ──
  // Fake of the real flow (host's test 2026-12-10): Search box (input[role=combobox],
  // placeholder "Search") → a "Search in Messenger and Instagram conversations" row →
  // one result row ([role=presentation]) → click = the chat switches, URL gets the UID, no reload.
  const p3 = await load(browser, '?selected_item_id=999&asset_id=103550019254847&business_id=487628509312324');
  await p3.evaluate(() => {
    window.__marker = 'same page';
    window.__meta = { mode: 'ok', typed: [], dir: {
      '29263194900010670': { name: 'Angie Ng', uid: '100000981776893' },
      '29379305885067722': { name: 'Annie <b>Lee</b>', uid: '100000150444197' },
    } };
    const list = document.querySelector('[data-pagelet="GenericThreadListView"]');
    const box = document.createElement('div');
    box.innerHTML = '<input role="combobox" placeholder="Search" type="text"><div id="drop"></div><div id="res"></div>';
    list.prepend(box);
    const input = box.querySelector('input'), drop = box.querySelector('#drop'), res = box.querySelector('#res');
    input.addEventListener('input', () => {
      window.__meta.typed.push(input.value);
      drop.innerHTML = input.value ? '<div><div role="button" tabindex="0" class="convsearch"><div>Search in Messenger and Instagram conversations<span class="ellipsis"></span></div></div><div></div></div>' : '';
      res.innerHTML = '';
    });
    drop.addEventListener('click', (e) => {
      if (!e.target.closest('.convsearch') || window.__meta.mode === 'nodrop') return;
      const who = window.__meta.dir[input.value];
      drop.innerHTML = '';
      setTimeout(() => {
        res.innerHTML = '';
        if (!who) return;
        const row = document.createElement('div');
        row.setAttribute('role', 'presentation');
        row.innerHTML = '<div><div><span></span></div><div>caren.kuan.2025</div></div>';
        row.querySelector('span').textContent = who.name;
        row.addEventListener('click', () => {
          if (window.__meta.mode === 'ignore') return;
          const uid = window.__meta.mode === 'wrong' ? '100000000000777' : who.uid;
          history.pushState({}, '', location.pathname + '?asset_id=103550019254847&selected_item_id=' + uid + '&mailbox_id=103550019254847&thread_type=FB_MESSAGE');
          const head = document.getElementById('head');
          head.innerHTML = '<div><div style="-webkit-line-clamp:1"></div><div>Assign this conversation</div></div>';
          head.querySelector('[style]').textContent = who.name;
        });
        res.append(row);
      }, 150);
    });
  });
  await p3.evaluate((it) => { window.__un.items = it; }, ITEMS);
  await p3.addScriptTag({ path: path.join(EXT, 'inbox-unreachable.js') });
  await p3.waitForTimeout(500);
  await p3.click('.cim-unreach-btn');
  const st = (i) => p3.evaluate((i) => document.querySelectorAll('.cim-unreach-row')[i].querySelector('.cim-unreach-status')?.textContent || '', i);
  const sel = () => p3.evaluate(() => new URLSearchParams(location.search).get('selected_item_id'));
  // A different "Angie Ng" already in the conversation list: must not be the one clicked.
  await p3.evaluate(() => {
    const other = document.createElement('div');
    other.setAttribute('role', 'presentation');
    other.innerHTML = '<div><span>Angie Ng</span></div>';
    other.addEventListener('click', () => history.pushState({}, '', location.pathname + '?selected_item_id=100000000000555'));
    document.getElementById('rows').append(other);
  });
  await p3.click('.cim-unreach-row:nth-child(1) .cim-unreach-name');
  await p3.waitForTimeout(1500);
  check('click a name → the PSID is typed into Business Suite\'s Search', (await p3.evaluate(() => window.__meta.typed)).includes('29263194900010670'));
  check('→ the chat opens: URL has the customer\'s UID', (await sel()) === '100000981776893', await sel());
  check('→ no reload (same page)', (await p3.evaluate(() => window.__marker)) === 'same page');
  check('→ the 🛒 panel stays open, line says Opened ✓', (await state(p3)).open && (await st(0)) === 'Opened ✓', await st(0));

  await p3.evaluate((it) => { it[1].uid = '100000150444197'; window.__un.items = it; window.__meta.mode = 'wrong'; }, ITEMS);
  await p3.waitForTimeout(500);
  await p3.click('.cim-unreach-row:nth-child(2) .cim-unreach-name');
  await p3.waitForTimeout(1500);
  check('Business Suite opens someone else (UID differs) → "Couldn\'t open", never Opened', /Couldn.t open/.test(await st(1)), await st(1));
  check('→ the failed line offers the normal link (reloads)', await p3.evaluate(() => !!document.querySelectorAll('.cim-unreach-row')[1].querySelector('a.cim-unreach-reload[href*="selected_item_id=100000150444197"]')));

  await p3.evaluate(() => { window.__meta.mode = 'ok'; window.__meta.dir['29379305885067722'].uid = '100000150444197'; });
  await p3.evaluate((it) => { it[1].uid = ''; window.__un.items = it; }, ITEMS);
  await p3.waitForTimeout(500);
  await p3.click('.cim-unreach-row:nth-child(2) .cim-unreach-name');
  await p3.waitForTimeout(1500);
  check('name without UID → opened, confirmed by the chat header + URL change', (await st(1)) === 'Opened ✓', await st(1));
  await p3.evaluate((it) => { window.__un.items = it; }, ITEMS);
  await p3.waitForTimeout(500);

  await p3.evaluate(() => { window.__meta.mode = 'nodrop'; window.__cimUnreachOpenMs = 1200; });
  await p3.click('.cim-unreach-row:nth-child(1) .cim-unreach-name');
  await p3.waitForTimeout(2200);
  check('search never shows the result → "Couldn\'t open" after the time limit', /Couldn.t open/.test(await st(0)), await st(0));
  check('the page never reloads by itself', (await p3.evaluate(() => window.__marker)) === 'same page');

  await p3.evaluate(() => { window.__meta.mode = 'ok'; document.querySelector('input[role="combobox"]').remove(); });
  await p3.click('.cim-unreach-row:nth-child(1) .cim-unreach-name');
  await p3.waitForTimeout(400);
  check('no Search box on the page → "Couldn\'t open" at once', /Couldn.t open/.test(await st(0)), await st(0));
  await p3.screenshot({ path: path.join(OUT, 'unreach-opened.png') });
  await p3.close();

  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter((r) => !r.startsWith('PASS')).length;
  console.log(failed ? `${failed} FAILED` : `ALL ${results.length} PASS`);
  console.log('screenshot:', path.join(OUT, 'unreach-open.png'));
  process.exit(failed ? 1 : 0);
})();

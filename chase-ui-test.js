// Chase pop-up — UI test, no network. Loads inbox-chase.js + styles.css into
// unread-ui-fixture.html. Inputs are what the other scripts write:
//   html[data-cim-chase]   {uid, kind, lang} — the open chat's row has the green 🛒 tag (inbox-receipts-main.js)
//   html[data-cim-unreach] {"<uid>": [kind, lang]} — the 🛒 Can't reach list (inbox-unreachable.js)
//   window.__cimInsertText(text) — content.js's insert into the Messenger composer (stubbed here)
// Run: node chase-ui-test.js
const path = require('path');
const { chromium } = require('/Users/stanleemok/Documents/Personal/claude-code/temporary/ocbcsg/node_modules/playwright');

const EXT = __dirname;
const R1_ZH = '您好，如果汇款了记得发送单据给我们～ 我们已经帮您保留起来了 谢谢您 🙏🙏';
const FINAL_ZH = '您好，您在我们直播下单的产品我们已经帮您保留了哦～ 这里想请问您的汇款时间，感恩您的回复 ❤️🙏';
const FINAL_EN = "Hi dear, we've kept the products you ordered in our live for you~ May we know when you'll make the payment? Thank you for your reply ❤️🙏";

const results = [];
const check = (name, cond, extra) => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  page.on('pageerror', (e) => results.push('PAGEERROR ' + e.message));
  await page.addInitScript(() => {
    window.__inserted = []; window.__insertOk = true; window.__cimInsertText = (t) => { window.__inserted.push(t); return window.__insertOk; };
    // background.js GET_MESSAGE_LIBRARY → {ok, map: {key: [texts]}} (Baserow table 795). Empty map = built-in texts.
    window.__lib = { map: {}, fail: false, calls: 0 };
    window.chrome = { runtime: { lastError: undefined, sendMessage: (msg, cb) => {
      if (msg.type !== 'GET_MESSAGE_LIBRARY') { cb && cb({ ok: false }); return; }
      window.__lib.calls++;
      setTimeout(() => cb(window.__lib.fail ? { ok: false } : { ok: true, map: JSON.parse(JSON.stringify(window.__lib.map)) }), 30);
    } } };
  });
  await page.goto('file://' + path.join(EXT, 'unread-ui-fixture.html') + '?selected_item_id=111');
  await page.addStyleTag({ path: path.join(EXT, 'styles.css') });
  await page.addScriptTag({ path: path.join(EXT, 'inbox-chase.js') });
  const modal = () => page.evaluate(() => {
    const m = document.getElementById('cim-chase');
    return m && getComputedStyle(m).display !== 'none' ? { title: m.querySelector('.cim-chase-title')?.textContent, text: m.querySelector('.cim-chase-text')?.textContent, uid: m.dataset.uid } : null;
  });
  const go = (uid) => page.evaluate((u) => history.pushState({}, '', location.pathname + '?selected_item_id=' + u), uid);
  const set = (name, v) => page.evaluate(([n, v]) => { if (v == null) document.documentElement.removeAttribute(n); else document.documentElement.setAttribute(n, JSON.stringify(v)); }, [name, v]);

  await page.waitForTimeout(700);
  check('no chase → no pop-up', !(await modal()));

  await set('data-cim-chase', { uid: '111', kind: 'r1', lang: 'zh' });
  await page.waitForTimeout(700);
  let m = await modal();
  check('green Reminder 1 chat open → pop-up with the day-2 Chinese text', m && m.text === R1_ZH && /Day 2/.test(m.title), JSON.stringify(m));

  await page.click('#cim-chase .cim-chase-ok');
  await page.waitForTimeout(200);
  check('OK → that text goes into the message box, pop-up closes', JSON.stringify(await page.evaluate(() => window.__inserted)) === JSON.stringify([R1_ZH]) && !(await modal()));
  await page.waitForTimeout(700);
  check('same chat, same reminder → no pop-up again', !(await modal()));

  await go('222');
  await set('data-cim-chase', { uid: '222', kind: 'final', lang: 'en' });
  await page.waitForTimeout(700);
  m = await modal();
  check('Final + lang en → the day-7 English text', m && m.text === FINAL_EN && /Day 7/.test(m.title), JSON.stringify(m));
  await page.click('#cim-chase .cim-chase-no');
  await page.waitForTimeout(700);
  check('Not now → closes, nothing inserted, not shown again', !(await modal()) && (await page.evaluate(() => window.__inserted.length)) === 1);

  await go('333');
  await set('data-cim-chase', { uid: '333', kind: 'final', lang: null });
  await page.waitForTimeout(700);
  m = await modal();
  check('no language → Chinese', m && m.text === FINAL_ZH, JSON.stringify(m));
  await go('444');
  await page.waitForTimeout(700);
  check('switching to another chat closes the pop-up at once (never for the wrong customer)', !(await modal()));
  check('data-cim-chase of another chat (uid 333) is not used for 444', !(await modal()));

  await set('data-cim-unreach', { '444': ['final', 'zh'], '555': ['r1', 'en'] });
  await page.waitForTimeout(700);
  m = await modal();
  check('Can\'t reach customer opened → pop-up (day-7 Chinese)', m && m.text === FINAL_ZH && m.uid === '444', JSON.stringify(m));
  await page.evaluate(() => { window.__insertOk = false; });
  await page.click('#cim-chase .cim-chase-ok');
  await page.waitForTimeout(200);
  m = await modal();
  check('message box not found → pop-up stays and says so', m && /message box/i.test(await page.evaluate(() => document.querySelector('#cim-chase .cim-chase-err')?.textContent || '')));
  await page.click('#cim-chase .cim-chase-no');

  await go('666');
  await set('data-cim-chase', { uid: '666', kind: 'r1', lang: 'zh' });
  await page.waitForTimeout(700);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('Escape closes like Not now', !(await modal()));

  await go('777');
  await set('data-cim-chase', { uid: '777', kind: 'r1', lang: 'zh' });
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.__insertOk = true; window.__inserted = []; });
  await page.evaluate(() => { const t = document.querySelector('#cim-chase'); window.__uidAtShow = t.dataset.uid; history.pushState({}, '', location.pathname + '?selected_item_id=888'); t.querySelector('.cim-chase-ok').click(); });
  await page.waitForTimeout(200);
  check('OK after the chat changed (before the pop-up closed) → nothing inserted', (await page.evaluate(() => window.__inserted.length)) === 0);

  // ── wording from the Message library (Baserow 795) ──
  const V = ['您好 A 版本', '您好 B 版本', '您好 C 版本'];
  await page.evaluate((v) => { window.__lib.map = { cart_day2_zh: v, cart_day7_en: ['Final EN from Baserow'] }; }, V);
  const seen = new Set();
  for (const u of ['901', '902', '903', '904', '905', '906']) {
    await go(u);
    await set('data-cim-chase', { uid: u, kind: 'r1', lang: 'zh' });
    await page.waitForTimeout(600);
    m = await modal();
    if (m) seen.add(m.text);
    await page.keyboard.press('Escape');
  }
  check('day-2 Chinese text comes from the library, one of its rows', seen.size >= 1 && [...seen].every((x) => V.includes(x)), JSON.stringify([...seen]));
  check('random: 6 customers did not all get the same row', seen.size >= 2, JSON.stringify([...seen]));

  await go('910');
  await set('data-cim-chase', { uid: '910', kind: 'r1', lang: 'zh' });
  await page.waitForTimeout(600);
  const first = (await modal()).text;
  await page.click('#cim-chase .cim-chase-another');
  await page.waitForTimeout(100);
  const second = (await modal()).text;
  check('🔀 Another one → a different row of the same key', V.includes(second) && second !== first, JSON.stringify([first, second]));
  await page.evaluate(() => { window.__inserted = []; });
  await page.click('#cim-chase .cim-chase-ok');
  check('OK inserts the text shown', JSON.stringify(await page.evaluate(() => window.__inserted)) === JSON.stringify([second]));

  await go('911');
  await set('data-cim-chase', { uid: '911', kind: 'final', lang: 'en' });
  await page.waitForTimeout(600);
  m = await modal();
  check('key with one row → that text, no 🔀 button', m && m.text === 'Final EN from Baserow' && !(await page.evaluate(() => { const b = document.querySelector('#cim-chase .cim-chase-another'); return b && getComputedStyle(b).display !== 'none'; })), JSON.stringify(m));
  await page.keyboard.press('Escape');

  await go('912');
  await set('data-cim-chase', { uid: '912', kind: 'final', lang: 'zh' });
  await page.waitForTimeout(600);
  m = await modal();
  check('key missing from the library → built-in text', m && m.text === FINAL_ZH, JSON.stringify(m));
  await page.keyboard.press('Escape');

  await page.evaluate(() => { window.__lib.fail = true; });
  await go('913');
  await set('data-cim-chase', { uid: '913', kind: 'r1', lang: 'zh' });
  await page.waitForTimeout(600);
  m = await modal();
  check('library not answering → built-in text, pop-up still shows', m && m.text === R1_ZH, JSON.stringify(m));
  await page.keyboard.press('Escape');

  await browser.close();
  console.log(results.join('\n'));
  const failed = results.filter((r) => !r.startsWith('PASS')).length;
  console.log(failed ? `${failed} FAILED` : `ALL ${results.length} PASS`);
  process.exit(failed ? 1 : 0);
})();

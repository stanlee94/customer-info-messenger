// Chase pop-up — Business Suite inbox, extension (isolated world).
// Host's request 2026-12-10: when staff open a customer who needs chasing for an
// unpaid cart, a pop-up offers the ready message; OK puts it in the Messenger
// box (content.js insertTextIntoMessenger via window.__cimInsertText) and
// staff press Enter themselves. Nothing is ever sent from here.
// "Needs chasing" = the open chat (URL selected_item_id) is either
//   html[data-cim-chase]  {uid, kind, lang} — its row has the green 🛒 tag
//                         (inbox-receipts-main.js), or
//   html[data-cim-unreach] {"<uid>": [kind, lang]} — on the 🛒 Can't reach list
//                         (inbox-unreachable.js).
// kind r1 = the day-2 text, final = the day-7 text; lang 'en' = English, anything
// else (none too) = Chinese. Shown once per chat + kind per page load (OK or Not
// now). Another chat opened → the pop-up closes at once; OK re-checks the chat.
// Wording: Baserow table 795 "Message library" (background GET_MESSAGE_LIBRARY)
// keys cart_day2_<zh|en> (r1) / cart_day7_<zh|en> (final); several Active rows
// = one at random, 🔀 shows another. Key missing / Baserow down = TEXT below.
(() => {
  if (window.__cimChase) return;
  window.__cimChase = true;

  // Fallback only — the host's own words (2026-12-10); the live wording is in Baserow 795.
  const TEXT = {
    r1: {
      zh: '您好，如果汇款了记得发送单据给我们～ 我们已经帮您保留起来了 谢谢您 🙏🙏',
      en: "Hi dear, if you've made the payment, please remember to send us the slip~ We've kept your items for you. Thank you 🙏🙏",
    },
    final: {
      zh: '您好，您在我们直播下单的产品我们已经帮您保留了哦～ 这里想请问您的汇款时间，感恩您的回复 ❤️🙏',
      en: "Hi dear, we've kept the products you ordered in our live for you~ May we know when you'll make the payment? Thank you for your reply ❤️🙏",
    },
  };
  const LIB_KEY = { r1: 'cart_day2', final: 'cart_day7' };
  const TITLE = { r1: '🛒 Unpaid cart — Day 2 reminder', final: '🛒 Unpaid cart — Day 7 final' };

  const done = new Set();   // "<uid>|<kind>" already offered this page load
  let box = null;

  const uidNow = () => { try { return new URLSearchParams(location.search).get('selected_item_id') || ''; } catch (e) { return ''; } };
  const readJson = (name) => { try { return JSON.parse(document.documentElement.getAttribute(name) || 'null'); } catch (e) { return null; } };

  function chaseFor(uid) {
    if (!uid) return null;
    const a = readJson('data-cim-chase');
    if (a && String(a.uid) === uid) return { kind: a.kind, lang: a.lang };
    const b = readJson('data-cim-unreach');
    if (b && Array.isArray(b[uid])) return { kind: b[uid][0], lang: b[uid][1] };
    return null;
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function close() { if (box) { box.remove(); box = null; } }

  // { key: [texts] } from background (Baserow 795); {} when it can't answer in time.
  function getLibrary() {
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve({}), 4000);
      const finish = (v) => { clearTimeout(t); resolve(v && typeof v === 'object' ? v : {}); };
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return finish({});
        chrome.runtime.sendMessage({ type: 'GET_MESSAGE_LIBRARY' }, (res) => {
          if (chrome.runtime.lastError) return finish({});
          finish(res && res.ok ? res.map : {});
        });
      } catch (e) { finish({}); }
    });
  }
  const pick = (list, not) => {
    const pool = list.length > 1 ? list.filter((x) => x !== not) : list;
    return pool[Math.floor(Math.random() * pool.length)];
  };

  function show(uid, kind, lang, lib) {
    close();
    const k = kind === 'final' ? 'final' : 'r1';
    const lg = lang === 'en' ? 'en' : 'zh';
    const fromLib = lib && Array.isArray(lib[LIB_KEY[k] + '_' + lg]) ? lib[LIB_KEY[k] + '_' + lg].filter((x) => typeof x === 'string' && x.trim()) : [];
    const options = fromLib.length ? fromLib : [TEXT[k][lg]];
    let text = pick(options);
    box = el('div');
    box.id = 'cim-chase';
    box.dataset.uid = uid;
    const card = el('div', 'cim-chase-card');
    card.append(el('div', 'cim-chase-title', TITLE[k]));
    const textEl = el('div', 'cim-chase-text', text);
    card.append(textEl);
    const err = el('div', 'cim-chase-err');
    const row = el('div', 'cim-chase-btns');
    const no = el('button', 'cim-chase-no', 'Not now');
    no.type = 'button';
    no.addEventListener('click', close);
    const ok = el('button', 'cim-chase-ok', 'OK — put in message box');
    ok.type = 'button';
    ok.addEventListener('click', () => {
      if (uidNow() !== uid) { close(); return; }   // another chat is open now
      const put = typeof window.__cimInsertText === 'function' && window.__cimInsertText(text);
      if (put) close();
      else err.textContent = "Couldn't find the message box — click into it and try OK again.";
    });
    if (options.length > 1) {
      const again = el('button', 'cim-chase-another', '🔀 Another one');
      again.type = 'button';
      again.addEventListener('click', () => { text = pick(options, text); textEl.textContent = text; err.textContent = ''; });
      row.append(again);
    }
    row.append(no, ok);
    card.append(err, row);
    box.append(card);
    (document.body || document.documentElement).append(box);
    ok.focus();
  }

  function check() {
    const uid = uidNow();
    if (box && box.dataset.uid !== uid) close();
    if (box) return;
    const c = chaseFor(uid);
    if (!c) return;
    const key = uid + '|' + c.kind;
    if (done.has(key)) return;
    done.add(key);
    getLibrary().then((lib) => {
      if (uidNow() !== uid || box) return;   // chat changed while the wording loaded
      show(uid, c.kind, c.lang, lib);
    });
  }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) close(); });
  new MutationObserver(check).observe(document.documentElement, { attributes: true, attributeFilter: ['data-cim-chase', 'data-cim-unreach'] });
  // A URL-only chat switch has no DOM change to observe.
  setInterval(check, 500);
  check();
})();

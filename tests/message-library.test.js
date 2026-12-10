// node tests/message-library.test.js — the Message library (Baserow table 795) reader.
const assert = require('assert');
const { parseLibrary, createLibrary } = require('../message-library.js');

(async () => {
  // 1. parse: Active only, trimmed, empty skipped, keys lower-case, several rows per key kept in order
  const map = parseLibrary([
    { Key: 'cart_day2_zh', Message: ' 您好 A ', Active: true },
    { Key: ' CART_DAY2_ZH ', Message: '您好 B', Active: true },
    { Key: 'cart_day2_zh', Message: 'paused', Active: false },
    { Key: 'cart_day7_en', Message: '   ', Active: true },
    { Key: '', Message: 'no key', Active: true },
    { Key: 'cart_day7_zh', Message: 'line 1\nline 2', Active: true },
    null,
  ]);
  assert.deepStrictEqual(map, { cart_day2_zh: ['您好 A', '您好 B'], cart_day7_zh: ['line 1\nline 2'] });

  // 2. cache: fresh → no fetch; stale → fetched again; fetch fails → last good map; nothing ever → {}
  let t = 1_000_000, calls = 0, fail = false, rows = [{ Key: 'k', Message: 'v1', Active: true }];
  const store = {};
  const lib = createLibrary({
    fetchRows: async () => { calls++; if (fail) throw new Error('down'); return rows; },
    load: async () => store.msgLib, save: async (v) => { store.msgLib = v; }, now: () => t, ttlMs: 600000,
  });
  assert.deepStrictEqual(await lib.get(), { k: ['v1'] });
  assert.strictEqual(calls, 1);
  t += 599000;
  rows = [{ Key: 'k', Message: 'v2', Active: true }];
  assert.deepStrictEqual(await lib.get(), { k: ['v1'] });
  assert.strictEqual(calls, 1);
  t += 2000;
  assert.deepStrictEqual(await lib.get(), { k: ['v2'] });
  assert.strictEqual(calls, 2);
  t += 700000;
  fail = true;
  assert.deepStrictEqual(await lib.get(), { k: ['v2'] });   // Baserow down → last good wording
  const empty = createLibrary({ fetchRows: async () => { throw new Error('down'); }, load: async () => undefined, save: async () => {}, now: () => t });
  assert.deepStrictEqual(await empty.get(), {});

  // 3. a stored map survives a service-worker restart (new instance, same store) and is used while fresh
  const again = createLibrary({ fetchRows: async () => { throw new Error('must not fetch'); }, load: async () => ({ map: { k: ['stored'] }, at: t }), save: async () => {}, now: () => t + 1000, ttlMs: 600000 });
  assert.deepStrictEqual(await again.get(), { k: ['stored'] });

  console.log('message-library: all 3 PASS');
})().catch((e) => { console.error(e); process.exit(1); });

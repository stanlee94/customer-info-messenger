// node tests/unreach-names.test.js — the "Can't reach" list's name/UID lookup (Baserow 749 by PSID).
const assert = require('assert');
const { createUnreachNames } = require('../unreach-names.js');

const P1 = '29263194900010670', P2 = '29379305885067722', P3 = '11111111111111111';
const item = (psid, kind = 'final') => ({ psid, kind, cart_date: '2026-11-30', tried_ts: 1796700000000 });

(async () => {
  let t = 1_000_000;
  const asked = [];
  let rows = [
    { PSID: P1, Name: '  Angie Ng ', UID: '100000981776893' },
    { PSID: P2, Name: 'Annie Lee', UID: '' },                // linked by nobody yet
  ];
  let fail = false;
  const names = createUnreachNames({ lookup: async (psids) => { asked.push(psids); if (fail) throw new Error('down'); return rows; }, now: () => t, ttlMs: 600000, chunk: 2 });

  // 1. Name + UID merged; no UID → ''; not in 749 → name '' uid ''; bad items dropped
  let out = await names.enrich([item(P1), item(P2, 'r1'), item(P3), { psid: 'abc' }, null]);
  assert.deepStrictEqual(out, [
    { psid: P1, kind: 'final', cart_date: '2026-11-30', tried_ts: 1796700000000, name: 'Angie Ng', uid: '100000981776893' },
    { psid: P2, kind: 'r1', cart_date: '2026-11-30', tried_ts: 1796700000000, name: 'Annie Lee', uid: '' },
    { psid: P3, kind: 'final', cart_date: '2026-11-30', tried_ts: 1796700000000, name: '', uid: '' },
  ]);
  // 2. chunked by `chunk`, each PSID asked once
  assert.deepStrictEqual(asked, [[P1, P2], [P3]]);

  // 3. within 10 min: no new lookup, even for the one not in 749
  t += 599000;
  await names.enrich([item(P1), item(P3)]);
  assert.strictEqual(asked.length, 2);

  // 4. after 10 min: asked again, and a UID linked since shows up
  t += 2000;
  rows = [{ PSID: P2, Name: 'Annie Lee', UID: '100000150444197' }];
  out = await names.enrich([item(P2)]);
  assert.strictEqual(asked.length, 3);
  assert.strictEqual(out[0].uid, '100000150444197');

  // 5. a UID that is not digits is never used (it goes into a URL)
  t += 700000;
  rows = [{ PSID: P2, Name: 'X', UID: '123&x=1' }];
  assert.strictEqual((await names.enrich([item(P2)]))[0].uid, '');

  // 6. Baserow down → items still returned; a never-seen PSID has no name, an expired one keeps
  //    its last answer (a UID never changes); nothing new cached, so the next poll asks again
  t += 700000;
  fail = true;
  const P4 = '44444444444444444';
  out = await names.enrich([item(P1), item(P4)]);
  assert.deepStrictEqual(out.map((o) => [o.name, o.uid]), [['Angie Ng', '100000981776893'], ['', '']]);
  const before = asked.length;
  fail = false;
  rows = [{ PSID: P4, Name: 'New One', UID: '100000000000004' }];
  out = await names.enrich([item(P4)]);
  assert.strictEqual(asked.length, before + 1);
  assert.strictEqual(out[0].uid, '100000000000004');

  // 7. no lookup configured (Baserow not set up) → names empty, no throw
  const bare = createUnreachNames({ lookup: null, now: () => t });
  assert.strictEqual((await bare.enrich([item(P1)]))[0].name, '');

  console.log('unreach-names: all 7 PASS');
})().catch((e) => { console.error(e); process.exit(1); });

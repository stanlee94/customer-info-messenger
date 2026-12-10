// Name + UID for the "🛒 Can't reach" list (background.js, via importScripts;
// also require()-able for tests/unreach-names.test.js).
//
// The worker's GET /cart-unreachable gives PSIDs; the chat opens only by the
// customer's Facebook UID (Business Suite selected_item_id), which Baserow
// table 749 holds once staff linked the customer. One lookup per `chunk`
// PSIDs (an OR filter), each answer — "not in 749" too — kept `ttlMs` so the
// 30 s poll does not ask Baserow every time. A failed lookup caches nothing:
// the items go out without names and the next poll asks again.
(function (root) {
  const DIGITS = /^\d{5,25}$/;

  function createUnreachNames({ lookup, now = Date.now, ttlMs = 10 * 60e3, chunk = 60 } = {}) {
    const cache = new Map();   // psid → { name, uid, at }

    async function enrich(list) {
      const items = (Array.isArray(list) ? list : []).filter((it) => it && DIGITS.test(String(it.psid)));
      const t = now();
      const misses = [...new Set(items.map((it) => String(it.psid)))].filter((p) => {
        const c = cache.get(p);
        return !c || t - c.at >= ttlMs;
      });
      if (lookup) {
        for (let i = 0; i < misses.length; i += chunk) {
          const part = misses.slice(i, i + chunk);
          let rows;
          try { rows = await lookup(part); } catch (e) { break; }
          const found = new Map((rows || []).filter((r) => r && r.PSID != null).map((r) => [String(r.PSID), r]));
          for (const p of part) {
            const r = found.get(p);
            const uid = r ? String(r.UID == null ? '' : r.UID).trim() : '';
            cache.set(p, { name: r ? String(r.Name == null ? '' : r.Name).trim() : '', uid: DIGITS.test(uid) ? uid : '', at: t });
          }
        }
      }
      return items.map((it) => {
        const c = cache.get(String(it.psid)) || {};
        return { psid: String(it.psid), kind: it.kind, cart_date: it.cart_date, tried_ts: it.tried_ts, name: c.name || '', uid: c.uid || '' };
      });
    }

    return { enrich };
  }

  // Page size 200 (Baserow's maximum), not the PSID count: a PSID with two 749 rows
  // must not push another PSID's row off the page (it would read as "not in 749").
  function unreachLookupUrl(config, psids) {
    const params = new URLSearchParams({ user_field_names: 'true', filter_type: 'OR', size: '200', include: 'PSID,Name,UID' });
    psids.forEach((p) => params.append('filter__PSID__equal', p));
    return `${config.baserowBaseUrl}/api/database/rows/table/${config.baserowUsersTableId}/?${params}`;
  }

  const api = { createUnreachNames, unreachLookupUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis);

// Message library — the chase wording staff see, from Baserow table 795
// ("Message library": Key, Message, Active). background.js (importScripts)
// answers GET_MESSAGE_LIBRARY with { key: [texts] }; also require()-able for
// tests/message-library.test.js.
//
// Host's request 2026-12-10: change the wording in Baserow, no extension
// reload. Several Active rows with the same Key = the pop-up picks one at
// random. Read at most every `ttlMs` (10 min); the last good map is kept in
// chrome.storage.local, so a Baserow outage or a service-worker restart still
// has wording. Nothing at all → {} and inbox-chase.js uses its built-in texts.
(function (root) {
  const DEFAULT_TABLE_ID = '795';

  function parseLibrary(rows) {
    const map = {};
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || r.Active !== true) continue;
      const key = String(r.Key || '').trim().toLowerCase();
      const text = String(r.Message || '').trim();
      if (!key || !text) continue;
      (map[key] = map[key] || []).push(text);
    }
    return map;
  }

  function libraryUrl(baseUrl, tableId) {
    return `${String(baseUrl).replace(/\/+$/, '')}/api/database/rows/table/${encodeURIComponent(tableId || DEFAULT_TABLE_ID)}/?user_field_names=true&size=200&include=Key,Message,Active`;
  }

  function createLibrary({ fetchRows, load, save, now = Date.now, ttlMs = 10 * 60e3 } = {}) {
    let mem = null;   // { map, at }
    let inflight = null;

    async function get() {
      if (!mem && load) { try { mem = (await load()) || null; } catch (e) { mem = null; } }
      if (mem && mem.map && now() - mem.at < ttlMs) return mem.map;
      if (!inflight) {
        inflight = (async () => {
          try {
            const fresh = { map: parseLibrary(await fetchRows()), at: now() };
            mem = fresh;
            if (save) { try { await save(fresh); } catch (e) { /* memory copy still serves */ } }
          } catch (e) { /* keep the last good map */ }
        })().finally(() => { inflight = null; });
      }
      await inflight;
      return (mem && mem.map) || {};
    }
    return { get };
  }

  const api = { parseLibrary, libraryUrl, createLibrary, DEFAULT_TABLE_ID };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MessageLibrary = api;
})(typeof self !== 'undefined' ? self : this);

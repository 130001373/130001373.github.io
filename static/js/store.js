/* 本地存储：用户上传的海报（IndexedDB）+ 偏好（localStorage）。任何失败都静默降级。 */
(function () {
  const W = window.X7BB = window.X7BB || {};
  const DB = 'x7bb-station', STORE = 'posters';
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    });
    return dbp;
  }
  function tx(mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction(STORE, mode), s = t.objectStore(STORE);
      const out = fn(s);
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    }));
  }
  W.store = {
    all: () => tx('readonly', s => s.getAll()).catch(() => []),
    add: rec => tx('readwrite', s => s.put(rec)).catch(() => null),
    remove: id => tx('readwrite', s => s.delete(id)).catch(() => null),
    pref(key, val) {
      try {
        if (val === undefined) return JSON.parse(localStorage.getItem('x7bb:' + key));
        localStorage.setItem('x7bb:' + key, JSON.stringify(val));
      } catch (e) { return null; }
    }
  };
})();

/* ================================================================
 * 小七之家 · Meting 动态歌单
 * 歌单/封面/歌词/音频均来自 Meting 接口。
 * ================================================================ */
(function () {
  const PLAYLIST_ID = '4937694181';
  const CACHE_KEY = 'w.meta.playlist.' + PLAYLIST_ID;
  const SRC_KEY = 'w.meta.playlist.src.' + PLAYLIST_ID;
  const CACHE_TTL = 30 * 60 * 1000; // 30 分钟
  const TIMEOUT = 9000;

  // 接口模板：{id} 占位；injahow/bzqi 用 name/artist，liveling 用 title/author
  const ENDPOINTS = [
    { name: 'injahow',      build: id => 'https://api.injahow.cn/meting/?type=playlist&id=' + id },
    { name: 'bzqi',         build: id => 'https://api.bzqi.cn/?server=netease&type=playlist&id=' + id },
    { name: 'liveling',     build: id => 'https://meting.liveling.top/api?server=netease&type=playlist&id=' + id },
    { name: 'moeyao',       build: id => 'https://api.moeyao.cn/meting/?type=playlist&id=' + id },
    { name: 'jinghuashang', build: id => 'https://meting.jinghuashang.cn/api?server=netease&type=playlist&id=' + id }
  ];

  // 归一化不同接口的字段差异
  function normalize(raw) {
    return raw.map(s => ({
      name: s.name || s.title || '未知歌曲',
      artist: s.artist || s.author || '未知歌手',
      album: s.album || '',
      durationMs: 0, // Meting 不返回时长，加载元数据后由 <audio> 填充
      url: s.url || '',
      cover: s.pic || s.cover || s.img || '',
      lrc: s.lrc || ''
    })).filter(s => s.url && s.name);
  }

  function isValid(d) { return Array.isArray(d) && d.length > 0 && normalize(d).length > 0; }

  function fetchJSON(url, timeout) {
    return new Promise((resolve, reject) => {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = setTimeout(() => { ctl && ctl.abort(); reject(new Error('timeout')); }, timeout);
      fetch(url, { signal: ctl && ctl.signal, mode: 'cors', credentials: 'omit', cache: 'no-cache' })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(d => { clearTimeout(timer); resolve(d); })
        .catch(e => { clearTimeout(timer); reject(e); });
    });
  }

  // 并行竞速：最快返回有效歌单的接口胜出
  // 记忆上次成功源：下次冷启动先单发该源，成功即止，失败再回退全量竞速
  function racePlaylist() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const errors = [];
      function win(d, ep) {
        if (settled) return;
        if (!isValid(d)) { errors.push(ep.name + ':empty'); return false; }
        settled = true;
        const list = normalize(d);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), list }));
          localStorage.setItem(SRC_KEY, ep.name);
        } catch (_) {}
        window.X7BB_METING_SOURCE = ep.name;
        resolve(list);
        return true;
      }
      function raceAll() {
        ENDPOINTS.forEach(ep => {
          fetchJSON(ep.build(PLAYLIST_ID), TIMEOUT).then(d => win(d, ep))
            .catch(e => errors.push(ep.name + ':' + (e.message || 'err')));
        });
      }
      let last = null;
      try { last = localStorage.getItem(SRC_KEY); } catch (_) {}
      const cachedEp = ENDPOINTS.find(e => e.name === last);
      if (cachedEp) {
        // 先单发上次成功源（超时减半，快速失败）
        fetchJSON(cachedEp.build(PLAYLIST_ID), Math.min(TIMEOUT, 5000))
          .then(d => { if (!win(d, cachedEp)) raceAll(); })
          .catch(e => { errors.push(cachedEp.name + ':' + (e.message || 'err')); raceAll(); });
      } else {
        raceAll();
      }
      setTimeout(() => { if (!settled) { settled = true; reject(new Error('all failed: ' + errors.join(','))); } }, TIMEOUT * 2 + 500);
    });
  }

  function readCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (c && c.list && c.list.length && Date.now() - c.t < CACHE_TTL) return c.list;
    } catch (_) {}
    return null;
  }

  // 暴露 Promise：music.js 等待它完成后再初始化播放器
  const cached = readCache();
  window.X7BB_PLAYLIST_READY = (cached
    ? Promise.resolve(cached)
    : racePlaylist().catch(() => [])
  );
  // 兼容旧引用
  window.X7BB_PLAYLIST = [];
})();

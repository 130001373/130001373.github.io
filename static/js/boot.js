/* 加载动画 */
(function () {
  const W = window.X7BB = window.X7BB || {};
  W.Boot = {
    track(promise) { return promise; },
    prepared(callback) { if (typeof callback === 'function') callback(); },
    get entered() { return !document.body.classList.contains('is-loading'); }
  };

  function hide() { document.body.classList.remove('is-loading'); }
  if (document.readyState === 'complete') hide();
  else window.addEventListener('load', hide, { once: true });
})();
/* 加载壁纸：接口 https://x7zy.com/7/api/?t=动漫图片&w=1111&s=N
 * 首图立即预取（WebGL 取色与显示必需）；
 * 其余 9 张在首屏进入后空闲预取，不阻塞加载层。 */
(function () {
  const N = 3, KEY = u => u;
  const api = n => 'https://x7zy.com/7/api/?t=动漫图片&w=1111&s=' + n;
  window.X7BB_EMBED = window.X7BB_EMBED || {};
  // 本地兜底图：预取失败时显示，避免裂图（canvas 生成，无网络依赖）
  const FALLBACK = (() => {
    try {
      const c = document.createElement('canvas'); c.width = 160; c.height = 90;
      const g = c.getContext('2d');
      const grd = g.createLinearGradient(0, 0, 160, 90);
      grd.addColorStop(0, '#1b2942'); grd.addColorStop(1, '#0d1422');
      g.fillStyle = grd; g.fillRect(0, 0, 160, 90);
      return c.toDataURL('image/png');
    } catch (e) { return ''; }
  })();
  window.X7BB_WALL_FALLBACK = FALLBACK;
  const jobs = new Map(); // url -> promise，供 main.js 按需等待
  // 全局并发上限 3：避免面板一次性拉 10 张壁纸打满连接导致失败
  let active = 0; const waiters = [];
  async function withSlot(fn) {
    if (active >= 3) await new Promise(r => waiters.push(r));
    active++;
    try { return await fn(); }
    finally { active--; const next = waiters.shift(); if (next) next(); }
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function grab(url) {
    if (jobs.has(url)) return jobs.get(url);
    const get = () => withSlot(() => fetch(url, { mode: 'cors', credentials: 'omit', cache: 'no-cache' })
      .then(r => r.ok ? r.blob() : Promise.reject())
      .then(b => { window.X7BB_EMBED[KEY(url)] = URL.createObjectURL(b); }));
    // 随机图接口重试至多 3 次（递增延迟），失败时用兜底图保证主图与预览一致
    const job = (async () => {
      for (let i = 0; i < 3; i++) {
        try { await get(); return; }
        catch (e) { if (i < 2) await wait(120 * (i + 1)); }
      }
      if (FALLBACK) window.X7BB_EMBED[KEY(url)] = FALLBACK;
    })();
    jobs.set(url, job);
    return job;
  }
  // 暴露：等待第 n 张壁纸的预取完成（切图时若尚未就绪，main.js 会先等它）
  window.X7BB_WALL_READY = n => grab(api(n));
  window.X7BB_WALL_URL = api;
  // 首图：立即预取，只等这一张
  const first = api(1);
  const firstJob = grab(first);
  window.X7BB_WALLPAPERS_READY = firstJob.then(() => {
    if (!window.X7BB_EMBED[first]) {
      const good = Object.values(window.X7BB_EMBED);
      if (good.length) window.X7BB_EMBED[first] = good[0];
    }
  });
  // 其余：空闲预取，失败不重试（随机接口重取会换图，无意义）
  function prefetchRest() {
    for (let n = 2; n <= N; n++) grab(api(n));
  }
  function startRest() {
    const run = () => {
      if (window.requestIdleCallback) requestIdleCallback(prefetchRest, { timeout: 4000 });
      else setTimeout(prefetchRest, 1200);
    };
    run();
  }
  // load 之后才预取其余 9 张，避免拖慢 load 事件；首图已单独立即预取
  if (document.readyState === 'complete') startRest();
  else window.addEventListener('load', startRest, { once: true });
})();

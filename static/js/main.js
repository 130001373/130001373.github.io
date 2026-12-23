/* ================================================================
 * 小七之家 · 主程序
 * ================================================================ */
(function () {
  const W = window.X7BB, CFG = window.X7BB_CONFIG;
  const $ = s => document.querySelector(s);
  const body = document.body;
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const portrait = matchMedia('(orientation: portrait)');
  const builtinPosters = () => CFG.posters.filter(p => !p.orientation || p.orientation === (portrait.matches ? 'portrait' : 'landscape'));

  const state = {
    list: [], index: 0, mode: 'gl', token: 0,
    dynamic: true, autoplay: CFG.autoplay > 0, elapsed: 0,
    panelOpen: false, engine: 0, started: performance.now(), ready: false
  };

  /* ---------------- 工具 ---------------- */
  let toastTimer;
  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms || 4200);
  }
  const pad2 = n => String(n).padStart(2, '0');

  /* file:// 直接打开时，读取内嵌的海报数据，保证 WebGL 与取色可用 */
  function loadEmbed() {
    if (location.protocol !== 'file:') return (window.X7BB_WALLPAPERS_READY || Promise.resolve()).catch(() => {});
    return new Promise(res => {
      const s = document.createElement('script');
      s.src = 'assets/posters/embedded.js';
      s.onload = s.onerror = () => res();
      document.head.appendChild(s);
      setTimeout(res, 6000);
    });
  }
  async function resolveSrc(p) {
    if (p.objectUrl) return p.objectUrl;
    const E = window.X7BB_EMBED;
    // 壁纸接口：等预取完成，只用真实 blob；兜底 data URI 不采用，改直连让 loadMedia 无 CORS 回退
    if (window.X7BB_WALL_READY && /x7zy\.com\/7\/api\/.*[?&]t=动漫图片/.test(p.src)) {
      const m = /[?&]s=(\d+)/.exec(p.src);
      if (m) {
        await window.X7BB_WALL_READY(+m[1]);
        if (E[p.src] && E[p.src].startsWith('blob:')) return E[p.src];
        if (E[p.src]) return E[p.src]; // 兜底图：主图与预览一致
        return p.src;
      }
    }
    if (E && E[p.src]) return E[p.src];
    return p.src;
  }

  async function loadMedia(p) {
    const src = await resolveSrc(p);
    if (p.type !== 'video') {
      const pending = [];
      const tryImg = (url, cors) => new Promise((res, rej) => {
        const img = new Image();
        if (cors) img.crossOrigin = 'anonymous';
        img.referrerPolicy = 'no-referrer'; img.decoding = 'async';
        const timer = setTimeout(() => rej(new Error('图片加载超时')), 30000);
        pending.push({ img, timer });
        img.onerror = () => rej(new Error('图片加载失败'));
        img.onload = async () => {
          try { if (img.decode) await img.decode(); res(img); }
          catch (error) { rej(error); }
        };
        img.src = url;
      });
      // 优先 CORS 加载（供 WebGL 纹理）；失败则回退无 CORS 加载（上传会失败并自动降级 DOM 模式显示）
      const loads = [];
      const candidates = src.startsWith('blob:') ? [src] : [...new Set([src, p.mirror].filter(Boolean))];
      candidates.forEach(url => {
        loads.push(tryImg(url, true));
        if (/^https?:/.test(url) && !url.startsWith(location.origin)) loads.push(tryImg(url, false));
      });
      return Promise.any(loads).then(img => {
        if (!p.crop) return img;
        const canvas = document.createElement('canvas');
        const h = img.naturalHeight, w = Math.min(img.naturalWidth, h * 9 / 16);
        const x = Math.max(0, Math.min(img.naturalWidth - w, img.naturalWidth * p.crop[0] - w / 2));
        canvas.width = Math.min(1080, Math.round(w)); canvas.height = Math.round(canvas.width * 16 / 9);
        canvas.getContext('2d').drawImage(img, x, 0, w, h, 0, 0, canvas.width, canvas.height);
        return canvas;
      }, () => { throw new Error('图片加载失败：' + p.title); }).finally(() => {
        pending.forEach(({ img, timer }) => {
          clearTimeout(timer); img.onload = img.onerror = null;
          if (!img.complete) img.removeAttribute('src');
        });
      });
    }
    return new Promise((res, rej) => {
      if (p.type === 'video') {
        const v = document.createElement('video');
        v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.preload = 'auto';
        v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
        if (/^https?:/.test(src) && !src.startsWith(location.origin)) v.crossOrigin = 'anonymous';
        v.onloadeddata = () => { v.play().catch(() => { }); res(v); };
        v.onerror = () => rej(new Error('视频加载失败：' + p.src));
        v.src = src;
      }
    });
  }

  /* ---------------- 渲染器 ---------------- */
  let gl = null;
  try {
    gl = new W.PosterGL($('#gl'));
    gl.setDynamic(true);
  } catch (e) {
    console.warn('[小七之家] WebGL 不可用，使用降级模式', e);
    state.mode = 'dom'; body.classList.add('dom-mode');
  }
  const particles = new W.Particles($('#fx'));
  const shards = new W.Shards($('#shards'), $('.shard-card'), CFG.sites, particles);

  /* ---------------- 主题 ---------------- */
  let videoSampler = null;
  function applyTheme(p, media, instant) {
    clearInterval(videoSampler);
    let raw = null;
    if (p.theme) raw = W.theme.fromHex(p.theme);
    else raw = W.theme.extract(media);
    W.theme.set(raw ? W.theme.palette(raw) : W.theme.DEFAULT, instant);
    if (p.type === 'video' && !p.theme) {
      videoSampler = setInterval(() => {
        const r = W.theme.extract(media);
        if (r) W.theme.set(W.theme.palette(r));
      }, 4000);
    }
  }

  /* ---------------- 海报切换 ---------------- */
  let domLayer = null;
  function showDom(media, p) {
    const el = media instanceof HTMLCanvasElement ? new Image() : media.cloneNode(true);
    if (media instanceof HTMLCanvasElement) el.src = media.toDataURL('image/webp');
    if (p.type === 'video') { el.muted = true; el.loop = true; el.playsInline = true; el.play && el.play().catch(() => { }); }
    el.className = 'fb-layer';
    const f = p.focus || [0.5, 0.4];
    el.style.objectPosition = `${f[0] * 100}% ${f[1] * 100}%`;
    $('#fallback').appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
    const old = domLayer; domLayer = el;
    if (old) { old.classList.remove('on'); setTimeout(() => old.remove(), 1500); }
  }

  async function show(i, animate, dir) {
    const n = state.list.length; if (!n) return;
    i = ((i % n) + n) % n;
    const token = ++state.token;
    const p = state.list[i];
    state.elapsed = 0;
    let media;
    try { media = await loadMedia(p); }
    catch (e) { toast(e.message); return; }
    if (token !== state.token) return;
    state.index = i; state.elapsed = 0;

    if (state.mode === 'gl') {
      try {
        gl.show({ source: media, focus: p.focus, wave: p.wave == null ? (p.type === 'video' ? 0.4 : 1) : p.wave }, animate);
        if (animate) gl.ripple(0.5, 0.55, 0.8);
      } catch (e) {
        console.warn('[小七之家] 纹理上传失败，切换到降级模式', e);
        state.mode = 'dom'; body.classList.add('dom-mode');
        if (location.protocol === 'file:') toast('直接双击打开时，部分海报无法使用 WebGL 动态效果。双击文件夹里的「启动本地预览.bat」即可获得完整效果。', 7000);
      }
    }
    if (state.mode === 'dom') showDom(media, p);

    applyTheme(p, media, !state.ready);
    markActive();
    if (!p.user) W.store.pref('index:' + (portrait.matches ? 'portrait' : 'landscape'), i);
    
  }


  function ready() {
    W.Boot.prepared(() => {
      state.ready = true;
      body.classList.remove('is-loading');
      shards.intro(0.35);
      if (gl) gl.ripple(0.5, 0.62, 1.2);
      window.dispatchEvent(new Event('x7bb-entered'));
    });
  }

  /* ---------------- 面板 ---------------- */
  const grid = $('#panelGrid');
  function renderPanel() {
    grid.innerHTML = '';
    state.list.forEach((p, i) => {
      const d = document.createElement('div');
      d.className = 'thumb'; d.tabIndex = 0; d.dataset.i = i;
      if (p.orientation === 'portrait') d.classList.add('portrait');
      const E = window.X7BB_EMBED;
      const isWall = !p.objectUrl && window.X7BB_WALL_READY && /x7zy\.com\/7\/api\/.*[?&]t=动漫图片/.test(p.src);
      // 接口带 CORP: same-site，<img> 直连会被拦成裂图；壁纸缩略图一律用 CORS fetch 的 blob
      let thumbSrc = p.objectUrl || (E && E[p.src]) || (isWall ? '' : (p.thumb || p.poster || p.src));
      const media = p.type === 'video' && !p.thumb && !p.poster
        ? `<video src="${thumbSrc}" muted loop playsinline preload="metadata"></video>`
        : `<img${thumbSrc ? ` src="${thumbSrc}"` : ''} alt="" loading="lazy">`;
      d.innerHTML = `${media}<span class="t-cap">${p.title || '未命名'}</span>` +
        (p.type === 'video' ? '<span class="t-badge">视频</span>' : (p.user ? '<span class="t-badge">自定义</span>' : '')) +
        (p.user ? '<button class="t-del" title="删除" aria-label="删除">×</button>' : '');
      d.addEventListener('click', e => {
        if (e.target.closest('.t-del')) { removeUser(p); e.stopPropagation(); return; }
        if (i !== state.index) show(i, true);
      });
      d.addEventListener('keydown', e => { if (e.key === 'Enter') d.click(); });
      const v = d.querySelector('video');
      if (v) { d.addEventListener('mouseenter', () => v.play().catch(() => { })); d.addEventListener('mouseleave', () => v.pause()); }
      // 预取完成后，缩略图替换为与主图相同的 blob（保证同图、且不受 CORP 拦截）
      if (isWall) {
        const m = /[?&]s=(\d+)/.exec(p.src);
        if (m) {
          const im = d.querySelector('img');
          if (E[p.src] && im) im.src = E[p.src];
          else window.X7BB_WALL_READY(+m[1]).then(() => {
            if (E[p.src] && im) im.src = E[p.src];
          });
        }
      }
      grid.appendChild(d);
    });
    markActive();
  }
  function markActive() {
    grid.querySelectorAll('.thumb').forEach(t => t.classList.toggle('active', +t.dataset.i === state.index));
  }
  function setPanel(open) {
    state.panelOpen = open;
    $('#panel').classList.toggle('open', open);
    $('#panel').setAttribute('aria-hidden', !open);
    $('#scrim').classList.toggle('show', open);
    $('#btnPanel').setAttribute('aria-expanded', open);
  }

  function toPoster(rec) {
    const url = URL.createObjectURL(rec.blob);
    return {
      id: rec.id, user: true, type: rec.type, objectUrl: url, src: url,
      title: rec.name, tag: rec.type === 'video' ? '自定义 · 视频' : '自定义', wave: rec.type === 'video' ? 0.45 : 1
    };
  }
  async function addFiles(files) {
    const accepted = [...files].filter(f => /^(image|video)\//.test(f.type));
    if (!accepted.length) { toast('只支持图片或视频文件'); return; }
    for (const f of accepted) {
      const rec = {
        id: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name: f.name.replace(/\.[^.]+$/, '').slice(0, 24), type: f.type.startsWith('video') ? 'video' : 'image',
        blob: f, created: Date.now()
      };
      await W.store.add(rec);
      state.list.push(toPoster(rec));
    }
    renderPanel();
    show(state.list.length - 1, true);
    toast(`已添加 ${accepted.length} 张海报，保存在本机浏览器中`);
  }
  async function removeUser(p) {
    await W.store.remove(p.id);
    const idx = state.list.indexOf(p);
    const wasCurrent = idx === state.index;
    state.list.splice(idx, 1);
    if (p.objectUrl) setTimeout(() => URL.revokeObjectURL(p.objectUrl), 3000);
    if (idx < state.index) state.index--;
    renderPanel();
    if (wasCurrent) show(Math.min(idx, state.list.length - 1), true);
  }

  /* ---------------- 控件 ---------------- */
  function setDynamic(on) {
    state.dynamic = on;
    body.classList.toggle('dynamic', on);
    if (gl) gl.setDynamic(on);
    $('#optMotion').checked = on;
    W.store.pref('dynamic', on);
  }
  function setAutoplay(on) {
    state.autoplay = on; state.elapsed = 0;
    $('#optAuto').checked = on;
    W.store.pref('autoplay', on);
  }

  $('#optMotion').addEventListener('change', e => setDynamic(e.target.checked));
  $('#btnPanel').addEventListener('click', () => setPanel(!state.panelOpen));
  $('#panelClose').addEventListener('click', () => setPanel(false));
  $('#scrim').addEventListener('click', () => setPanel(false));
  $('#btnFull').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => { });
  });
  $('#prev').addEventListener('click', () => show(state.index - 1, true, -1));
  $('#next').addEventListener('click', () => show(state.index + 1, true));
  $('#optAuto').addEventListener('change', e => setAutoplay(e.target.checked));
  function setTrans(v) { $('#optTrans').value = v; if (gl) gl.transition = v; W.store.pref('transition', v); }
  function setSweep(on) { $('#optSweep').checked = on; if (gl) gl.sweep = on; W.store.pref('sweep', on); }
  $('#optTrans').addEventListener('change', e => setTrans(e.target.value));
  $('#optSweep').addEventListener('change', e => setSweep(e.target.checked));
  $('#optWave').addEventListener('input', e => { if (gl) gl.gain = +e.target.value; W.store.pref('gain', +e.target.value); });
  $('#upload').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });

  const up = $('.upload');
  ['dragenter', 'dragover'].forEach(t => window.addEventListener(t, e => { e.preventDefault(); up.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(t => window.addEventListener(t, e => { e.preventDefault(); up.classList.remove('drag'); }));
  window.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { setPanel(true); addFiles(e.dataTransfer.files); } });

  /* 搜索 */
  const form = $('.search'), engBtn = form.querySelector('.engine');
  function setEngine(i) { state.engine = i % CFG.search.length; engBtn.textContent = CFG.search[state.engine].name; W.store.pref('engine', state.engine); }
  engBtn.addEventListener('click', () => setEngine(state.engine + 1));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const q = form.q.value.trim(); if (!q) return;
    window.open(CFG.search[state.engine].url + encodeURIComponent(q), '_blank', 'noopener');
  });

  /* 键盘 */
  window.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName);
    if (e.key === 'Escape') { setPanel(false); if (typing) document.activeElement.blur(); return; }
    if (typing) return;
    if (e.key === '/') { e.preventDefault(); form.q.focus(); }
    else if (e.key === 'ArrowRight') show(state.index + 1, true);
    else if (e.key === 'ArrowLeft') show(state.index - 1, true, -1);
    else if (e.key.toLowerCase() === 'd') { setDynamic(!state.dynamic); toast(state.dynamic ? '动态壁纸：开' : '动态壁纸：关（静态）', 1600); }
    else if (e.key.toLowerCase() === 'p') setPanel(!state.panelOpen);
  });

  /* 右键 / 长按：完全无效（电脑右键、手机长按都不触发任何功能，也不弹菜单） */
  document.addEventListener('contextmenu', e => {
    e.preventDefault();
    e.stopPropagation();
  }, true);

  /* 鼠标：视差 / 涟漪 */
  window.addEventListener('pointermove', e => {
    const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
    if (gl) gl.setMouse(x, y);
    particles.mouse = [x, y]; shards.mouse = [x, y];
  }, { passive: true });
  window.addEventListener('pointerdown', e => {
    if (e.target.closest('a,button,input,label,form,.panel,.player,.thumb,.poster-bar')) return;
    if (!state.dynamic) return;
    if (gl) gl.ripple(e.clientX / innerWidth, e.clientY / innerHeight, 1);
    particles.burst(e.clientX, e.clientY, 14);
  });

  /* 海报区域高度（与 CSS 变量 --poster-h 保持一致，竖屏更矮） */
  function syncPosterH() {
    const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--poster-h')) || 0.64;

  }
  syncPosterH();
  portrait.addEventListener('change', () => {
    state.list = builtinPosters().map(p => Object.assign({}, p)).concat(state.list.filter(p => p.user));
    state.index = 0;
    renderPanel();
    show(0, true);
  });
  let rsz;
  window.addEventListener('resize', () => {
    clearTimeout(rsz);
    rsz = setTimeout(() => { syncPosterH(); if (gl) gl.resize(); particles.resize(); shards.layout(); }, 80);
  });
  document.addEventListener('visibilitychange', () => {
    document.querySelectorAll('video').forEach(v => { if (document.hidden) v.pause(); else if (v.loop) v.play().catch(() => { }); });
  });


  /* ---------------- 主循环 ---------------- */
  let last = performance.now(), slow = 0, acc = 0;
  const DT_MAX = /fast/.test(location.hash) ? 0.5 : 0.05; // #fast 仅用于低帧率环境调试
  function loop(now) {
    acc += Math.min(DT_MAX, (now - last) / 1000); last = now;
    // 动态壁纸渲染上限 30fps：视觉顺滑，GPU/主线程负载减半
    if (acc < 1 / 30 && !gl?.transitioning) { requestAnimationFrame(loop); return; }
    const dt = acc; acc = 0;
    if (!state.ready) { requestAnimationFrame(loop); return; }
    W.theme.tick(dt);
    const th = W.theme.current();
    if (gl && state.mode === 'gl') {
      if (th) gl.setColors(th);
      gl.tris = shards.tris;
      gl.frame(dt);
      // 性能保护：持续掉帧时降低分辨率
      slow = dt > 1 / 24 ? slow + dt : Math.max(0, slow - dt * 0.5);
      if (DT_MAX < 0.1 && slow > 2.5 && (gl.maxDpr || 1.0) > 1) { gl.maxDpr = 1; gl.resize(); slow = 0; }
    }
    particles.frame(dt, state.dynamic);
    shards.frame(dt, state.dynamic);

    const n = state.list.length;
    if (state.autoplay && n > 1 && state.ready && !state.panelOpen && CFG.autoplay > 0) {
      state.elapsed += dt * 1000;
      if (state.elapsed >= CFG.autoplay) show(state.index + 1 + Math.floor(Math.random() * (n - 1)), true);
    }
    requestAnimationFrame(loop);
  }

  /* ---------------- 启动 ---------------- */
  async function init() {
    state.list = builtinPosters().map(p => Object.assign({}, p));
    const saved = await W.store.all();
    saved.sort((a, b) => a.created - b.created).forEach(r => state.list.push(toPoster(r)));

    // 一次性：把开关类偏好重置为「默认开 + 流畅参数」，之后手动改的偏好照常记忆
    try {
      if (!localStorage.getItem('x7bb:defaults-perf-v4')) {
        ['dynamic', 'autoplay', 'sweep', 'gain'].forEach(k => localStorage.removeItem('x7bb:' + k));
        localStorage.setItem('x7bb:defaults-perf-v4', '1');
      }
    } catch (e) {}

    const d = W.store.pref('dynamic');
    // 默认开（动态壁纸 D / 自动轮播 7s 均默认开）；30fps 上限 + 按需渲染保证流畅
    setDynamic(reduceMotion ? false : (d == null ? true : d));
    const a = W.store.pref('autoplay');
    setAutoplay(a == null ? CFG.autoplay > 0 : a);
    const g = W.store.pref('gain');
    const wave = g == null ? 1 : g;
    $('#optWave').value = wave;
    if (gl) gl.gain = wave;
    setEngine(W.store.pref('engine') || 0);
    const tr = W.store.pref('transition'); setTrans(tr || CFG.transition || 'ripple');
    const sw = W.store.pref('sweep'); setSweep(sw == null ? !!CFG.sweep : sw);

    W.theme.set(W.theme.DEFAULT, true);
    const idx = W.store.pref('index:' + (portrait.matches ? 'portrait' : 'landscape'));
    await loadEmbed();
    renderPanel();  // 等壁纸预取完成，缩略图用同一张 blob
    const start = !portrait.matches && typeof idx === 'number' && idx < builtinPosters().length ? idx : 0;
    requestAnimationFrame(loop);
    // 先通知加载层：页面内容已就绪（首图加载不再阻塞加载动画）
    ready();
    // 首图加载独立进行，不阻塞进入内容
    W.Boot.track((async () => {
      while (true) {
        await show(start, false);
        if (gl?.layers[0] || domLayer) break;
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    })(), 5);
  }
  init();
})();

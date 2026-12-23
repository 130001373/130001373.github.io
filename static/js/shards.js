/* ================================================================
 * 底部浮动晶体碎片导航
 *  - 不规则三角晶体（4 片拼成，带厚度），大小错落，带透视倾角
 *  - 数量随屏幕宽度自适应（常见电脑屏约 9 个），其余分页
 *  - 翻页 / 换海报时：旧碎片透视飞出，新碎片从远处飞入
 *  - 悬浮：放大、晶体拆分、插画探出、邻近让位、弹出卡片
 * ================================================================ */
(function () {
  const W = window.X7BB = window.X7BB || {};

  const ICONS = {
    star: '<path d="M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z"/>',
    community: '<path d="M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M17 9h3a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v2.5L16 18h-3"/>',
    book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v16H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
    scroll: '<path d="M7 3h11a2 2 0 0 1 2 2v2h-4"/><path d="M16 5v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2h11"/><path d="M7 3a2 2 0 0 0-2 2v12"/>',
    play: '<rect x="2.5" y="5" width="19" height="13" rx="2.5"/><path d="M10.5 9v5l4-2.5z"/>',
    bird: '<path d="M3 17c5 1 9-1 11-5l2-4 3-1-2-1.5C15.5 4 13 5 12 7l-1.5 3C8.5 9 6 9 3 10c2 1 3 2 3.5 3.5C5 15 4 16 3 17z"/>',
    map: '<path d="M3 6l6-2.5 6 2.5 6-2.5v14.5l-6 2.5-6-2.5-6 2.5z"/><path d="M9 3.5V18M15 6v14.5"/>',
    tool: '<path d="M14.5 3.5a5 5 0 0 0-5.6 6.6L3 16v5h5l5.9-5.9a5 5 0 0 0 6.6-5.6l-3 3-3.5-1-1-3.5z"/>',
    chart: '<path d="M3 21h18"/><rect x="5" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="6" width="3" height="12" rx="1"/><rect x="16" y="13" width="3" height="5" rx="1"/>',
    brush: '<path d="M20.5 3.5c-3 1-8 5.5-10.5 9l2 2c3.5-2.5 8-7.5 9-10.5z"/><path d="M10 12.5c-2.5 0-4 1.5-4 4 0 1.5-1 2.5-2.5 3 3.5 1.5 8 .5 8.5-5z"/>',
    globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.8 3 2.8 16 0 19M12 2.5c-2.8 3-2.8 16 0 19"/>',
    compass: '<circle cx="12" cy="12" r="9.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    gallery: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="9.5" r="1.8"/><path d="M3.5 18l5.5-5 4 3.5 3-2.5 4.5 4"/>',
    music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    heart: '<path d="M12 20.5s-8.5-5-8.5-11A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2.5c0 6-8.5 11-8.5 11z"/>',
    sword: '<path d="M14.5 3H21v6.5L10 20.5 3.5 14z"/><path d="M6 12l6 6M4 20l3-3"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    prev: '<path d="M14.5 5l-7 7 7 7"/><path d="M19 5l-7 7 7 7" opacity=".45"/>',
    next: '<path d="M9.5 5l7 7-7 7"/><path d="M5 5l7 7-7 7" opacity=".45"/>',
    home: '<path d="M3 11l9-7.5 9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>'
  };

  const VB = { min: -14, size: 128 };          // SVG 视框（为拆分位移和厚度留边）
  const pct = v => ((v - VB.min) / VB.size * 100);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  function rng(seed) { let s = Math.floor(seed * 9301 + 49297) % 233280; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

  /* ---------- 不规则三角形 ---------- */
  function geometry(seed, up) {
    const r = rng(seed * 13 + 7), j = a => (r() - 0.5) * a;
    // 近似正三角（高/宽 ≈ 0.87），只做轻微抖动，保证正倒交替时能咬合
    // 与初版一致的三角形：顶点带轻微随机偏移
    const pts = up
      ? [[50 + j(14), 3 + j(4)], [96 + j(4), 93 + j(5)], [4 + j(4), 92 + j(5)]]
      : [[4 + j(4), 7 + j(5)], [96 + j(4), 8 + j(5)], [50 + j(14), 97 + j(3)]];
    const ys = pts.map(p => p[1]);
    const cen = p => [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3];
    const mid = (a, b) => [(a[0] + b[0]) / 2 + j(6), (a[1] + b[1]) / 2 + j(6)];
    const [A, B, C] = pts, c = cen(pts);
    const mAB = mid(A, B), mBC = mid(B, C), mCA = mid(C, A);
    const raw = [[A, mAB, mCA], [mAB, B, mBC], [mCA, mBC, C], [mAB, mBC, mCA]];
    const pieces = raw.map((p, i) => {
      const pc = cen(p), dx = pc[0] - c[0], dy = pc[1] - c[1], len = Math.hypot(dx, dy) || 1, center = i === 3;
      return { p, pc, center, dx: center ? 0 : dx / len * 18, dy: center ? 0 : dy / len * 18, rot: center ? 0 : (r() < .5 ? -1 : 1) * (9 + r() * 12) };
    });
    // 碎冰纹理：随机小三角，归属到所在的那一片晶体（拆分时一起移动）
    const inTri = (p, t) => {
      const d = (a, b, c) => (a[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (a[1] - c[1]);
      const d1 = d(p, t[0], t[1]), d2 = d(p, t[1], t[2]), d3 = d(p, t[2], t[0]);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    };
    pieces.forEach(pc => { pc.ice = []; });
    for (let i = 0; i < 12; i++) {
      let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      const p = [A[0] + a * (B[0] - A[0]) + b * (C[0] - A[0]), A[1] + a * (B[1] - A[1]) + b * (C[1] - A[1])];
      const pc = pieces.find(q => inTri(p, q.p)) || pieces[3];
      const sz = 5 + r() * 13, rot = r() * 6.283;
      const tri = [0, 1, 2].map(k => [p[0] + Math.cos(rot + k * 2.1 + j(0.8)) * sz * (0.5 + r()), p[1] + Math.sin(rot + k * 2.1 + j(0.8)) * sz * (0.5 + r())]);
      pc.ice.push({ tri, light: r() < 0.5, o: 0.06 + r() * 0.3 });
    }
    const glitter = [];
    for (let i = 0; i < 12; i++) {
      let a = r(), b = r(); if (a + b > 1) { a = 1 - a; b = 1 - b; }
      glitter.push([A[0] + a * (B[0] - A[0]) + b * (C[0] - A[0]), A[1] + a * (B[1] - A[1]) + b * (C[1] - A[1]), 0.5 + r() * 1.3, r() * 4]);
    }
    const maxY = Math.max(...ys);
    // 副插画：正三角放右下角，倒三角放右上角
    const corner = up ? pts[1] : pts[1];
    return { up, pts, c, pieces, glitter, maxY, corner };
  }

  function svgFor(uid, g, icon, hasArt) {
    const P = p => p.map(v => v.toFixed(1)).join(',');
    const id = 'sh' + uid, poly = g.pts.map(P).join(' ');
    const clips = g.pieces.map((pc, i) => `<clipPath id="${id}k${i}"><polygon points="${pc.p.map(P).join(' ')}"/></clipPath>`).join('');
    const pieces = g.pieces.map((pc, i) => {
      pc.idx = i;
      const pts = pc.p.map(P).join(' ');
      return `<g class="pc${pc.center ? ' center' : ''}" style="--dx:${pc.dx.toFixed(2)};--dy:${pc.dy.toFixed(2)};--r:${pc.rot.toFixed(1)}">
        <polygon class="pc-side" points="${pts}" transform="translate(0 6)" fill="url(#${id}d)"/>
        <polygon class="pc-face" points="${pts}" fill="url(#${id}f)"/>
        <polygon class="pc-facet" points="${P(pc.p[0])} ${P(pc.p[1])} ${P(pc.pc)}"/>
        <polygon class="pc-edge" points="${pts}"/>
      </g>`;
    }).join('');
    const iconSvg = hasArt ? '' :
      `<g class="sh-icon" transform="translate(${(g.c[0] - 14).toFixed(1)},${(g.c[1] - 14).toFixed(1)}) scale(1.17)">${ICONS[icon] || ICONS.star}</g>`;
    return `
<svg class="sh-svg" viewBox="${VB.min} ${VB.min} ${VB.size} ${VB.size}" aria-hidden="true">
  <defs>
    <linearGradient id="${id}f" x1="0" y1="0" x2=".9" y2="1">
      <stop offset="0" class="st-a" stop-opacity=".62"/>
      <stop offset=".45" class="st-b" stop-opacity=".34"/>
      <stop offset="1" class="st-c" stop-opacity=".55"/>
    </linearGradient>
    <linearGradient id="${id}d" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" class="st-b" stop-opacity=".95"/>
      <stop offset="1" class="st-deep" stop-opacity=".95"/>
    </linearGradient>
    <radialGradient id="${id}c">
      <stop offset="0" stop-color="#fff"/>
      <stop offset=".35" class="st-a" stop-opacity=".85"/>
      <stop offset="1" class="st-b" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="${id}s" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".5" stop-color="#fff" stop-opacity=".85"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="${id}k"><polygon points="${poly}"/></clipPath>
    ${clips}
  </defs>
  <circle class="sh-core" cx="${g.c[0].toFixed(1)}" cy="${g.c[1].toFixed(1)}" r="34" fill="url(#${id}c)"/>
  ${pieces}
  <g class="sh-glits">${g.glitter.map(q => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${q[2].toFixed(2)}" style="animation-delay:-${q[3].toFixed(2)}s"/>`).join('')}</g>
  <g clip-path="url(#${id}k)"><rect class="sh-shine" x="-70" y="-20" width="36" height="150" fill="url(#${id}s)"/></g>
  ${iconSvg}
</svg>`;
  }

  /* 声波环：悬浮时从晶体重心向外扩散 */
  function waveFor(g) {
    return `<span class="wave" style="left:${pct(g.c[0]).toFixed(1)}%;top:${pct(g.c[1]).toFixed(1)}%"><i></i><i></i><i></i></span>`;
  }

  /* ---------- 透明立绘：同屏去重 + 会话缓存（仅刷新才重取） ---------- */
  const AL = /^https:////x7zy/.com//7//api///;
  const AL_MAX_TRY = 3;
  const alSeen = new Set();             // 本次页面会话已用图像指纹
  const alCache = new Map();            // 站点 s -> Blob URL；翻页复用，刷新才重新随机
  let alActive = 0;
  const alQueue = [];

  function alEnqueue(fn) {
    return new Promise(resolve => {
      alQueue.push({ fn, resolve });
      const pump = () => {
        if (alActive >= 2 || !alQueue.length) return;
        const job = alQueue.shift(); alActive++;
        Promise.resolve().then(job.fn).then(v => { alActive--; job.resolve(v); pump(); }, () => { alActive--; job.resolve(); pump(); });
      };
      pump();
    });
  }

  function alFingerprint(bmp) {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0, 16, 16);
    const d = x.getImageData(0, 0, 16, 16).data;
    let s = '';
    for (let i = 0; i < d.length; i += 4) s += String.fromCharCode((d[i] >> 3 << 10) | (d[i + 1] >> 3 << 5) | (d[i + 2] >> 3), d[i + 3] >> 4);
    return s;
  }

  async function alRun(img, baseUrl, key) {
    if (key && alCache.has(key)) {
      if (!img.artRemoved) { const u = alCache.get(key); img.dataset.blob = u; img.dataset.cached = '1'; img.src = u; }
      return;
    }
    const deadline = performance.now() + 4000;
    for (let attempt = 0; attempt < AL_MAX_TRY && !img.artRemoved && performance.now() < deadline; attempt++) {
      const baseS = (baseUrl.match(/[?&]s=(\d+)/) || [0, attempt + 1])[1] * 1;
      const s = baseS + attempt * 101 + (attempt ? Math.floor(Math.random() * 37) : 0);
      const url = baseUrl.replace(/([?&])s=\d+/, `$1s=${s}`);
      let fp = null, obj = null;
      try {
        const r = await fetch(url);
        if (!r.ok) continue;
        const blob = await r.blob();
        if (img.artRemoved) return;
        const bmp = await createImageBitmap(blob);
        fp = alFingerprint(bmp);
        bmp.close?.();
        if (alSeen.has(fp)) continue;
        alSeen.add(fp);                  /* 立即占位，杜绝并发撞图 */
        obj = URL.createObjectURL(blob);
        if (img.artRemoved) { URL.revokeObjectURL(obj); alSeen.delete(fp); return; }
        if (key) alCache.set(key, obj);
        img.dataset.blob = obj;
        img.src = obj;
        return;
      } catch (e) { if (obj) URL.revokeObjectURL(obj); if (fp) alSeen.delete(fp); }
    }
    if (!img.artRemoved) img.style.display = 'none';
  }

  function artImage(url) {
    if (AL.test(url)) return `<img data-alcy="${url}" alt="" draggable="false" referrerpolicy="no-referrer">`;
    return `<img src="${url}" alt="" draggable="false">`;
  }

  function loadArt(stand) {
    stand.querySelectorAll('.art img').forEach(img => {
      const alUrl = img.dataset.alcy;
      let done;
      const ready = new Promise(res => { done = () => res(); img.artReady = done; });
      if (alUrl) {
        const key = (alUrl.match(/[?&]s=(\d+)/) || [0, ''])[1];
        alEnqueue(() => alRun(img, alUrl, key)).then(done);
      } else {
        img.onload = done;
        img.onerror = done;
        if (img.complete) done();
      }
      window.X7BB.Boot?.track(ready, .5);
    });
  }

  function artFor(g, art) {
    if (!art || !art.length) return '';
    const isChar = u => /(^|\/)char-/.test(u) || AL.test(u);
    const isAl = u => AL.test(u);
    const cx = pct(g.c[0]), cy = pct(g.c[1]), two = art.length > 1;
    const cl = isAl(art[0]) ? ' alcy' : '';
    const extra = cl ? `;--cy:${cy.toFixed(1)}%` : '';
    let html = isChar(art[0])
      ? `<span class="art a0 char${cl}" style="left:${cx.toFixed(1)}%;top:${(cy - 21).toFixed(1)}%;width:${two ? 68 : 74}%${extra}">${artImage(art[0])}</span>`
      : `<span class="art a0${cl}" style="left:${cx.toFixed(1)}%;top:${(cy - 6).toFixed(1)}%;width:${two ? 60 : 66}%${extra}">${artImage(art[0])}</span>`;
    if (two) {
      const sx = pct(lerp(g.c[0], g.corner[0], 0.62)), sy = pct(lerp(g.c[1], g.corner[1], 0.62));
      html += `<span class="art a1${isChar(art[1]) ? ' char' : ''}${isAl(art[1]) ? ' alcy' : ''}" style="left:${sx.toFixed(1)}%;top:${sy.toFixed(1)}%;width:${isChar(art[1]) ? 46 : 40}%">${artImage(art[1])}</span>`;
    }
    return html;
  }

  let UID = 0;

  class Shards {
    constructor(root, card, sites, particles) {
      this.root = root; this.card = card; this.sites = sites; this.particles = particles;
      this.items = []; this.leaving = []; this.hover = null;
      this.time = 0; this.mouse = [0.5, 0.5]; this._lm = [0.5, 0.5]; this.touch = false;
      this.page = 0; this.N = 0; this.started = false;
      this.labels = document.createElement('div'); this.labels.className = 'shard-labels';
      root.appendChild(this.labels);
      document.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' && !e.target.closest('.shard')) this.setHover(null);
      });
      this.layout(true);
    }

    /* ---------- 数量与分页：最左 / 最右两块是「上一组 / 下一组」 ---------- */
    get visibleSites() { return this.sites; } // 手机端与电脑端一致：按 config 顺序全显示（不再跳过 0/1/6）
    get total() { return this.visibleSites.length; }
    get hasPager() { return this.total > this.N; }
    get per() { return this.hasPager ? this.N - 2 : this.N; }
    get pages() { return Math.max(1, Math.ceil(this.total / this.per)); }
    pagerSlots() {
      if (!this.hasPager) return [];
      return this.portrait ? [3, 5] : this.narrow ? [this.N - 3, this.N - 1] : [0, this.N - 1];
    }
    siteSlots() { const p = this.pagerSlots(); const out = []; for (let i = 0; i < Math.min(this.N, this.total + p.length); i++) if (!p.includes(i)) out.push(i); return out; }
    pageSites(p) {
      const per = this.per, start = p * per, out = [];
      // 空位不再生成重复的占位卡片，只返回真实站点
      for (let k = 0; k < per; k++) {
        const site = this.visibleSites[start + k];
        if (!site) break;
        out.push({ site, idx: this.sites.indexOf(site) });
      }
      return out;
    }
    _renderDots() { this.items.forEach(it => { if (it.pager) this._pagerText(it); }); }
    _pagerText(it) {
      const n = this.pages, p = this.page + 1;
      it.label.innerHTML = it.pager < 0 ? `<b>‹</b> 上一组 <em>${p}/${n}</em>` : `<em>${p}/${n}</em> 下一组 <b>›</b>`;
    }

    /* ---------- 版位：错落的 V 形 + 透视 ---------- */
    _slots(N) {
      const vw = this.root.clientWidth, vh = this.root.clientHeight;
      const slots = [];
      const K = 92 / 112;                 // 初版尺寸（含留边的方框）→ 三角形宽度
      const cOff = up => (up ? 12.7 : -12.7) / 112;   // 初版以方框中心定位，这里换算到三角形重心
      if (this.portrait || vw < 760) {
        // 窄屏（沿用初版）：交错镶嵌的网格
        const cols = 3, rows = Math.ceil(N / cols);
        const originalSize = Math.min(140, (vw - 24) / (cols * 0.62 + 0.4), (vh - 80) / rows / 0.95);
        // 竖屏保持原有顶部位置，向下利用留白；底部仍为名称和页脚留距。
        const size = this.portrait ? Math.min((vw - 24) / (cols * 0.62 + 0.4), originalSize + 48 / (rows * 0.95 + 0.12)) : originalSize;
        const top = vh - 70 - rows * originalSize * 0.95 + (size - originalSize) * 0.12;
        const rowH = size * 0.95, totalW = (cols - 1) * size * 0.62 + size;
        for (let i = 0; i < N; i++) {
          const r = Math.floor(i / cols), c = i % cols, up = (r + c) % 2 === (this.portrait ? 1 : 0);
          const y = top + (r + 0.5) * rowH;
          slots.push({ up, size: size * K, x: (vw - totalW) / 2 + size / 2 + c * size * 0.62, y: y + cOff(up) * size, rz: 0, rx: 8, ry: 0, depth: 0.4 });
        }
        this.focal = [vw / 2, vh];
        return slots;
      }
      // 宽屏（沿用初版）：V 形双翼，中间最大、两侧向上展开；9 个均衡分布
      const base = Math.min(205, Math.max(104, vw * 0.1));
      const half = (N - 1) / 2;
      for (let i = 0; i < N; i++) {
        const t = (i - half) / (half || 1), at = Math.abs(t);
        const size = base * (1.12 - at * 0.42);
        const x = vw / 2 + t * vw * 0.40 + Math.sign(t) * Math.pow(at, 2) * vw * 0.03;
        const floor = vh - size * 0.62 - 48;
        const up = i % 2 === 0;
        const y = floor - Math.pow(at, 1.5) * vh * 0.48 + (i % 2 ? -size * 0.14 : size * 0.1);
        const rot = t * -16 + (i % 2 ? 5 : -5);
        slots.push({ up, size: size * K, x, y: y + cOff(up) * size, rz: rot, rx: 8, ry: 0, depth: 1 - at * 0.6 });
      }
      this.focal = [vw / 2, vh];
      return slots;
    }

    layout(first) {
      const vw = this.root.clientWidth;
      this.narrow = vw < 760;
      this.root.classList.toggle('narrow', this.narrow);
      this.portrait = innerHeight > innerWidth;
      const N = this.portrait ? 6 : 9;
      const changed = N !== this.N || this.narrow !== this.wasNarrow;
      this.wasNarrow = this.narrow;
      
      this.N = N;
      this.page = Math.min(this.page, this.pages - 1);
      this.slots = this._slots(Math.min(N, this.total));
      const F = this.focal;
      this.origin = [F[0], F[1] - 260];
      this.root.style.perspectiveOrigin = `${F[0].toFixed(0)}px ${(F[1] - 260).toFixed(0)}px`;
      if (first || changed) {
        this.setHover(null);
        this.leaving.forEach(it => this._remove(it)); this.leaving = [];
        this.items.forEach(it => this._remove(it));
        this.items = this._buildPagers(first ? Infinity : this.time).concat(this._build(this.page, first ? Infinity : this.time, false));
      } else {
        this.items.forEach(it => this._applySlot(it, this.slots[it.slotIdx]));
      }
      this._renderDots();
      // 缓存 dock 顶部位置：resize/layout 时更新，避免 frame() 每帧强制同步布局
      this._dockTop = this.root.getBoundingClientRect().top;
    }

    _applySlot(it, slot) {
      it.slot = slot;
      it.E = slot.size * VB.size / 92;
      it.el.style.width = it.el.style.height = it.E + 'px';
      if (!it.pager) it.label.style.maxWidth = slot.size * (this.narrow ? 0.85 : 1.1) + 'px';
      if (it.stand) it.stand.style.width = it.stand.style.height = it.E + 'px';
      const z = Math.round(slot.depth * 20) * 2 + 10;
      it.el.style.zIndex = z;
      if (it.stand) it.stand.style.zIndex = z + 1;
    }

    _build(page, startAt, stagger) {
      const list = this.pageSites(page), ss = this.siteSlots();
      return list.map(({ site, idx }, j) => {
        const k = ss[j], originalSlot = this.portrait ? k + 3 : k;
        const uid = ++UID;
        const g = geometry(idx * 7 + originalSlot + page * 3, this.slots[k].up);
        const a = document.createElement('a');
        a.className = 'shard';
        if (site.url) { a.href = site.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
        else { a.tabIndex = 0; a.setAttribute('role', 'button'); a.setAttribute('aria-disabled', 'true'); }
        a.setAttribute('aria-label', `${site.name}：${site.desc || ''}`);
        a.innerHTML = `<div class="sh-3d"><div class="sh-body">${svgFor(uid, g, site.icon, !!(site.art && site.art.length))}</div></div>`;
        // 插画做成「立牌」：独立图层，不跟随晶体透视
        const stand = document.createElement('div');
        stand.className = 'stand'; stand.innerHTML = waveFor(g) + artFor(g, site.art); loadArt(stand);
        stand.style.transformOrigin = `${pct(g.c[0])}% ${pct(g.c[1])}%`;
        a.style.transformOrigin = `${pct(g.c[0])}% ${pct(g.c[1])}%`;
        const label = document.createElement('span');
        label.className = 'shard-name'; label.textContent = site.name;
        const it = {
          el: a, stand, label, site, g, k, slotIdx: k, h: 0, sp: 0, sv: 0, tilt: [0, 0], rx: 0, ry: 0, push: [0, 0],
          phase: (idx * 1.37 + originalSlot) % 6.28, spin: (originalSlot % 2 ? 1 : -1),
          enterAt: startAt + (stagger ? j * 0.06 : 0), leaveAt: null
        };
        this._applySlot(it, this.slots[k]);
        a.addEventListener('pointerdown', e => { this.touch = e.pointerType !== 'mouse'; });
        a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !it.leaveAt) this.setHover(it); });
        a.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && this.hover === it) this.setHover(null); });
        a.addEventListener('focus', () => this.setHover(it));
        a.addEventListener('blur', () => { if (this.hover === it) this.setHover(null); });
        a.addEventListener('pointermove', e => {
          const r = a.getBoundingClientRect();
          it.tilt = [(e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5];
        });
        a.addEventListener('click', e => {
          if (!site.url) { e.preventDefault(); this.setHover(it); return; }
          if (this.touch && this.hover !== it) { e.preventDefault(); this.setHover(it); return; }
          const r = a.getBoundingClientRect();
          this.particles && this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 44);
          a.classList.remove('flash'); void a.offsetWidth; a.classList.add('flash');
        });
        this.root.insertBefore(a, this.labels);
        this.root.insertBefore(stand, this.labels);
        this.labels.appendChild(label);
        return it;
      });
    }
    _buildPagers(startAt) {
      return this.pagerSlots().map((k, j) => {
        const dir = j === 0 ? -1 : 1, uid = ++UID;
        const originalSlot = this.portrait ? k + 3 : k;
        const g = geometry(900 + originalSlot, this.slots[k].up);
        const a = document.createElement('a');
        a.className = 'shard pager'; a.href = '#'; a.setAttribute('role', 'button');
        a.setAttribute('aria-label', dir < 0 ? '上一组导航' : '下一组导航');
        a.innerHTML = `<div class="sh-3d"><div class="sh-body">${svgFor(uid, g, dir < 0 ? 'prev' : 'next', false)}</div></div>`;
        const stand = document.createElement('div'); stand.className = 'stand'; stand.innerHTML = waveFor(g);
        stand.style.transformOrigin = a.style.transformOrigin = `${pct(g.c[0])}% ${pct(g.c[1])}%`;
        const label = document.createElement('span'); label.className = 'shard-name pager-name';
        const it = { el: a, stand, label, site: null, pager: dir, g, k, slotIdx: k, h: 0, sp: 0, sv: 0, tilt: [0, 0], rx: 0, ry: 0, push: [0, 0],
          phase: originalSlot * 1.1, spin: dir, enterAt: startAt, leaveAt: null };
        this._applySlot(it, this.slots[k]);
        this._pagerText(it);
        a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') this.setHover(it); });
        a.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && this.hover === it) this.setHover(null); });
        a.addEventListener('pointermove', e => { const r = a.getBoundingClientRect(); it.tilt = [(e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5]; });
        a.addEventListener('click', e => {
          e.preventDefault();
          const r = a.getBoundingClientRect();
          this.particles && this.particles.burst(r.left + r.width / 2, r.top + r.height / 2, 30);
          a.classList.remove('flash'); void a.offsetWidth; a.classList.add('flash');
          this.go(this.page + dir);
        });
        this.root.insertBefore(a, this.labels);
        this.root.insertBefore(stand, this.labels);
        this.labels.appendChild(label);
        return it;
      });
    }
    _remove(it) { it.stand.querySelectorAll('img').forEach(img => {
      img.artRemoved = true;
      if (img.dataset.blob && !Array.from(alCache.values()).includes(img.dataset.blob)) URL.revokeObjectURL(img.dataset.blob);
      clearTimeout(img.fallbackTimer); img.artReady?.();
    }); it.el.remove(); it.stand.remove(); it.label.remove(); }

    /* ---------- 切换 ---------- */
    go(p) {
      if (this.introAt == null) return;
      p = ((p % this.pages) + this.pages) % this.pages;
      const keepHover = this.hover && this.hover.pager ? this.hover : null;
      this.setHover(keepHover);
      const pagers = this.items.filter(it => it.pager), sites = this.items.filter(it => !it.pager);
      sites.forEach((it, j) => { it.leaveAt = this.time + j * 0.03; });
      this.leaving.push(...sites);
      this.page = p;
      this.items = pagers.concat(this._build(p, this.time + 0.32, true));
      this._renderDots();
    }
    next(dir) { this.go(this.page + (dir || 1)); }
    intro(delay) {
      this.introAt = this.time + (delay || 0);
      this.items.forEach(it => { it.enterAt = this.introAt + it.slotIdx * 0.07; });
    }

    setHover(it) {
      if (it && it.leaveAt) it = null;
      this.hover = it;
      this.items.forEach(x => x.el.classList.toggle('is-hover', x === it));
      this.root.classList.toggle('has-hover', !!it && !it.pager);
      if (it && it.pager) { this.card.classList.remove('show'); return; }
      if (it) {
        const s = it.site;
        let host = ''; try { host = new URL(s.url).hostname.replace(/^www\./, ''); } catch (e) { }
        this.card.querySelector('.card-name').textContent = s.name;
        this.card.querySelector('.card-desc').textContent = s.desc || '';
        this.card.querySelector('.card-host').textContent = host;
        this.card.querySelector('.card-go').textContent = s.url ? (this.touch ? '再点一次前往 ↗' : '前往 ↗') : '敬请期待';
        this.card.classList.add('show');
        const r = it.el.getBoundingClientRect();
        this.particles && this.particles.burst(r.left + r.width / 2, r.top + r.height * 0.5, 12);
      } else this.card.classList.remove('show');
    }

    /* ---------- 每帧 ---------- */
    frame(dt, dynamic) {
      // 静态且交互已稳定时跳过逐帧 DOM 写入与 3D 计算；鼠标/悬浮/翻页会唤醒
      const moved = this.mouse[0] !== this._lm[0] || this.mouse[1] !== this._lm[1];
      this._lm = [this.mouse[0], this.mouse[1]];
      if (!dynamic && !moved && !this.hover && !this.leaving.length && this.time > 2.6 &&
          this.items.every(it => Math.abs(it.h) < 0.002 && Math.abs(it.sp) < 0.002 && Math.abs(it.sv) < 0.002)) {
        this.time += dt;
        return;
      }
      this.time += dt;
      const mx = this.mouse[0] - 0.5, my = this.mouse[1] - 0.5;
      const k = 1 - Math.pow(0.0005, dt);
      const hov = this.hover, float = dynamic ? 1 : 0.15;
      const F = this.focal, dockTop = this._dockTop || 0;
      const all = this.items.concat(this.leaving);
      this.tris = [];
      for (let i = all.length - 1; i >= 0; i--) {
        const it = all[i], slot = it.slot;
        // 入场 / 离场进度
        let e = clamp((this.time - it.enterAt) / 0.95, 0, 1);
        e = 1 - Math.pow(1 - e, 3) + Math.sin(e * Math.PI) * 0.06;
        let l = it.leaveAt != null ? clamp((this.time - it.leaveAt) / 0.7, 0, 1) : 0;
        if (it.leaveAt != null && l >= 1) {
          this._remove(it); this.leaving.splice(this.leaving.indexOf(it), 1); continue;
        }
        const le = l * l;
        const isH = hov === it;
        it.h += ((isH ? 1 : 0) - it.h) * k * 0.45;
        const sdt = Math.min(dt, 1 / 30);
        it.sv += (((isH ? 1 : 0) - it.sp) * 190 - it.sv * 15) * sdt;
        it.sp += it.sv * sdt;
        let px = 0, py = 0;
        if (hov && !hov.pager && !isH) {
          const dx = slot.x - hov.slot.x, dy = slot.y - hov.slot.y, d = Math.hypot(dx, dy) || 1;
          const f = Math.max(0, 1 - d / (hov.slot.size * 1.9)) * 30;
          px = dx / d * f; py = dy / d * f;
        }
        it.push[0] += (px - it.push[0]) * k * 0.4; it.push[1] += (py - it.push[1]) * k * 0.4;
        const fy = Math.sin(this.time * 0.9 + it.phase) * 6 * float;
        let x = slot.x - mx * 26 * slot.depth + it.push[0];
        let y = slot.y - my * 12 * slot.depth + fy - it.h * 22 + it.push[1];
        // 从透视焦点飞入
        x = lerp(F[0], x, e); y = lerp(F[1] + 40, y, e);
        let z = -1300 * (1 - e);
        let rx = slot.rx * (1 - it.h * 0.8) + 70 * (1 - e);
        let rz = slot.rz * (1 - it.h * 0.8) + it.spin * 70 * (1 - e);
        let ry = slot.ry * (1 - it.h * 0.8);
        // 飞出：朝镜头方向散开
        if (l > 0) {
          const ox = slot.x - F[0], oy = slot.y - F[1], ol = Math.hypot(ox, oy) || 1;
          x += ox / ol * 420 * le; y += oy / ol * 260 * le - 80 * le;
          z += 950 * le; rx -= 60 * le; rz += it.spin * 80 * le;
        }
        const sc = (1 + it.h * 0.26) * (hov && !hov.pager && !isH ? 0.93 : 1);
        const op = clamp(e * 1.4, 0, 1) * (1 - le);
        const E = it.E, ox = pct(it.g.c[0]) / 100 * E, oy = pct(it.g.c[1]) / 100 * E;
        const st = it.el.style;
        st.transform = `translate3d(${(x - ox).toFixed(1)}px,${(y - oy).toFixed(1)}px,${z.toFixed(0)}px) rotate(${rz.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
        st.opacity = op.toFixed(3);
        st.visibility = op < 0.01 ? 'hidden' : 'visible';
        // 内层：待机轻摆 + 悬浮朝向鼠标
        const irx = isH ? -it.tilt[1] * 30 : Math.sin(this.time * 0.7 + it.phase) * 8 * float + my * 8;
        const iry = isH ? it.tilt[0] * 36 : Math.sin(this.time * 0.55 + it.phase * 1.7) * 12 * float - mx * 12;
        it.rx += (irx - it.rx) * k * 0.25; it.ry += (iry - it.ry) * k * 0.25;
        st.setProperty('--h', it.h.toFixed(3));
        st.setProperty('--s', Math.max(-0.2, it.sp).toFixed(3));
        st.setProperty('--rx', it.rx.toFixed(2) + 'deg');
        st.setProperty('--ry', it.ry.toFixed(2) + 'deg');
        // 立牌：按相同透视投影位置，但始终正对屏幕
        const P = 1100, O = this.origin, ps = P / Math.max(80, P - z);
        const qx = O[0] + (x - O[0]) * ps, qy = O[1] + (y - O[1]) * ps;
        const ss = it.stand.style;
        ss.transform = `translate3d(${(qx - ox).toFixed(1)}px,${(qy - oy).toFixed(1)}px,0) rotate(${(Math.sin(this.time * 0.8 + it.phase) * 1.5 * float).toFixed(2)}deg) scale(${(sc * ps).toFixed(3)})`;
        ss.opacity = op.toFixed(3);
        ss.visibility = st.visibility;
        ss.setProperty('--s', Math.max(-0.2, it.sp).toFixed(3));
        it.stand.classList.toggle('dim', !!hov && !hov.pager && !isH);
        // 给着色器的屏幕三角形（用于折射）
        if (op > 0.05 && this.tris.length < 9) {
          const cr = Math.cos(rz * Math.PI / 180), sr = Math.sin(rz * Math.PI / 180);
          const ky = Math.cos((rx + it.rx) * Math.PI / 180), kx = Math.cos((ry + it.ry) * Math.PI / 180);
          const f = E / VB.size * sc * ps;
          const v = it.g.pts.map(p => {
            const lx = (p[0] - it.g.c[0]) * f * kx, ly = (p[1] - it.g.c[1]) * f * ky;
            return [(qx + lx * cr - ly * sr) / innerWidth, (dockTop + qy + lx * sr + ly * cr) / innerHeight];
          });
          this.tris.push({ v, a: op, h: it.h });
        }
        it.stand.classList.toggle('is-hover', isH);
        // 名称
        const lo = (pct(it.g.maxY) - pct(it.g.c[1])) / 100 * E * sc * Math.cos(slot.rx * Math.PI / 180) + 8;
        it.label.style.transform = `translate3d(${x.toFixed(1)}px,${(y + lo).toFixed(1)}px,0) translateX(-50%)`;
        it.label.style.opacity = (clamp(e * 1.4 - 0.4, 0, 1) * (1 - l) * (1 - it.h) * (hov && !hov.pager && !isH ? 0.55 : 1)).toFixed(3);
        if (isH && !it.pager) {
          // 提示卡放在立绘顶部上方，居中对齐，不遮挡立绘
          const r = it.el.getBoundingClientRect();
          let topPx = r.top;
          const img = it.stand.querySelector('.art.a0 img');
          if (img) { const ir = img.getBoundingClientRect(); if (ir.height > 4) topPx = Math.min(topPx, ir.top + ir.height * 0.04); }
          const cw = this.card.offsetWidth, ch = this.card.offsetHeight, W0 = this.root.clientWidth;
          let cx = r.left + r.width / 2 - cw / 2, cy = topPx - dockTop - ch - 10;
          if (dockTop + cy < 76) cy = 76 - dockTop;
          cx = clamp(cx, 10, W0 - cw - 10);
          this.card.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;
        }
      }
    }
  }

  W.Shards = Shards;
  W.ICONS = ICONS;
})();

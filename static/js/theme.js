/* 主题色提取：从海报 / 视频帧中取出主色、副色，并平滑过渡到 CSS 变量 */
(function () {
  const W = window.X7BB = window.X7BB || {};

  function rgb2hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0; const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }
  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    if (s === 0) return [l * 255, l * 255, l * 255];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
  }
  function hex2rgb(hex) {
    const m = hex.replace('#', '');
    const n = parseInt(m.length === 3 ? m.split('').map(c => c + c).join('') : m, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  const cvs = document.createElement('canvas');
  cvs.width = 96; cvs.height = 54;
  const ctx = cvs.getContext('2d', { willReadFrequently: true });

  /* 返回 {accent:[h,s,l], second:[h,s,l]}；读取失败（file:// 跨域）返回 null */
  function extract(source) {
    try {
      ctx.clearRect(0, 0, 96, 54);
      ctx.drawImage(source, 0, 0, 96, 54);
      const d = ctx.getImageData(0, 0, 96, 54).data;
      const BINS = 36, hist = new Float32Array(BINS), acc = [];
      for (let i = 0; i < BINS; i++) acc.push([0, 0, 0, 0]);
      for (let i = 0; i < d.length; i += 4) {
        const [h, s, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]);
        if (l < 0.12 || l > 0.94 || s < 0.18) continue;
        const w = s * s * (1 - Math.abs(l - 0.55) * 1.4);
        if (w <= 0) continue;
        const b = Math.floor(h / 10) % BINS;
        hist[b] += w; acc[b][0] += d[i] * w; acc[b][1] += d[i + 1] * w; acc[b][2] += d[i + 2] * w; acc[b][3] += w;
      }
      // 平滑直方图
      const sm = new Float32Array(BINS);
      for (let i = 0; i < BINS; i++) sm[i] = hist[i] * 0.5 + hist[(i + 1) % BINS] * 0.25 + hist[(i + BINS - 1) % BINS] * 0.25;
      let b1 = 0; for (let i = 1; i < BINS; i++) if (sm[i] > sm[b1]) b1 = i;
      let b2 = -1;
      for (let i = 0; i < BINS; i++) {
        const dist = Math.min(Math.abs(i - b1), BINS - Math.abs(i - b1));
        if (dist < 5) continue;
        if (b2 < 0 || sm[i] > sm[b2]) b2 = i;
      }
      if (sm[b1] <= 0) return null;
      const col = b => { const a = acc[b]; return a[3] > 0 ? rgb2hsl(a[0] / a[3], a[1] / a[3], a[2] / a[3]) : null; };
      const c1 = col(b1) || [205, 0.7, 0.6];
      let c2 = b2 >= 0 && sm[b2] > sm[b1] * 0.12 ? col(b2) : null;
      if (!c2) c2 = [(c1[0] + 40) % 360, c1[1], c1[2]];
      return { accent: c1, second: c2 };
    } catch (e) {
      return null;
    }
  }

  /* 把原始主色规范成适合 UI 的一组色 */
  function palette(raw) {
    const [h1, s1] = raw.accent, [h2, s2] = raw.second;
    const S1 = Math.min(0.95, Math.max(0.72, s1 * 1.25));
    const S2 = Math.min(0.9, Math.max(0.6, s2 * 1.2));
    return {
      accent: hsl2rgb(h1, S1, 0.66),   // 主强调色（亮）
      accent2: hsl2rgb(h2, S2, 0.68),  // 副强调色
      deep: hsl2rgb(h1, Math.min(0.7, S1), 0.07), // 背景深色
      glow: hsl2rgb(h1, 1, 0.84),
      crystal: hsl2rgb(h1 * 0.6 + 208 * 0.4, 0.96, 0.52),   // 晶体主色：更饱和，偏向冰蓝
      crystalHi: hsl2rgb(h1 * 0.5 + 200 * 0.5, 1, 0.82),
      hue: h1
    };
  }

  function fromHex(hex) {
    const [h, s] = rgb2hsl(...hex2rgb(hex));
    return { accent: [h, s, 0.6], second: [(h + 36) % 360, s, 0.6] };
  }

  /* ---- 平滑过渡 ---- */
  const root = document.documentElement;
  let cur = null, target = null;
  const lerp = (a, b, t) => a + (b - a) * t;
  function apply(p) {
    const f = c => c.map(v => Math.round(v)).join(',');
    root.style.setProperty('--accent-rgb', f(p.accent));
    root.style.setProperty('--accent2-rgb', f(p.accent2));
    root.style.setProperty('--deep-rgb', f(p.deep));
    root.style.setProperty('--glow-rgb', f(p.glow));
    root.style.setProperty('--crystal-rgb', f(p.crystal));
    root.style.setProperty('--crystal-hi-rgb', f(p.crystalHi));
  }
  function set(p, instant) {
    target = p;
    if (!cur || instant) { cur = JSON.parse(JSON.stringify(p)); apply(cur); }
  }
  function tick(dt) {
    if (!cur || !target) return;
    const t = 1 - Math.pow(0.02, dt); // 约 1 秒收敛
    let moving = false;
    ['accent', 'accent2', 'deep', 'glow', 'crystal', 'crystalHi'].forEach(k => {
      for (let i = 0; i < 3; i++) {
        const v = lerp(cur[k][i], target[k][i], t);
        if (Math.abs(v - target[k][i]) > 0.3) moving = true;
        cur[k][i] = v;
      }
    });
    if (moving) apply(cur);
  }

  W.theme = {
    extract, palette, fromHex, set, tick,
    current: () => cur,
    DEFAULT: palette({ accent: [212, 0.8, 0.6], second: [262, 0.6, 0.6] })
  };
})();

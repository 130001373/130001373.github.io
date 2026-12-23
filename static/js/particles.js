/* 浮游光尘 / 星点 / 流光 —— Canvas 2D 粒子层 */
(function () {
  const W = window.X7BB = window.X7BB || {};

  class Particles {
    constructor(canvas) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.parts = []; this.bursts = []; this.streaks = [];
      this.mouse = [0.5, 0.5];
      this.resize();
      this.sprite = this._sprite();
    }
    _sprite() {
      const s = document.createElement('canvas'); s.width = s.height = 64;
      const g = s.getContext('2d');
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.18, 'rgba(255,255,255,0.75)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0.14)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      return s;
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1);
      this.dpr = dpr;
      this.w = this.c.clientWidth; this.h = this.c.clientHeight;
      this.c.width = this.w * dpr; this.c.height = this.h * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(60, (this.w * this.h) / 11000));
      while (this.parts.length < target) this.parts.push(this._new(true));
      this.parts.length = target;
    }
    _new(init) {
      const depth = Math.random();
      return {
        x: Math.random() * this.w,
        y: init ? Math.random() * this.h : this.h + 10,
        r: 0.6 + depth * 2.6,
        vy: -(6 + depth * 22),
        vx: (Math.random() - 0.5) * 6,
        tw: Math.random() * Math.PI * 2,
        ts: 0.8 + Math.random() * 2.5,
        depth,
        hue: Math.random() < 0.25 ? 1 : 0,
        star: Math.random() < 0.12
      };
    }
    burst(x, y, n) {
      for (let i = 0; i < (n || 26); i++) {
        const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 260;
        this.bursts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 1, r: 1 + Math.random() * 2.4, star: Math.random() < 0.3 });
      }
    }
    frame(dt, dynamic) {
      // 静态无特效时降到 20fps 更新，肉眼无差、Canvas2D 开销减 2/3
      if (!dynamic && !this.bursts.length && !this.streaks.length) {
        this._idleAcc = (this._idleAcc || 0) + dt;
        if (this._idleAcc < 1 / 20) return;
        dt = this._idleAcc; this._idleAcc = 0;
      } else this._idleAcc = 0;
      const ctx = this.ctx, th = W.theme.current() || W.theme.DEFAULT;
      const a = th.accent.map(Math.round).join(','), b = th.accent2.map(Math.round).join(','), gl = th.glow.map(Math.round).join(',');
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.globalCompositeOperation = 'lighter';
      const speed = dynamic ? 1 : 0.15;
      const mx = (this.mouse[0] - 0.5), my = (this.mouse[1] - 0.5);
      for (const p of this.parts) {
        p.y += p.vy * dt * speed; p.x += (p.vx + Math.sin(p.tw * 0.3) * 4) * dt * speed;
        p.tw += p.ts * dt;
        if (p.y < -12 || p.x < -20 || p.x > this.w + 20) Object.assign(p, this._new(false));
        const fadeTop = Math.min(1, p.y / (this.h * 0.35));
        const alpha = (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(p.tw))) * (0.25 + p.depth * 0.75) * Math.max(0, fadeTop);
        const x = p.x - mx * 30 * p.depth, y = p.y - my * 20 * p.depth;
        const s = p.r * 6;
        ctx.globalAlpha = alpha;
        ctx.drawImage(this.sprite, x - s / 2, y - s / 2, s, s);
        ctx.fillStyle = `rgba(${p.hue ? b : a},${alpha * 0.9})`;
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(x, y, p.r * 0.55, 0, 6.283); ctx.fill();
        if (p.star && alpha > 0.5) this._star(x, y, p.r * 5 * alpha, `rgba(${gl},${alpha * 0.8})`);
      }
      // 流星：亮头 + 渐细的长尾 + 碎屑
      this.nextMeteor = (this.nextMeteor == null ? 1.2 : this.nextMeteor) - dt * (dynamic ? 1 : 0);
      if (this.nextMeteor <= 0) {
        this.nextMeteor = 1.6 + Math.random() * 3.2;
        const fromRight = Math.random() < 0.72;
        const ang = (fromRight ? Math.PI * (0.80 + Math.random() * 0.08) : Math.PI * (0.12 + Math.random() * 0.08));
        const sp = 900 + Math.random() * 700;
        this.streaks.push({
          x: fromRight ? this.w * (0.45 + Math.random() * 0.6) : this.w * (-0.1 + Math.random() * 0.4),
          y: this.h * (-0.05 + Math.random() * 0.45),
          vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          t: 0, life: 0.7 + Math.random() * 0.8, len: 160 + Math.random() * 260, w: 1.4 + Math.random() * 1.6, sparks: []
        });
      }
      for (let i = this.streaks.length - 1; i >= 0; i--) {
        const m = this.streaks[i];
        m.t += dt; m.x += m.vx * dt; m.y += m.vy * dt;
        const k = m.t / m.life;
        if (k >= 1 && !m.sparks.length) { this.streaks.splice(i, 1); continue; }
        const env = k < 1 ? Math.sin(Math.min(1, k) * Math.PI) : 0;
        const sp = Math.hypot(m.vx, m.vy), dx = m.vx / sp, dy = m.vy / sp;
        if (k < 1) {
          const L = m.len * (0.4 + 0.6 * Math.min(1, k * 3));
          const tx = m.x - dx * L, ty = m.y - dy * L, nx = -dy, ny = dx;
          const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
          g.addColorStop(0, `rgba(255,255,255,${0.95 * env})`);
          g.addColorStop(0.12, `rgba(${gl},${0.7 * env})`);
          g.addColorStop(0.5, `rgba(${a},${0.25 * env})`);
          g.addColorStop(1, `rgba(${a},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(m.x + nx * m.w, m.y + ny * m.w);
          ctx.lineTo(tx, ty);
          ctx.lineTo(m.x - nx * m.w, m.y - ny * m.w);
          ctx.closePath(); ctx.fill();
          // 外层辉光
          ctx.globalAlpha = env * 0.35;
          ctx.strokeStyle = g; ctx.lineWidth = m.w * 5; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - dx * L * 0.45, m.y - dy * L * 0.45); ctx.stroke();
          ctx.globalAlpha = env;
          const hs = 26 * (0.6 + 0.4 * env);
          ctx.drawImage(this.sprite, m.x - hs / 2, m.y - hs / 2, hs, hs);
          ctx.globalAlpha = 1;
          if (Math.random() < 0.6) m.sparks.push({ x: m.x - dx * 6, y: m.y - dy * 6, vx: m.vx * 0.05 + (Math.random() - 0.5) * 40, vy: m.vy * 0.05 + (Math.random() - 0.5) * 40, life: 0.5 + Math.random() * 0.5, t: 0 });
        }
        for (let j = m.sparks.length - 1; j >= 0; j--) {
          const q = m.sparks[j]; q.t += dt;
          if (q.t > q.life) { m.sparks.splice(j, 1); continue; }
          q.x += q.vx * dt; q.y += q.vy * dt;
          const al = (1 - q.t / q.life) * 0.8;
          ctx.fillStyle = `rgba(${gl},${al})`;
          ctx.beginPath(); ctx.arc(q.x, q.y, 0.9, 0, 6.283); ctx.fill();
        }
      }
      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const p = this.bursts[i];
        p.life -= dt * 1.5; if (p.life <= 0) { this.bursts.splice(i, 1); continue; }
        p.vx *= Math.pow(0.08, dt); p.vy = p.vy * Math.pow(0.08, dt) + 30 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const s = p.r * 7 * p.life;
        ctx.globalAlpha = p.life;
        ctx.drawImage(this.sprite, p.x - s / 2, p.y - s / 2, s, s);
        ctx.globalAlpha = 1;
        if (p.star) this._star(p.x, p.y, p.r * 6 * p.life, `rgba(${gl},${p.life})`);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    _star(x, y, r, color) {
      const ctx = this.ctx;
      ctx.strokeStyle = color; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
    }
  }
  W.Particles = Particles;
})();

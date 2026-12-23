/* ================================================================
 * 海报渲染器（WebGL）
 *  - 类似 Wallpaper Engine 的「静图转动态」：水流位移 + 风动摇曳 + 光泽流动
 *  - 鼠标视差 / 点击涟漪
 *  - 潮汐式转场
 *  - 直接兼容视频纹理
 * ================================================================ */
(function () {
  const W = window.X7BB = window.X7BB || {};

  const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex0, uTex1;
uniform vec2  uRes;
uniform vec4  uBox0, uBox1;          // 海报在屏幕中的位置（x, y, w, h；左上为原点，0~1）
uniform vec2  uFoc0, uFoc1;          // 画面重心（屏幕坐标）
uniform float uTime, uProgress, uWave, uHasNext, uFade, uTrans, uSweep;
uniform vec4  uVee;                  // V 形分界：尖端 x, 尖端 y, 左端 y, 右端 y（屏幕坐标，左上为原点）
uniform vec3  uCrystal, uCrystalHi;
uniform vec2  uTriV[27];
uniform vec2  uTriA[9];
uniform float uTriN;
uniform vec2  uMouse, uMouseVel;
uniform vec3  uDeep, uAccent, uGlow;
uniform vec4  uRip[6];

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
float asp(){ return uRes.x / uRes.y; }

/* ---------- 静图转动态的位移场（屏幕坐标） ---------- */
vec2 flowField(vec2 t, vec2 foc){
  if (uWave < 0.001) return vec2(0.0);
  float tm = uTime;
  float calm = smoothstep(0.05, 0.36, distance(t * vec2(asp(), 1.0), foc * vec2(asp(), 1.0)));
  calm = 0.35 + 0.65 * calm;
  vec2 q = vec2(fbm(t * 3.0 + vec2(tm * 0.05, tm * 0.03)), fbm(t * 3.0 + vec2(5.2 - tm * 0.04, 1.3 + tm * 0.05)));
  vec2 d = (q - 0.5) * 0.010;
  float sway = sin(t.y * 9.0 + tm * 1.1 + fbm(t * 2.0 + tm * 0.1) * 4.0) * 0.0030;
  sway *= (1.0 - smoothstep(0.05, 0.9, t.y)) * 0.7 + 0.3;
  d.x += sway;
  d += vec2(sin(t.y * 38.0 + tm * 2.1), cos(t.x * 34.0 + tm * 1.7)) * 0.0007;
  return d * calm * uWave;
}

vec2 ripples(vec2 t){
  vec2 d = vec2(0.0);
  for (int i = 0; i < 6; i++){
    vec4 r = uRip[i];
    if (r.w <= 0.0) continue;
    float age = uTime - r.z;
    if (age < 0.0 || age > 2.6) continue;
    vec2 dv = (t - r.xy) * vec2(asp(), 1.0);
    float dist = length(dv), front = age * 0.42;
    float band = exp(-pow((dist - front) * 16.0, 2.0));
    float amp = r.w * 0.018 * (1.0 - age / 2.6) * band;
    d += normalize(dv + 1e-5) * amp * sin((dist - front) * 60.0) / vec2(asp(), 1.0);
  }
  return d;
}

vec4 samplePoster(sampler2D tex, vec2 t, vec4 box, vec2 disp){
  float breathe = 1.0 - 0.016 * uWave * (0.5 + 0.5 * sin(uTime * 0.22));
  vec2 par = (uMouse - 0.5) * vec2(-0.014, -0.010) * min(uWave + 0.3, 1.0);
  vec2 c = box.xy + box.zw * vec2(0.5, 0.35);
  vec2 t2 = (t - c) * breathe * 0.975 + c + par + disp;
  vec2 tuv = (t2 - box.xy) / box.zw;
  float ca = length(disp) * 0.10 + 0.00035 * uWave;
  vec3 col;
  col.r = texture2D(tex, tuv + vec2(ca, 0.0)).r;
  col.g = texture2D(tex, tuv).g;
  col.b = texture2D(tex, tuv - vec2(ca, 0.0)).b;
  float sx = min(box.z, 1.0) < 0.999 ? 0.07 : 0.0005;   // 只有超宽屏两侧留白时才淡出
  float e = smoothstep(0.0, sx, tuv.x) * smoothstep(0.0, sx, 1.0 - tuv.x) * smoothstep(-0.001, 0.02, tuv.y) * step(tuv.y, 1.0);
  return vec4(col, e);
}

/* ---------- 真实感极光：底部发亮、向上拉丝、带褶皱 ---------- */
vec3 auroraCurtain(vec2 t, float y0, float slope, float xs, float seed){
  float x = t.x * xs + seed;
  float base = y0 + slope * t.x
             + 0.035 * sin(x * 2.3 + uTime * 0.12 + seed)
             + 0.05 * (fbm(vec2(x * 0.9 + uTime * 0.035, seed)) - 0.5);
  float dy = base - t.y;                      // >0：在底边之上
  if (dy < -0.02) return vec3(0.0);
  float edge = smoothstep(-0.012, 0.004, dy);
  float h = exp(-max(dy, 0.0) / 0.13);        // 往上衰减
  // 竖向光丝
  float fx = x * 22.0 + fbm(vec2(x * 3.0, uTime * 0.08)) * 6.0;
  float rays = pow(noise(vec2(fx, uTime * 0.25)), 2.2) * 0.9 + 0.25;
  rays *= 0.65 + 0.35 * noise(vec2(fx * 0.35 + 3.0, dy * 6.0 - uTime * 0.2));
  // 褶皱亮带
  float fold = 0.6 + 0.4 * sin(x * 7.0 + uTime * 0.3 + fbm(vec2(x * 2.0, uTime * 0.05)) * 5.0);
  float I = edge * h * rays * fold;
  float bottomGlow = exp(-pow(dy / 0.012, 2.0)) * 0.9;
  vec3 green = mix(vec3(0.25, 1.0, 0.65), uGlow, 0.35);
  vec3 cyan = mix(vec3(0.35, 0.85, 1.0), uAccent, 0.4);
  vec3 violet = mix(vec3(0.62, 0.38, 1.0), uAccent, 0.25);
  float k = clamp(dy / 0.22, 0.0, 1.0);
  vec3 c = mix(mix(green, cyan, smoothstep(0.0, 0.45, k)), violet, smoothstep(0.4, 1.0, k));
  return c * (I + bottomGlow * edge * rays);
}

/* ---------- 星点 ---------- */
float stars(vec2 px, float cell, float thr){
  vec2 g = px / cell, id = floor(g), f = fract(g) - 0.5;
  float h = hash(id);
  if (h < thr) return 0.0;
  vec2 o = vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5;
  float d = length(f - o * 0.7);
  float s = mix(0.035, 0.12, pow(hash(id + 1.9), 5.0));
  float tw = 0.55 + 0.45 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
  return smoothstep(s, 0.0, d) * tw * (0.5 + h);
}

/* 到 V 形分界线的有向距离（屏幕高度为单位，正值 = 在 V 之内/之上） */
vec2 veeDist(vec2 t, out vec2 u){
  vec2 s = vec2(asp(), 1.0);
  vec2 p = t * s, C = uVee.xy * s, A = vec2(0.0, uVee.z) * s, B = vec2(asp(), uVee.w);
  vec2 dA = C - A, dB = C - B;
  vec2 nA = normalize(vec2(dA.y, -dA.x)), nB = normalize(vec2(-dB.y, dB.x));
  u = vec2(dot(p - A, dA) / dot(dA, dA), dot(p - B, dB) / dot(dB, dB));   // 沿光带的位置：0 = 屏幕边缘，1 = V 尖
  return vec2(dot(p - A, nA), dot(p - B, nB));
}

/* 发光银河光带：宽而柔、沿方向拉丝、在 V 尖前自然收束 */
vec3 galaxyBeam(float d, float u, float side, vec2 t){
  if (u < -0.08 || u > 1.02) return vec3(0.0);
  float uc = clamp(u, 0.0, 1.0);
  float w = mix(0.085, 0.03, pow(uc, 1.3));                 // 外宽内窄
  float x = d + w * 0.25;
  float body = exp(-pow(x / w, 2.0));
  float inner = exp(-pow(x / (w * 0.38), 2.0));
  float halo = exp(-abs(x) / (w * 2.2));
  // 沿光带方向的细密拉丝（胶片划痕感）
  float fib = noise(vec2(u * 7.0 - uTime * 0.05 * side, x * 520.0));
  fib = 0.55 + 0.9 * pow(fib, 3.0);
  float cloud = fbm(vec2(u * 5.0 + uTime * 0.02 * side, x * 14.0 + side * 7.0));
  float dust = pow(noise(vec2(u * 260.0 + side * 17.0, x * 900.0)), 12.0) * 6.0;
  float fadeU = smoothstep(-0.08, 0.1, u) * (1.0 - smoothstep(0.82, 1.0, u));
  float lum = (body * fib * (0.55 + 0.7 * cloud) + inner * 0.55 + halo * 0.12 * (0.4 + cloud) + dust * body) * fadeU;
  vec3 c = mix(uCrystal, uCrystalHi, clamp(inner * 0.9 + body * 0.25, 0.0, 1.0));
  c = mix(c, vec3(1.0), inner * 0.25);
  return c * lum;
}

float fadeAt(vec2 t){
  float bottom = smoothstep(1.0, 0.38, t.y); bottom = bottom * bottom * (3.0 - 2.0 * bottom);
  float top = 1.0 - smoothstep(0.12, 0.0, t.y) * 0.35;
  vec2 vc = (vec2(t.x, 1.0 - t.y) - 0.5) * vec2(1.0, 1.25);
  float vig = 1.0 - smoothstep(0.35, 0.95, length(vc)) * 0.55;
  return bottom * top * vig;
}

/* 水晶玻璃：折射背后的画面（放大 + 边缘棱镜偏折 + 色散），叠加菲涅尔边光与流动反射 */
vec3 crystal(vec2 t, vec3 col){
  vec2 s = vec2(asp(), 1.0);
  for (int i = 0; i < 9; i++){
    if (float(i) >= uTriN) break;
    vec2 a = uTriV[i * 3], b = uTriV[i * 3 + 1], c = uTriV[i * 3 + 2];
    vec2 v0 = (b - a) * s, v1 = (c - a) * s, v2 = (t - a) * s;
    float d = v0.x * v1.y - v1.x * v0.y;
    if (abs(d) < 1e-6) continue;
    float w1 = (v2.x * v1.y - v1.x * v2.y) / d, w2 = (v0.x * v2.y - v2.x * v0.y) / d, w0 = 1.0 - w1 - w2;
    float bm = min(w0, min(w1, w2));
    if (bm < 0.0) continue;
    vec2 ctr = (a + b + c) / 3.0;
    float alpha = uTriA[i].x, hov = uTriA[i].y;
    // 边缘斜面：离边越近偏折越强
    float bevel = 1.0 - smoothstep(0.0, 0.2, bm);
    vec2 rel = t - ctr;
    vec2 refr = ctr + rel * (0.62 - 0.1 * hov) + vec2(0.0, -0.13) - rel * bevel * 0.35;
    float disp = 0.004 + bevel * 0.008;
    vec3 sc;
    sc.r = samplePoster(uTex0, refr + vec2(disp, 0.0), uBox0, vec2(0.0)).r;
    sc.g = samplePoster(uTex0, refr, uBox0, vec2(0.0)).g;
    sc.b = samplePoster(uTex0, refr - vec2(disp, 0.0), uBox0, vec2(0.0)).b;
    sc *= mix(0.55, 1.0, fadeAt(refr)) * (1.05 + hov * 0.25);
    vec3 glass = mix(col, sc, 0.62) + uAccent * 0.06;
    // 菲涅尔边光
    float rim = exp(-bm * 38.0);
    glass += mix(uGlow, vec3(1.0), 0.5) * rim * (0.35 + hov * 0.35);
    // 流动反射：随鼠标与时间移动的斜向高光带
    float diag = dot(rel * s, normalize(vec2(1.0, -1.4)));
    float sweep = (uMouse.x - 0.5) * 0.12 + sin(uTime * 0.35 + float(i) * 1.7) * 0.05;
    float spec = exp(-pow((diag - sweep) * 36.0, 2.0)) * 0.35 + exp(-pow((diag - sweep + 0.03) * 90.0, 2.0)) * 0.25;
    glass += vec3(1.0) * spec * (0.6 + hov * 0.6);
    col = mix(col, glass, alpha * smoothstep(0.0, 0.01, bm));
  }
  return col;
}

void main(){
  vec2 t = vec2(vUv.x, 1.0 - vUv.y);
  vec2 rip = ripples(t);
  vec2 mv = (t - uMouse) * vec2(asp(), 1.0);
  float md = length(mv);
  vec2 lens = -normalize(mv + 1e-5) * exp(-md * md * 40.0) * length(uMouseVel) * 0.02 * uWave / vec2(asp(), 1.0);

  vec2 d0 = flowField(t, uFoc0) + rip + lens;
  vec4 s0 = samplePoster(uTex0, t, uBox0, d0);
  vec3 col = s0.rgb; float edge = s0.a;

  if (uHasNext > 0.5){
    vec2 d1 = flowField(t, uFoc1) + rip + lens;
    if (uTrans < 0.5) {
      // 水波纹 + 叠化：从画面中心扩散的水波，同时新旧海报柔和交叠
      vec2 cv = (t - vec2(0.5, 0.45)) * vec2(asp(), 1.0);
      float r = length(cv), front = uProgress * 1.35;
      float ring = exp(-pow((r - front) * 7.0, 2.0)) * sin(uProgress * 3.14159);
      vec2 wv = normalize(cv + 1e-5) * ring * 0.022 * sin((r - front) * 42.0) / vec2(asp(), 1.0);
      float n = fbm(t * 3.0 + uTime * 0.2);
      float mask = smoothstep(0.0, 1.0, clamp(uProgress * 1.25 - 0.12 + (n - 0.5) * 0.18, 0.0, 1.0));
      vec4 c0 = samplePoster(uTex0, t, uBox0, d0 + wv);
      vec4 c1 = samplePoster(uTex1, t, uBox1, d1 + wv);
      col = mix(c0.rgb, c1.rgb, mask); edge = mix(c0.a, c1.a, mask);
      col += uGlow * ring * 0.08;
    } else {
      // 潮汐斜切
      float n = fbm(t * 4.0 + uTime * 0.3);
      float diag = t.x * 0.55 + t.y * 0.45;
      float wedge = uProgress * 1.6 - 0.3 - diag - (n - 0.5) * 0.35;
      float mask = smoothstep(0.0, 0.06, wedge);
      float rim = exp(-pow(wedge * 18.0, 2.0));
      vec2 push = vec2(0.03, 0.02) * rim + vec2(0.0, -0.05) * (1.0 - mask) * uProgress;
      vec4 c0 = samplePoster(uTex0, t, uBox0, d0 + push * 0.4);
      vec4 c1 = samplePoster(uTex1, t, uBox1, d1 - push * (1.0 - mask));
      col = mix(c0.rgb, c1.rgb, mask); edge = mix(c0.a, c1.a, mask);
      col += uAccent * rim * 0.9 + vec3(1.0) * rim * 0.25;
    }
  }

  // 光泽流动 + 斜向扫光
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  float caustic = uWave > 0.001 ? pow(fbm(t * vec2(6.0, 10.0) + vec2(uTime * 0.08, uTime * 0.12)), 3.0) : 0.0;
  col += col * caustic * smoothstep(0.5, 0.95, lum) * 0.35 * uWave;
  if (uSweep > 0.5) {
    float sweep = fract(uTime * 0.045);
    float sband = exp(-pow(((t.x + t.y * 0.6) - (sweep * 2.6 - 0.6)) * 5.0, 2.0));
    col += uAccent * sband * 0.06 * uWave;
  }

  // 融入深色背景：底部渐隐、四周暗角、顶部压暗（与初版一致）
  float bottom = smoothstep(1.0, 0.38, t.y); bottom = bottom * bottom * (3.0 - 2.0 * bottom);
  float top = 1.0 - smoothstep(0.12, 0.0, t.y) * 0.35;
  vec2 vc = (vec2(t.x, 1.0 - t.y) - 0.5) * vec2(1.0, 1.25);
  float vig = 1.0 - smoothstep(0.35, 0.95, length(vc)) * 0.55;
  float k = bottom * top * vig;
  col = mix(uDeep, col, k * edge);

  // 水晶碎片的折射与反射
  if (uTriN > 0.5) col = crystal(t, col);

  // 底部淡淡的星点
  vec2 px = t * uRes;
  float st = stars(px, 13.0 * uRes.y / 1080.0, 0.93) + stars(px + 57.0, 31.0 * uRes.y / 1080.0, 0.86) * 0.8;
  col += mix(uGlow, vec3(1.0), 0.6) * st * (1.0 - k) * 0.55;

  // 极光：左下角升起的光幕 + 右上角挂在夜空里的一层（都很淡）
  float live = 0.55 + 0.45 * min(uWave + 0.4, 1.0);
  vec3 au = auroraCurtain(t, 1.03, -0.5, 2.6, 1.7) * smoothstep(0.46, 0.04, t.x);
  au += auroraCurtain(t, 1.1, -0.42, 3.6, 5.3) * smoothstep(0.4, 0.02, t.x) * 0.55;
  vec3 au2 = auroraCurtain(t, 0.34, -0.22, 3.0, 9.1) * smoothstep(0.7, 1.0, t.x) * smoothstep(0.0, 0.06, t.y);
  col += (au * 0.6 * smoothstep(0.45, 0.8, t.y) + au2 * 0.32) * live;

  col *= uFade;
  col += (hash(t * uRes + uTime) - 0.5) / 255.0 * 2.0;
  gl_FragColor = vec4(col, 1.0);
}`;

  class PosterGL {
    constructor(canvas) {
      this.canvas = canvas;
      const opts = { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' };
      const gl = canvas.getContext('webgl2', opts) || canvas.getContext('webgl', opts);
      if (!gl) throw new Error('WebGL 不可用');
      this.gl = gl;
      this.prog = this._program(VERT, FRAG);
      gl.useProgram(this.prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(this.prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {};
      ['uTex0', 'uTex1', 'uRes', 'uBox0', 'uBox1', 'uFoc0', 'uFoc1', 'uTime', 'uProgress', 'uWave', 'uHasNext',
        'uFade', 'uTrans', 'uSweep', 'uTriV', 'uTriA', 'uTriN', 'uVee', 'uCrystal', 'uCrystalHi', 'uMouse', 'uMouseVel', 'uDeep', 'uAccent', 'uGlow', 'uRip'].forEach(n => this.u[n] = gl.getUniformLocation(this.prog, n));
      this.tex = [this._texture(), this._texture()];
      this.layers = [null, null];     // {source, w, h, focus, video, wave}
      this.progress = 0; this.transitioning = false;
      this.wave = 1; this.waveTarget = 1;
      this.fade = 0;
      this.mouse = [0.5, 0.5]; this.mouseS = [0.5, 0.5]; this.vel = [0, 0];
      this.rips = []; for (let i = 0; i < 6; i++) this.rips.push([0, 0, -10, 0]);
      this.ripIdx = 0;
      this.time = 0;
      this.deep = [0.03, 0.05, 0.1]; this.accent = [0.5, 0.75, 1]; this.glow = [0.8, 0.9, 1];
      this.vee = [0.5, 0.64, 0.2, 0.14]; this.crystal = [0.15, 0.55, 1]; this.crystalHi = [0.7, 0.9, 1];
      this.resize();
    }
    _program(vs, fs) {
      const gl = this.gl;
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    }
    _texture() {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 12, 24, 255]));
      return t;
    }
    /* 上传纹理；file:// 下跨域会抛 SecurityError */
    _upload(slot, source) {
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.tex[slot]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr || 1.0);
      const w = Math.round(this.canvas.clientWidth * dpr), h = Math.round(this.canvas.clientHeight * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
      this.gl.viewport(0, 0, w, h);
      this.dirty = true;
    }
    /* layer: {source: HTMLImageElement|HTMLVideoElement, focus, wave} */
    show(layer, animate) {
      const size = layer.source.videoWidth
        ? [layer.source.videoWidth, layer.source.videoHeight]
        : [layer.source.naturalWidth || layer.source.width, layer.source.naturalHeight || layer.source.height];
      const L = Object.assign({}, layer, { w: size[0] || 16, h: size[1] || 9, video: !!layer.source.videoWidth || layer.source.tagName === 'VIDEO' });
      if (!this.layers[0] || !animate) {
        this._upload(0, layer.source);
        this.layers[0] = L; this.layers[1] = null; this.transitioning = false;
      } else {
        if (this.transitioning) this._finish();
        this._upload(1, layer.source);
        this.layers[1] = L; this.progress = 0; this.transitioning = true;
      }
      this.waveTargetLayer = L.wave == null ? 1 : L.wave;
      this.dirty = true;
    }
    _finish() {
      // 交换纹理：下一张变当前
      const t = this.tex[0]; this.tex[0] = this.tex[1]; this.tex[1] = t;
      const old = this.layers[0];
      this.layers[0] = this.layers[1]; this.layers[1] = null;
      this.transitioning = false; this.progress = 0;
      if (old && old.video && old.source !== this.layers[0].source) { try { old.source.pause(); } catch (e) { } }
      if (this.onTransitionEnd) this.onTransitionEnd();
    }
    ripple(x, y, strength) {
      this.rips[this.ripIdx] = [x, y, this.time, strength == null ? 1 : strength];
      this.ripIdx = (this.ripIdx + 1) % 6;
      this.dirty = true;
    }
    setMouse(x, y) { this.mouse[0] = x; this.mouse[1] = y; this.dirty = true; }
    setDynamic(on) { this.dynamic = on; this.dirty = true; }
    setColors(th) {
      const n = c => c.map(v => v / 255);
      this.deep = n(th.deep); this.accent = n(th.accent); this.glow = n(th.glow);
      if (th.crystal) { this.crystal = n(th.crystal); this.crystalHi = n(th.crystalHi); }
      this.dirty = true;
    }
    /* 海报在屏幕上的摆放：横屏铺满宽度（超宽屏除外），竖屏铺满海报区域 */
    box(Lr) {
      const A = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight), ir = Lr.w / Lr.h;
      const f = Lr.focus || [0.5, 0.4];
      let x0 = 0, y0 = 0, bw = 1, bh = A / ir;
      if (A >= 1) {
        if (bh >= 1) y0 = -(bh - 1) * Math.min(1, Math.max(0, (f[1] - 0.15) / 0.6));
        else { bh = 1; bw = ir / A; x0 = (1 - bw) / 2; }          // 超宽屏：高度铺满，两侧淡出
      } else {
        const V = 1;
        bh = V; bw = V * ir / A; x0 = -(bw - 1) * Math.min(1, Math.max(0, f[0]));
      }
      return [x0, y0, bw, bh];
    }

    frame(dt) {
      const gl = this.gl;
      this.time += dt;
      // 平滑鼠标
      const px = this.mouseS[0], py = this.mouseS[1];
      const k = 1 - Math.pow(0.001, dt);
      this.mouseS[0] += (this.mouse[0] - this.mouseS[0]) * k * 0.35;
      this.mouseS[1] += (this.mouse[1] - this.mouseS[1]) * k * 0.35;
      this.vel[0] += ((this.mouseS[0] - px) / Math.max(dt, 1e-3) - this.vel[0]) * 0.15;
      this.vel[1] += ((this.mouseS[1] - py) / Math.max(dt, 1e-3) - this.vel[1]) * 0.15;
      const wt = this.dynamic ? (this.waveTargetLayer == null ? 1 : this.waveTargetLayer) * (this.gain == null ? 1 : this.gain) : 0;
      this.wave += (wt - this.wave) * (1 - Math.pow(0.05, dt));
      this.fade += (1 - this.fade) * (1 - Math.pow(0.12, dt));

      if (this.transitioning) {
        this.progress += dt / (this.transition === 'tide' ? 1.6 : 1.9);
        if (this.progress >= 1) this._finish();
      }
      // 视频纹理逐帧更新
      for (let i = 0; i < 2; i++) {
        const L = this.layers[i];
        if (L && L.video && L.source.readyState >= 2) {
          gl.bindTexture(gl.TEXTURE_2D, this.tex[i]);
          try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, L.source); } catch (e) { }
          if (!L.w || L.w < 20) { L.w = L.source.videoWidth; L.h = L.source.videoHeight; }
        }
      }
      const L0 = this.layers[0]; if (!L0) return;
      // 按需渲染：静态且无交互时跳过全屏 shader 重绘（鼠标/悬浮/切图/主题变化会唤醒）
      if (this._lastTris !== this.tris) { this._lastTris = this.tris; this.dirty = true; }
      const activeRip = this.rips.some(r => r[3] > 0 && this.time - r[2] < 2.6);
      const mouseMoving = Math.abs(this.mouse[0] - this.mouseS[0]) + Math.abs(this.mouse[1] - this.mouseS[1]) > 0.0004
        || Math.abs(this.vel[0]) + Math.abs(this.vel[1]) > 0.002;
      const needFrame = this.dirty || this.dynamic || this.transitioning || this.fade < 0.999
        || Math.abs(this.wave - wt) > 0.001 || activeRip || mouseMoving || L0.video;
      if (!needFrame) return;
      this.dirty = false;
      const L1 = this.layers[1] || L0;
      gl.useProgram(this.prog);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[0]); gl.uniform1i(this.u.uTex0, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tex[1]); gl.uniform1i(this.u.uTex1, 1);
      gl.uniform2f(this.u.uRes, this.canvas.width, this.canvas.height);
      const b0 = this.box(L0), b1 = this.box(L1);
      gl.uniform4f(this.u.uBox0, b0[0], b0[1], b0[2], b0[3]); gl.uniform4f(this.u.uBox1, b1[0], b1[1], b1[2], b1[3]);
      const f0 = L0.focus || [0.5, 0.4], f1 = L1.focus || [0.5, 0.4];
      gl.uniform2f(this.u.uFoc0, b0[0] + f0[0] * b0[2], b0[1] + f0[1] * b0[3]);
      gl.uniform2f(this.u.uFoc1, b1[0] + f1[0] * b1[2], b1[1] + f1[1] * b1[3]);
      const T = this.tris || [], tv = new Float32Array(54), ta = new Float32Array(18);
      T.slice(0, 9).forEach((q, i) => { q.v.forEach((p, j) => { tv[(i * 3 + j) * 2] = p[0]; tv[(i * 3 + j) * 2 + 1] = p[1]; }); ta[i * 2] = q.a; ta[i * 2 + 1] = q.h; });
      gl.uniform2fv(this.u.uTriV, tv); gl.uniform2fv(this.u.uTriA, ta); gl.uniform1f(this.u.uTriN, Math.min(9, T.length));
      gl.uniform1f(this.u.uTrans, this.transition === 'tide' ? 1 : 0);
      gl.uniform1f(this.u.uSweep, this.sweep ? 1 : 0);
      gl.uniform4f(this.u.uVee, this.vee[0], this.vee[1], this.vee[2], this.vee[3]);
      gl.uniform3fv(this.u.uCrystal, this.crystal); gl.uniform3fv(this.u.uCrystalHi, this.crystalHi);
      gl.uniform1f(this.u.uTime, this.time);
      const e = this.progress < 0.5 ? 2 * this.progress * this.progress : 1 - Math.pow(-2 * this.progress + 2, 2) / 2;
      gl.uniform1f(this.u.uProgress, e);
      gl.uniform1f(this.u.uHasNext, this.transitioning ? 1 : 0);
      gl.uniform1f(this.u.uWave, this.wave);
      gl.uniform1f(this.u.uFade, this.fade);
      gl.uniform2f(this.u.uMouse, this.mouseS[0], this.mouseS[1]);
      gl.uniform2f(this.u.uMouseVel, Math.min(Math.abs(this.vel[0]), 3), Math.min(Math.abs(this.vel[1]), 3));
      gl.uniform3fv(this.u.uDeep, this.deep); gl.uniform3fv(this.u.uAccent, this.accent); gl.uniform3fv(this.u.uGlow, this.glow);
      gl.uniform4fv(this.u.uRip, new Float32Array([].concat(...this.rips)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  W.PosterGL = PosterGL;
})();

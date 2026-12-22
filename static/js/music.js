/* ================================================================
 * 小七之家 · 音乐播放器
 * 歌单、封面、歌词、音频全部来自 Meting 接口。
 * 配色直接使用 theme.js 写入的 CSS 变量，跟随壁纸变化。
 * ================================================================ */
(function () {
  const W = window.X7BB;
  const LIST = []; // 
  const $ = s => document.querySelector(s);
  const btn = $('#btnMusic'), box = $('#player'), audio = $('#plAudio');
  if (!btn || !box) return;

  const MODES = [
    { key: 'shuffle', name: '随机播放' },
    { key: 'loop', name: '列表循环' },
    { key: 'one', name: '单曲循环' }
  ];
  const LRC_TIMEOUT = 10000;
  const st = {
    open: false, cur: -1, mode: 0, order: [], pos: 0, history: [],
    lyric: [], lyricIdx: -1, errors: 0, seeking: false, userPaused: false
  };
  const lrcCache = new Map();

  const fmt = t => { t = Math.max(0, t | 0); return (t / 60 | 0) + ':' + String(t % 60).padStart(2, '0'); };
  const pad2 = n => String(n).padStart(2, '0');
  const pref = (k, v) => W.store ? W.store.pref('music:' + k, v) : null;

  /* ---------------- 顺序 ---------------- */
  function shuffle(first) {
    const a = LIST.map((_, i) => i);
    for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
    if (first != null) { a.splice(a.indexOf(first), 1); a.unshift(first); }
    st.order = a; st.pos = 0;
  }
  function nextIndex(dir) {
    if (MODES[st.mode].key === 'shuffle') {
      if (dir < 0 && st.history.length > 1) { st.history.pop(); return st.history.pop(); }
      st.pos++;
      if (st.pos >= st.order.length) shuffle();
      return st.order[st.pos];
    }
    return (st.cur + dir + LIST.length) % LIST.length;
  }

  /* ---------------- 播放 ---------------- */
  function load(i, play) {
    const s = LIST[i]; if (!s) return;
    st.cur = i;
    st.history.push(i); if (st.history.length > 200) st.history.shift();
    audio.src = s.url;
    audio.preload = play ? 'auto' : 'metadata';
    renderNow(s, i);
    W.Boot?.track(loadLyric(s, i), .5);
    markList();
    setMedia(s);
    if (play) audio.play().catch(() => { });
  }
  function toggle() {
    if (st.cur < 0) { load(st.order[0], true); return; }
    st.userPaused = !audio.paused;
    if (audio.paused) audio.play().catch(() => { });
    else audio.pause();
  }
  function step(dir) { load(nextIndex(dir), true); }

  audio.addEventListener('play', () => { document.body.classList.add('music-on'); box.classList.add('playing'); $('#plPlay').setAttribute('aria-label', '暂停'); });
  audio.addEventListener('pause', () => { document.body.classList.remove('music-on'); box.classList.remove('playing'); $('#plPlay').setAttribute('aria-label', '播放'); });
  audio.addEventListener('playing', () => { st.errors = 0; box.classList.remove('stalled'); });
  audio.addEventListener('waiting', () => box.classList.add('stalled'));
  audio.addEventListener('ended', () => {
    if (MODES[st.mode].key === 'one') { audio.currentTime = 0; audio.play().catch(() => { }); }
    else step(1);
  });
  audio.addEventListener('error', () => {
    if (!audio.src) return;
    st.errors++;
    setLyricMsg('这首暂时无法播放，稍后切到下一首');
    // 连续失败时不无限跳，避免网络断开时狂刷请求
    if (st.errors <= 3) setTimeout(() => step(1), 1500);
  });
  audio.addEventListener('loadedmetadata', () => { $('#plDur').textContent = fmt(audio.duration); });
  audio.addEventListener('progress', () => {
    const d = audio.duration, b = audio.buffered;
    if (d && b.length) $('#plBuf').style.width = (b.end(b.length - 1) / d * 100) + '%';
  });
  audio.addEventListener('timeupdate', tick);

  function tick() {
    const d = audio.duration || (LIST[st.cur] ? LIST[st.cur].durationMs / 1000 : 0), t = audio.currentTime;
    const p = d ? t / d : 0;
    if (!st.seeking) setProg(p);
    $('#plCur').textContent = fmt(t);
    btn.style.setProperty('--mp', p.toFixed(4));
    syncLyric(t);
  }
  function setProg(p) {
    $('#plFill').style.width = (p * 100) + '%';
    $('#plKnob').style.left = (p * 100) + '%';
  }

  /* ---------------- 界面 ---------------- */
  function renderNow(s, i) {
    $('#plTitle').textContent = s.name;
    $('#plTitle').title = s.name;
    $('#plArtist').textContent = s.artist + (s.album && s.album !== s.name ? ' · ' + s.album : '');
    $('#plIdx').textContent = pad2(i + 1) + ' / ' + pad2(LIST.length);
    $('#plDur').textContent = fmt(s.durationMs / 1000);
    $('#plCur').textContent = '0:00';
    $('#plBuf').style.width = '0';
    setProg(0);
    btn.style.setProperty('--mp', 0);
    btn.title = '音乐（M）· ' + s.name;
    const img = $('#plCover');
    box.classList.remove('has-cover');
    W.Boot?.track(new Promise(resolve => {
      img.onload = () => { box.classList.add('has-cover'); resolve(); };
      img.onerror = resolve;
    }), .5);
    img.src = s.cover;
    box.style.setProperty('--cover', 'url("' + s.cover + '")');
  }

  function setMode(m) {
    st.mode = m;
    box.dataset.mode = MODES[m].key;
    $('#plMode').title = MODES[m].name;
    pref('mode', m);
  }

  /* 歌单列表 */
  const songs = $('#plSongs');
  function renderList() {
    const frag = document.createDocumentFragment();
    LIST.forEach((s, i) => {
      const li = document.createElement('li');
      li.dataset.i = i;
      li.tabIndex = 0;
      li.innerHTML = '<span class="n"></span><span class="t"><b></b><small></small></span><span class="d"></span>';
      li.querySelector('.n').textContent = pad2(i + 1);
      li.querySelector('b').textContent = s.name;
      li.querySelector('small').textContent = s.artist;
      li.querySelector('.d').textContent = fmt(s.durationMs / 1000);
      li._key = (s.name + ' ' + s.artist + ' ' + (s.album || '')).toLowerCase();
      frag.appendChild(li);
    });
    songs.appendChild(frag);
  }
  function markList() {
    const old = songs.querySelector('.on'); if (old) old.classList.remove('on');
    const li = songs.children[st.cur]; if (!li) return;
    li.classList.add('on');
    if (box.classList.contains('list-open')) li.scrollIntoView({ block: 'nearest' });
  }
  songs.addEventListener('click', e => {
    const li = e.target.closest('li'); if (!li) return;
    const i = +li.dataset.i;
    if (i === st.cur) { toggle(); return; }
    if (MODES[st.mode].key === 'shuffle') shuffle(i);
    load(i, true);
  });
  songs.addEventListener('keydown', e => { if (e.key === 'Enter') e.target.click(); });
  $('#plFind').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase();
    for (const li of songs.children) li.hidden = !!q && !li._key.includes(q);
  });
  function setList(open) {
    box.classList.toggle('list-open', open);
    $('#plListBtn').setAttribute('aria-expanded', open);
    if (open) markList();
  }

  /* ---------------- 歌词 ---------------- */
  const track = $('#plLyricTrack');
  function parseLrc(text) {
    const out = [];
    text.split(/\r?\n/).forEach(line => {
      const tags = [...line.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
      if (!tags.length) return;
      const words = line.replace(/\[[^\]]*\]/g, '').trim();
      if (!words) return;
      tags.forEach(m => out.push({ t: +m[1] * 60 + parseFloat(m[2].replace(':', '.')), s: words }));
    });
    return out.sort((a, b) => a.t - b.t);
  }
  function setLyricMsg(msg) {
    st.lyric = []; st.lyricIdx = -1;
    track.innerHTML = '';
    const p = document.createElement('p'); p.className = 'msg'; p.textContent = msg;
    track.appendChild(p);
    track.style.transform = 'none';
  }
  function renderLyric(lines) {
    st.lyric = lines; st.lyricIdx = -1;
    if (!lines.length) { setLyricMsg('纯音乐 · 请欣赏'); return; }
    track.innerHTML = '';
    const frag = document.createDocumentFragment();
    lines.forEach(l => { const p = document.createElement('p'); p.textContent = l.s; frag.appendChild(p); });
    track.appendChild(frag);
    syncLyric(audio.currentTime || 0);
  }
  async function loadLyric(s, i) {
    if (lrcCache.has(s.lrc)) { renderLyric(lrcCache.get(s.lrc)); return; }
    setLyricMsg('歌词加载中…');
    const ctl = window.AbortController ? new AbortController() : null;
    const timer = setTimeout(() => ctl && ctl.abort(), LRC_TIMEOUT);
    try {
      const r = await fetch(s.lrc, { signal: ctl && ctl.signal, mode: 'cors', credentials: 'omit' });
      if (!r.ok) throw new Error(r.status);
      const lines = parseLrc(await r.text());
      lrcCache.set(s.lrc, lines);
      if (st.cur === i) renderLyric(lines);
    } catch (e) {
      if (st.cur === i) setLyricMsg('歌词暂时无法加载');
    } finally { clearTimeout(timer); }
  }
  function syncLyric(t) {
    const L = st.lyric; if (!L.length) return;
    let k = -1, lo = 0, hi = L.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m].t <= t + 0.15) { k = m; lo = m + 1; } else hi = m - 1; }
    if (k === st.lyricIdx) return;
    const ps = track.children;
    if (ps[st.lyricIdx]) ps[st.lyricIdx].classList.remove('on');
    st.lyricIdx = k;
    const cur = ps[Math.max(0, k)];
    if (k >= 0 && cur) cur.classList.add('on');
    if (cur) {
      const boxH = track.parentNode.clientHeight;
      track.style.transform = 'translateY(' + (boxH / 2 - cur.offsetTop - cur.offsetHeight / 2) + 'px)';
    }
  }

  /* ---------------- 进度拖动 ---------------- */
  const bar = $('#plBar');
  function seekAt(x) {
    const r = bar.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - r.left) / r.width));
  }
  bar.addEventListener('pointerdown', e => {
    if (st.cur < 0) return;
    st.seeking = true; bar.setPointerCapture(e.pointerId); bar.classList.add('drag');
    setProg(seekAt(e.clientX));
  });
  bar.addEventListener('pointermove', e => { if (st.seeking) setProg(seekAt(e.clientX)); });
  const endSeek = e => {
    if (!st.seeking) return;
    st.seeking = false; bar.classList.remove('drag');
    const d = audio.duration || LIST[st.cur].durationMs / 1000;
    if (d) audio.currentTime = seekAt(e.clientX) * d;
  };
  bar.addEventListener('pointerup', endSeek);
  bar.addEventListener('pointercancel', endSeek);
  bar.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') audio.currentTime += 5;
    else if (e.key === 'ArrowLeft') audio.currentTime -= 5;
    else return;
    e.preventDefault(); e.stopPropagation();
  });

  /* ---------------- 音量 ---------------- */
  const vol = $('#plVol');
  function setVol(v, muted) {
    audio.volume = v; audio.muted = muted;
    vol.value = muted ? 0 : v;
    vol.style.setProperty('--v', muted ? 0 : v);
    box.classList.toggle('muted', muted || v === 0);
    pref('volume', v); pref('muted', muted);
  }
  vol.addEventListener('input', () => setVol(+vol.value, false));
  $('#plMute').addEventListener('click', () => setVol(audio.volume || 0.7, !audio.muted && audio.volume > 0));

  /* ---------------- 弹出层 ---------------- */
  function setOpen(open) {
    st.open = open;
    box.classList.toggle('open', open);
    box.setAttribute('aria-hidden', !open);
    btn.setAttribute('aria-expanded', open);
    if (open) {
      const panel = $('#panel');
      if (panel && panel.classList.contains('open')) $('#panelClose').click();
      requestAnimationFrame(() => syncLyric(audio.currentTime || 0));
    }
  }
  btn.addEventListener('click', () => setOpen(!st.open));
  $('#btnPanel').addEventListener('click', () => setOpen(false));
  document.addEventListener('pointerdown', e => {
    if (st.open && !box.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });

  $('#plPlay').addEventListener('click', toggle);
  $('#plPrev').addEventListener('click', () => step(-1));
  $('#plNext').addEventListener('click', () => step(1));
  $('#plMode').addEventListener('click', () => {
    setMode((st.mode + 1) % MODES.length);
    if (MODES[st.mode].key === 'shuffle') shuffle(st.cur < 0 ? null : st.cur);
  });
  $('#plListBtn').addEventListener('click', () => setList(!box.classList.contains('list-open')));

  window.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement && document.activeElement.tagName) &&
      document.activeElement.type !== 'range';
    if (e.key === 'Escape' && st.open) { setOpen(false); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'm') setOpen(!st.open);
    else if (st.open && e.key === ' ') { e.preventDefault(); toggle(); }
  });

  /* ---------------- 系统媒体控制 ---------------- */
  function setMedia(s) {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: s.name, artist: s.artist, album: s.album || '小七歌单',
      artwork: [{ src: s.cover, sizes: '512x512', type: 'image/webp' }]
    });
  }
  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler('play', () => audio.play().catch(() => { }));
      ms.setActionHandler('pause', () => audio.pause());
      ms.setActionHandler('previoustrack', () => step(-1));
      ms.setActionHandler('nexttrack', () => step(1));
    } catch (e) { }
  }

  /* ---------------- 启动 ---------------- */
  Promise.resolve(window.X7BB_PLAYLIST_READY || []).then(tracks => {
    if (!tracks || !tracks.length) { btn.hidden = true; return; }
    tracks.forEach(t => LIST.push(t));

    const m = pref('mode'); setMode(typeof m === 'number' && MODES[m] ? m : 0);
    const v = pref('volume'); setVol(typeof v === 'number' ? v : 0.6, !!pref('muted'));
    // 每次打开随机挑一首并默认播放；浏览器拦截有声自动播放时，等用户第一次点击 / 按键再开始
    shuffle();
    const first = MODES[st.mode].key === 'shuffle' ? st.order[0] : 0;
    load(first, false);
    st.history = [first];
    renderList();
    const kick = e => {
      off();
      if (st.userPaused || !audio.paused) return;
      if (e && e.target && e.target.closest && e.target.closest('#player')) return; // 播放器内的点击自己处理
      audio.play().catch(() => { });
    };
    const evs = ['pointerdown', 'keydown', 'touchend'];
    const off = () => evs.forEach(t => window.removeEventListener(t, kick, true));
    const startMusic = () => audio.play().then(off, () => evs.forEach(t => window.addEventListener(t, kick, true)));
    if (document.body.classList.contains('is-loading')) window.addEventListener('x7bb-entered', startMusic, { once: true });
    else startMusic();
  });
})();

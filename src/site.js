{
  /* メニュー（電話のダイヤル） */
  const menu = document.getElementById('menu');
  document.querySelector('[data-open]')?.addEventListener('click', () => menu.showModal());
  menu?.addEventListener('click', (e) => { if (e.target.closest('[data-close],a')) menu.close(); });

  /* プッシュ音。押したときだけ鳴らす */
  const LOW = [697, 770, 852, 941], HIGH = [1209, 1336, 1477], PAD = '123456789*0#';
  const pair = (k) => { const i = PAD.indexOf(k); return [LOW[Math.floor(i / 3)], HIGH[i % 3]]; };
  let ac;
  for (const b of document.querySelectorAll('[data-tone]')) b.addEventListener('click', () => {
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.();
      const g = ac.createGain(), t = ac.currentTime;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.01); g.gain.setValueAtTime(0.09, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.6); g.connect(ac.destination);
      for (const f of pair(b.dataset.tone)) { const o = ac.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + 0.62); }
    } catch { /* 音が使えない環境では何もしない */ }
    b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 320);
  });

  /* 求人を勤務地でしぼる */
  const fs = [...document.querySelectorAll('.filter button')];
  for (const f of fs) f.addEventListener('click', () => {
    fs.forEach((x) => x.setAttribute('aria-pressed', x === f));
    for (const li of document.querySelectorAll('.joblist li')) li.hidden = !!f.dataset.place && li.dataset.place !== f.dataset.place;
  });

  /* お問い合わせは見本。どこにも送らない */
  document.getElementById('contact-form')?.addEventListener('submit', (e) => { e.preventDefault(); const m = document.getElementById('c-msg'); m.textContent = m.dataset.msg; });

  /* 各ページの図の周波数。アプリの中の表示では文字だけ拡大されることがあり、トップの図の字（描いた絵なので拡大されない）と大きさがずれるので、12pxに戻す */
  for (const e of document.querySelectorAll('.hz')) { const h = e.getBoundingClientRect().height; if (h > 12.1) e.style.fontSize = (144 / h).toFixed(2) + 'px'; }

  /* ホームの図。減衰するプッシュ音 f(t) と、そのラプラス変換の大きさ |F(s)| を、同じ式から描く。
       f(t) = Σ e^(-a t) sin ωt      F(s) = Σ ω / ((s + a)² + ω²)
     奥行きが σ（手前の端が σ = 0、奥が左半平面）、横が jω。
     実数の信号なので正と負の周波数は鏡写しになる。描くのは正の側 0〜1700 Hz だけ。
     手前の断面は s = jω なので、フーリエ変換の大きさ |F(jω)| そのもの。a > 0 に保つので断面はいつも定義される。
     単位は Hz（s も a も ω も 2π で割った値）。高さはほぼ線形の目盛（低い所は |F| に比例、2026-12-31に対数から変更）。
     対数の目盛だと極のまわりが広い山になり、1/|s-p| で急に立つ極らしく見えない。 */
  const cv = document.getElementById('lap'), tag = document.getElementById('slice');
  if (cv) {
    const c = cv.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
    const knob = [...document.querySelectorAll('.knob')], read = [...document.querySelectorAll('[data-v]')].map((e) => [e, ...e.dataset.v]), now = document.querySelector('.now');
    const FMAX = 1700, SMAX = 500, NEAR = 38, FAR = 430, SKY = [21, 44, 77], GROUND = [11, 26, 45];
    const P = [{ f: 697, a: 60, tf: 697, ta: NEAR }, { f: 1209, a: 60, tf: 1209, ta: NEAR }]; // 極は s = -a ± jf
    let W = 0, H = 0, edge = 0, raf = 0, last = 0, seen = true, hold = 0, held = -1, hot = -1, yaw = 0, tyaw = 0, clock = 0, far = false, cur = 0; const trail = [];
    const sum = tag.parentNode.querySelector('.ls'); let rows = []; const side = [], glow = [1, 1]; // 左上の式の、行ごとの右端と上下
    const HALF = 0.75; // 式は組んだ大きさの4分の3で見せる（style.css の .ls と同じ値）
    const ORDER = '1590#73*8264';
    const mag = (s, f) => { // |F(s + jf)|
      let re = 0, im = 0;
      for (const p of P) { const x = s + p.a, dr = x * x - f * f + p.f * p.f, di = 2 * x * f, q = p.f / (dr * dr + di * di + 1e-9); re += dr * q; im -= di * q; }
      return Math.hypot(re, im);
    };
    // 高さ。低い所は |F| に比例し、極では無限に高くなるのを1に収める（平らに切らず、先がとがったまま）。0.045 は高さが半分になる |F|
    const high = (m) => m / (m + 0.045);
    // 縦の割り付け。山の先は上の端のすぐ下、線の束は左上の式に重なる高さ（重なってよい）、波形は手前の青い線に重ねる。すきまを作らない
    const mid = () => H * 0.87;
    const base = () => H * 0.81, scale = (d) => 1 / (1 + (0.62 + 0.16 * yaw) * d), rise = (d) => (1 - scale(d)) / (1 - scale(1)) * H * 0.3, tall = () => H * 0.785;
    // 横軸は周波数の 0.4 乗の目盛。左端が 0 Hz のまま、プッシュ音の帯域（697〜1477 Hz）が右側に広く来る。hzAt は px の逆
    const POW = 0.4, span = () => W * 0.95, px = (f, d) => span() * (Math.max(0, f) / FMAX) ** POW * scale(d), hzAt = (x, d) => FMAX * (Math.max(0, x) / span() / scale(d)) ** (1 / POW);
    const py = (h, d) => base() - rise(d) - h * tall() * scale(d);
    const mix = (d) => `rgb(${SKY.map((v, i) => Math.round(GROUND[i] + (v - GROUND[i]) * Math.min(1, d * 1.15))).join()})`;
    // 稜線の計算点。横は約2.5pxおき、極のそばは1Hzより細かく取り、とがった先まで滑らかにする
    const NEARBY = [0, 0.4, 0.9, 1.5, 2.3, 3.3, 4.6, 6.2, 8.2, 10.8, 14, 18, 23, 29, 36, 45].flatMap((o) => (o ? [-o, o] : [0]));
    let grid = [], pts = [], fine = 1; // fine は細かさ。計算が追いつかない端末では自動で下げる
    const pow = (f) => (Math.max(0, f) / FMAX) ** POW;
    const lay = () => { const e = (W < 760 ? 2.5 : 3) / fine / span(); grid = []; for (let u = 0; u * span() * scale(1) < W + 9; u += e) grid.push([u, FMAX * u ** (1 / POW)]); };
    // 計算点は1枚につき1回だけ決め、どの稜線にも使い回す（奥の線ほど横に縮めて置く）
    const sample = () => {
      const q = grid.slice(), z = Math.sqrt(P[0].f * P[1].f);
      for (const p of P) for (const o of NEARBY) q.push([pow(p.f + o), p.f + o]);
      for (const o of [-14, -9, -5, -2, 0, 2, 5, 9, 14]) q.push([pow(z + o), z + o]); // 2つの山のあいだの谷（零点）
      pts = q.sort((a, b) => a[0] - b[0]);
    };
    const slice = (s) => {
      const d = -s / SMAX, k = span() * scale(d), b = base() - rise(d), t = tall() * scale(d), [p, r] = P, x1 = s + p.a, x2 = s + r.a, A = x1 * x1 + p.f * p.f, B = x2 * x2 + r.f * r.f, q = [];
      for (const [u, f] of pts) { // |F| は mag と同じ式。速さのため展開してある
        const ff = f * f, r1 = A - ff, i1 = 2 * x1 * f, r2 = B - ff, i2 = 2 * x2 * f, n1 = p.f / (r1 * r1 + i1 * i1 + 1e-9), n2 = r.f / (r2 * r2 + i2 * i2 + 1e-9), re = r1 * n1 + r2 * n2, im = i1 * n1 + i2 * n2;
        q.push([u * k, b - t * high(Math.sqrt(re * re + im * im))]); if (u * k > W + 9) break;
      }
      return q;
    };
    // s = jω は青い線（手前の断面）の説明なので、線と同じ青で、線の右端のすぐ上に添える（下は白い波形にかかる）。字の幅の中でいちばん高い線の、さらに上に置いて重ねない
    const label = () => {
      const w = tag.offsetWidth * HALF, h = tag.offsetHeight * HALF, x = W - w - (W < 760 ? 6 : 16); let y = H;
      for (let i = -1; i <= 9; i++) y = Math.min(y, py(high(mag(0, hzAt(x + w * i / 8, 0))), 0));
      tag.style.transform = `translate(${x.toFixed(1)}px,${Math.max(2, y - h - (W < 760 ? 4 : 7)).toFixed(1)}px) scale(${HALF})`;
    };
    const path = (q) => { c.beginPath(); q.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); };
    const wave = (p, x) => { const t = (x / W) * (W < 760 ? 0.0065 : 0.011), r = 2 * Math.PI; return (Math.exp(-r * p[1] * t) * Math.sin(r * p[0] * t) + Math.exp(-r * p[3] * t) * Math.sin(r * p[2] * t)) / 2; };
    const draw = () => {
      c.clearRect(0, 0, W, H); c.lineJoin = 'round'; c.fillStyle = `rgb(${SKY.join()})`; c.fillRect(0, 0, W, H);
      // 線は奥から手前へ等しい調子で並べ、3本に1本を端まで引く主線、残りは山のまわりだけに見える細い線にする
      const small = W < 760, m = 3, n = Math.round((small ? 44 : 60) * fine) * m, b0 = base(), S = [];
      for (let i = 0; i < n; i++) { const s = -SMAX * (1 - (i / n) ** 0.8); if (i % m === 0) S.push([s, 0]); else if (P.some((p) => Math.abs(s + p.a) < 80)) S.push([s, 1]); }
      for (const p of P) for (const o of [1.2, 2.6, 4.4, 6.6, 9.4, 13]) { S.push([-p.a - o, 1]); if (o < p.a) S.push([o - p.a, 1]); } // 極のすぐ前後は、極からの距離で決めた線を足す（極が動いてもちらつかず、先まで滑らか）
      for (const p of P) S.push([-p.a, 2]); // 極を通る線。とがった先
      S.sort((a, b) => a[0] - b[0]); S.push([0, 2]); sample();
      const spread = Math.max(12, W * 0.045), near = (d, s) => { // 山から離れるほど消える横向きの濃淡
        const c0 = P.map((p) => px(p.f, d)), v0 = P.map((p) => Math.max(0, 1 - ((s + p.a) / 80) ** 2)), lo = Math.min(...c0) - 1.6 * spread, hi = Math.max(...c0) + 1.6 * spread, g = c.createLinearGradient(lo, 0, hi, 0);
        for (let i = 0; i <= 16; i++) { const x = lo + (hi - lo) * i / 16, a = i % 16 ? Math.max(...c0.map((v, j) => v0[j] * Math.exp(-(((x - v) / spread) ** 2) * 2))) : 0; g.addColorStop(i / 16, `rgba(190,221,255,${(0.6 * a).toFixed(3)})`); }
        return g;
      };
      for (const [s, own] of S) {
        const d = -s / SMAX, front = s === 0; if (d > 1) continue;
        const q = slice(s); path(q); c.lineTo(W + 9, H); c.lineTo(-9, H); c.closePath(); c.fillStyle = mix(d); c.fill();
        path(q);
        if (front) { label(); c.strokeStyle = '#5799d5'; c.lineWidth = 3.5; } else if (own === 1) {
          c.strokeStyle = near(d, s); c.lineWidth = 0.6;
        } else {
          const g = c.createLinearGradient(0, b0 - rise(d), 0, py(1, d)), k = 1 - d;
          g.addColorStop(0, `rgba(87,153,213,${0.14 + 0.26 * k})`); g.addColorStop(0.45, `rgba(130,185,235,${0.4 + 0.32 * k})`); g.addColorStop(1, '#fff');
          c.strokeStyle = g; c.lineWidth = own === 2 ? 1.5 : 0.75; if (hot >= 0 && P[hot].a === -s) { c.strokeStyle = '#fff'; c.lineWidth = 3; } // つかめる山、つかんでいる山を明るく
        }
        c.stroke();
      }
      // 波形 f(t)。前の形を薄く残す
      const y0 = mid(), amp = H * 0.15, cur4 = [P[0].f, P[0].a, P[1].f, P[1].a];
      c.strokeStyle = '#28456b'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y0); c.lineTo(W, y0); c.stroke();
      const line = (p) => { c.beginPath(); for (let x = 0; x <= W + 2; x += 2) { const y = y0 - wave(p, x) * amp; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); };
      trail.forEach((p, i) => { c.strokeStyle = `rgba(87,153,213,${0.1 + 0.07 * i})`; line(p); });
      c.strokeStyle = '#fff'; c.lineWidth = 2.5; line(cur4);
      // 周波数。山の先のすぐ左に細字で添え、山と一緒に動く。左上の式や隣の山にかかるときだけ、先の右側へ回す（回った瞬間は薄くして、ゆっくり出す）
      c.font = '300 12px Sofia, sans-serif'; c.textAlign = 'left';
      const [a, b] = P.map((p, i) => { const d = Math.min(1, p.a / SMAX), t = Math.round(p.f) + ' Hz'; return { i, t, w: c.measureText(t).width, tip: px(p.f, d), y: py(1, d) + 13 }; }).sort((m, n) => m.tip - n.tip);
      a.x = a.tip - 9 - a.w; b.x = b.tip - 9 - b.w; a.r = b.r = a.off = false;
      const hit = (m) => rows.reduce((r, q) => (m.y > q.t && m.y - 9 < q.b && m.x < q.r + 4 && m.x + m.w > edge - 4 ? Math.max(r, q.r + 4) : r), 0), right = (m) => { const x = m.x; m.x = m.tip + 9; const n = Math.max(m.x, hit(m)); m.x = x; return n; };
      if (hit(a)) { const x = right(a); if (x + a.w < b.tip - 5) { a.x = x; a.r = true; } else a.off = true; } // 狭い画面で置き場所がないあいだは、式に重ねずに消しておく
      if (b.x < (a.r ? a.x + a.w + 5 : a.tip + 6) || hit(b)) { b.x = Math.min(right(b), W - 4 - b.w); b.r = true; }
      for (const m of [a, b]) { m.x = Math.max(4, m.x); if (side[m.i] !== m.r) { if (side[m.i] !== undefined && !still.matches) glow[m.i] = 0; side[m.i] = m.r; } glow[m.i] = m.off ? Math.max(0, glow[m.i] - 0.12) : Math.min(1, glow[m.i] + 0.06); c.globalAlpha = glow[m.i]; c.fillStyle = m.i === hot ? '#fff' : '#9ccbff'; c.fillText(m.t, m.x, m.y); } c.globalAlpha = 1;
      knob.forEach((k, i) => { const d = Math.min(1, P[i].a / SMAX); k.style.transform = `translate(${px(P[i].f, d).toFixed(1)}px,${(py(1, d) + 10).toFixed(1)}px)`; });
      for (const [e, k, i] of read) { const v = (2 * Math.PI * (k === 'a' ? P[i].a : P[i].f) / 1000).toFixed(2); if (e.textContent !== v) e.textContent = v; } // 式の数字は図と同じ値から。いつも「1桁.2桁」なので式の幅は変わらない
    };
    const dial = (k) => { pair(k).forEach((f, i) => { P[i].tf = f; }); now.setAttribute('aria-label', now.dataset.label.replace('{0}', P[0].tf).replace('{1}', P[1].tf)); };
    let tick = 0;
    const move = (dt) => {
      clock += dt; yaw += (tyaw - yaw) * (1 - Math.exp(-dt / 0.35));
      if (hold > 0) { if (held < 0) hold -= dt; if (hold <= 0) { clock = 0; far = false; P.forEach((p) => { p.ta = NEAR; }); } } else if (!far && clock > 5) { far = true; clock = 0; P.forEach((p) => { p.ta = FAR; }); } else if (far && clock > 2) { far = false; clock = 0; cur = (cur + 1) % ORDER.length; dial(ORDER[cur]); P.forEach((p) => { p.ta = NEAR; }); }
      P.forEach((p, i) => { if (held === i) return; const e = 1 - Math.exp(-dt / (0.5 + i * 0.18)); p.f += (p.tf - p.f) * e; p.a = Math.exp(Math.log(p.a) + (Math.log(p.ta) - Math.log(p.a)) * e); });
      if (++tick % 5 === 0) { trail.push([P[0].f, P[0].a, P[1].f, P[1].a]); if (trail.length > 6) trail.shift(); }
    };
    let busy = 0, lag = 0; // 1枚の計算時間と、枚と枚の間隔のならし。遅い端末では線と点を減らす
    const loop = (ms) => { const dt = Math.min(0.05, (ms - last) / 1000 || 0.016), t0 = performance.now(); last = ms; move(dt); draw(); busy += (performance.now() - t0 - busy) * 0.05; lag += (dt - lag) * 0.05; if (fine === 1 && (busy > 11 || lag > 0.042)) { fine = 0.6; lay(); } raf = seen && !still.matches && !document.hidden ? requestAnimationFrame(loop) : 0; };
    const rest = () => { trail.length = 0; P.forEach((p) => { p.f = p.tf; p.a = p.ta; }); draw(); };
    const go = () => { if (still.matches) rest(); else if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    // 山の先（極）を手で動かす。左右で周波数、上下で減衰。目に見える丸は出さず、先端のまわり48pxだけがつかめる
    const free = (i) => { hold = 12; far = false; P[i].tf = P[i].f; P[i].ta = P[i].a; now.setAttribute('aria-label', now.dataset.label.replace('{0}', Math.round(P[0].f)).replace('{1}', Math.round(P[1].f))); if (still.matches) draw(); };
    const put = (i, f, a) => { P[i].f = Math.max(400, Math.min(1590, f)); P[i].a = Math.max(10, Math.min(480, a)); free(i); };
    knob.forEach((k, i) => {
      let x = 0, y = 0; const lit = (on) => { hot = on ? i : hot === i ? -1 : hot; if (still.matches) draw(); };
      k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); held = i; lit(true); x = e.clientX; y = e.clientY; P[1 - i].ta = P[1 - i].a; });
      k.addEventListener('pointermove', (e) => { if (held !== i) return; put(i, hzAt(px(P[i].f, P[i].a / SMAX) + e.clientX - x, P[i].a / SMAX), P[i].a - (e.clientY - y) * (W < 760 ? 2 : 1.6)); x = e.clientX; y = e.clientY; });
      for (const t of ['pointerup', 'pointercancel']) k.addEventListener(t, (e) => { held = -1; if (e.pointerType !== 'mouse') lit(false); });
      k.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') lit(true); }); k.addEventListener('pointerleave', () => { if (held !== i) lit(false); });
      k.addEventListener('focus', () => { if (k.matches(':focus-visible')) lit(true); }); k.addEventListener('blur', () => lit(false));
      k.addEventListener('keydown', (e) => { const m = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, 15], ArrowDown: [0, -15] }[e.key]; if (m) { e.preventDefault(); put(i, P[i].f + m[0], P[i].a + m[1]); } });
    });
    // 端末の文字拡大で式が大きくなりすぎたら、元の大きさの1.25倍までに抑え、欄の幅にも収める。狭い画面では、青い線が山へ上がり始める手前（幅の6割）を目安にする。変換の前と後の式（f(t) と F(s)）と s = jω は、そこから1.2倍にする（図に重なってよい。こうじさんの希望 2026-12-29）
    const eqs = [...document.querySelectorAll('.tex')];
    const size = () => { const max = Math.min(18.75, ...eqs.map((e) => ((W < 760 && e.closest('.now') ? 0.605 * W - 3 : W - edge) - edge) / HALF / parseFloat(e.style.width))); eqs.forEach((e) => { e.style.fontSize = ''; const now = e.offsetWidth / parseFloat(e.style.width), px = now > max ? 15 * max / now : 15, k = e.closest('.now, .lf') ? 1.2 : 1; if (now > max || k > 1) e.style.fontSize = (px * k).toFixed(2) + 'px'; }); };
    const fit = () => { const r = cv.getBoundingClientRect(), d = Math.min(r.width < 760 ? 3 : 2, devicePixelRatio || 1); W = r.width; H = r.height; edge = sum.offsetLeft; size(); { const [def, two] = ['.tex', '.now .tex'].map((q) => sum.querySelector(q)), m = (e) => HALF * e.offsetWidth / parseFloat(e.style.width), k = m(def), n = m(two), y = sum.offsetTop, z = y + sum.offsetHeight * HALF, w = z - 4.13 * n; rows = [{ r: edge + 9.42 * k, t: y, b: y + 2.43 * k }, { r: edge + 16.45 * n, t: w, b: w + 1.2 * n }, { r: edge + 20.57 * n, t: w + 1.5 * n, b: z }]; } cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0); lay(); if (still.matches) rest(); else draw(); go(); };
    dial('1'); new ResizeObserver(fit).observe(cv); document.fonts?.ready.then(draw);
    new IntersectionObserver((e) => { seen = e[0].isIntersecting; if (seen) go(); }).observe(cv);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); }); still.addEventListener?.('change', go);
    const hero = cv.closest('.band');
    hero.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') tyaw = (e.clientX / innerWidth) * 2 - 1; });
    hero.addEventListener('pointerleave', () => { tyaw = 0; });
  }
}

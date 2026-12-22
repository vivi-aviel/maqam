window.KTINIT = () => (() => {
  const v = document.querySelector('#movie_player video') || document.querySelector('video');
  if (!v) return 'no video';
  if (window.__kt && window.__kt.ctx) { try { window.__kt.ctx.close(); } catch (e) {} }
  const K = (window.__kt = { sec: [], sec2: [], trk: [], trk2: [], on: false, done: false, ads: 0, sr: 0 });
  const ctx = (K.ctx = new AudioContext());
  const sr = (K.sr = ctx.sampleRate);
  const src = ctx.createMediaElementSource(v);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 250; hp.Q.value = 0.7;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500; lp.Q.value = 0.7;
  const conv = ctx.createConvolver(); const irLen = Math.floor(sr * 1.2), ir = ctx.createBuffer(1, irLen, sr), ird = ir.getChannelData(0);
  for (let i = 0; i < irLen; i++) ird[i] = (Math.random() * 2 - 1) * Math.exp((-13.8 * i) / sr / 0.5);
  conv.buffer = ir;
  const dry = ctx.createGain(); dry.gain.value = 1; const wet = ctx.createGain(); wet.gain.value = 0.5;
  const sum = ctx.createGain(); sum.gain.value = 0.25;
  src.connect(hp); hp.connect(lp); lp.connect(dry); lp.connect(conv); conv.connect(wet); dry.connect(sum); wet.connect(sum);
  const cleanG = ctx.createGain(); cleanG.gain.value = 1; src.connect(cleanG);
  const hum = ctx.createOscillator(); hum.frequency.value = 70; const hg = ctx.createGain(); hg.gain.value = 0.01; hum.connect(hg); hg.connect(sum); hum.start();
  const nb = ctx.createBuffer(1, sr * 5, sr), nd = nb.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0, ss = 0;
  for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; nd[i] = b0 + b1 + b2 + w * 0.1848; ss += nd[i] * nd[i]; }
  const nr = Math.sqrt(ss / nd.length); for (let i = 0; i < nd.length; i++) nd[i] /= nr;
  const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true; const ng = ctx.createGain(); ng.gain.value = 0.0015; ns.connect(ng); ng.connect(sum); ns.start();
  const pipe = (input, store, key) => {
  const sp = ctx.createScriptProcessor(2048, 2, 1); const g = ctx.createGain(); g.gain.value = 0;
  input.connect(sp); sp.connect(g); g.connect(ctx.destination);
  K.keep = (K.keep || []).concat([hum, ns, sp]);
  const n = 2048, maxTau = Math.min(1024, Math.floor(sr / 70)), minTau = Math.max(2, Math.floor(sr / 1100)), w = n - maxTau;
  const d = new Float64Array(maxTau + 1), cm = new Float64Array(maxTau + 1);
  const FN = 8192, LOG = 13, rev = new Uint32Array(FN);
  for (let i = 0; i < FN; i++) { let r = 0, x = i; for (let b = 0; b < LOG; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  const cosT = new Float64Array(FN / 2), sinT = new Float64Array(FN / 2);
  for (let i = 0; i < FN / 2; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / FN); sinT[i] = -Math.sin((2 * Math.PI * i) / FN); }
  const hann = new Float64Array(FN); for (let i = 0; i < FN; i++) hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FN - 1));
  const kLo = Math.ceil((100 * FN) / sr), kHi = Math.floor((2000 * FN) / sr), kTop = Math.floor((4000 * FN) / sr); const k400 = Math.floor((400 * FN) / sr);
  const posOf = (f) => ((((1200 * Math.log2(f / 440) + 6900) % 1200) + 1200) % 1200) / 25;
  const pLo = new Int32Array(kTop + 2), pFr = new Float64Array(kTop + 2);
  for (let k = kLo; k <= kTop + 1; k++) { const x = posOf((k * sr) / FN); pLo[k] = Math.floor(x); pFr[k] = x - Math.floor(x); }
  const NC = 160, cF = new Float64Array(NC), cLo = new Int32Array(NC), cFr = new Float64Array(NC);
  for (let i = 0; i < NC; i++) { cF[i] = 100 * Math.pow(2, i / 48); const x = posOf(cF[i]); cLo[i] = Math.floor(x); cFr[i] = x - Math.floor(x); }
  const fbuf = new Float64Array(FN), re = new Float64Array(FN), im = new Float64Array(FN), L = new Float64Array(kTop + 2), P = new Float64Array(kTop + 2), S = new Float64Array(NC);
  let filled = 0, blocks = 0, samples = 0, secStart = 0;
  const bin = () => ({ vs: 0, hs: new Float64Array(48), vr: 0, hr: new Float64Array(48), ch: new Float64Array(48), sl: new Float64Array(48), lo: new Float64Array(48), rms: 0, nb: 0 });
  let cur = bin();
  const h48 = (h, hz) => { const x = posOf(hz), lo = Math.floor(x), fr = x - lo; h[lo % 48] += 1 - fr; h[(lo + 1) % 48] += fr; };
  const yin = (x) => {
    let s = 0; for (let i = 0; i < n; i++) s += x[i] * x[i];
    if (Math.sqrt(s / n) < 0.002) return null;
    for (let tau = 1; tau <= maxTau; tau++) { let acc = 0; for (let i = 0; i < w; i++) { const dd = x[i] - x[i + tau]; acc += dd * dd; } d[tau] = acc; }
    cm[0] = 1; let run = 0; for (let tau = 1; tau <= maxTau; tau++) { run += d[tau]; cm[tau] = run > 0 ? (d[tau] * tau) / run : 1; }
    const find = (th) => { let tau = minTau; while (tau < maxTau) { if (cm[tau] < th) { while (tau + 1 < maxTau && cm[tau + 1] < cm[tau]) tau++; return tau; } tau++; } return -1; };
    const est = (f) => { let p = f; if (f > 1 && f < maxTau) { const a = cm[f - 1], b = cm[f], c = cm[f + 1], den = a - 2 * b + c; if (den) p += (a - c) / (2 * den); } return sr / p; };
    const f1 = find(0.2); if (f1 > 0) return { hz: est(f1), strict: true };
    const f2 = find(0.35); if (f2 > 0) return { hz: est(f2), strict: false };
    return null;
  };
  const spectrum = () => {
    for (let i = 0; i < FN; i++) { re[rev[i]] = fbuf[i] * hann[i]; im[rev[i]] = 0; }
    for (let size = 2; size <= FN; size <<= 1) {
      const half = size >> 1, step = FN / size;
      for (let i = 0; i < FN; i += size) for (let j = 0; j < half; j++) {
        const k = j * step, a = i + j, b = a + half, tr = re[b] * cosT[k] - im[b] * sinT[k], ti = re[b] * sinT[k] + im[b] * cosT[k];
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
    let mean = 0; for (let k = kLo; k <= kHi; k++) { L[k] = Math.hypot(re[k], im[k]); mean += L[k]; } mean /= kHi - kLo + 1;
    if (mean < 1e-9) return;
    for (let k = kLo; k <= kTop; k++) L[k] = Math.log1p((k <= kHi ? L[k] : Math.hypot(re[k], im[k])) / mean);
    for (let k = kLo + 1; k < kTop; k++) P[k] = L[k] > 1 && L[k] > L[k - 1] && L[k] >= L[k + 1] ? L[k] : 0;
    for (let k = kLo + 1; k < kHi; k++) if (P[k] > 0) { cur.ch[pLo[k] % 48] += P[k] * (1 - pFr[k]); cur.ch[(pLo[k] + 1) % 48] += P[k] * pFr[k]; if (k <= k400) { cur.lo[pLo[k] % 48] += P[k] * (1 - pFr[k]); cur.lo[(pLo[k] + 1) % 48] += P[k] * pFr[k]; } }
    for (let i = 0; i < NC; i++) {
      let s = 0;
      for (let h = 1; h <= 5; h++) { const kk = Math.round((h * cF[i] * FN) / sr); if (kk + 1 > kTop) break; s += Math.pow(0.8, h - 1) * Math.max(P[kk - 1] || 0, P[kk] || 0, P[kk + 1] || 0); }
      S[i] = s;
    }
    const top = [];
    for (let i = 1; i < NC - 1; i++) if (S[i] > 0 && S[i] >= S[i - 1] && S[i] >= S[i + 1]) top.push(i);
    top.sort((a, b) => S[b] - S[a]);
    for (const i of top.slice(0, 4)) { cur.sl[cLo[i] % 48] += S[i] * (1 - cFr[i]); cur.sl[(cLo[i] + 1) % 48] += S[i] * cFr[i]; }
  };
  const r1 = (a, k) => Array.from(a, (x) => Math.round(x * k) / k);
  sp.onaudioprocess = (e) => {
    if (!K.on) { if (samples !== secStart || cur.nb) { cur = bin(); secStart = samples; } filled = 0; return; }
    if (document.querySelector('#movie_player.ad-showing')) { const b = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern'); if (b) b.click(); return; }
    if (v.paused) return;
    const A = e.inputBuffer.getChannelData(0), x = new Float64Array(n); let ss2 = 0;
    for (let i = 0; i < n; i++) { x[i] = A[i]; ss2 += A[i] * A[i]; }
    cur.rms += Math.sqrt(ss2 / n); cur.nb++;
    const p = yin(x); if (store === K.sec) K.trk.push(p ? Math.round(p.hz * 10) / 10 * (p.strict ? 1 : -1) : 0); else K.trk2.push(p ? Math.round(p.hz * 10) / 10 * (p.strict ? 1 : -1) : 0);
    if (p && p.hz > 80 && p.hz < 1100) { if (p.strict) { cur.vs++; h48(cur.hs, p.hz); } cur.vr++; h48(cur.hr, p.hz); }
    fbuf.copyWithin(0, n); fbuf.set(x, FN - n); filled += n; blocks++;
    if (filled >= FN && blocks % 2 === 0) spectrum();
    samples += n;
    if (samples - secStart >= sr) { store.push({ vr: cur.vr, hr: r1(cur.hr, 10), lo: r1(cur.lo, 10), ch: r1(cur.ch, 10), sl: r1(cur.sl, 10), rms: Math.round((cur.rms / Math.max(cur.nb, 1)) * 1e4) / 1e4 }); cur = bin(); secStart += sr; }
    
  };
  };
  pipe(cleanG, K.sec, ''); pipe(sum, K.sec2, '');
  v.muted = false; v.volume = 1; v.play();
  ctx.resume();
  return 'clean+phone ' + window.__ID + ' ' + sr + ' ' + ctx.state + ' ad:' + !!document.querySelector('#movie_player.ad-showing');
})();

window.KTC = (() => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const db = () => new Promise((res, rej) => { const r = indexedDB.open('ktdb', 1); r.onupgradeneeded = () => r.result.createObjectStore('caps', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const op = async (mode, f) => { const d = await db(); return new Promise((res, rej) => { const q = f(d.transaction('caps', mode).objectStore('caps')); q.onsuccess = () => { d.close(); res(q.result); }; q.onerror = () => { d.close(); rej(q.error); }; }); };
  const put = (v) => op('readwrite', (s) => s.put(v)), get = (k) => op('readonly', (s) => s.get(k)), keys = () => op('readonly', (s) => s.getAllKeys());
  const RX = { rast: /راست|\brast\b/i, bayati: /بيات|uşşak|ussak|u\u015f\u015fak|beyati|\bbaya(t|ti)\b/i, husseini: /حسيني|hüseyn|huseyn|muhayyer|محير/i, saba: /صبا(?!ح)|\bsaba\b/i, hijaz: /حجاز(?!\s*كار)|hicaz(?!\s*k[aâ]r)|\bhi[jg]az\b/i, sikah: /سيكا|segah|segâh|\bsik[ae]h?\b/i, huzam: /هزام|h[üu]zz?am/i,
    nahawand: /نهاوند|نهوند|nihaven|nahawand/i, kurd: /كرد|k[üu]rd[iî]/i, ajam: /عجم|acem|mahur|\bajam\b/i, suznak: /سوزناك|suz-?i?-?nak/i, hijazkar: /حجاز\s*كار(?!\s*كرد)|(?<!k[üu]rdili\s?)hicazk[aâ]r/i, karcigar: /شوري|kar[cç][ıi][gğ]ar/i, other: /كل المقامات|المقامات|عشاق مصري|tüm makam|makamlar|نوا اثر|نكريز|neveser|nikriz|buselik|eviç|ferahfeza|سلطاني|sultani|نيريز/i };
  const BAD = /درس|تعلم|تعليم|شرح|كيف|طريقة|dersi?\b|dersler|lesson|learn|tutorial|how to|nasıl|öğren|anlat|metod|تدريب|تمرين|reaction|karaoke/i;
  const secs = (t) => t ? t.split(':').reduce((a, x) => a * 60 + +x, 0) : 0;
  const norm = (x) => x.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9 ]/g, '').trim();
  const search = async (q) => {
    const h = await (await fetch('/results?search_query=' + encodeURIComponent(q))).text(), m = h.match(/ytInitialData = (\{.*?\});<\/script>/s); if (!m) return [];
    const out = [], walk = (o) => { if (!o || typeof o !== 'object') return; if (o.videoRenderer) { const v = o.videoRenderer; out.push({ id: v.videoId, title: ((v.title || {}).runs || []).map((r) => r.text).join(''), dur: secs((v.lengthText || {}).simpleText), ch: (((v.ownerText || {}).runs || [])[0] || {}).text }); return; } for (const k in o) walk(o[k]); };
    walk(JSON.parse(m[1])); return out;
  };
  const choose = (it, R) => {
    if (it.k === 'mq') return R.filter((v) => v.dur >= 125 && v.dur <= 1500 && RX[it.fam].test(v.title) && !BAD.test(v.title) && !Object.keys(RX).some((f) => f !== it.fam && RX[f].test(v.title))).slice(0, it.n);
    const t = norm(it.t).split(' ').slice(0, 4), a = norm(it.a).split(' ').filter((w) => w.length > 2);
    return R.filter((v) => { const x = norm(v.title + ' ' + (v.ch || '')); return v.dur >= 95 && v.dur <= 480 && t.every((w) => x.includes(w)) && a.some((w) => x.includes(w)) && !/live|cover|karaoke|remix|instrumental|tutorial|lesson|reaction|sped|slowed|8d/i.test(v.title); }).slice(0, 1);
  };
  const S = { i: 0, ok: 0, bad: 0, log: [], state: 'idle' };
  const cap = async (v, it, start, len) => {
    const K = window.__kt, P = document.querySelector('#movie_player'); K.on = false; P.loadVideoById(v.id, start); let t0 = Date.now();
    const vid = () => document.querySelector('#movie_player video') || document.querySelector('video');
    const ad = () => { if (!document.querySelector('#movie_player.ad-showing')) return false; const e = vid(); const b = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern'); if (b) b.click(); else if (e && isFinite(e.duration) && e.duration > 0 && e.currentTime < e.duration - 0.3) e.currentTime = e.duration - 0.1; return true; };
    await sleep(1500);
    while (Date.now() - t0 < 45000) { if (!ad() && (P.getVideoData() || {}).video_id === v.id && P.getPlayerState() === 1 && P.getCurrentTime() > start - 5) break; if (P.getPlayerState() === 2) P.playVideo(); if (P.getPlayerState() === -1 && Date.now() - t0 > 15000) return 'blocked'; await sleep(400); }
    if (Date.now() - t0 >= 45000) return 'timeout';
    P.unMute(); P.setVolume(100); if (K.ctx.state !== 'running') await K.ctx.resume();
    K.sec.length = K.sec2.length = K.trk.length = K.trk2.length = 0; K.on = true; t0 = Date.now();
    while (K.sec.length < len || K.sec2.length < len) { if (Date.now() - t0 > (len + 60) * 1000) break; ad(); const st = P.getPlayerState(); if (st === 2) { P.playVideo(); const c = document.querySelector('yt-confirm-dialog-renderer #confirm-button button'); if (c) c.click(); } if (st === 0) break; await sleep(500); }
    K.on = false; const loud = K.sec.reduce((a, s) => a + s.rms, 0) / Math.max(K.sec.length, 1);
    if (K.sec.length < Math.min(len, 50) || loud < 0.003) return 'short/silent ' + K.sec.length + ' ' + loud.toFixed(4);
    await put({ id: v.id, it, title: v.title, ch: v.ch, dur: v.dur, start, sr: K.sr, sec: K.sec.slice(0, len), sec2: K.sec2.slice(0, len), trk: K.trk.slice(), trk2: K.trk2.slice(), at: Date.now() }); return 'ok';
  };
  const run = async (Q, me, n) => {
    S.state = 'running';
    for (S.i = me; S.i < Q.length; S.i += n) {
      const it = Q[S.i];
      try { for (const v of choose(it, await search(it.q))) { if (await get(v.id)) continue; await put({ id: v.id, it, title: v.title, pending: 1, at: Date.now() }); const r = await cap(v, it, it.k === 'mq' ? 10 : 25, it.k === 'mq' ? 100 : 60); if (r === 'ok') S.ok++; else { S.bad++; S.log.push(v.id + ' ' + r); await op('readwrite', (s) => s.delete(v.id)); } if (S.stop) { S.state = 'stopped'; return; } } } catch (e) { S.bad++; S.log.push(S.i + ' ' + e); await sleep(3000); }
    }
    S.state = 'finished';
  };
  return { S, run, search, choose, keys, get, op };
})();

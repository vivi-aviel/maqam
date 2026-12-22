(() => {
  // Test bench for the key finder: the app's own math, run on songs captured from YouTube (per-second note profiles).
  const L = (window.KT = window.KT || {});
  L.EXP = { 'FdaEf0oQjvc': 2, '_o40qt-rksY': 10, 'y6YpayxgNpY': 6, 'z0qhcuPSaY8': 5, '9YXEdnqBGtI': 2, 'FuCCIq9h3G0': 2, 'ybwoXco4P9I': 7 };
  L.FAMS = [9, 0, 3.5];
  L.songs = () => Object.keys(localStorage).filter((k) => /^kt:[^:]+:(clean|sim)$/.test(k)).map((k) => { const [, id, mode] = k.split(':'); return { id, mode, sec: JSON.parse(localStorage.getItem(k)), want: L.EXP[id] }; }).filter((s) => s.want !== undefined);
  L.heardMix = (parts) => { const IN = new Float64Array(48); for (const P of parts) { const t = P.reduce((x, y) => x + y, 0); if (t) for (let j = 0; j < 48; j++) IN[j] += P[j] / t; } return IN; };
  L.keyProbs = (IN, KM) => {
    KM = KM || L.KM;
    const B = 48, NH = KM.b1.length, h = new Float64Array(B), K = [-3, -2, -1, 0, 1, 2, 3].map((i) => Math.exp(-0.5 * i * i));
    for (let j = 0; j < B; j++) for (let i = -3; i <= 3; i++) h[j] += K[i + 3] * IN[(((j - i) % B) + B) % B];
    let sum = 0, mx = 0; for (let j = 0; j < B; j++) sum += h[j]; for (let j = 0; j < B; j++) { h[j] /= sum || 1; mx = Math.max(mx, h[j]); }
    const sc = new Float64Array(B), fam = new Array(B), rot = new Float64Array(B);
    for (let r = 0; r < B; r++) {
      let o = 0;
      for (let u = 0; u < NH; u++) { let a = KM.b1[u]; for (let j = 0; j < B; j++) a += (h[(j + r) % B] / (mx || 1)) * KM.W1[j * NH + u]; if (a > 0) o += a * KM.W2[u]; }
      sc[r] = o;
      let mean = 0; for (let j = 0; j < B; j++) { rot[j] = h[(j + r) % B]; mean += rot[j] / B; }
      let nn = 0; for (let j = 0; j < B; j++) { rot[j] -= mean; nn += rot[j] * rot[j]; } nn = Math.sqrt(nn) || 1;
      let bk = 0, bc = -9; for (let k = 0; k < KM.home.length; k++) { let c = 0; for (let j = 0; j < B; j++) c += rot[j] * KM.T[k * B + j]; if (c / nn > bc) { bc = c / nn; bk = k; } }
      fam[r] = KM.home[bk];
    }
    let smx = -1e9; for (const v of sc) smx = Math.max(smx, v);
    let z = 0; const p = Array.from(sc, (v) => { const e = Math.exp(v - smx); z += e; return e; });
    const P = new Array(12).fill(0), F = [...Array(12)].map(() => [0, 0, 0]);
    for (let r = 0; r < B; r++) { const tr = Math.round(((((r * 25) / 100 - fam[r]) % 12) + 12) % 12) % 12; P[tr] += p[r] / z; F[tr][L.FAMS.indexOf(fam[r])] += p[r] / z; }
    return { P, F, h, sc, fam };
  };
  L.best = (P) => { let b = 0; for (let i = 1; i < 12; i++) if (P[i] > P[b]) b = i; return b; };
  L.bestOf = (IN) => L.best(L.keyProbs(IN).P);
  L.tot = (secs, key) => { const H = new Float64Array(48); for (const s of secs) if (s[key]) for (let j = 0; j < 48; j++) H[j] += s[key][j]; return H; };
  // the 12 semitone shares of a 48-bin profile (quarter-tone bins split between their two neighbours)
  L.fold = (IN) => { const X = new Array(12).fill(0); for (let j = 0; j < 48; j++) { const q = j % 4, k = (j - q) / 4; if (q === 0) X[k] += IN[j]; else if (q === 1) X[k] += IN[j]; else if (q === 3) X[(k + 1) % 12] += IN[j]; else { X[k] += IN[j] / 2; X[(k + 1) % 12] += IN[j] / 2; } } const t = X.reduce((a, b) => a + b, 0) || 1; return X.map((x) => x / t); };
  L.AM = [9, 11, 0, 2, 4, 5, 7];   // A natural minor = C major notes
  L.inSet = (X, c) => L.AM.reduce((s, n) => s + X[(n + c) % 12], 0);
  // the app's v29 rule: at 5 s decide if melody+mix and harmonic-based agree, else decide at 10 s on all three
  L.v29 = (sec) => {
    const w5 = sec.slice(0, 5), H = L.tot(w5, 'hr'), C = L.tot(w5, 'ch'), S = L.tot(w5, 'sl');
    const a = L.bestOf(L.heardMix([H, C])), h = S.some((v) => v > 0) ? L.bestOf(S) : null;
    if (h !== null && a === h) return { c: a, t: 5 };
    const w = sec.slice(0, 10);
    return { c: L.bestOf(L.heardMix([L.tot(w, 'hr'), L.tot(w, 'ch'), L.tot(w, 'sl')])), t: 10 };
  };
  // run decision rules over every captured song and start point; rules get the seconds from the start point on
  L.run = (rules, starts) => {
    starts = starts || [0, 5, 10, 15, 20, 25, 30, 35, 40, 45];
    const out = {}, per = {};
    for (const s of L.songs()) for (const [name, f] of Object.entries(rules)) {
      const row = [];
      for (const st of starts) { if (st + 10 > s.sec.length) continue; const r = f(s.sec.slice(st)); row.push(r); const k = name + ' | ' + s.mode; out[k] = out[k] || { ok: 0, n: 0, t: 0 }; out[k].n++; out[k].ok += r.c === s.want ? 1 : 0; out[k].t += r.t || 0; }
      per[name + ' ' + s.id + ' ' + s.mode + ' (' + s.want + ')'] = row.map((r) => (r.c === s.want ? '.' : r.c) + (r.t && r.t !== 10 ? '' : '')).join(' ');
    }
    const sum = {}; for (const [k, v] of Object.entries(out)) sum[k] = v.ok + '/' + v.n + ' avg ' + (v.t / v.n).toFixed(1) + 's';
    return { sum, per };
  };
  return 'lib ok';
})()

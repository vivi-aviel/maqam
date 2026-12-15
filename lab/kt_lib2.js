(() => {
  // Test bench part 2: the new key finder (three readings, 48 tonics x 3 families) next to the app's current one.
  const L = window.KT;
  Object.assign(L.EXP, { '22c3_LoIfZQ': 9, 'bDtjO-R0QSo': 3, '_dK2tDK9grQ': 4, '2Vv-BfVoq4g': 8, '2bHBUs-k3ac': 2, 'DyDfgMOUjCI': 10,
    'xrcMgO2fgpA': 1, 'q0hyYWKXF0Q': 9, 'PVjiKRfKpPI': 7, 'IhP3J0j9JmY': 1 });
  L.USER = ['FdaEf0oQjvc', '_o40qt-rksY', 'y6YpayxgNpY', 'z0qhcuPSaY8', '9YXEdnqBGtI', 'FuCCIq9h3G0', 'ybwoXco4P9I'];
  L.keyProbs2 = (views, KM) => {
    const B = 48, NH = KM.b1.length, K = [-3, -2, -1, 0, 1, 2, 3].map((i) => Math.exp(-0.5 * i * i)), FAMS = L.FAMS;
    const V = views.map((IN) => { const h = new Float64Array(B); for (let j = 0; j < B; j++) for (let i = -3; i <= 3; i++) h[j] += K[i + 3] * (+IN[(((j - i) % B) + B) % B] || 0); let mx = 0; for (let j = 0; j < B; j++) mx = Math.max(mx, h[j]); if (mx > 0) for (let j = 0; j < B; j++) h[j] /= mx; return h; });
    const lg = new Float64Array(B * 3), hid = new Float64Array(NH);
    for (let r = 0; r < B; r++) {
      for (let u = 0; u < NH; u++) hid[u] = KM.b1[u];
      for (let v = 0; v < 3; v++) { const h = V[v]; for (let j = 0; j < B; j++) { const x = h[(j + r) % B]; if (!x) continue; const row = (v * B + j) * NH; for (let u = 0; u < NH; u++) hid[u] += x * KM.W1[row + u]; } }
      for (let f = 0; f < 3; f++) { let o = KM.b2[f]; for (let u = 0; u < NH; u++) if (hid[u] > 0) o += hid[u] * KM.W2[u * 3 + f]; lg[r * 3 + f] = o; }
    }
    let mx = -1e9; for (const v of lg) mx = Math.max(mx, v);
    let z = 0; const p = Array.from(lg, (v) => { const e = Math.exp(v - mx); z += e; return e; });
    const P = new Array(12).fill(0), F = [...Array(12)].map(() => [0, 0, 0]);
    for (let r = 0; r < B; r++) for (let f = 0; f < 3; f++) { const c = Math.round(((((r * 25) / 100 - FAMS[f]) % 12) + 12) % 12) % 12; P[c] += p[r * 3 + f] / z; F[c][f] += p[r * 3 + f] / z; }
    return { P, F };
  };
  const VW = ['hr', 'ch', 'sl'];
  L.oldP = (sec, t) => L.keyProbs(L.heardMix(VW.map((v) => L.tot(sec.slice(0, t), v)))).P;
  L.newP = (sec, t, KM) => L.keyProbs2(VW.map((v) => L.tot(sec.slice(0, t), v)), KM || L.KM2).P;
  L.oldT = (T) => (sec) => ({ c: L.best(L.oldP(sec, T)), t: T });
  L.newT = (T, KM) => (sec) => ({ c: L.best(L.newP(sec, T, KM)), t: T });
  // decide at t >= 5 s once the best key's probability >= theta, otherwise at 10 s (w = share of the old model)
  L.pol = (theta, w, KM) => (sec) => {
    for (let t = 2; t <= 10; t++) {
      const pn = L.newP(sec, t, KM), po = w ? L.oldP(sec, t) : null;
      const P = pn.map((x, i) => (w ? w * po[i] : 0) + (1 - w) * x);
      const b = L.best(P);
      if ((t >= 5 && P[b] >= theta) || t === 10) return { c: b, t };
    }
  };
  L.report = (rules, onlyPer) => {
    const R = L.run(rules); const per = {};
    for (const [k, v] of Object.entries(R.per)) if (!onlyPer || onlyPer.some((p) => k.startsWith(p + ' '))) per[k] = v;
    return { sum: R.sum, per };
  };
  return 'lib2 ok';
})()

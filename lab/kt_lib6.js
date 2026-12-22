(() => {
  // Test bench part 6: the app's models straight from the app page, a transposition test for any truth list,
  // and the hybrid rule: v30 as now, but when the music sounds like maqam the maqam detector sets the transposition.
  const L = window.KT;
  L.loadApp = async () => {
    const t = await (await fetch('https://raw.githubusercontent.com/vivi-aviel/maqam/main/index.html?t=' + Date.now())).text();
    L.KM = JSON.parse(t.match(/\nconst KM = (\{.*?\});\n/s)[1]); L.KM2 = JSON.parse(t.match(/\nconst KM2 = (\{.*?\});\n/s)[1]);
    return Object.keys(L.KM).length + ' / ' + Object.keys(L.KM2).length;
  };
  L.v30P = (sec, t) => { const pn = L.newP(sec, t, L.KM2), po = L.oldP(sec, t); return pn.map((x, i) => 0.35 * po[i] + 0.65 * x); };
  L.maqLike = (p, KM) => { const NF = KM.fams.length, a = KM.fams.indexOf('ajam'), n = KM.fams.indexOf('nahawand'); let s = 0; for (let r = 0; r < 48; r++) s += p[r * NF + a] + p[r * NF + n]; return 1 - s; };
  L.detC = (sec, t, KM) => { const v = ['hr', 'ch', 'sl'].map((n) => L.tot(sec.slice(0, t), n)), p = L.maqP(v, KM); const [b, conf] = L.bestAct(L.actProbs(p, KM)); return { c: +b.split('|')[0], act: b, conf, ml: L.maqLike(p, KM) }; };
  // v30 exactly; then if maqam-like >= mu, the detector decides (waiting until tmax s if needed)
  L.hyb = (KM, mu, tmax) => (sec) => {
    tmax = tmax || 10;
    for (let t = 2; t <= 10; t++) {
      const P = L.v30P(sec, t), b = L.best(P);
      if ((t >= 5 && P[b] >= 0.85) || t === 10) {
        const d = L.detC(sec, t, KM);
        if (d.ml < mu) return { c: b, t };
        const T = Math.min(Math.max(t, tmax), sec.length), d2 = L.detC(sec, T, KM);
        return { c: d2.c, t: T, act: d2.act };
      }
    }
  };
  L.v30 = (sec) => { for (let t = 2; t <= 10; t++) { const P = L.v30P(sec, t), b = L.best(P); if ((t >= 5 && P[b] >= 0.85) || t === 10) return { c: b, t }; } };
  // run rules on captured songs with a given truth {id: transposition class}
  L.runT = (rules, truth, starts) => {
    starts = starts || [0, 5, 10, 15, 20, 25, 30, 35, 40, 45];
    const out = {}, per = {};
    for (const s of L.caps(Object.keys(truth))) {
      const sec = JSON.parse(localStorage.getItem(s.key)), want = truth[s.id];
      for (const [name, f] of Object.entries(rules)) {
        const row = [];
        for (const st of starts) { if (st + 10 > sec.length) continue; const r = f(sec.slice(st)); row.push(r); const k = name + ' | ' + s.mode; out[k] = out[k] || { ok: 0, n: 0, t: 0 }; out[k].n++; out[k].ok += r.c === want ? 1 : 0; out[k].t += r.t || 0; }
        per[name + ' ' + s.id + ' ' + s.mode + ' (' + want + ')'] = row.map((r) => (r.c === want ? '.' : r.c)).join(' ');
      }
    }
    const sum = {}; for (const [k, v] of Object.entries(out)) sum[k] = v.ok + '/' + v.n + ' avg ' + (v.t / v.n).toFixed(1) + 's';
    return { sum, per };
  };
  L.mqTruthC = () => { const o = {}; for (const [id, [f, tb]] of Object.entries(L.MQTRUTH)) o[id] = L.tclass(tb, f); return o; };
  return 'lib6 ok';
})()

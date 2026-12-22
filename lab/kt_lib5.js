(() => {
  // Test bench part 5: maqam detector -> what the app would do (transposition + which notes get quarter-tone marks), with how sure it is.
  const L = window.KT;
  const HOME = (f) => (['rast', 'ajam', 'suznak', 'hijazkar'].includes(f) ? 0 : ['sikah', 'huzam'].includes(f) ? 3.5 : 9);
  const HOMEPC = (f) => (['sikah', 'huzam', 'bestenigar'].includes(f) ? 4 : HOME(f) === 0 ? 0 : 9);
  const MARKS = { rast: [4, 11], bayati: [2], saba: [2], karcigar: [2], husseini: [2, 9], suznak: [4], sikah: [0, 7], huzam: [0], bestenigar: [0] };
  L.tclass = (r, f) => Math.floor((((r * 0.25 - HOME(f)) % 12) + 12) % 12 + 0.5) % 12;
  L.actionOf = (r, f) => { const c = L.tclass(r, f); const mk = (MARKS[f] || []).map((d) => (HOMEPC(f) + d + c) % 12).sort((a, b) => a - b); return c + '|' + mk.join(','); };
  L.actProbs = (p, KM) => { const NF = KM.fams.length, A = {}; for (let r = 0; r < 48; r++) for (let f = 0; f < NF; f++) { const a = L.actionOf(r, KM.fams[f]); A[a] = (A[a] || 0) + p[r * NF + f]; } return A; };
  L.bestAct = (A) => { let b = null, bv = -1; for (const [k, v] of Object.entries(A)) if (v > bv) { bv = v; b = k; } return [b, bv]; };
  // songs whose maqam and tonic two sources agree on (bin = quarter tones above C), and the user's Bayati song
  L.MQTRUTH = { mvJOkNKib00: ['kurd', 32], '3xzySqYNKkA': ['nahawand', 28], 'Mo-r0KBqEAk': ['sikah', 30], '3BKVYTYqXQc': ['hijaz', 47], '5wFoYFQ7Mpg': ['hijaz', 28],
    lvDNKRk7iOc: ['bayati', 36], gGsW2rfgO8k: ['rast', 36], 'cW-RwvFYy14': ['nahawand', 12], N4b1K9GBLQ4: ['nahawand', 1], z57ljNqXGVM: ['bayati', 47], '9YXEdnqBGtI': ['bayati', 44] };
  L.caps = (ids) => Object.keys(localStorage).filter((k) => /^kt:[^:]+:(clean|sim)$/.test(k)).map((k) => { const [, id, mode] = k.split(':'); return { id, mode, key: k }; }).filter((s) => ids.includes(s.id));
  L.mqEval = (KM, Ts, starts, ths) => {
    Ts = Ts || [10, 20, 30]; starts = starts || [0, 15, 30, 45, 60]; ths = ths || [0, 0.5, 0.6, 0.7, 0.8];
    const rows = [], per = {};
    for (const s of L.caps(Object.keys(L.MQTRUTH))) {
      const sec = JSON.parse(localStorage.getItem(s.key)), [fam, tb] = L.MQTRUTH[s.id], want = L.actionOf(tb, fam);
      for (const T of Ts) for (const st of starts) {
        if (st + T > sec.length) continue;
        const w = sec.slice(st, st + T), v = ['hr', 'ch', 'sl'].map((n) => L.tot(w, n));
        const [b, conf] = L.bestAct(L.actProbs(L.maqP(v, KM), KM));
        rows.push({ id: s.id, mode: s.mode, T, ok: b === want, conf, b });
        const k = s.id + ' ' + s.mode + ' ' + T + 's (' + want + ')'; per[k] = (per[k] ? per[k] + ' ' : '') + (b === want ? '.' : b) + ':' + Math.round(100 * conf);
      }
    }
    const sum = {};
    for (const T of Ts) for (const th of ths) { const R = rows.filter((r) => r.T === T), A = R.filter((r) => r.conf >= th); sum[T + 's sure>=' + th] = 'acts ' + Math.round((100 * A.length) / Math.max(R.length, 1)) + '% right ' + Math.round((100 * A.filter((r) => r.ok).length) / Math.max(A.length, 1)) + '% (n=' + R.length + ')'; }
    return { sum, per };
  };
  // regular songs (no maqam): how often would it put quarter tones on them
  L.popQT = (KM, ids, T, ths) => {
    T = T || 10; ths = ths || [0, 0.5, 0.6, 0.7]; const out = {};
    const rows = [];
    for (const s of L.caps(ids)) { const sec = JSON.parse(localStorage.getItem(s.key)); for (let st = 0; st + T <= sec.length; st += 10) { const w = sec.slice(st, st + T), v = ['hr', 'ch', 'sl'].map((n) => L.tot(w, n)); const [b, conf] = L.bestAct(L.actProbs(L.maqP(v, KM), KM)); rows.push({ qt: b.split('|')[1] !== '', conf, id: s.id }); } }
    for (const th of ths) { const A = rows.filter((r) => r.conf >= th && r.qt); out['sure>=' + th] = A.length + '/' + rows.length + ' windows got quarter tones ' + [...new Set(A.map((r) => r.id))].join(','); }
    return out;
  };
  return 'lib5 ok';
})()

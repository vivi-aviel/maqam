(() => {
  // Read a song's scale from its notes, relative to a tonic: where degrees 2,3,4,6,7 sit (cents above the tonic).
  const L = window.KT;
  L.scaleAt = (H, t) => {
    const tot = H.reduce((a, b) => a + b, 0) || 1, at = (c) => { const j = (t + Math.round(c / 25)) % 48; return (H[(j + 47) % 48] * 0.5 + H[j] + H[(j + 1) % 48] * 0.5) / tot; };
    const pick = (opts) => { let b = opts[0], bv = -1; for (const c of opts) { const v = at(c); if (v > bv) { bv = v; b = c; } } const all = opts.map((c) => c + ':' + Math.round(100 * at(c))).join('/'); return { c: b, all }; };
    const d2 = pick([100, 150, 200]), d3 = pick([300, 350, 400]), d4 = pick([400, 450, 500]), d6 = pick([800, 850, 900]), d7 = pick([1000, 1050, 1100]);
    return { txt: '2nd ' + d2.all + ' | 3rd ' + d3.all + ' | 4th ' + d4.all + ' | 6th ' + d6.all + ' | 7th ' + d7.all, d2: d2.c, d3: d3.c, d4: d4.c, d6: d6.c, d7: d7.c, ton: Math.round(100 * at(0)) };
  };
  // which maqam those degrees spell (Arabic theory)
  L.spell = (s) => {
    const { d2, d3, d4, d6, d7 } = s;
    if (d2 === 150 && d3 === 300 && d4 === 400) return 'saba';
    if (d2 === 150 && d3 === 300) return d6 === 850 ? 'husseini' : 'bayati';
    if (d2 === 100 && d3 === 300) return 'kurd';
    if (d2 === 100 && d3 === 400) return 'hijaz';
    if (d2 === 150 && d3 === 350) return d4 === 450 ? 'huzam' : 'sikah';
    if (d2 === 200 && d3 === 350) return d6 === 800 ? 'suznak' : 'rast';
    if (d2 === 200 && d3 === 300) return 'nahawand';
    if (d2 === 200 && d3 === 400) return 'ajam';
    return '?';
  };
  L.FAMIDX = (name) => L.KMQ.fams.indexOf(name);
  // best tonic for a given maqam family according to the detector
  L.bestTonicFor = (P, fam) => { const NF = L.KMQ.fams.length, f = L.FAMIDX(fam); let b = 0; for (let r = 1; r < 48; r++) if (P[r * NF + f] > P[b * NF + f]) b = r; return b; };
  return 'lib4 ok';
})()

(() => {
  // Test bench part 3: maqam detector (48 tonics x 14 maqam families) on captured songs.
  const L = window.KT;
  L.maqP = (views, KM) => {
    const B = 48, NH = KM.b1.length, NF = KM.fams.length, K = [-3, -2, -1, 0, 1, 2, 3].map((i) => Math.exp(-0.5 * i * i));
    const V = views.map((IN) => { const h = new Float64Array(B); for (let j = 0; j < B; j++) for (let i = -3; i <= 3; i++) h[j] += K[i + 3] * (+IN[(((j - i) % B) + B) % B] || 0); let mx = 0; for (let j = 0; j < B; j++) mx = Math.max(mx, h[j]); if (mx > 0) for (let j = 0; j < B; j++) h[j] /= mx; return h; });
    const lg = new Float64Array(B * NF), hid = new Float64Array(NH);
    for (let r = 0; r < B; r++) {
      for (let u = 0; u < NH; u++) hid[u] = KM.b1[u];
      for (let v = 0; v < 3; v++) { const h = V[v]; for (let j = 0; j < B; j++) { const x = h[(j + r) % B]; if (!x) continue; const row = (v * B + j) * NH; for (let u = 0; u < NH; u++) hid[u] += x * KM.W1[row + u]; } }
      for (let f = 0; f < NF; f++) { let o = KM.b2[f]; for (let u = 0; u < NH; u++) if (hid[u] > 0) o += hid[u] * KM.W2[u * NF + f]; lg[r * NF + f] = o; }
    }
    let mx = -1e9; for (const v of lg) mx = Math.max(mx, v); let z = 0; const p = Array.from(lg, (v) => { const e = Math.exp(v - mx); z += e; return e; });
    return p.map((x) => x / z);   // index r * NF + f
  };
  L.NOTE = ['C', 'C+', 'C#', 'Db-', 'D', 'D+', 'Eb', 'E-', 'E', 'E+', 'F', 'F+', 'F#', 'Gb-', 'G', 'G+', 'Ab', 'A-', 'A', 'A+', 'Bb', 'B-', 'B', 'B+'];
  L.n48 = (r) => { const s = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][Math.floor(r / 4) % 12]; const q = r % 4; return s + (q === 0 ? '' : q === 1 ? '+25' : q === 2 ? '+50' : '-25'); };
  L.n48b = (r) => { const q = r % 4; if (q === 3) return ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'][(Math.floor(r / 4) + 1) % 12] + '-25'; return L.n48(r); };
  // top peaks of a 48-bin profile, as note names with quarter tones
  L.peaks = (H, k) => { const t = H.reduce((a, b) => a + b, 0) || 1; const pk = []; for (let j = 0; j < 48; j++) { const a = H[(j + 47) % 48], b = H[j], c = H[(j + 1) % 48]; if (b > 0 && b >= a && b >= c) pk.push([j, b / t]); } pk.sort((x, y) => y[1] - x[1]); return pk.slice(0, k || 8).map(([j, v]) => L.n48b(j) + ':' + Math.round(100 * v)).join(' '); };
  L.maqTop = (sec, T, KM, k) => { const v = ['hr', 'ch', 'sl'].map((n) => L.tot(sec.slice(0, T), n)); const p = L.maqP(v, KM); const NF = KM.fams.length; const o = p.map((x, i) => [i, x]).sort((a, b) => b[1] - a[1]).slice(0, k || 3); return o.map(([i, x]) => KM.fams[i % NF] + '@' + L.n48b(Math.floor(i / NF)) + ':' + Math.round(100 * x)); };
  return 'lib3 ok';
})()

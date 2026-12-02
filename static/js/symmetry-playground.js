/* Symmetry playground
 *
 * Pick a 3D Topology shape and a symmetry group. Four random group elements are
 * sampled with the same parametrization as in training, g = exp(sum_i w_i G_i)
 * over the same Lie-algebra bases (src/data/augmentations.py; O(3) additionally
 * composes with the reflection diag(-1, 1, 1)). Each view animates along the
 * one-parameter path exp(t X), t in [0, 1], from the identity to g. Magnitudes
 * are smaller than in training so every view fits on screen, and draws that would
 * not visibly show their group's defining effect are rejected (see acceptable()).
 *
 * The browser does not run a model. The output bars are schematic: their length
 * only encodes the learnability tier of each group (Fig. 2, both datasets and
 * all augmentation budgets), not a measured value.
 */
(function () {
  'use strict';

  const root = document.getElementById('sym-play');
  if (!root) return;

  const reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Schematic bar lengths per tier (keep in sync with the ranking in index.html).
  const LEVELS = {
    base: { acc: 0.95, inv: 0.12 },
    comp: { acc: 0.68, inv: 0.45 },
    non:  { acc: 0.38, inv: 0.85 }
  };

  const TIERS = {
    base: { name: 'Base angle-preserving', color: '#2774b9' },
    comp: { name: 'Composite angle-preserving', color: '#03652c' },
    non:  { name: 'Non-angle-preserving', color: '#e8620f' }
  };

  // Colors follow the learnability pyramid (Fig. 2 legend).
  const GROUPS = {
    SO:    { label: 'SO(3)',    tier: 'base', color: '#0b4d92', desc: '<b>SO(3)</b>: rotations. Distances and angles are preserved.' },
    O:     { label: 'O(3)',     tier: 'base', color: '#2878b8', desc: '<b>O(3)</b>: rotations and reflections. Two of the views are mirror images.' },
    T:     { label: 'T(3)',     tier: 'base', color: '#57a0d0', desc: '<b>T(3)</b>: translations. Only the position changes.' },
    Scale: { label: 'Scale(3)', tier: 'base', color: '#97c3e0', desc: '<b>Scale(3)</b>: uniform scaling. The size changes; the shape and its angles do not.' },
    SE:    { label: 'SE(3)',    tier: 'comp', color: '#98d494', desc: '<b>SE(3)</b>: rotations combined with translations (rigid motions).' },
    Sim:   { label: 'Sim(3)',   tier: 'comp', color: '#03652c', desc: '<b>Sim(3)</b>: rotations, translations and uniform scaling together.' },
    SL:    { label: 'SL(3)',    tier: 'non',  color: '#fca45f', desc: '<b>SL(3)</b>: volume-preserving linear maps, such as shears and squeezes. Angles are no longer preserved: the right angles of the box become slanted.' },
    GL:    { label: 'GL(3)',    tier: 'non',  color: '#ea620f', desc: '<b>GL(3)</b>: any invertible linear map. Both angles and volume change.' },
    Aff:   { label: 'Aff(3)',   tier: 'non',  color: '#a03404', desc: '<b>Aff(3)</b>: any invertible linear map followed by a translation.' }
  };
  const ORDER = ['SO', 'O', 'T', 'Scale', 'SE', 'Sim', 'SL', 'GL', 'Aff'];

  const N_VIEWS = 4;
  const VIEW_H = 1.5;          // half-width of every view, in normalized shape units
  const FIT = 1.38;            // transformed shapes must stay inside this radius
  const PITCH = -0.95;         // camera tilt (rad)
  const YAW0 = 0.45, YAW_AMP = 0.22, ORBIT_PERIOD = 16;
  // timeline (seconds)
  const T_MORPH = 1.1, STAGGER = 0.12, T_FLIP = 0.55, T_FEED = 0.9, T_OUT = 0.8;

  // ------------------------------------------------------------------
  // Random numbers
  // ------------------------------------------------------------------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randn(rng) {
    let u = 0;
    while (u === 0) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  }
  const unif = (rng, a, b) => a + (b - a) * rng();
  const signed = (rng, a, b) => (rng() < 0.5 ? -1 : 1) * unif(rng, a, b);
  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // ------------------------------------------------------------------
  // 3D Topology shapes (same construction as Topology3D_v2)
  // ------------------------------------------------------------------
  const TAU = 2 * Math.PI, RR = 1.0, rr = 0.4;

  function spherePt(rng, cx) {
    const th = TAU * rng(), ph = Math.acos(1 - 2 * rng());
    return [Math.sin(ph) * Math.cos(th) + cx, Math.sin(ph) * Math.sin(th), Math.cos(ph)];
  }
  function torusPt(rng) {
    const th = TAU * rng(), ph = TAU * rng();
    return [(RR + rr * Math.cos(th)) * Math.cos(ph), (RR + rr * Math.cos(th)) * Math.sin(ph), rr * Math.sin(th)];
  }

  const SHAPES = [
    { name: 'Sphere', gen: (rng, n) => Array.from({ length: n }, () => spherePt(rng, 0)) },
    { name: 'Torus', gen: (rng, n) => Array.from({ length: n }, () => torusPt(rng)) },
    { name: 'Double torus', gen: (rng, n) => {
      const out = [], shift = 0.9;
      while (out.length < n) {
        const p = torusPt(rng);
        const c = rng() < 0.5 ? -shift : shift;
        const x = p[0] + c;
        const dRing = Math.hypot(x + c, p[1]) - RR;    // distance to the opposite torus' ring
        if (Math.hypot(dRing, p[2]) >= rr) out.push([x, p[1], p[2]]);
      }
      return out;
    } },
    { name: 'Two spheres', gen: (rng, n) => {
      const h = n >> 1;
      return Array.from({ length: n }, (_, i) => spherePt(rng, i < h ? -1.5 : 1.5));
    } },
    { name: 'Linked tori', gen: (rng, n) => {
      const h = n >> 1, out = [];
      for (let i = 0; i < n; i++) {
        const th = TAU * rng(), ph = TAU * rng();
        const a = RR + rr * Math.cos(th);
        out.push(i < h
          ? [a * Math.cos(ph) - RR / 2, a * Math.sin(ph), rr * Math.sin(th)]
          : [a * Math.cos(ph) + RR / 2, rr * Math.sin(th), a * Math.sin(ph)]);
      }
      return out;
    } }
  ];

  // Center, normalize so the bounding box fits in the unit ball, and shuffle
  // (so the first k points are a uniform subsample).
  function buildShape(idx) {
    const rng = mulberry32(101 + idx);
    const pts = shuffle(SHAPES[idx].gen(rng, 512), rng);
    const mean = [0, 1, 2].map(d => pts.reduce((s, p) => s + p[d], 0) / pts.length);
    pts.forEach(p => { p[0] -= mean[0]; p[1] -= mean[1]; p[2] -= mean[2]; });
    const lo = [0, 1, 2].map(d => Math.min(...pts.map(p => p[d])));
    const hi = [0, 1, 2].map(d => Math.max(...pts.map(p => p[d])));
    let k = 0;
    for (let c = 0; c < 8; c++) {
      const v = [0, 1, 2].map(d => ((c >> d) & 1 ? hi[d] : lo[d]));
      k = Math.max(k, Math.hypot(v[0], v[1], v[2]));
    }
    pts.forEach(p => { p[0] /= k; p[1] /= k; p[2] /= k; });
    const box = [];
    for (let c = 0; c < 8; c++) box.push([0, 1, 2].map(d => ((c >> d) & 1 ? hi[d] : lo[d]) / k));
    return { pts, box };
  }

  const BOX_EDGES = [];
  for (let a = 0; a < 8; a++) for (let d = 0; d < 3; d++) if (!((a >> d) & 1)) BOX_EDGES.push([a, a | (1 << d)]);

  // ------------------------------------------------------------------
  // 4x4 homogeneous matrices (row-major) and the Lie-algebra bases
  // ------------------------------------------------------------------
  const zeros = () => new Array(16).fill(0);
  function eye() { const m = zeros(); m[0] = m[5] = m[10] = m[15] = 1; return m; }
  function E(i, j) { const m = zeros(); m[i * 4 + j] = 1; return m; }
  function diag4(a, b, c, d) { const m = zeros(); m[0] = a; m[5] = b; m[10] = c; m[15] = d; return m; }
  function skew(i, j) { const m = zeros(); m[i * 4 + j] = 1; m[j * 4 + i] = -1; return m; }
  function matMul(A, B) {
    const C = zeros();
    for (let i = 0; i < 4; i++)
      for (let k = 0; k < 4; k++) {
        const a = A[i * 4 + k];
        if (a !== 0) for (let j = 0; j < 4; j++) C[i * 4 + j] += a * B[k * 4 + j];
      }
    return C;
  }
  const scaleMat = (A, s) => A.map(v => v * s);
  function combo(basis, w) {
    const m = zeros();
    basis.forEach((B, i) => { for (let k = 0; k < 16; k++) m[k] += w[i] * B[k]; });
    return m;
  }
  // Matrix exponential: scaling and squaring with a Taylor series.
  function expm(X) {
    let norm = 0;
    for (let i = 0; i < 4; i++) norm = Math.max(norm, Math.abs(X[i * 4]) + Math.abs(X[i * 4 + 1]) + Math.abs(X[i * 4 + 2]) + Math.abs(X[i * 4 + 3]));
    const s = norm > 0.25 ? Math.ceil(Math.log2(norm / 0.25)) : 0;
    const Y = scaleMat(X, Math.pow(2, -s));
    let result = eye(), term = eye();
    for (let k = 1; k <= 10; k++) {
      term = scaleMat(matMul(term, Y), 1 / k);
      for (let i = 0; i < 16; i++) result[i] += term[i];
    }
    for (let i = 0; i < s; i++) result = matMul(result, result);
    return result;
  }

  const ROT = [skew(0, 1), skew(0, 2), skew(1, 2)];
  const TRANS = [E(0, 3), E(1, 3), E(2, 3)];
  const SCALE = [diag4(1, 1, 1, 0)];
  const SL_BASIS = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (i !== j) SL_BASIS.push(E(i, j));
  SL_BASIS.push(diag4(1, -1, 0, 0), diag4(0, 1, -1, 0));
  const GL_BASIS = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) GL_BASIS.push(E(i, j));

  const nvec = (rng, k, a, b) => Array.from({ length: k }, () => unif(rng, a, b));

  function rotationCoeffs(rng) {
    const d = [randn(rng), randn(rng), randn(rng)];
    const n = Math.hypot(d[0], d[1], d[2]) || 1;
    const angle = signed(rng, 0.8, Math.PI);
    return d.map(v => (v / n) * angle);
  }

  // Each sampler returns a Lie-algebra element X (g = exp(X)), or null to reject.
  const SAMPLERS = {
    SO: rng => combo(ROT, rotationCoeffs(rng)),
    O: rng => combo(ROT, rotationCoeffs(rng)),
    T: rng => {
      const w = nvec(rng, 3, -0.45, 0.45);
      return Math.hypot(w[0], w[1], w[2]) < 0.3 ? null : combo(TRANS, w);
    },
    Scale: rng => combo(SCALE, [signed(rng, 0.2, 0.32)]),
    SE: rng => {
      const w = nvec(rng, 3, -0.4, 0.4);
      return Math.hypot(w[0], w[1], w[2]) < 0.25 ? null
        : combo(ROT.concat(TRANS), rotationCoeffs(rng).concat(w));
    },
    Sim: rng => combo(ROT.concat(TRANS, SCALE),
      rotationCoeffs(rng).concat(nvec(rng, 3, -0.3, 0.3), [signed(rng, 0.18, 0.28)])),
    SL: rng => combo(SL_BASIS, nvec(rng, 8, -0.35, 0.35)),
    GL: rng => combo(GL_BASIS, nvec(rng, 9, -0.3, 0.3)),
    // Aff: X = [[A, v], [0, 0]] in aff(3) with A drawn as for GL. The translation of
    // exp(X) is phi(A) v, phi(A) = sum_k A^k / (k+1)!, so v is solved for a final
    // translation of visible length (as for T); otherwise Aff could look like GL.
    Aff: rng => {
      const X = combo(GL_BASIS, nvec(rng, 9, -0.3, 0.3));
      const room = FIT - singularValues(expm(X))[0];
      if (room < 0.28) return null;
      const d = [randn(rng), randn(rng), randn(rng)], n = Math.hypot(d[0], d[1], d[2]) || 1;
      const len = unif(rng, 0.28, Math.min(0.4, room));
      const v = solve3(phi(X), d.map(x => (x / n) * len));
      if (!v) return null;
      X[3] = v[0]; X[7] = v[1]; X[11] = v[2];
      return X;
    }
  };

  // phi(A) as a 3x3 matrix: column i is the translation of exp([[A, e_i], [0, 0]]).
  function phi(A) {
    const P = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i++) {
      const Xi = A.slice(); Xi[3] = 0; Xi[7] = 0; Xi[11] = 0; Xi[i * 4 + 3] = 1;
      const G = expm(Xi);
      P[0][i] = G[3]; P[1][i] = G[7]; P[2][i] = G[11];
    }
    return P;
  }
  // Solve P x = b (Cramer's rule).
  function solve3(P, b) {
    const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(P);
    if (Math.abs(D) < 1e-9) return null;
    return [0, 1, 2].map(c => det(P.map((row, r) => row.map((x, j) => (j === c ? b[r] : x)))) / D);
  }

  // Singular values of the linear part via eigenvalues of A^T A (Jacobi).
  function singularValues(M) {
    const A = [[M[0], M[1], M[2]], [M[4], M[5], M[6]], [M[8], M[9], M[10]]];
    const a = [0, 1, 2].map(i => [0, 1, 2].map(j => A[0][i] * A[0][j] + A[1][i] * A[1][j] + A[2][i] * A[2][j]));
    for (let sweep = 0; sweep < 30; sweep++) {
      if (a[0][1] ** 2 + a[0][2] ** 2 + a[1][2] ** 2 < 1e-18) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(a[p][q]) < 1e-15) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const kp = a[k][p], kq = a[k][q]; a[k][p] = c * kp - s * kq; a[k][q] = s * kp + c * kq; }
        for (let k = 0; k < 3; k++) { const pk = a[p][k], qk = a[q][k]; a[p][k] = c * pk - s * qk; a[q][k] = s * pk + c * qk; }
      }
    }
    return [a[0][0], a[1][1], a[2][2]].map(v => Math.sqrt(Math.max(v, 0))).sort((x, y) => y - x);
  }

  function fits(M) {
    return singularValues(M)[0] + Math.hypot(M[3], M[7], M[11]) <= FIT;
  }

  function acceptable(key, X) {
    if (!X) return false;
    const M = expm(X);
    if (!fits(M) || !fits(expm(scaleMat(X, 0.5)))) return false;
    // groups described as including a translation must visibly translate
    if (key === 'Sim' && Math.hypot(M[3], M[7], M[11]) < 0.15) return false;
    if (key === 'Aff' && Math.hypot(M[3], M[7], M[11]) < 0.27) return false;
    if (GROUPS[key].tier === 'non') {
      const sv = singularValues(M);
      if (sv[0] / sv[2] < 1.5) return false;                       // clearly not angle-preserving
      if (key === 'GL' && Math.abs(Math.log(sv[0] * sv[1] * sv[2])) < 0.2) return false; // volume visibly changes (unlike SL)
      // the box's right angles must visibly change (edges are A e_x, A e_y, A e_z)
      const c = [0, 1, 2].map(j => [M[j], M[4 + j], M[8 + j]]);
      const cosAbs = (u, v) => Math.abs(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v));
      if (Math.max(cosAbs(c[0], c[1]), cosAbs(c[0], c[2]), cosAbs(c[1], c[2])) < 0.25) return false;
    }
    return true;
  }

  function sampleOne(key, rng) {
    let last = null;
    for (let i = 0; i < 2000; i++) {
      const X = SAMPLERS[key](rng);
      if (acceptable(key, X)) return X;
      if (X) last = X;
    }
    return last;
  }

  function sampleViews(key, seed) {
    const rng = mulberry32(seed);
    const flips = key === 'O' ? shuffle([true, true, false, false], rng) : [false, false, false, false];
    return flips.map(flip => ({ X: sampleOne(key, rng), flip, M: eye(), flipT: 0 }));
  }

  // ------------------------------------------------------------------
  // Drawing
  // ------------------------------------------------------------------
  function makeView(cv, nPts, opts) {
    return { cv, ctx: cv.getContext('2d'), w: 0, dpr: 1, nPts, opts: opts || {} };
  }

  function sizeView(v) {
    const rect = v.cv.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    // check both: a canvas starts at 300x150, so a target width of exactly 300 must still fix the height
    if (v.cv.width !== w || v.cv.height !== w) { v.cv.width = w; v.cv.height = w; }
    v.w = w; v.dpr = w / rect.width;
  }

  function drawView(v, shape, M, yaw, color, boxColor, extra) {
    const { ctx, w } = v;
    if (!w) return;
    const dpr = v.dpr, o = v.opts;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, w);
    const s = (w / 2) / (o.viewH || VIEW_H), c0 = w / 2;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(PITCH), sp = Math.sin(PITCH);
    const proj = (x, y, z) => {
      const x1 = cy * x - sy * y, y1 = sy * x + cy * y;
      return [c0 + s * x1, c0 - s * (cp * y1 - sp * z), sp * y1 + cp * z];
    };
    const tf = p => [
      M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3],
      M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7],
      M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]
    ];
    const strokeBox = (corners) => {
      ctx.beginPath();
      BOX_EDGES.forEach(([a, b]) => { ctx.moveTo(corners[a][0], corners[a][1]); ctx.lineTo(corners[b][0], corners[b][1]); });
      ctx.stroke();
    };

    if (!o.icon) {
      // origin marker
      const org = proj(0, 0, 0), L = 4 * dpr;
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = dpr;
      ctx.beginPath(); ctx.moveTo(org[0] - L, org[1]); ctx.lineTo(org[0] + L, org[1]);
      ctx.moveTo(org[0], org[1] - L); ctx.lineTo(org[0], org[1] + L); ctx.stroke();
      // ghost of the untransformed bounding box
      if (o.ghost) {
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.strokeStyle = '#d5dce5';
        strokeBox(shape.box.map(p => proj(p[0], p[1], p[2])));
        ctx.setLineDash([]);
      }
    }

    // points, back to front, faded with depth
    const n = Math.min(v.nPts, shape.pts.length);
    if (!v.xs || v.xs.length !== n) { v.xs = new Float32Array(n); v.ys = new Float32Array(n); v.zs = new Float32Array(n); v.order = new Uint16Array(n); }
    for (let i = 0; i < n; i++) {
      const q = tf(shape.pts[i]), pr = proj(q[0], q[1], q[2]);
      v.xs[i] = pr[0]; v.ys[i] = pr[1]; v.zs[i] = pr[2]; v.order[i] = i;
    }
    const zs = v.zs;
    v.order.sort((a, b) => zs[a] - zs[b]);
    const rad = (o.radius || 1.3) * dpr;
    ctx.fillStyle = color;
    for (let k = 0; k < n; k++) {
      const i = v.order[k];
      const t = Math.min(1, Math.max(0, (zs[i] + VIEW_H) / (2 * VIEW_H)));
      ctx.globalAlpha = 0.25 + 0.65 * t;
      ctx.beginPath();
      ctx.arc(v.xs[i], v.ys[i], rad * (0.75 + 0.5 * t), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (!o.icon) {
      ctx.strokeStyle = boxColor; ctx.lineWidth = 1.3 * dpr; ctx.globalAlpha = 0.75;
      strokeBox(shape.box.map(p => { const q = tf(p); return proj(q[0], q[1], q[2]); }));
      ctx.globalAlpha = 1;
    }

    if (extra && extra.mirrored > 0.5) {
      ctx.globalAlpha = Math.min(1, (extra.mirrored - 0.5) * 2);
      ctx.font = `600 ${10 * dpr}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = '#64748b';
      ctx.textBaseline = 'top';
      ctx.fillText('mirrored', 6 * dpr, 5 * dpr);
      ctx.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------------
  // DOM
  // ------------------------------------------------------------------
  const $ = sel => root.querySelector(sel);
  const shapeChips = Array.from(root.querySelectorAll('[data-shape]'));
  const groupChips = Array.from(root.querySelectorAll('[data-group]'));
  const rankTiers = Array.from(root.querySelectorAll('[data-rank-tier]'));
  const rankGroups = Array.from(root.querySelectorAll('[data-rank-group]'));
  const arrows = Array.from(root.querySelectorAll('.sp-arrow'));
  const modelNode = $('.sp-model');
  const outNode = $('.sp-output');
  const accBar = $('#sp-acc-bar'), invBar = $('#sp-inv-bar');
  const descEl = $('#sp-desc'), gLabel = $('#sp-g-label');
  const infoBtn = $('.sp-info-btn'), infoPanel = $('#sp-info');

  const inputView = makeView($('#sp-cv-input'), 512, { radius: 1.6 });
  const views = Array.from(root.querySelectorAll('.sp-view')).map(cv => makeView(cv, 384, { radius: 1.2, ghost: true }));
  const icons = shapeChips.map(ch => makeView(ch.querySelector('canvas'), 220, { icon: true, radius: 0.85, viewH: 0.95 }));
  const allViews = [inputView].concat(views, icons);

  const shapes = SHAPES.map((_, i) => buildShape(i));
  const shapeColors = shapeChips.map(ch => getComputedStyle(ch).getPropertyValue('--g').trim() || '#0072b2');

  const state = { shape: 0, group: null, views: [], seed: 1 };
  let run = null;

  // ------------------------------------------------------------------
  // Runs
  // ------------------------------------------------------------------
  const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const clamp01 = t => Math.min(1, Math.max(0, t));

  function setFlow(i, on) { if (arrows[i]) arrows[i].classList.toggle('is-flowing', on && !reduceMotion); }

  function resetOutput() {
    outNode.classList.remove('has-result');
    accBar.style.width = '0';
    invBar.style.width = '0';
  }

  function setGroupUI(key) {
    groupChips.forEach(ch => {
      const on = ch.dataset.group === key;
      ch.classList.toggle('is-active', on);
      ch.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const tier = key ? GROUPS[key].tier : null;
    rankTiers.forEach(r => r.classList.toggle('is-current', r.dataset.rankTier === tier));
    rankGroups.forEach(r => r.classList.toggle('is-current', r.dataset.rankGroup === key));
    if (key) {
      const g = GROUPS[key];
      root.style.setProperty('--g', g.color);
      root.style.setProperty('--tier', TIERS[g.tier].color);
      descEl.innerHTML = g.desc;
      gLabel.textContent = 'g ∈ ' + g.label;
    } else {
      root.style.removeProperty('--g');
      root.style.removeProperty('--tier');
      descEl.textContent = 'Pick a symmetry group to transform the input. The solid box moves with the shape; the dashed box marks where it started.';
      gLabel.textContent = 'g ∈ G';
    }
  }

  function startRun(key, resample) {
    if (resample || !state.views.length || state.group !== key) {
      state.seed += 1;
      state.views = sampleViews(key, 7919 * state.seed + ORDER.indexOf(key));
    }
    state.group = key;
    setGroupUI(key);
    resetOutput();
    [0, 1, 2].forEach(i => setFlow(i, false));
    modelNode.classList.remove('is-busy');
    setFlow(0, true);
    const flip = state.views.some(v => v.flip);
    const morphEnd = T_MORPH + (N_VIEWS - 1) * STAGGER + (flip ? T_FLIP : 0);
    run = { key, t0: performance.now() / 1000, fired: {}, morphEnd, feedEnd: morphEnd + 0.1 + T_FEED };
    requestDraw();
  }

  function updateRun(now) {
    if (!run) return;
    const e = reduceMotion ? 1e9 : now - run.t0;
    const flipStart = T_MORPH + (N_VIEWS - 1) * STAGGER;
    state.views.forEach((v, k) => {
      const s = ease(clamp01((e - k * STAGGER) / T_MORPH));
      let M = expm(scaleMat(v.X, s));
      if (v.flip) {
        const f = ease(clamp01((e - flipStart) / T_FLIP));
        M = matMul(diag4(1 - 2 * f, 1, 1, 1), M);
        v.flipT = f;
      }
      v.M = M;
    });
    const f = run.fired;
    if (!f.morph && e >= run.morphEnd) {
      f.morph = true;
      setFlow(0, false); setFlow(1, true);
      modelNode.classList.add('is-busy');
    }
    if (!f.feed && e >= run.feedEnd) {
      f.feed = true;
      setFlow(1, false); setFlow(2, true);
      modelNode.classList.remove('is-busy');
      const tier = GROUPS[run.key].tier;
      outNode.classList.add('has-result');
      accBar.style.width = (LEVELS[tier].acc * 100) + '%';
      invBar.style.width = (LEVELS[tier].inv * 100) + '%';
    }
    if (f.feed && !f.out && e >= run.feedEnd + T_OUT) {
      f.out = true;
      setFlow(2, false);
      run.finished = true;
    }
  }

  // ------------------------------------------------------------------
  // Render loop (only while the playground is on screen)
  // ------------------------------------------------------------------
  let rafId = null, visible = true;
  const IDENTITY = eye();

  function frame(ms) {
    rafId = null;
    const now = ms / 1000;
    updateRun(now);
    const yaw = reduceMotion ? YAW0 : YAW0 + YAW_AMP * Math.sin(TAU * now / ORBIT_PERIOD);
    const shape = shapes[state.shape], color = shapeColors[state.shape];
    const boxColor = state.group ? '#334155' : '#94a3b8';
    drawView(inputView, shape, IDENTITY, yaw, color, '#94a3b8');
    views.forEach((v, k) => {
      const sv = state.views[k];
      drawView(v, shape, sv ? sv.M : IDENTITY, yaw, color, boxColor, sv && sv.flip ? { mirrored: sv.flipT } : null);
    });
    if (visible && (!reduceMotion || (run && !run.finished))) rafId = requestAnimationFrame(frame);
  }
  function requestDraw() { if (!rafId) rafId = requestAnimationFrame(frame); }

  function drawIcons() {
    icons.forEach((v, i) => { sizeView(v); drawView(v, shapes[i], IDENTITY, YAW0, shapeColors[i], null); });
  }

  function resize() { allViews.forEach(sizeView); drawIcons(); requestDraw(); }

  // ------------------------------------------------------------------
  // Events
  // ------------------------------------------------------------------
  shapeChips.forEach(ch => ch.addEventListener('click', () => {
    state.shape = +ch.dataset.shape;
    shapeChips.forEach(c => {
      const on = c === ch;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (state.group) startRun(state.group, false);  // replay the same g's on the new shape
    else requestDraw();
  }));

  groupChips.forEach(ch => ch.addEventListener('click', () => startRun(ch.dataset.group, true)));

  infoBtn.addEventListener('click', () => {
    const open = infoBtn.getAttribute('aria-expanded') !== 'true';
    infoBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    infoPanel.hidden = !open;
  });

  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(root);
  else window.addEventListener('resize', resize);

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      visible = entries[0].isIntersecting;
      if (visible) requestDraw();
    }).observe(root);
  }

  setGroupUI(null);
  resize();
})();

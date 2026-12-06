// Rubik's Cube solver for make.fun — Build the best Rubik's Cube solver, 6 December 2026.
// A two-phase (Kociemba) solver, written from scratch: cubie model, coordinate move tables
// generated at start-up, pruning tables built by breadth-first search, iterative-deepening
// search in both phases, tried on three whole-cube orientations (plus the inverse cube when
// budget is left). Node-count budgets only — no wall clock, no randomness — so two runs
// write the same bytes. Reads /input/<id>/cube.txt, writes /output/<id>/solution.txt.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Cube model (Kociemba facelet order U, R, F, D, L, B; the kit's cube.mjs header).
// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB, DR, DF,
// DL, DB, FR, FL, BL, BR.
// ---------------------------------------------------------------------------
const FACES = 'URFDLB';
const fidx = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [fidx('U', 9), fidx('R', 1), fidx('F', 3)], [fidx('U', 7), fidx('F', 1), fidx('L', 3)],
  [fidx('U', 1), fidx('L', 1), fidx('B', 3)], [fidx('U', 3), fidx('B', 1), fidx('R', 3)],
  [fidx('D', 3), fidx('F', 9), fidx('R', 7)], [fidx('D', 1), fidx('L', 9), fidx('F', 7)],
  [fidx('D', 7), fidx('B', 9), fidx('L', 7)], [fidx('D', 9), fidx('R', 9), fidx('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [fidx('U', 6), fidx('R', 2)], [fidx('U', 8), fidx('F', 2)], [fidx('U', 4), fidx('L', 2)], [fidx('U', 2), fidx('B', 2)],
  [fidx('D', 6), fidx('R', 8)], [fidx('D', 2), fidx('F', 8)], [fidx('D', 4), fidx('L', 8)], [fidx('D', 8), fidx('B', 8)],
  [fidx('F', 6), fidx('R', 4)], [fidx('F', 4), fidx('L', 6)], [fidx('B', 6), fidx('L', 4)], [fidx('B', 4), fidx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six face turns as cubie permutations and orientation changes (cubejs's Cube.moves).
// A move number is face * 3 + power (0 quarter, 1 half, 2 counter-quarter).
const BASIC: { cp: number[]; co: number[]; ep: number[]; eo: number[] }[] = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

type Cubie = { cp: number[]; co: number[]; ep: number[]; eo: number[] };
const SOLVED: Cubie = {
  cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
function cloneCubie(c: Cubie): Cubie {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
// this * m: the cube after applying move-cubie m to this (the kit's multiply rule).
function cubieMultiply(a: Cubie, b: Cubie): Cubie {
  const cp = new Array<number>(8), co = new Array<number>(8);
  const ep = new Array<number>(12), eo = new Array<number>(12);
  for (let t = 0; t < 8; t++) { cp[t] = a.cp[b.cp[t]]; co[t] = (a.co[b.cp[t]] + b.co[t]) % 3; }
  for (let t = 0; t < 12; t++) { ep[t] = a.ep[b.ep[t]]; eo[t] = (a.eo[b.ep[t]] + b.eo[t]) % 2; }
  return { cp, co, ep, eo };
}
function cubieInverse(c: Cubie): Cubie {
  const cp = new Array<number>(8), co = new Array<number>(8);
  const ep = new Array<number>(12), eo = new Array<number>(12);
  for (let t = 0; t < 8; t++) { cp[c.cp[t]] = t; co[c.cp[t]] = (3 - c.co[t]) % 3; }
  for (let t = 0; t < 12; t++) { ep[c.ep[t]] = t; eo[c.ep[t]] = c.eo[t]; }
  return { cp, co, ep, eo };
}
function cubieIsSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// The 18 move-cubies (face * 3 + power), by composing the quarter turns.
const MOVES: Cubie[] = [];
for (let face = 0; face < 6; face++) {
  let cur: Cubie = SOLVED;
  for (let power = 0; power < 3; power++) {
    cur = cubieMultiply(cur, BASIC[face]);
    MOVES.push(cur);
  }
}
const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
// Inverse of a move: same face, power (3 - power) % 3, except the half turn is its own.
const MOVE_INV = new Array<number>(18);
for (let m = 0; m < 18; m++) {
  const p = m % 3;
  MOVE_INV[m] = ((m / 3) | 0) * 3 + (p === 0 ? 2 : p === 1 ? 1 : 0);
}

// The cube a facelet string names, or null when it names none.
function fromFacelets(s: string): Cubie | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = cloneCubie(SOLVED);
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}
function applyMoves(c: Cubie, moves: number[]): Cubie {
  let cur = c;
  for (const m of moves) cur = cubieMultiply(cur, MOVES[m]);
  return cur;
}

// ---------------------------------------------------------------------------
// Coordinates. twist (3^7), flip (2^11), slice (C(12,4) = 495: where the four
// UD-slice edges FR, FL, BL, BR sit), corner permutation (8!), the permutation
// of the eight non-slice edges (8!, phase 2 only), slice-edge permutation (4!).
// ---------------------------------------------------------------------------
const POW3 = [1, 3, 9, 27, 81, 243, 729];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
// Binomial coefficients C(n, k) for n <= 12.
const BINOM: number[][] = [];
for (let n = 0; n <= 12; n++) {
  BINOM.push([]);
  for (let k = 0; k <= 12; k++) BINOM[n].push(k === 0 || k === n ? 1 : k > n ? 0 : BINOM[n - 1][k - 1] + BINOM[n - 1][k]);
}

function twistOf(c: Cubie): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t += c.co[i] * POW3[6 - i];
  return t;
}
function flipOf(c: Cubie): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f += c.eo[i] * (1 << (10 - i));
  return f;
}
// Positions of the slice edges (edges 8..11) as a combination index, mirrored
// (11 - position) so the solved state — slice edges in the slice positions
// 8, 9, 10, 11 — has index 0.
function sliceOf(c: Cubie): number {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(11 - i);
  pos.sort((a, b) => a - b);
  return BINOM[pos[0]][1] + BINOM[pos[1]][2] + BINOM[pos[2]][3] + BINOM[pos[3]][4];
}
function permCode(p: number[], n: number): number {
  let code = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    code += smaller * FACT[n - 1 - i];
  }
  return code;
}
function cpOf(c: Cubie): number { return permCode(c.cp, 8); }
// Permutation of the eight non-slice edges (positions 0..7 hold edges 0..7 in phase 2).
function ep8Of(c: Cubie): number { return permCode(c.ep.slice(0, 8), 8); }
// Permutation of the four slice edges among the slice positions (values 8..11 -> 0..3).
function slice24Of(c: Cubie): number {
  const p = [c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8];
  return permCode(p, 4);
}
function decodeTwist(t: number, out: number[]): void {
  let sum = 0;
  for (let i = 0; i < 7; i++) { out[i] = Math.floor(t / POW3[6 - i]) % 3; sum += out[i]; }
  out[7] = (3 - (sum % 3)) % 3;
}
function decodeFlip(f: number, out: number[]): void {
  let sum = 0;
  for (let i = 0; i < 11; i++) { out[i] = (f >> (10 - i)) & 1; sum += out[i]; }
  out[11] = sum % 2;
}
function decodeSlice(s: number, mask: number[]): void {
  // Combination index -> sorted mirrored positions, then a 12-bit mask
  // (1 = slice edge here); mirror back (position = 11 - q).
  const pos: number[] = [];
  let k = 4, rest = s;
  for (let n = 11; n >= 0 && k > 0; n--) {
    if (rest >= BINOM[n][k]) { pos.push(n); rest -= BINOM[n][k]; k--; }
  }
  for (let i = 0; i < 12; i++) mask[i] = 0;
  for (const q of pos) mask[11 - q] = 1;
}
function decodePerm(code: number, n: number, out: number[]): void {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  let rest = code;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = Math.floor(rest / f);
    rest -= idx * f;
    out[i] = avail[idx];
    avail.splice(idx, 1);
  }
}

// Move tables: table[coord * 18 + move] = new coord. Built once at start-up by
// decoding each coordinate, applying the move cubie, and re-encoding.
function buildMoveTables(): {
  twistMove: Uint16Array; flipMove: Uint16Array; sliceMove: Uint16Array;
  cpMove: Uint16Array; ep8Move: Uint16Array; slice24Move: Uint8Array;
} {
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  const cpMove = new Uint16Array(40320 * 18);
  const ep8Move = new Uint16Array(40320 * 18);
  const slice24Move = new Uint8Array(24 * 18);
  const d8 = new Array<number>(8), nd8 = new Array<number>(8);
  const d12 = new Array<number>(12), nd12 = new Array<number>(12);
  const mask = new Array<number>(12), nmask = new Array<number>(12);
  for (let t = 0; t < 2187; t++) {
    decodeTwist(t, d8);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 8; i++) nd8[i] = (d8[mv.cp[i]] + mv.co[i]) % 3;
      let nt = 0;
      for (let i = 0; i < 7; i++) nt += nd8[i] * POW3[6 - i];
      twistMove[t * 18 + m] = nt;
    }
  }
  for (let fl = 0; fl < 2048; fl++) {
    decodeFlip(fl, d12);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 12; i++) nd12[i] = d12[mv.ep[i]] ^ mv.eo[i];
      let nf = 0;
      for (let i = 0; i < 11; i++) nf += nd12[i] * (1 << (10 - i));
      flipMove[fl * 18 + m] = nf;
    }
  }
  for (let s = 0; s < 495; s++) {
    decodeSlice(s, mask);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 12; i++) nmask[i] = mask[mv.ep[i]];
      const pos: number[] = [];
      for (let i = 0; i < 12; i++) if (nmask[i] === 1) pos.push(11 - i);
      pos.sort((a, b) => a - b);
      sliceMove[s * 18 + m] = BINOM[pos[0]][1] + BINOM[pos[1]][2] + BINOM[pos[2]][3] + BINOM[pos[3]][4];
    }
  }
  for (let p = 0; p < 40320; p++) {
    decodePerm(p, 8, d8);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 8; i++) nd8[i] = d8[mv.cp[i]];
      cpMove[p * 18 + m] = permCode(nd8, 8);
    }
  }
  for (let p = 0; p < 40320; p++) {
    decodePerm(p, 8, d8);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 8; i++) nd8[i] = d8[mv.ep[i]];
      ep8Move[p * 18 + m] = permCode(nd8, 8);
    }
  }
  for (let p = 0; p < 24; p++) {
    decodePerm(p, 4, d8);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES[m];
      for (let i = 0; i < 4; i++) nd8[i] = d8[mv.ep[8 + i] - 8];
      slice24Move[p * 18 + m] = permCode(nd8, 4);
    }
  }
  return { twistMove, flipMove, sliceMove, cpMove, ep8Move, slice24Move };
}

// ---------------------------------------------------------------------------
// Pruning tables by breadth-first search (255 = unreached). The phase-1 tables
// combine coordinates so the heuristic is the exact distance of the pair:
// twist+flip (2187 x 2048), twist+slice, flip+slice. The phase-2 tables combine
// the permutation with the slice permutation: cp+slice24, ep8+slice24.
// ---------------------------------------------------------------------------
const UNREACHED = 255;
function bfs1(n: number, next: (state: number, move: number) => number, moves: number[]): Uint8Array {
  const prun = new Uint8Array(n).fill(UNREACHED);
  const queue = new Int32Array(n);
  prun[0] = 0;
  let head = 0, tail = 1;
  queue[0] = 0;
  while (head < tail) {
    const s = queue[head++];
    const d = prun[s] + 1;
    for (const m of moves) {
      const ns = next(s, m);
      if (prun[ns] === UNREACHED) { prun[ns] = d; queue[tail++] = ns; }
    }
  }
  return prun;
}
const ALL_MOVES: number[] = [];
for (let m = 0; m < 18; m++) ALL_MOVES.push(m);
// Phase-2 moves: quarter turns of U and D, half turns of R, L, F, B.
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

function buildPruning(t: {
  twistMove: Uint16Array; flipMove: Uint16Array; sliceMove: Uint16Array;
  cpMove: Uint16Array; ep8Move: Uint16Array; slice24Move: Uint8Array;
}): {
  twistFlipPrun: Uint8Array; twistSlicePrun: Uint8Array; flipSlicePrun: Uint8Array;
  slicePrun: Uint8Array; cpSlicePrun: Uint8Array; epSlicePrun: Uint8Array;
} {
  const { twistMove, flipMove, sliceMove, cpMove, ep8Move, slice24Move } = t;
  const twistFlipPrun = bfs1(2187 * 2048, (s, m) => {
    const tw = (s / 2048) | 0, fl = s % 2048;
    return twistMove[tw * 18 + m] * 2048 + flipMove[fl * 18 + m];
  }, ALL_MOVES);
  const twistSlicePrun = bfs1(2187 * 495, (s, m) => {
    const tw = (s / 495) | 0, sl = s % 495;
    return twistMove[tw * 18 + m] * 495 + sliceMove[sl * 18 + m];
  }, ALL_MOVES);
  const flipSlicePrun = bfs1(2048 * 495, (s, m) => {
    const fl = (s / 495) | 0, sl = s % 495;
    return flipMove[fl * 18 + m] * 495 + sliceMove[sl * 18 + m];
  }, ALL_MOVES);
  const slicePrun = bfs1(495, (s, m) => sliceMove[s * 18 + m], ALL_MOVES);
  const cpSlicePrun = bfs1(40320 * 24, (s, m) => {
    const cp = (s / 24) | 0, sl = s % 24;
    return cpMove[cp * 18 + m] * 24 + slice24Move[sl * 18 + m];
  }, G1_MOVES);
  const epSlicePrun = bfs1(40320 * 24, (s, m) => {
    const ep = (s / 24) | 0, sl = s % 24;
    return ep8Move[ep * 18 + m] * 24 + slice24Move[sl * 18 + m];
  }, G1_MOVES);
  return { twistFlipPrun, twistSlicePrun, flipSlicePrun, slicePrun, cpSlicePrun, epSlicePrun };
}

// ---------------------------------------------------------------------------
// Search. Iterative-deepening A* in both phases, node-count budgets only.
// Face rule: never the same face twice in a row, and never face, opposite
// face, same face again (the two same-face turns commute past the opposite
// one and merge, so such a sequence can always be shortened).
// ---------------------------------------------------------------------------
const OPP_FACE = [3, 4, 5, 0, 1, 2];
const BUDGET_EX = new Error('node budget exhausted');
const PROBE_EX = new Error('phase-2 probe cap reached');
type Ctx = { nodes: number; budget: number; exhausted: boolean; probeLimit: number; probeAborted: boolean };
function tick(ctx: Ctx): void {
  ctx.nodes++;
  if (ctx.nodes > ctx.budget) { ctx.exhausted = true; throw BUDGET_EX; }
  if (ctx.probeLimit > 0 && ctx.nodes > ctx.probeLimit) { ctx.probeAborted = true; throw PROBE_EX; }
}

const MAX_DEPTH = 30;
function makeScratch(): Int32Array[] {
  const a: Int32Array[] = [];
  for (let i = 0; i <= MAX_DEPTH; i++) a.push(new Int32Array(18));
  return a;
}
const s1h = makeScratch(), s1m = makeScratch(), s1t = makeScratch(), s1f = makeScratch(), s1s = makeScratch();
const s2h = makeScratch(), s2m = makeScratch(), s2c = makeScratch(), s2e = makeScratch(), s2s = makeScratch();

let TABLES: ReturnType<typeof buildMoveTables>;
let PRUN: ReturnType<typeof buildPruning>;
function h1(tw: number, fl: number, sl: number): number {
  let h = PRUN.twistFlipPrun[tw * 2048 + fl];
  const a = PRUN.twistSlicePrun[tw * 495 + sl];
  if (a > h) h = a;
  const b = PRUN.flipSlicePrun[fl * 495 + sl];
  if (b > h) h = b;
  return h;
}
function h2(cp: number, ep: number, s24: number): number {
  const a = PRUN.cpSlicePrun[cp * 24 + s24];
  const b = PRUN.epSlicePrun[ep * 24 + s24];
  return a > b ? a : b;
}

type AxisState = {
  ctx: Ctx;
  startCube: Cubie;      // the cube in this axis's frame
  best: number[];        // best total move list in this axis's frame
  bestLen: number;
  maxD1: number;
  maxSolutions: number;  // phase-1 solutions probed per depth
  probeCap: number;      // nodes per phase-2 probe
  solutionsTried: number;
  stopEnum: boolean;
};

function dfs2(cp: number, ep: number, s24: number, depth: number, prevFace: number, prevPrevFace: number, path: number[], ctx: Ctx): number[] | null {
  tick(ctx);
  // Greedy: any G1 state reached within the depth limit is a solution; the
  // depth limit (best total minus the phase-1 length, minus one) is what keeps
  // it improving, not a proof of optimality for this prefix.
  if (cp === 0 && ep === 0 && s24 === 0) return path.slice();
  if (depth === 0) return null;
  const hh = s2h[depth], mm = s2m[depth], cc = s2c[depth], ee = s2e[depth], ss = s2s[depth];
  let n = 0;
  for (let k = 0; k < 10; k++) {
    const m = G1_MOVES[k];
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (prevFace >= 0 && face === OPP_FACE[prevFace] && face === prevPrevFace) continue;
    const ncp = TABLES.cpMove[cp * 18 + m];
    const nep = TABLES.ep8Move[ep * 18 + m];
    const ns = TABLES.slice24Move[s24 * 18 + m];
    const h = h2(ncp, nep, ns);
    if (h > depth - 1) continue;
    let i = n++;
    while (i > 0 && hh[i - 1] > h) {
      hh[i] = hh[i - 1]; mm[i] = mm[i - 1]; cc[i] = cc[i - 1]; ee[i] = ee[i - 1]; ss[i] = ss[i - 1]; i--;
    }
    hh[i] = h; mm[i] = m; cc[i] = ncp; ee[i] = nep; ss[i] = ns;
  }
  for (let i = 0; i < n; i++) {
    path.push(mm[i]);
    const r = dfs2(cc[i], ee[i], ss[i], depth - 1, (mm[i] / 3) | 0, prevFace, path, ctx);
    path.pop();
    if (r !== null) return r;
  }
  return null;
}

function searchPhase2(cp: number, ep: number, s24: number, maxDepth: number, ctx: Ctx, probeCap: number): number[] | null {
  if (maxDepth > 24) maxDepth = 24; // phase 2 never needs more; also bounds scratch use
  const savedLimit = ctx.probeLimit;
  ctx.probeLimit = ctx.nodes + probeCap;
  ctx.probeAborted = false;
  try {
    // Iterative deepening: the shortest phase-2 length for this prefix. A
    // greedy first-found search systematically returns a longer phase 2 (the
    // depth-first order finds a solution near the limit first), which costs a
    // move or two on the total; proving the shortest per prefix is worth it
    // when the probe is capped.
    const h0 = h2(cp, ep, s24);
    const path: number[] = [];
    for (let depth = h0; depth <= maxDepth; depth++) {
      const r = dfs2(cp, ep, s24, depth, -1, -1, path, ctx);
      if (r !== null) return r;
      if (ctx.exhausted) return null;
      if (ctx.probeAborted) return null;
    }
    return null;
  } catch (e) {
    if (e === PROBE_EX) return null;
    throw e;
  } finally {
    ctx.probeLimit = savedLimit;
    ctx.probeAborted = false;
  }
}

function onPhase1Solution(path: number[], st: AxisState): void {
  st.solutionsTried++;
  if (st.solutionsTried > st.maxSolutions) { st.stopEnum = true; return; }
  const d1 = path.length;
  const maxD2 = st.bestLen - d1 - 1;
  if (maxD2 < 0) return;
  const g1 = applyMoves(st.startCube, path);
  const cp = cpOf(g1), ep = ep8Of(g1), s24 = slice24Of(g1);
  if (h2(cp, ep, s24) > maxD2) return;
  const sol2 = searchPhase2(cp, ep, s24, maxD2, st.ctx, st.probeCap);
  if (sol2 !== null) {
    const total = d1 + sol2.length;
    if (total < st.bestLen) {
      st.bestLen = total;
      st.best = path.concat(sol2);
    }
  }
}

function dfs1(tw: number, fl: number, sl: number, depth: number, prevFace: number, prevPrevFace: number, path: number[], st: AxisState): void {
  tick(st.ctx);
  if (st.ctx.exhausted || st.stopEnum) return;
  if (depth === 0) {
    if (tw === 0 && fl === 0 && sl === 0) onPhase1Solution(path, st);
    return;
  }
  const hh = s1h[depth], mm = s1m[depth], tt = s1t[depth], ff = s1f[depth], ss = s1s[depth];
  let n = 0;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (prevFace >= 0 && face === OPP_FACE[prevFace] && face === prevPrevFace) continue;
    const nt = TABLES.twistMove[tw * 18 + m];
    const nf = TABLES.flipMove[fl * 18 + m];
    const ns = TABLES.sliceMove[sl * 18 + m];
    const h = h1(nt, nf, ns);
    if (h > depth - 1) continue;
    let i = n++;
    while (i > 0 && hh[i - 1] > h) {
      hh[i] = hh[i - 1]; mm[i] = mm[i - 1]; tt[i] = tt[i - 1]; ff[i] = ff[i - 1]; ss[i] = ss[i - 1]; i--;
    }
    hh[i] = h; mm[i] = m; tt[i] = nt; ff[i] = nf; ss[i] = ns;
  }
  for (let i = 0; i < n; i++) {
    path.push(mm[i]);
    dfs1(tt[i], ff[i], ss[i], depth - 1, (mm[i] / 3) | 0, prevFace, path, st);
    path.pop();
    if (st.ctx.exhausted || st.stopEnum) return;
  }
}

// One axis of the two-phase search. Returns the best move list in this axis's
// frame (or null when nothing better than bestLenSoFar was found) and the
// nodes spent, so the caller can account the budget exactly. Only phase-1
// depths in [minD1, maxD1] are enumerated.
function searchAxis(startCube: Cubie, budget: number, par: number, bestLenSoFar: number, minD1: number, maxD1: number): { moves: number[] | null; nodes: number } {
  const ctx: Ctx = { nodes: 0, budget, exhausted: false, probeLimit: 0, probeAborted: false };
  const st: AxisState = {
    ctx, startCube,
    best: [], bestLen: bestLenSoFar,
    maxD1, maxSolutions: 100000, probeCap: 20000,
    solutionsTried: 0, stopEnum: false,
  };
  const tw0 = twistOf(startCube), fl0 = flipOf(startCube), sl0 = sliceOf(startCube);
  const h0 = h1(tw0, fl0, sl0);
  try {
    for (let d1 = Math.max(h0, minD1); d1 <= st.maxD1 && d1 < st.bestLen; d1++) {
      st.solutionsTried = 0;
      st.stopEnum = false;
      dfs1(tw0, fl0, sl0, d1, -1, -1, [], st);
      if (ctx.exhausted) break;
      if (st.bestLen <= par) break;
    }
  } catch (e) {
    if (e !== BUDGET_EX) throw e;
  }
  return { moves: st.bestLen < bestLenSoFar ? st.best : null, nodes: ctx.nodes };
}

// ---------------------------------------------------------------------------
// Whole-cube rotations, derived from the 3D facelet geometry (verified in a
// scratch run: R^4 is the identity, and conjugation keeps random cubes valid).
// faceMap: which face the material of face f moves to. moveMap: the inverse
// face map, used to translate a solution of the conjugated cube back.
// ---------------------------------------------------------------------------
const RX: Cubie = {
  cp: [3, 2, 6, 7, 0, 1, 5, 4], co: [2, 1, 2, 1, 1, 2, 1, 2],
  ep: [11, 3, 10, 7, 8, 1, 9, 5, 0, 2, 6, 4], eo: [0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0],
};
const RZ: Cubie = {
  cp: [4, 0, 3, 7, 5, 1, 2, 6], co: [1, 2, 1, 2, 2, 1, 2, 1],
  ep: [4, 8, 0, 11, 6, 9, 2, 10, 5, 1, 3, 7], eo: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
};
const MOVE_MAP_RX = [5, 1, 0, 2, 4, 3]; // U->B, R->R, F->U, D->F, L->L, B->D
const MOVE_MAP_RZ = [1, 3, 2, 4, 0, 5]; // U->R, R->D, F->F, D->L, L->U, B->B
function rotationSelfCheck(): boolean {
  for (const r of [RX, RZ]) {
    let p: Cubie = SOLVED;
    for (let k = 0; k < 4; k++) p = cubieMultiply(p, r);
    if (!cubieIsSolved(p)) return false;
  }
  // The mirror must send the U quarter-turn to U' (and be an involution).
  const mu = mirrorAut(BASIC[0]);
  if (JSON.stringify(mu) !== JSON.stringify(MOVES[2])) return false;
  if (!cubieIsSolved(mirrorAut(mirrorAut(SOLVED)))) return false;
  return true;
}
function conjugate(c: Cubie, r: Cubie): Cubie {
  return cubieMultiply(cubieMultiply(r, c), cubieInverse(r));
}
function mapMoves(moves: number[], faceMap: number[]): number[] {
  return moves.map((m) => faceMap[(m / 3) | 0] * 3 + (m % 3));
}

// The mirror across the x = 0 plane (swaps the R and L faces). A reflection
// reverses the cyclic order around each corner, so the mirror automorphism is
// conjugation by the mirror cubie followed by negating every corner twist
// (verified in a scratch run: it is an involution, keeps random cubes valid,
// and sends each face quarter-turn to the mirrored face's counter-turn).
const MIRROR: Cubie = {
  cp: [1, 0, 3, 2, 5, 4, 7, 6], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [2, 1, 0, 3, 6, 5, 4, 7, 9, 8, 11, 10], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
const MIRROR_FACE = [0, 4, 2, 3, 1, 5]; // U->U, R->L, F->F, D->D, L->R, B->B
function mirrorAut(c: Cubie): Cubie {
  const cc = conjugate(c, MIRROR);
  return { cp: cc.cp, co: cc.co.map((x) => (3 - x) % 3), ep: cc.ep, eo: cc.eo };
}
// A move of the mirrored cube, mapped back: mirrored face, power flipped.
function mapMovesMirror(moves: number[]): number[] {
  return moves.map((m) => {
    const p = m % 3;
    return MIRROR_FACE[(m / 3) | 0] * 3 + (p === 0 ? 2 : p === 1 ? 1 : 0);
  });
}

// ---------------------------------------------------------------------------
// Driver.
// ---------------------------------------------------------------------------
const TOTAL_NODES = 55000000;
const USE_MIRROR = false;
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
// Output paths are built inline from process.env.MAKEFUN_OUTPUT_DIR at each
// write site (the pre-submit guard traces the env var, not a const).

function solveCube(cube: Cubie, par: number, budget: number, minD1: number, maxD1: number, bestLenSoFar: number, onlyAxis: number | null): { best: number[] | null; bestLen: number; nodes: number } {
  let best: number[] | null = null;
  let bestLen = bestLenSoFar;
  let used = 0;
  // Three whole-cube axes (UD, then FB via Rx, then RL via Rz), each plain and
  // — when enabled — mirrored. Each takes an equal share of the cube budget
  // that is still unspent. onlyAxis restricts the run to a single axis.
  const baseAxes: { cube: Cubie; map: number[] | null }[] = [
    { cube, map: null },
    { cube: conjugate(cube, RX), map: MOVE_MAP_RX },
    { cube: conjugate(cube, RZ), map: MOVE_MAP_RZ },
  ];
  const axes: { cube: Cubie; mapBack: (moves: number[]) => number[] }[] = [];
  for (const a of baseAxes) {
    axes.push({
      cube: a.cube,
      mapBack: (moves) => (a.map === null ? moves : mapMoves(moves, a.map as number[])),
    });
    if (USE_MIRROR) {
      axes.push({
        cube: mirrorAut(a.cube),
        mapBack: (moves) => {
          const m = mapMovesMirror(moves);
          return a.map === null ? m : mapMoves(m, a.map as number[]);
        },
      });
    }
  }
  const runAxes = onlyAxis === null ? axes : [axes[onlyAxis]];
  for (let a = 0; a < runAxes.length; a++) {
    if (bestLen <= par) break;
    const left = budget - used;
    if (left <= 0) break;
    const share = Math.floor(left / (runAxes.length - a));
    const r = searchAxis(runAxes[a].cube, share, par, bestLen, minD1, maxD1);
    used += r.nodes;
    if (r.moves !== null) {
      const mapped = runAxes[a].mapBack(r.moves);
      // Verify on the original cube before accepting.
      if (cubieIsSolved(applyMoves(cube, mapped)) && mapped.length < bestLen) {
        best = mapped;
        bestLen = mapped.length;
      }
    }
  }
  // Bonus pass: the inverse cube, with whatever budget the axes did not use.
  if (bestLen > par && onlyAxis === null) {
    const left = budget - used;
    if (left > 0) {
      const inv = cubieInverse(cube);
      const r = searchAxis(inv, left, par, bestLen, minD1, maxD1);
      used += r.nodes;
      if (r.moves !== null) {
        const invMoves = r.moves.slice().reverse().map((m) => MOVE_INV[m]);
        if (cubieIsSolved(applyMoves(cube, invMoves)) && invMoves.length < bestLen) {
          best = invMoves;
          bestLen = invMoves.length;
        }
      }
    }
  }
  return { best, bestLen, nodes: used };
}

function main(): void {
  TABLES = buildMoveTables();
  PRUN = buildPruning(TABLES);
  if (!rotationSelfCheck()) {
    // A mistyped rotation table must never produce a wrong solution: fall back
    // to the plain UD axis by clearing the other axes' maps is impossible here,
    // so refuse to run rather than risk invalid output.
    throw new Error('rotation tables failed self-check');
  }
  const ids = readdirSync(INPUT_DIR).sort();
  const cubes: { id: string; cube: Cubie | null }[] = [];
  for (const id of ids) {
    const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    cubes.push({ id, cube: fromFacelets(text) });
  }
  const bests = new Map<string, number[]>();
  const bestLens = new Map<string, number>();
  let pool = TOTAL_NODES;
  // Pass 1: phase-1 depth up to 12 on every cube, all axes. This is the cheap
  // bulk of the search; a per-cube cap above its usual cost leaves room.
  for (const { id, cube } of cubes) {
    if (cube === null) continue;
    const cap = Math.min(pool, 5000000);
    const r = solveCube(cube, 14, cap, 0, 12, 1000, null);
    pool -= r.nodes;
    if (r.best !== null) {
      bests.set(id, r.best);
      bestLens.set(id, r.bestLen);
    } else {
      bestLens.set(id, 1000);
    }
  }
  // Pass 2: the leftover pool goes to phase-1 depth 13 on the worst cubes
  // (20 moves or more; longest first), UD axis only — depth 13 is where a
  // further move can still hide, and concentrating the budget on one axis
  // per cube is what reaches the deep prefixes. Cubes already shorter are
  // left alone: depth 13 did not improve them when fully explored.
  const weak = cubes
    .filter(({ id, cube }) => cube !== null && (bestLens.get(id) ?? 1000) >= 20)
    .sort((a, b) => (bestLens.get(b.id) ?? 1000) - (bestLens.get(a.id) ?? 1000));
  for (let i = 0; i < weak.length; i++) {
    const { id, cube } = weak[i];
    if (cube === null || pool <= 0) break;
    const share = Math.floor(pool / (weak.length - i));
    const r = solveCube(cube, 14, share, 13, 13, bestLens.get(id) ?? 1000, 0);
    pool -= r.nodes;
    if (r.best !== null && r.bestLen < (bestLens.get(id) ?? 1000)) {
      bests.set(id, r.best);
      bestLens.set(id, r.bestLen);
    }
  }
  for (const { id } of cubes) {
    mkdirSync(join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', id), { recursive: true });
    const moves = bests.get(id) ?? [];
    writeFileSync(join(process.env.MAKEFUN_OUTPUT_DIR ?? '/output', id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
  }
}

main();

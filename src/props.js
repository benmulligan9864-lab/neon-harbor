// Procedural architectural detail: walls, street furniture, rooftops,
// skybridges, signs, cables. All functions append into ctx.B buffers.
import * as THREE from 'three';
import { hexToRgb, v3 } from './geo.js';
import { hash } from './grid.js';

const UP = [0, 1, 0];
const STRIPS = 8;
// atlas strip index -> is it Japanese text?
const STRIP_TEXT = ['居酒屋', 'ラーメン', '電脳', '夜城', 'ホテル', 'BAR', 'NOODLE', 'OPEN24'];

// ------------------------------------------------------------- sign atlas
export function createSignAtlas() {
  const W = 1024, H = 512, sw = W / STRIPS;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  STRIP_TEXT.forEach((txt, i) => {
    const chars = [...txt];
    const x = i * sw + sw / 2;
    const step = (H - 40) / chars.length;
    const size = Math.min(sw * 0.72, step * 0.86);
    g.font = `bold ${size}px "Hiragino Sans","Noto Sans JP","Yu Gothic",sans-serif`;
    g.shadowColor = '#fff';
    g.shadowBlur = 10;
    g.fillStyle = '#fff';
    chars.forEach((ch, j) => g.fillText(ch, x, 20 + step * (j + 0.5)));
    // thin neon border
    g.shadowBlur = 6;
    g.strokeStyle = 'rgba(255,255,255,0.85)';
    g.lineWidth = 4;
    g.strokeRect(i * sw + 8, 8, sw - 16, H - 16);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// --------------------------------------------------------------- walls
export function decorateWall(ctx, e) {
  const { B, T, theme, level, y0, y1, h, cell } = ctx;
  const L = e.len;
  const trim = hexToRgb(T.trim);

  // cornice / floor ledge
  if (theme !== 'japantown') {
    B.detailRough.box(e.p(0.5, y1 - 0.04, 0.05), e.u, e.n, L + 0.04, 0.08, 0.1, trim);
  }

  if (level === 0) {
    shopfront(ctx, e);
  } else if (theme === 'corpo') {
    corpoFacade(ctx, e);
  } else {
    punchedWindows(ctx, e);
  }

  // vertical pipes, aligned per (cell, edge) so they run continuously up the tower
  if ((theme === 'kabuki' || theme === 'industrial') && hash(cell, e.k, 77) < 0.35) {
    const r = theme === 'industrial' ? 0.07 : 0.045;
    const t = 0.08 + hash(cell, e.k, 78) * 0.12;
    const col = theme === 'industrial' ? hexToRgb(0x6a3a22) : hexToRgb(0x3a3d3a);
    const p = e.p(t, y0, r + 0.03);
    B.detailMetal.proto('cylLo', p, [r * 2, y1 - y0, r * 2], 0, col);
    if (level > 0 && h(e.k, 79) < 0.3) {
      // little elbow joint
      B.detailMetal.box(e.p(t, y0 + 0.75, r + 0.03), e.u, e.n, r * 3, 0.08, r * 3, col);
    }
  }

  // fire escapes
  if ((theme === 'kabuki' || theme === 'industrial') && level >= 1 && hash(cell, e.k, 91) < 0.22 && L > 1.2) {
    fireEscape(ctx, e);
  }

  // industrial: container ribs + hazard bands
  if (theme === 'industrial') {
    const dark = v3.mul(ctx.wall, 0.7);
    const n = Math.floor(L / 0.24);
    for (let i = 1; i < n; i++) {
      B.detailRough.box(e.p(i / n, (y0 + y1) / 2, 0.02), e.u, e.n, 0.05, y1 - y0 - 0.12, 0.04, dark);
    }
  }

  // AC units hanging off kabuki / japantown walls
  if ((theme === 'kabuki' || theme === 'japantown') && level >= 1 && h(e.k, 40) < 0.45) {
    const t = 0.2 + h(e.k, 41) * 0.6;
    const p = e.p(t, y0 + 0.25, 0.14);
    B.detailRough.box(p, e.u, e.n, 0.34, 0.26, 0.24, hexToRgb(0x8a8a86, 0.7 + h(e.k, 42) * 0.3));
    B.detailMetal.box(e.p(t, y0 + 0.25, 0.265), e.u, e.n, 0.2, 0.2, 0.01, [0.02, 0.02, 0.02]);
  }

  // balconies
  if ((theme === 'kabuki' || theme === 'japantown') && level >= 1 && h(e.k, 50) < 0.18 && L > 1) {
    const w = L * 0.55, t = 0.5;
    B.detailRough.box(e.p(t, y0 + 0.04, 0.22), e.u, e.n, w, 0.08, 0.44, trim);
    B.detailMetal.box(e.p(t, y0 + 0.32, 0.43), e.u, e.n, w, 0.03, 0.03, [0.08, 0.08, 0.09]);
    B.detailMetal.box(e.p(t, y0 + 0.2, 0.43), e.u, e.n, w, 0.24, 0.01, [0.05, 0.05, 0.06]);
    if (h(e.k, 51) < 0.5) {
      // hanging laundry / plants as tiny coloured boxes
      B.detailRough.box(e.p(t - 0.1, y0 + 0.5, 0.35), e.u, e.n, 0.18, 0.2, 0.02, hexToRgb(0x6a2a3a));
      B.glow.proto('sphere', e.p(t + w / 2 - 0.08, y0 + 0.75, 0.3), [0.1, 0.1, 0.1], 0, ctx.neon(e.k + 52));
    }
  }

  // japantown: tiled eave per storey + paper lanterns
  if (theme === 'japantown') {
    const tile = hexToRgb(T.roofTile, 0.9 + h(3) * 0.2);
    const o = 0.38, drop = 0.16, ext = 0.2;
    const a = e.p(-ext * 0.3 / L, y1, 0), b = e.p(1 + ext * 0.3 / L, y1, 0);
    const c = e.p(1 + ext / L, y1 - drop, o), d = e.p(-ext / L, y1 - drop, o);
    B.detailRough.quad(a, b, c, d, tile, v3.norm([e.n[0], 2.2, e.n[2]]));
    B.detailRough.quad(a, b, c, d, v3.mul(tile, 0.5), v3.norm([-e.n[0] * 0.3, -1, -e.n[2] * 0.3]));
    B.glow.box(v3.lerp(c, d, 0.5), e.u, e.n, L + ext * 2, 0.025, 0.025, ctx.neon(e.k + 13));
    if (h(e.k, 60) < 0.45) {
      const t = 0.2 + h(e.k, 61) * 0.6;
      B.glow.proto('cyl', e.p(t, y1 - 0.5, 0.26), [0.16, 0.22, 0.16], 0, hexToRgb(0xff3030, 2.2));
      B.detailMetal.box(e.p(t, y1 - 0.24, 0.26), e.u, e.n, 0.01, 0.06, 0.01, [0.1, 0.1, 0.1]);
    }
  }

  // neon signs
  if (level >= 1 && h(e.k, 5) < T.signChance && L > 0.8) verticalSign(ctx, e);
}

function punchedWindows(ctx, e) {
  const { B, T, theme, y0, y1, h } = ctx;
  if (theme === 'industrial' && h(e.k, 20) > 0.4) return;
  const L = e.len;
  const n = Math.max(1, Math.round(L / (theme === 'japantown' ? 0.9 : 0.72)));
  const seg = L / n;
  const ww = Math.min(seg * (theme === 'japantown' ? 0.7 : 0.55), 0.7);
  const wy0 = y0 + (theme === 'japantown' ? 0.32 : 0.45);
  const wy1 = y1 - (theme === 'japantown' ? 0.32 : 0.35);
  for (let i = 0; i < n; i++) {
    const tc = (i + 0.5) / n;
    const dt = ww / 2 / L;
    const lit = h(e.k, 21, i) < T.litChance;
    const a = e.p(tc - dt, wy0, 0.012), b = e.p(tc + dt, wy0, 0.012);
    const c = e.p(tc + dt, wy1, 0.012), d = e.p(tc - dt, wy1, 0.012);
    if (lit) {
      const col = hexToRgb(T.windows[Math.floor(h(e.k, 22, i) * T.windows.length)], 0.35 + h(e.k, 23, i) * 0.6);
      B.glow.quad(a, b, c, d, col, e.n);
      if (theme === 'japantown') {
        // shoji mullions
        B.detailRough.box(e.p(tc, (wy0 + wy1) / 2, 0.02), e.u, e.n, 0.025, wy1 - wy0, 0.01, [0.05, 0.03, 0.02]);
        B.detailRough.box(e.p(tc, (wy0 + wy1) / 2, 0.02), e.u, e.n, ww, 0.025, 0.01, [0.05, 0.03, 0.02]);
      }
    } else {
      B.detailMetal.quad(a, b, c, d, [0.015, 0.018, 0.025], e.n);
    }
    // window sill
    B.detailRough.box(e.p(tc, wy0 - 0.02, 0.04), e.u, e.n, ww + 0.06, 0.04, 0.08, v3.mul(ctx.wall, 0.6));
  }
}

function corpoFacade(ctx, e) {
  const { B, T, y0, y1, h, cell } = ctx;
  const L = e.len;
  const accent = hexToRgb(T.neon[Math.floor(hash(cell, 300) * 2)], 1.6);
  // glowing floor band every few storeys
  if (ctx.level % 3 === 2 || !ctx.above) B.glow.box(e.p(0.5, y1 - 0.1, 0.015), e.u, e.n, L, 0.022, 0.02, accent);
  // occasional vertical edge strip
  if (hash(cell, e.k, 301) < 0.3) B.glow.box(e.p(0, (y0 + y1) / 2, 0.02), e.u, e.n, 0.03, y1 - y0, 0.03, v3.mul(accent, 0.8));
  // curtain-wall office windows
  const n = Math.max(2, Math.round(L / 0.45));
  for (let i = 0; i < n; i++) {
    if (h(e.k, 31, i) > T.litChance) continue;
    const t0 = i / n + 0.012, t1 = (i + 1) / n - 0.012;
    const col = hexToRgb(T.windows[Math.floor(h(e.k, 32, i) * T.windows.length)], 0.03 + h(e.k, 33, i) * 0.12);
    B.glow.quad(e.p(t0, y0 + 0.12, 0.008), e.p(t1, y0 + 0.12, 0.008), e.p(t1, y1 - 0.2, 0.008), e.p(t0, y1 - 0.2, 0.008), col, e.n);
  }
  // mullions
  for (let i = 1; i < n; i++) {
    B.detailMetal.box(e.p(i / n, (y0 + y1) / 2, 0.02), e.u, e.n, 0.025, y1 - y0, 0.03, [0.03, 0.03, 0.035]);
  }
}

function shopfront(ctx, e) {
  const { B, T, theme, y0, h } = ctx;
  const L = e.len;
  const neon = ctx.neon(e.k + 100);
  if (theme === 'industrial') {
    // hazard stripes + roller door
    const n = Math.max(4, Math.floor(L / 0.18));
    for (let i = 0; i < n; i++) {
      const col = i % 2 ? [0.02, 0.02, 0.02] : hexToRgb(0xffc400, 0.9);
      const t0 = i / n, t1 = (i + 1) / n;
      B.detailRough.quad(e.p(t0, y0, 0.012), e.p(t1, y0, 0.012), e.p(t1 + 0.06, y0 + 0.22, 0.012), e.p(t0 + 0.06, y0 + 0.22, 0.012), col, e.n);
    }
    if (h(e.k, 120) < 0.6) {
      B.detailMetal.box(e.p(0.5, y0 + 0.62, 0.02), e.u, e.n, Math.min(L * 0.6, 1.1), 0.8, 0.04, hexToRgb(0x555a5e));
      B.glow.box(e.p(0.5, y0 + 1.15, 0.05), e.u, e.n, 0.18, 0.08, 0.04, hexToRgb(0xff8a00, 3));
    }
    return;
  }
  const lit = h(e.k, 110) < 0.75;
  const sy0 = y0 + 0.08, sy1 = y0 + 0.88;
  const interior = theme === 'corpo' ? hexToRgb(0xbfefff, 0.5) : hexToRgb(T.windows[0], 0.55);
  const a = e.p(0.12, sy0, 0.012), b = e.p(0.88, sy0, 0.012), c = e.p(0.88, sy1, 0.012), d = e.p(0.12, sy1, 0.012);
  if (lit) B.glow.quad(a, b, c, d, interior, e.n);
  else B.detailMetal.quad(a, b, c, d, [0.015, 0.018, 0.025], e.n);
  // sign band
  if (h(e.k, 111) < 0.8) {
    B.glow.box(e.p(0.5, y0 + 1.04, 0.05), e.u, e.n, L * 0.76, 0.16, 0.04, neon);
    B.detailRough.box(e.p(0.5, y0 + 1.04, 0.03), e.u, e.n, L * 0.82, 0.24, 0.04, [0.02, 0.02, 0.02]);
  }
}

function verticalSign(ctx, e) {
  const { B, y0, h, theme } = ctx;
  const t = 0.2 + h(e.k, 6) * 0.6;
  const width = 0.36 + h(e.k, 7) * 0.12;
  const height = 1.1 + h(e.k, 8) * 1.1;
  const o0 = 0.1, o1 = o0 + width;
  const yb = y0 + 0.15, yt = yb + height;
  const col = ctx.neon(e.k + 200);
  const jp = theme === 'japantown' || theme === 'kabuki';
  const strip = jp ? Math.floor(h(e.k, 9) * 5) : 5 + Math.floor(h(e.k, 9) * 3);
  const s0 = strip / STRIPS, s1 = (strip + 1) / STRIPS;
  const ctr = e.p(t, (yb + yt) / 2, (o0 + o1) / 2);
  // backing board (local x = outward normal, z = along wall)
  B.detailMetal.box(ctr, e.n, e.u, width, height, 0.05, [0.02, 0.02, 0.025]);
  // bracket
  B.detailMetal.box(e.p(t, yt - 0.1, o0 / 2), e.n, e.u, o0, 0.04, 0.04, [0.1, 0.1, 0.1]);
  // glyph faces on both sides
  for (const side of [1, -1]) {
    const off = 0.032 * side;
    const P = (o, y) => {
      const p = e.p(t, y, o);
      return [p[0] + e.u[0] * off, y, p[2] + e.u[2] * off];
    };
    const uvs = side > 0
      ? [[s1, 0], [s0, 0], [s0, 1], [s1, 1]]
      : [[s0, 0], [s1, 0], [s1, 1], [s0, 1]];
    B.signs.quad(P(o0, yb), P(o1, yb), P(o1, yt), P(o0, yt), col, [e.u[0] * side, 0, e.u[2] * side], uvs);
  }
}

function fireEscape(ctx, e) {
  const { B, y0, y1 } = ctx;
  const metal = [0.06, 0.055, 0.05];
  const w = Math.min(e.len * 0.7, 1.6);
  const depth = 0.42;
  B.detailMetal.box(e.p(0.5, y0 + 0.02, depth / 2), e.u, e.n, w, 0.03, depth, metal);
  B.detailMetal.box(e.p(0.5, y0 + 0.38, depth), e.u, e.n, w, 0.025, 0.025, metal);
  for (const s of [-0.5, 0.5]) {
    const tt = 0.5 + (s * w) / e.len;
    B.detailMetal.box(e.p(tt, y0 + 0.2, depth), e.u, e.n, 0.025, 0.38, 0.025, metal);
  }
  // diagonal stair to the next storey
  const start = e.p(0.5 - (w * 0.4) / e.len, y0 + 0.04, depth * 0.5);
  const end = e.p(0.5 + (w * 0.4) / e.len, y1 + 0.02, depth * 0.5);
  const dir = v3.sub(end, start);
  const len = v3.len(dir);
  const d = v3.norm(dir);
  const up = v3.norm(v3.cross(e.n, d));
  B.detailMetal.box(v3.lerp(start, end, 0.5), d, e.n, len, 0.04, depth * 0.8, metal, new THREE.Vector3(...up));
}

// ------------------------------------------------------------ waterfront
export function walkway(ctx, e) {
  const { B, theme, cell } = ctx;
  const y = 0.36;
  if (theme === 'corpo') {
    B.glow.box(e.p(0.5, y - 0.02, 0.02), e.u, e.n, e.len, 0.03, 0.04, hexToRgb(0x00e5ff, 1.4));
    return;
  }
  const grate = hexToRgb(theme === 'industrial' ? 0x3a3530 : 0x24252a);
  const out = 0.5;
  B.detailMetal.quad(e.p(0, y, 0), e.p(1, y, 0), e.p(1, y, out), e.p(0, y, out), grate, UP);
  B.detailMetal.quad(e.p(0, y - 0.05, 0), e.p(1, y - 0.05, 0), e.p(1, y - 0.05, out), e.p(0, y - 0.05, out), v3.mul(grate, 0.4), [0, -1, 0]);
  B.detailMetal.box(e.p(0.5, y - 0.025, out), e.u, e.n, e.len, 0.05, 0.02, v3.mul(grate, 0.8));
  // railing
  if (hash(cell, e.k, 400) < 0.75) {
    const rail = [0.08, 0.08, 0.085];
    const posts = Math.max(2, Math.round(e.len / 0.5));
    for (let i = 0; i <= posts; i++) {
      B.detailMetal.box(e.p(i / posts, y + 0.18, out - 0.03), e.u, e.n, 0.025, 0.36, 0.025, rail);
    }
    B.detailMetal.box(e.p(0.5, y + 0.36, out - 0.03), e.u, e.n, e.len, 0.025, 0.025, rail);
  }
}

export function street(ctx, e) {
  const { B, h, y0, T } = ctx;
  const r = h(e.k, 333);
  const neon = ctx.neon(e.k + 334);
  if (r < 0.2) {
    // vending machine
    const t = 0.2 + h(e.k, 335) * 0.6;
    B.detailRough.box(e.p(t, y0 + 0.32, 0.15), e.u, e.n, 0.32, 0.64, 0.24, v3.mul(neon, 0.12));
    B.glow.quad(e.p(t - 0.12 / e.len, y0 + 0.24, 0.272), e.p(t + 0.12 / e.len, y0 + 0.24, 0.272),
      e.p(t + 0.12 / e.len, y0 + 0.58, 0.272), e.p(t - 0.12 / e.len, y0 + 0.58, 0.272), v3.mul(neon, 0.8), e.n);
  } else if (r < 0.36 && e.len > 1) {
    // noodle stall with glowing awning + steam
    const t = 0.5;
    const w = Math.min(e.len * 0.6, 1.1);
    B.detailRough.box(e.p(t, y0 + 0.17, 0.3), e.u, e.n, w, 0.34, 0.26, hexToRgb(0x4a2a1a));
    const dt = w / 2 / e.len;
    B.glow.quad(e.p(t - dt, y0 + 0.82, 0.02), e.p(t + dt, y0 + 0.82, 0.02),
      e.p(t + dt, y0 + 0.66, 0.5), e.p(t - dt, y0 + 0.66, 0.5), v3.mul(neon, 0.7), v3.norm([e.n[0], 1.5, e.n[2]]));
    B.glow.proto('cyl', e.p(t - dt + 0.05 / e.len, y0 + 0.45, 0.5), [0.12, 0.17, 0.12], 0, hexToRgb(0xff3a2a, 2.4));
    B.glow.proto('cyl', e.p(t + dt - 0.05 / e.len, y0 + 0.45, 0.5), [0.12, 0.17, 0.12], 0, hexToRgb(0xff3a2a, 2.4));
    ctx.vents.push(e.p(t, y0 + 0.36, 0.3));
  } else if (r < 0.48) {
    // street steam vent
    const p = e.p(0.3 + h(e.k, 336) * 0.4, 0.37, 0.25);
    B.detailMetal.box(p, e.u, e.n, 0.22, 0.04, 0.22, [0.05, 0.05, 0.05]);
    ctx.vents.push(p);
  } else if (r < 0.58) {
    // crates / bins
    for (let i = 0; i < 3; i++) {
      const s = 0.14 + h(e.k, 340 + i) * 0.1;
      B.detailRough.box(e.p(0.2 + i * 0.12, y0 + s / 2, 0.16 + h(e.k, 343 + i) * 0.15), e.u, e.n, s, s, s,
        hexToRgb(T.walls[i % T.walls.length], 0.7));
    }
  }
}

// --------------------------------------------------------------- roofs
export function roof(ctx) {
  const { B, T, theme, c, y1, h, edges } = ctx;
  const exposedCount = edges.filter((e) => e.exposed).length;
  const R = c.inradius;
  const ctr = [c.cx, y1, c.cz];
  const trim = hexToRgb(T.trim, 1.2);
  const r = h(1234);

  const pagoda = theme === 'japantown' && exposedCount >= 3;
  if (!pagoda) {
    for (const e of edges) {
      if (!e.exposed) continue;
      B.detailRough.box(e.p(0.5, y1 + 0.1, -0.04), e.u, e.n, e.len, 0.2, 0.08, trim);
    }
  }

  if (theme === 'japantown') {
    if (pagoda) pagodaRoof(ctx);
    else if (r < 0.55) cherryHologram(ctx, ctr, R);
    else garden(ctx, ctr, R);
    return;
  }
  if (theme === 'kabuki') {
    if (r < 0.32) waterTank(ctx, ctr, R);
    else if (r < 0.55) dish(ctx, ctr, R);
    else if (r < 0.68) garden(ctx, ctr, R);
    else if (r < 0.82) billboard(ctx, ctr, R);
    else antennas(ctx, ctr, R);
    return;
  }
  if (theme === 'corpo') {
    if (ctx.level >= 3 && r < 0.3) helipad(ctx, ctr, R);
    else if (r < 0.6) spire(ctx, ctr, R);
    else if (r < 0.72) dish(ctx, ctr, R);
    else if (r < 0.84) garden(ctx, ctr, R);
    else B.glow.proto('ring', [ctr[0], y1 + 0.05, ctr[2]], [R * 1.5, 1, R * 1.5], 0, ctx.neon(77));
    return;
  }
  // industrial
  if (r < 0.35) waterTank(ctx, ctr, R);
  else if (r < 0.58) chimney(ctx, ctr, R);
  else if (r < 0.78) dish(ctx, ctr, R);
  else {
    for (let i = 0; i < 3; i++) {
      const s = 0.25 + h(1240 + i) * 0.2;
      const a = h(1250 + i) * 6.28;
      B.detailRough.boxY([ctr[0] + Math.cos(a) * R * 0.4, y1 + s / 2, ctr[2] + Math.sin(a) * R * 0.4], a, s * 1.6, s, s,
        hexToRgb(T.walls[i % T.walls.length], 0.8));
    }
  }
}

function waterTank(ctx, ctr, R) {
  const { B, y1, h } = ctx;
  const rad = Math.min(R * 0.55, 0.55);
  const legH = 0.35;
  const wood = hexToRgb(h(1300) < 0.5 ? 0x4a3524 : 0x3a3f44);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    B.detailMetal.box([ctr[0] + Math.cos(a) * rad * 0.7, y1 + legH / 2, ctr[2] + Math.sin(a) * rad * 0.7], [1, 0, 0], [0, 0, 1], 0.05, legH, 0.05, [0.06, 0.06, 0.06]);
  }
  B.detailRough.proto('cyl', [ctr[0], y1 + legH, ctr[2]], [rad * 2, 0.75, rad * 2], 0, wood);
  B.detailRough.proto('cone', [ctr[0], y1 + legH + 0.75, ctr[2]], [rad * 2.1, 0.3, rad * 2.1], 0, v3.mul(wood, 0.7));
  B.glow.proto('sphere', [ctr[0], y1 + legH + 1.1, ctr[2]], [0.07, 0.07, 0.07], 0, hexToRgb(0xff2020, 3));
}

function dish(ctx, ctr, R) {
  const { B, y1, h } = ctx;
  const s = Math.min(R * 1.1, 1.1);
  const ang = h(1400) * Math.PI * 2;
  B.detailMetal.proto('cyl', [ctr[0], y1, ctr[2]], [0.08, 0.45, 0.08], 0, [0.15, 0.15, 0.16]);
  B.detailMetal.proto('dish', [ctr[0], y1 + 0.75, ctr[2]], [s, s, s], ang, [0.55, 0.56, 0.6], -0.7);
  B.glow.proto('sphere', [ctr[0] + Math.sin(ang) * 0.25, y1 + 0.75, ctr[2] + Math.cos(ang) * 0.25], [0.06, 0.06, 0.06], 0, ctx.neon(1401));
}

function garden(ctx, ctr, R) {
  const { B, c, y1, h } = ctx;
  const g = c.poly.map((p) => [c.cx + (p[0] - c.cx) * 0.8, y1 + 0.06, c.cz + (p[1] - c.cz) * 0.8]);
  B.detailRough.quad(g[0], g[1], g[2], g[3], hexToRgb(0x1f3a1c), UP);
  const n = 2 + Math.floor(h(1500) * 3);
  for (let i = 0; i < n; i++) {
    const a = h(1510 + i) * 6.28, d = h(1520 + i) * R * 0.55;
    const p = [ctr[0] + Math.cos(a) * d, y1 + 0.06, ctr[2] + Math.sin(a) * d];
    const s = 0.25 + h(1530 + i) * 0.3;
    B.detailRough.proto('cyl', p, [0.06, s, 0.06], 0, hexToRgb(0x2a1d14));
    B.detailRough.proto('sphere', [p[0], p[1] + s + 0.15, p[2]], [s * 1.3, s * 1.1, s * 1.3], a, hexToRgb(0x24502a, 0.7 + h(1540 + i) * 0.6));
  }
  B.glow.proto('sphere', [ctr[0], y1 + 0.15, ctr[2]], [0.08, 0.08, 0.08], 0, hexToRgb(0xc8ffb0, 2));
}

function billboard(ctx, ctr, R) {
  const { B, y1, h } = ctx;
  const a = h(1600) * Math.PI * 2;
  const u = [Math.cos(a), 0, Math.sin(a)], w = [-Math.sin(a), 0, Math.cos(a)];
  const W = Math.min(R * 2.2, 2), Hh = 0.9, base = y1 + 0.55;
  for (const s of [-0.4, 0.4]) {
    B.detailMetal.box([ctr[0] + u[0] * W * s, y1 + 0.3, ctr[2] + u[2] * W * s], u, w, 0.05, 0.6, 0.05, [0.07, 0.07, 0.07]);
  }
  const mid = [ctr[0], base + Hh / 2, ctr[2]];
  B.detailMetal.box(mid, u, w, W, Hh, 0.06, [0.02, 0.02, 0.025]);
  const col = ctx.neon(1601), col2 = ctx.neon(1602);
  B.glow.box([mid[0], base + Hh - 0.03, mid[2]], u, w, W, 0.04, 0.08, col);
  B.glow.box([mid[0], base + 0.03, mid[2]], u, w, W, 0.04, 0.08, col);
  for (let i = 0; i < 3; i++) {
    const yy = base + 0.25 + i * 0.2;
    const ww = W * (0.4 + h(1610 + i) * 0.45);
    B.glow.box([mid[0] + w[0] * 0.04, yy, mid[2] + w[2] * 0.04], u, w, ww, 0.07, 0.01, i === 1 ? col2 : v3.mul(col, 0.7));
    B.glow.box([mid[0] - w[0] * 0.04, yy, mid[2] - w[2] * 0.04], u, w, ww, 0.07, 0.01, i === 1 ? col2 : v3.mul(col, 0.7));
  }
}

function antennas(ctx, ctr, R) {
  const { B, y1, h } = ctx;
  for (let i = 0; i < 3; i++) {
    const a = h(1700 + i) * 6.28, d = h(1710 + i) * R * 0.5;
    const ht = 0.8 + h(1720 + i) * 1.6;
    const p = [ctr[0] + Math.cos(a) * d, y1, ctr[2] + Math.sin(a) * d];
    B.detailMetal.proto('cylLo', p, [0.04, ht, 0.04], 0, [0.12, 0.12, 0.13]);
    B.glow.proto('sphere', [p[0], y1 + ht, p[2]], [0.07, 0.07, 0.07], 0, hexToRgb(0xff2020, 3));
  }
}

function helipad(ctx, ctr, R) {
  const { B, y1, T, cell } = ctx;
  const r = R * 1.6;
  const accent = hexToRgb(T.neon[Math.floor(hash(cell, 300) * 2)], 1.7);
  B.detailMetal.proto('disc', [ctr[0], y1 + 0.02, ctr[2]], [r, 0.08, r], 0, [0.03, 0.035, 0.04]);
  B.glow.proto('ring', [ctr[0], y1 + 0.1, ctr[2]], [r * 0.92, 1, r * 0.92], 0, accent);
  const s = r * 0.25;
  const y = y1 + 0.105;
  B.glow.boxY([ctr[0] - s * 0.5, y, ctr[2]], 0, 0.05, 0.01, s * 1.4, v3.mul(accent, 0.9));
  B.glow.boxY([ctr[0] + s * 0.5, y, ctr[2]], 0, 0.05, 0.01, s * 1.4, v3.mul(accent, 0.9));
  B.glow.boxY([ctr[0], y, ctr[2]], 0, s, 0.01, 0.05, v3.mul(accent, 0.9));
}

function spire(ctx, ctr, R) {
  const { B, y1, h, T, cell } = ctx;
  const ht = 1.8 + h(1800) * 3;
  const rad = Math.min(R * 0.7, 0.6);
  const accent = hexToRgb(T.neon[Math.floor(hash(cell, 300) * 2)], 1.8);
  B.detailMetal.proto('cone', [ctr[0], y1, ctr[2]], [rad * 2, ht, rad * 2], h(1801) * 3, [0.05, 0.055, 0.065]);
  for (let i = 1; i <= 3; i++) {
    const f = i / 4;
    const rr = rad * 2 * (1 - f) * 1.02;
    B.glow.proto('ring', [ctr[0], y1 + ht * f, ctr[2]], [rr, 0.5, rr], 0, accent);
  }
  B.detailMetal.proto('cylLo', [ctr[0], y1 + ht, ctr[2]], [0.03, 0.9, 0.03], 0, [0.2, 0.2, 0.2]);
  B.glow.proto('sphere', [ctr[0], y1 + ht + 0.9, ctr[2]], [0.1, 0.1, 0.1], 0, hexToRgb(0xff2020, 3.5));
}

function chimney(ctx, ctr, R) {
  const { B, y1, h } = ctx;
  const ht = 1.4 + h(1900) * 1.5;
  const rad = Math.min(R * 0.4, 0.35);
  B.detailRough.proto('cyl', [ctr[0], y1, ctr[2]], [rad * 2, ht, rad * 2], 0, hexToRgb(0x5a2e1e));
  for (let i = 0; i < 2; i++) {
    B.detailRough.proto('cyl', [ctr[0], y1 + ht * (0.55 + i * 0.4), ctr[2]], [rad * 2.05, 0.12, rad * 2.05], 0,
      i ? [0.02, 0.02, 0.02] : hexToRgb(0xd8c400));
  }
  B.glow.proto('ring', [ctr[0], y1 + ht, ctr[2]], [rad * 2, 1, rad * 2], 0, hexToRgb(0xff6a00, 3));
  ctx.vents.push([ctr[0], y1 + ht, ctr[2]]);
}

function pagodaRoof(ctx) {
  const { B, T, c, y1, h } = ctx;
  const tile = hexToRgb(T.roofTile, 0.9 + h(2000) * 0.2);
  const under = v3.mul(tile, 0.35);
  const ex = (p, s, y) => [c.cx + (p[0] - c.cx) * s, y, c.cz + (p[1] - c.cz) * s];
  const base = c.poly.map((p) => ex(p, 1.0, y1));
  const outer = c.poly.map((p) => ex(p, 1.42, y1 - 0.05));
  // upturned corners
  outer.forEach((p) => { p[1] += 0.2; });
  const mid = c.poly.map((p) => ex(p, 0.55, y1 + 0.55));
  const top = [c.cx, y1 + 0.95, c.cz];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const out = v3.norm([(outer[i][0] + outer[j][0]) / 2 - c.cx, 1.2, (outer[i][2] + outer[j][2]) / 2 - c.cz]);
    B.detailRough.quad(outer[i], outer[j], mid[j], mid[i], tile, out);
    B.detailRough.tri(mid[i], mid[j], top, v3.mul(tile, 0.9), out);
    // underside of the overhang
    B.detailRough.quad(outer[i], outer[j], base[j], base[i], under, [0, -1, 0]);
    // glowing trim along the eaves
    const ea = outer[i], eb = outer[j];
    const L = v3.len(v3.sub(eb, ea));
    const u = v3.norm(v3.sub(eb, ea));
    const w = v3.norm(v3.cross(u, UP));
    B.glow.box(v3.lerp(ea, eb, 0.5), u, w, L, 0.03, 0.03, ctx.neon(2001), new THREE.Vector3(...v3.norm(v3.cross(w, u))));
  }
  B.detailMetal.proto('cylLo', top, [0.04, 0.6, 0.04], 0, hexToRgb(0x9a7a2a));
  B.glow.proto('sphere', [top[0], top[1] + 0.6, top[2]], [0.09, 0.09, 0.09], 0, hexToRgb(0xffc040, 3));
}

function cherryHologram(ctx, ctr, R) {
  const { B, y1, h } = ctx;
  const pink = hexToRgb(0xff7ab8, 0.9);
  const s = Math.min(R, 1);
  B.glow.proto('ring', [ctr[0], y1 + 0.04, ctr[2]], [s * 1.4, 1, s * 1.4], 0, hexToRgb(0xff4d9a, 2.2));
  B.holo.proto('cyl', [ctr[0], y1, ctr[2]], [0.1, 0.9 * s + 0.4, 0.1], 0, v3.mul(pink, 0.6));
  for (let i = 0; i < 7; i++) {
    const a = h(2100 + i) * 6.28, d = h(2110 + i) * s * 0.55;
    const r = 0.3 + h(2120 + i) * 0.35 * s;
    B.holo.proto('sphere', [ctr[0] + Math.cos(a) * d, y1 + 0.9 * s + 0.4 + h(2130 + i) * 0.4, ctr[2] + Math.sin(a) * d],
      [r * 2, r * 1.6, r * 2], a, v3.mul(pink, 0.5 + h(2140 + i) * 0.5));
  }
  // projector cone
  B.holo.proto('cone', [ctr[0], y1, ctr[2]], [s * 1.3, 0.5, s * 1.3], 0, v3.mul(pink, 0.15));
}

// ----------------------------------------------------- bridges / overhangs
export function underside(ctx, mode, floorY) {
  const { B, edges, c, y0, T, cell } = ctx;
  const glow = hexToRgb(mode === 'bridge' ? 0x00e5ff : T.neon[Math.floor(hash(cell, 300) * T.neon.length)], 1.6);
  const steel = [0.07, 0.07, 0.08];
  for (const e of edges) {
    if (!e.exposed) continue;
    B.glow.box(e.p(0.5, y0 - 0.03, -0.06), e.u, e.n, e.len * 0.92, 0.03, 0.03, glow);
    if (mode === 'bridge') {
      // steel truss under each open side
      const d = 0.5;
      B.detailMetal.box(e.p(0.5, y0 - d, -0.05), e.u, e.n, e.len, 0.05, 0.05, steel);
      const n = Math.max(2, Math.round(e.len / 0.5));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const a = e.p(t0, i % 2 ? y0 - d : y0, -0.05), b = e.p(t1, i % 2 ? y0 : y0 - d, -0.05);
        const dir = v3.sub(b, a);
        const dn = v3.norm(dir);
        B.detailMetal.box(v3.lerp(a, b, 0.5), dn, e.n, v3.len(dir), 0.04, 0.04, steel, new THREE.Vector3(...v3.norm(v3.cross(e.n, dn))));
      }
      // catwalk light dots
      for (let i = 0; i < n; i++) {
        B.glow.box(e.p((i + 0.5) / n, y0 - d - 0.04, -0.05), e.u, e.n, 0.06, 0.02, 0.06, v3.mul(glow, 0.8));
      }
    }
  }
  if (mode === 'overhang') {
    // support columns down to the next block or the sea
    const len = y0 - floorY;
    if (len <= 0.05) return;
    for (let k = 0; k < 4; k++) {
      const p = c.poly[k];
      const x = c.cx + (p[0] - c.cx) * 0.8, z = c.cz + (p[1] - c.cz) * 0.8;
      B.detailMetal.box([x, floorY + len / 2, z], [1, 0, 0], [0, 0, 1], 0.1, len, 0.1, steel);
      B.glow.box([x, floorY + len * 0.5, z], [1, 0, 0], [0, 0, 1], 0.11, 0.05, 0.11, v3.mul(glow, 0.6));
    }
    if (floorY < 0) {
      // footing in the water
      for (let k = 0; k < 4; k++) {
        const p = c.poly[k];
        const x = c.cx + (p[0] - c.cx) * 0.8, z = c.cz + (p[1] - c.cz) * 0.8;
        B.detailRough.box([x, -0.3, z], [1, 0, 0], [0, 0, 1], 0.26, 0.6, 0.26, [0.1, 0.1, 0.11]);
      }
    }
  }
}

// ------------------------------------------------------------ cables
export function buildWires(anchors) {
  const out = [];
  const used = new Set();
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    let links = 0;
    for (let j = i + 1; j < anchors.length && links < 2; j++) {
      const b = anchors[j];
      const d = Math.hypot(a[0] - b[0], a[2] - b[2]);
      if (d < 2.5 || d > 9 || Math.abs(a[1] - b[1]) > 3.5) continue;
      if (hash(i, j, 999) > 0.45) continue;
      const key = i + '-' + j;
      if (used.has(key)) continue;
      used.add(key);
      links++;
      const sag = d * 0.1;
      const SEG = 10;
      let prev = a;
      for (let s = 1; s <= SEG; s++) {
        const t = s / SEG;
        const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * sag, a[2] + (b[2] - a[2]) * t];
        out.push(prev[0], prev[1], prev[2], p[0], p[1], p[2]);
        prev = p;
      }
    }
  }
  return out;
}

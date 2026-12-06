// Organic irregular quad grid (Townscaper-style):
// hex lattice -> triangles -> random pair-merge into quads -> subdivide everything
// into quads -> relax toward squares. Cells are the resulting quads.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(...n) {
  let h = 2166136261 >>> 0;
  for (const v of n) {
    h ^= (v | 0) + 0x9e3779b9;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

export class OrganicGrid {
  constructor({ radius = 7, spacing = 4, seed = 1337, relaxIterations = 60 } = {}) {
    this.radius = radius;
    this.spacing = spacing;
    const rand = mulberry32(seed);

    // 1. Hex lattice points
    const pts = [];
    const idx = new Map();
    const key = (q, r) => q + ',' + r;
    const inHex = (q, r) => Math.abs(q) <= radius && Math.abs(r) <= radius && Math.abs(q + r) <= radius;
    for (let q = -radius; q <= radius; q++) {
      for (let r = -radius; r <= radius; r++) {
        if (!inHex(q, r)) continue;
        idx.set(key(q, r), pts.length);
        pts.push([(q + r / 2) * spacing, r * (Math.sqrt(3) / 2) * spacing]);
      }
    }

    // 2. Triangles
    const tris = [];
    for (let q = -radius; q <= radius; q++) {
      for (let r = -radius; r <= radius; r++) {
        const a = idx.get(key(q, r));
        const b = idx.get(key(q + 1, r));
        const c = idx.get(key(q, r + 1));
        const d = idx.get(key(q + 1, r + 1));
        if (a !== undefined && b !== undefined && c !== undefined) tris.push([a, b, c]);
        if (b !== undefined && d !== undefined && c !== undefined) tris.push([b, d, c]);
      }
    }

    // 3. Randomly merge adjacent triangles into quads
    const ek = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
    const edgeTris = new Map();
    tris.forEach((t, i) => {
      for (let k = 0; k < 3; k++) {
        const e = ek(t[k], t[(k + 1) % 3]);
        if (!edgeTris.has(e)) edgeTris.set(e, []);
        edgeTris.get(e).push(i);
      }
    });
    const used = new Uint8Array(tris.length);
    const order = tris.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const polys = [];
    for (const ti of order) {
      if (used[ti]) continue;
      const t = tris[ti];
      const cands = [];
      for (let k = 0; k < 3; k++) {
        const e = ek(t[k], t[(k + 1) % 3]);
        for (const o of edgeTris.get(e)) if (o !== ti && !used[o]) cands.push([o, k]);
      }
      if (cands.length && rand() < 0.92) {
        const [o, k] = cands[Math.floor(rand() * cands.length)];
        const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3];
        const other = tris[o].find((v) => v !== a && v !== b);
        used[ti] = used[o] = 1;
        polys.push([a, other, b, c]);
      } else {
        used[ti] = 1;
        polys.push([...t]);
      }
    }

    // 4. Subdivide every polygon into quads
    const verts = pts.map((p) => [p[0], p[1]]);
    const mids = new Map();
    const mid = (a, b) => {
      const e = ek(a, b);
      if (!mids.has(e)) {
        mids.set(e, verts.length);
        verts.push([(verts[a][0] + verts[b][0]) / 2, (verts[a][1] + verts[b][1]) / 2]);
      }
      return mids.get(e);
    };
    const quads = [];
    for (const p of polys) {
      let cx = 0, cz = 0;
      for (const v of p) { cx += verts[v][0]; cz += verts[v][1]; }
      const c = verts.length;
      verts.push([cx / p.length, cz / p.length]);
      const n = p.length;
      for (let i = 0; i < n; i++) {
        const prev = p[(i + n - 1) % n], cur = p[i], next = p[(i + 1) % n];
        quads.push([cur, mid(cur, next), c, mid(prev, cur)]);
      }
    }

    // Normalise winding so every quad is CCW when viewed from +Y (signed area in x/z < 0)
    for (const q of quads) {
      if (signedArea(q.map((v) => verts[v])) > 0) q.reverse();
    }

    // Boundary vertices stay fixed
    const edgeCount = new Map();
    for (const q of quads) for (let i = 0; i < 4; i++) {
      const e = ek(q[i], q[(i + 1) % 4]);
      edgeCount.set(e, (edgeCount.get(e) || 0) + 1);
    }
    const fixed = new Uint8Array(verts.length);
    for (const [e, c] of edgeCount) if (c === 1) {
      const [a, b] = e.split('_').map(Number);
      fixed[a] = fixed[b] = 1;
    }

    // 5. Relax: pull each quad toward a best-fit square
    const force = verts.map(() => [0, 0]);
    for (let it = 0; it < relaxIterations; it++) {
      for (const f of force) { f[0] = 0; f[1] = 0; }
      for (const q of quads) {
        let cx = 0, cz = 0;
        for (const v of q) { cx += verts[v][0]; cz += verts[v][1]; }
        cx /= 4; cz /= 4;
        // quads are clockwise in (x,z): rotate corner i by +90°*i into corner 0's frame and average
        let ax = 0, az = 0;
        for (let i = 0; i < 4; i++) {
          let x = verts[q[i]][0] - cx, z = verts[q[i]][1] - cz;
          for (let k = 0; k < i; k++) { const t = x; x = -z; z = t; }
          ax += x; az += z;
        }
        ax /= 4; az /= 4;
        for (let i = 0; i < 4; i++) {
          let x = ax, z = az;
          for (let k = 0; k < i; k++) { const t = x; x = z; z = -t; }
          force[q[i]][0] += cx + x - verts[q[i]][0];
          force[q[i]][1] += cz + z - verts[q[i]][1];
        }
      }
      for (let v = 0; v < verts.length; v++) {
        if (fixed[v]) continue;
        verts[v][0] += force[v][0] * 0.12;
        verts[v][1] += force[v][1] * 0.12;
      }
    }

    // 6. Build cells + adjacency
    this.verts = verts;
    this.cells = quads.map((q, i) => {
      const poly = q.map((v) => verts[v]);
      let cx = 0, cz = 0;
      for (const p of poly) { cx += p[0]; cz += p[1]; }
      cx /= 4; cz /= 4;
      let inr = Infinity;
      for (let k = 0; k < 4; k++) {
        const a = poly[k], b = poly[(k + 1) % 4];
        inr = Math.min(inr, Math.hypot((a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cz));
      }
      return { id: i, v: q, poly, cx, cz, inradius: inr, neighbors: [-1, -1, -1, -1], area: Math.abs(signedArea(poly)) };
    });
    const edgeOwner = new Map();
    this.cells.forEach((c) => {
      for (let k = 0; k < 4; k++) {
        const e = ek(c.v[k], c.v[(k + 1) % 4]);
        if (edgeOwner.has(e)) {
          const [oc, ok] = edgeOwner.get(e);
          c.neighbors[k] = oc;
          this.cells[oc].neighbors[ok] = c.id;
        } else edgeOwner.set(e, [c.id, k]);
      }
    });

    // Spatial hash for point lookups
    this.bucket = 3;
    this.buckets = new Map();
    for (const c of this.cells) {
      let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
      for (const p of c.poly) {
        minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]);
        minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]);
      }
      for (let bx = Math.floor(minx / this.bucket); bx <= Math.floor(maxx / this.bucket); bx++)
        for (let bz = Math.floor(minz / this.bucket); bz <= Math.floor(maxz / this.bucket); bz++) {
          const k = bx + ',' + bz;
          if (!this.buckets.has(k)) this.buckets.set(k, []);
          this.buckets.get(k).push(c.id);
        }
    }

    this.extent = radius * spacing;
  }

  cellAt(x, z) {
    const list = this.buckets.get(Math.floor(x / this.bucket) + ',' + Math.floor(z / this.bucket));
    if (!list) return -1;
    for (const id of list) if (pointInPoly(x, z, this.cells[id].poly)) return id;
    return -1;
  }

  // unique undirected edges, for drawing the grid
  edges() {
    const out = [];
    const seen = new Set();
    for (const c of this.cells) for (let k = 0; k < 4; k++) {
      const a = c.v[k], b = c.v[(k + 1) % 4];
      const e = a < b ? a + '_' + b : b + '_' + a;
      if (seen.has(e)) continue;
      seen.add(e);
      out.push([this.verts[a], this.verts[b]]);
    }
    return out;
  }
}

function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

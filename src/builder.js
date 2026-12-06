// City state + rule-based procedural architecture.
// Every rebuild walks all blocks, looks at their neighbours (above / below /
// same-level sides) and emits geometry into a few merged buffers.
import * as THREE from 'three';
import { GeoBuf, hexToRgb, v3 } from './geo.js';
import { hash } from './grid.js';
import { THEMES } from './themes.js';
import * as props from './props.js';

export const LEVEL_H = 1.5;
export const BASE_Y = 0.35;
export const SEA_BOTTOM = -3;
export const MAX_LEVEL = 24;

const DARK_GLASS = [0.012, 0.014, 0.02];
const UNDERSIDE = [0.03, 0.03, 0.035];

export class City {
  constructor(scene, grid) {
    this.scene = scene;
    this.grid = grid;
    this.blocks = new Map();
    this.vents = [];

    this.bufs = {
      shellRough: new GeoBuf(), shellMetal: new GeoBuf(),
      detailRough: new GeoBuf(), detailMetal: new GeoBuf(),
      glow: new GeoBuf(), signs: new GeoBuf(), holo: new GeoBuf(),
    };

    this.materials = {
      rough: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.08 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.9, envMapIntensity: 0.9 }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      signs: new THREE.MeshBasicMaterial({
        map: props.createSignAtlas(), vertexColors: true, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
      holo: new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }),
      wire: new THREE.LineBasicMaterial({ color: 0x0b0b10 }),
    };

    const mk = (mat, order = 0) => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      m.matrixAutoUpdate = false;
      m.renderOrder = order;
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    this.meshes = {
      shellRough: mk(this.materials.rough),
      shellMetal: mk(this.materials.metal),
      detailRough: mk(this.materials.rough),
      detailMetal: mk(this.materials.metal),
      glow: mk(this.materials.glow),
      signs: mk(this.materials.signs, 2),
      holo: mk(this.materials.holo, 3),
    };
    this.wires = new THREE.LineSegments(new THREE.BufferGeometry(), this.materials.wire);
    this.wires.frustumCulled = false;
    scene.add(this.wires);

    this.pickMeshes = [this.meshes.shellRough, this.meshes.shellMetal];
  }

  key(cell, level) { return cell * 64 + level; }
  has(cell, level) { return level >= 0 && cell >= 0 && this.blocks.has(this.key(cell, level)); }
  get(cell, level) { return this.blocks.get(this.key(cell, level)); }
  get count() { return this.blocks.size; }

  add(cell, level, theme) {
    if (cell < 0 || level < 0 || level > MAX_LEVEL || this.has(cell, level)) return false;
    this.blocks.set(this.key(cell, level), { cell, level, theme });
    return true;
  }

  remove(cell, level) {
    return this.blocks.delete(this.key(cell, level));
  }

  clear() { this.blocks.clear(); }

  levelY(level) { return BASE_Y + level * LEVEL_H; }

  // ---------------------------------------------------------------- rebuild
  rebuild() {
    for (const b of Object.values(this.bufs)) b.reset();
    this.vents = [];
    const anchors = [];

    for (const blk of this.blocks.values()) this._buildBlock(blk, anchors);

    for (const [name, mesh] of Object.entries(this.meshes)) {
      mesh.geometry.dispose();
      mesh.geometry = this.bufs[name].build();
    }

    // Tangled overhead cables between nearby anchors
    const wirePos = props.buildWires(anchors);
    this.wires.geometry.dispose();
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wirePos, 3));
    this.wires.geometry = wg;
  }

  _edges(cell, level, y0, y1) {
    const c = this.grid.cells[cell];
    const edges = [];
    for (let k = 0; k < 4; k++) {
      const a = c.poly[k], b = c.poly[(k + 1) % 4];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      const u = [dx / len, 0, dz / len];
      let n = [u[2], 0, -u[0]];
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (n[0] * (mx - c.cx) + n[2] * (mz - c.cz) < 0) n = [-n[0], 0, -n[2]];
      const nb = c.neighbors[k];
      edges.push({
        k, a, b, u, n, len, nb, y0, y1,
        mid: [mx, mz],
        exposed: nb < 0 || !this.has(nb, level),
        // point on the edge at parameter t, height y, pushed `out` along normal
        p(t, y, out = 0) {
          return [a[0] + dx * t + n[0] * out, y, a[1] + dz * t + n[2] * out];
        },
      });
    }
    return edges;
  }

  _buildBlock(blk, anchors) {
    const { cell, level, theme } = blk;
    const T = THEMES[theme];
    const c = this.grid.cells[cell];
    const y0 = this.levelY(level), y1 = y0 + LEVEL_H;
    const above = this.has(cell, level + 1);
    const below = this.has(cell, level - 1);
    const h = (...salt) => hash(cell, level, ...salt);
    const B = this.bufs;
    const shell = T.metalWalls ? B.shellMetal : B.shellRough;

    // Wall colour: industrial varies per block (stacked containers), others per tower
    const wallHex = theme === 'industrial'
      ? T.walls[Math.floor(h(1) * T.walls.length)]
      : T.walls[Math.floor(hash(cell, 7) * T.walls.length)];
    const shade = 0.85 + h(2) * 0.3;
    const wall = hexToRgb(wallHex, shade);

    const edges = this._edges(cell, level, y0, y1);
    const ctx = {
      city: this, B, T, theme, cell, c, level, y0, y1, above, below, h, edges,
      wall, vents: this.vents, anchors,
      neon: (salt) => hexToRgb(T.neon[Math.floor(h(salt) * T.neon.length)], 1.7),
    };

    // ---- walls on exposed sides
    for (const e of edges) {
      if (!e.exposed) continue;
      shell.quad(e.p(0, y0), e.p(1, y0), e.p(1, y1), e.p(0, y1), wall, e.n);
      props.decorateWall(ctx, e);
    }

    // ---- ground level: seawall + walkway + street life
    if (level === 0) {
      for (const e of edges) {
        const groundExposed = e.nb < 0 || !this.has(e.nb, 0);
        if (!groundExposed) continue;
        const sw = hexToRgb(0x2a2a2e, 0.8 + hash(cell, e.k, 3) * 0.3);
        B.shellRough.quad(e.p(0, SEA_BOTTOM), e.p(1, SEA_BOTTOM), e.p(1, BASE_Y), e.p(0, BASE_Y), sw, e.n);
        props.walkway(ctx, e);
        if (e.exposed) props.street(ctx, e);
      }
    }

    // ---- roof
    if (!above) {
      const top = c.poly.map((p) => [p[0], y1, p[1]]);
      B.shellRough.quad(top[0], top[1], top[2], top[3], hexToRgb(T.roof, 0.9 + h(4) * 0.2), [0, 1, 0]);
      props.roof(ctx);
    }

    // ---- floating block: overhang / skybridge rules
    if (level > 0 && !below) {
      const bot = c.poly.map((p) => [p[0], y0, p[1]]);
      B.shellMetal.quad(bot[0], bot[1], bot[2], bot[3], UNDERSIDE, [0, -1, 0]);
      const sameLevel = edges.filter((e) => !e.exposed).length;
      // what is directly beneath?
      let floorY = -0.2;
      for (let k = level - 2; k >= 0; k--) if (this.has(cell, k)) { floorY = this.levelY(k + 1); break; }
      props.underside(ctx, sameLevel >= 2 ? 'bridge' : 'overhang', floorY);
    }

    // anchors for cables
    if ((theme === 'kabuki' || theme === 'japantown') && level >= 1 && h(9) < 0.35) {
      const e = edges[Math.floor(h(10) * 4)];
      if (e.exposed) anchors.push(e.p(0.1 + h(11) * 0.8, y1 - 0.15, 0.06));
    }
  }

  // ----------------------------------------------------------- picking
  // Returns {place:{cell,level}, remove:{cell,level}} from a raycaster
  pick(raycaster) {
    const hits = raycaster.intersectObjects(this.pickMeshes, false);
    if (hits.length) {
      const hit = hits[0];
      const p = hit.point;
      const n = hit.face.normal;
      const lv = (y) => Math.max(0, Math.floor((y - BASE_Y) / LEVEL_H));
      const out = [p.x + n.x * 0.3, p.y + n.y * 0.3, p.z + n.z * 0.3];
      const inn = [p.x - n.x * 0.3, p.y - n.y * 0.3, p.z - n.z * 0.3];
      const inCell = this.grid.cellAt(inn[0], inn[2]);
      let inLevel = lv(inn[1]);
      if (!this.has(inCell, inLevel)) {
        // seawall hit or edge case: search the column for the nearest block
        inLevel = this.has(inCell, 0) && p.y < BASE_Y ? 0 : inLevel;
      }
      let place;
      if (n.y > 0.7) place = { cell: inCell, level: inLevel + 1 };
      else if (n.y < -0.7) place = { cell: inCell, level: inLevel - 1 };
      else place = { cell: this.grid.cellAt(out[0], out[2]), level: lv(out[1]) };
      return { place, remove: this.has(inCell, inLevel) ? { cell: inCell, level: inLevel } : null, point: p };
    }
    // fall back to the water plane
    const t = -raycaster.ray.origin.y / raycaster.ray.direction.y;
    if (t > 0 && isFinite(t)) {
      const x = raycaster.ray.origin.x + raycaster.ray.direction.x * t;
      const z = raycaster.ray.origin.z + raycaster.ray.direction.z * t;
      const cell = this.grid.cellAt(x, z);
      if (cell >= 0) return { place: { cell, level: 0 }, remove: null };
    }
    return null;
  }

  canPlace(t) {
    return t && t.cell >= 0 && t.level >= 0 && t.level <= MAX_LEVEL && !this.has(t.cell, t.level);
  }

  // ---------------------------------------------------------- save / load
  serialize() {
    return [...this.blocks.values()].map((b) => [b.cell, b.level, b.theme]);
  }
  load(arr) {
    this.blocks.clear();
    for (const [c, l, t] of arr) if (THEMES[t]) this.add(c, l, t);
  }
}

export { v3 };

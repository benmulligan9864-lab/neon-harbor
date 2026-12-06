// Lightweight geometry accumulator: everything in the city is appended into a
// handful of these and uploaded as one merged BufferGeometry per material.
import * as THREE from 'three';

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

export class GeoBuf {
  constructor() { this.reset(); }

  reset() {
    this.pos = []; this.nrm = []; this.col = []; this.uv = [];
  }

  get vertexCount() { return this.pos.length / 3; }

  _vert(p, n, c, uv) {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(c[0], c[1], c[2]);
    this.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
  }

  // Triangle; winding fixed so it faces `facing` (if given)
  tri(a, b, c, color, facing, uvs) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    if (facing && nx * facing[0] + ny * facing[1] + nz * facing[2] < 0) {
      [b, c] = [c, b];
      if (uvs) uvs = [uvs[0], uvs[2], uvs[1]];
      nx = -nx; ny = -ny; nz = -nz;
    }
    const n = [nx, ny, nz];
    this._vert(a, n, color, uvs && uvs[0]);
    this._vert(b, n, color, uvs && uvs[1]);
    this._vert(c, n, color, uvs && uvs[2]);
  }

  // Quad a-b-c-d (in order around the perimeter)
  quad(a, b, c, d, color, facing, uvs) {
    if (uvs) {
      this.tri(a, b, c, color, facing, [uvs[0], uvs[1], uvs[2]]);
      this.tri(a, c, d, color, facing, [uvs[0], uvs[2], uvs[3]]);
    } else {
      this.tri(a, b, c, color, facing);
      this.tri(a, c, d, color, facing);
    }
  }

  // Double-sided quad
  dquad(a, b, c, d, color, facing) {
    this.quad(a, b, c, d, color, facing);
    this.quad(a, b, c, d, color, [-facing[0], -facing[1], -facing[2]]);
  }

  // Append a (non-indexed) prototype geometry transformed by matrix
  geometry(geom, matrix, color) {
    const p = geom.attributes.position.array;
    const n = geom.attributes.normal.array;
    const uv = geom.attributes.uv ? geom.attributes.uv.array : null;
    _nm.getNormalMatrix(matrix);
    const flip = matrix.determinant() < 0;
    const count = p.length / 3;
    for (let t = 0; t < count; t += 3) {
      const order = flip ? [0, 2, 1] : [0, 1, 2];
      for (const o of order) {
        const i = t + o;
        _v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(matrix);
        _n.set(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]).applyMatrix3(_nm).normalize();
        this.pos.push(_v.x, _v.y, _v.z);
        this.nrm.push(_n.x, _n.y, _n.z);
        this.col.push(color[0], color[1], color[2]);
        this.uv.push(uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0);
      }
    }
  }

  // Box with local axes u (x), up (y), w (z); center c; size sx, sy, sz
  box(c, u, w, sx, sy, sz, color, up = _up) {
    _m.makeBasis(
      new THREE.Vector3(u[0], u[1], u[2]),
      up.isVector3 ? up : new THREE.Vector3(up[0], up[1], up[2]),
      new THREE.Vector3(w[0], w[1], w[2])
    );
    _m.scale(_v.set(sx, sy, sz));
    _m.setPosition(c[0], c[1], c[2]);
    this.geometry(PROTO.box, _m, color);
  }

  // Axis-aligned-in-Y box rotated by angle around Y
  boxY(c, angle, sx, sy, sz, color) {
    const ca = Math.cos(angle), sa = Math.sin(angle);
    this.box(c, [ca, 0, sa], [-sa, 0, ca], sx, sy, sz, color);
  }

  // Generic prototype placement: position, uniform-ish scale, Y rotation
  proto(name, c, scale, angle, color, tiltX = 0) {
    _m.makeRotationY(angle);
    if (tiltX) _m.multiply(new THREE.Matrix4().makeRotationX(tiltX));
    _m.scale(_v.set(scale[0], scale[1], scale[2]));
    _m.setPosition(c[0], c[1], c[2]);
    this.geometry(PROTO[name], _m, color);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// Unit-size prototype geometries (non-indexed)
const NI = (g) => (g.index ? g.toNonIndexed() : g);
export const PROTO = {
  box: NI(new THREE.BoxGeometry(1, 1, 1)),
  cyl: NI(new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1).translate(0, 0.5, 0)),
  cylLo: NI(new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true).translate(0, 0.5, 0)),
  cone: NI(new THREE.ConeGeometry(0.5, 1, 8, 1).translate(0, 0.5, 0)),
  sphere: NI(new THREE.IcosahedronGeometry(0.5, 1)),
  dish: NI(new THREE.SphereGeometry(0.5, 12, 4, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38)),
  ring: NI(new THREE.TorusGeometry(0.5, 0.04, 4, 24).rotateX(Math.PI / 2)),
  disc: NI(new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1).translate(0, 0.5, 0)),
};

// helpers for [x,y,z] arrays
export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
};

export function hexToRgb(hex, mul = 1) {
  const c = new THREE.Color(hex);
  return [c.r * mul, c.g * mul, c.b * mul];
}

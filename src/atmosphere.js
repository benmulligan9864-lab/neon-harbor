// Water, sky, rain, steam, flying AVs and time-of-day presets.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// ------------------------------------------------------------------ water
const WaterShader = {
  name: 'NeonWater',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    time: { value: 0 },
    tint: { value: new THREE.Color(0x020308) },
    reflectivity: { value: 0.6 },
    fogColor: { value: new THREE.Color(0x05060d) },
    fogDensity: { value: 0.016 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying float vDepth;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform vec3 tint;
    uniform float reflectivity;
    uniform vec3 fogColor;
    uniform float fogDensity;
    varying vec4 vUv;
    varying vec3 vWorld;
    varying float vDepth;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec2 p = vWorld.xz;
      float n = sin(p.x * 1.7 + time * 1.3) * 0.5
              + sin(p.y * 2.3 - time * 1.1) * 0.5
              + sin((p.x + p.y) * 4.1 + time * 2.0) * 0.25
              + sin((p.x - p.y) * 7.3 - time * 2.7) * 0.12;
      vec4 uv = vUv;
      uv.xy += vec2(n, n * 0.7) * 0.022 * uv.w;
      vec3 refl = texture2DProj(tDiffuse, uv).rgb;
      vec3 col = tint + refl * reflectivity;
      float f = 1.0 - exp(-fogDensity * fogDensity * vDepth * vDepth);
      col = mix(col, fogColor, clamp(f, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function createWater(scene) {
  const size = 600;
  const water = new Reflector(new THREE.PlaneGeometry(size, size), {
    clipBias: 0.003,
    textureWidth: Math.floor(window.innerWidth * 0.5 * Math.min(window.devicePixelRatio, 1.5)),
    textureHeight: Math.floor(window.innerHeight * 0.5 * Math.min(window.devicePixelRatio, 1.5)),
    color: 0x000000,
    shader: WaterShader,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0;
  scene.add(water);
  return water;
}

// -------------------------------------------------------------------- sky
export function createSky(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x020208) },
      horizon: { value: new THREE.Color(0x1a0a24) },
      sunColor: { value: new THREE.Color(0x000000) },
      sunDir: { value: new THREE.Vector3(0, 0.1, -1).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 sunColor; uniform vec3 sunDir;
      varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 c = mix(horizon, top, pow(smoothstep(-0.05, 0.6, h), 0.7));
        float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        c += sunColor * (pow(s, 6.0) * 0.6 + pow(s, 120.0) * 2.0);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);
  return sky;
}

// ------------------------------------------------------------------- rain
export function createRain(scene, count = 6000, area = 90, height = 45) {
  const pos = new Float32Array(count * 2 * 3);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * area, y = Math.random() * height, z = (Math.random() - 0.5) * area;
    for (let k = 0; k < 2; k++) {
      pos.set([x, y, z], (i * 2 + k) * 3);
      end[i * 2 + k] = k;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      time: { value: 0 },
      height: { value: height },
      center: { value: new THREE.Vector3() },
      area: { value: area },
      opacity: { value: 0.35 },
      color: { value: new THREE.Color(0x8fb8ff) },
    },
    vertexShader: `
      attribute float aEnd;
      uniform float time, height, area;
      uniform vec3 center;
      varying float vA;
      void main(){
        vec3 p = position;
        p.y = mod(p.y - time * 28.0, height);
        p.x = center.x + mod(p.x - center.x + area*0.5, area) - area*0.5;
        p.z = center.z + mod(p.z - center.z + area*0.5, area) - area*0.5;
        p += aEnd * vec3(0.06, 0.55, 0.02);
        vA = aEnd;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float opacity; uniform vec3 color; varying float vA;
      void main(){ gl_FragColor = vec4(color, opacity * (0.25 + vA)); }`,
  });
  const rain = new THREE.LineSegments(g, mat);
  rain.frustumCulled = false;
  scene.add(rain);
  return rain;
}

// ------------------------------------------------------------------ steam
export class Steam {
  constructor(scene, maxVents = 96, perVent = 14) {
    this.max = maxVents;
    this.per = perVent;
    const n = maxVents * perVent;
    const base = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) seed[i] = Math.random();
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    this.geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, scale: { value: 300 }, tint: { value: new THREE.Color(0xa0b4c8) } },
      vertexShader: `
        attribute float aSeed; uniform float time; uniform float scale; varying float vLife;
        void main(){
          float life = fract(time * 0.18 + aSeed);
          vLife = life;
          vec3 p = position;
          p.y += life * 2.2;
          p.x += sin(aSeed * 40.0 + time * 0.8) * life * 0.5;
          p.z += cos(aSeed * 31.0 + time * 0.7) * life * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = scale * (0.15 + life * 0.55) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 tint; varying float vLife;
        void main(){
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * (1.0 - vLife) * smoothstep(0.0, 0.15, vLife) * 0.12;
          gl_FragColor = vec4(tint, a);
        }`,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  setVents(vents) {
    const pos = this.geo.attributes.position.array;
    const n = Math.min(vents.length, this.max);
    for (let v = 0; v < n; v++) {
      for (let k = 0; k < this.per; k++) {
        const i = (v * this.per + k) * 3;
        pos[i] = vents[v][0] + (Math.random() - 0.5) * 0.12;
        pos[i + 1] = vents[v][1];
        pos[i + 2] = vents[v][2] + (Math.random() - 0.5) * 0.12;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.setDrawRange(0, n * this.per);
  }
}

// ---------------------------------------------------------- flying cars
export class Traffic {
  constructor(scene, count = 48) {
    this.count = count;
    const bodyGeo = new THREE.BoxGeometry(0.9, 0.22, 0.42);
    bodyGeo.translate(0, 0, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x15161c, metalness: 0.9, roughness: 0.3 });
    this.bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);

    // head + tail strips merged into one geometry; front strip white-ish, rear coloured
    const head = new THREE.BoxGeometry(0.04, 0.05, 0.36).translate(0.46, 0, 0);
    const tail = new THREE.BoxGeometry(0.04, 0.05, 0.38).translate(-0.46, 0, 0);
    const under = new THREE.BoxGeometry(0.6, 0.02, 0.06).translate(0, -0.12, 0);
    const lightsGeo = mergeSimple([head, tail, under]);
    this.lights = new THREE.InstancedMesh(lightsGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), count);

    this.cars = [];
    const palette = [0xff2fa8, 0x00e5ff, 0xffb347, 0xff3b3b, 0x8a7dff];
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const lane = i % 4;
      this.cars.push({
        r: 14 + lane * 6 + Math.random() * 3,
        h: 6 + lane * 3.5 + Math.random() * 6,
        speed: (0.08 + Math.random() * 0.06) * (i % 2 ? 1 : -1) * (lane < 2 ? 1.3 : 1),
        phase: Math.random() * Math.PI * 2,
        weave: 1.5 + Math.random() * 4,
        wf: 2 + Math.floor(Math.random() * 4),
        bob: Math.random() * 6,
      });
      col.setHex(palette[i % palette.length]).multiplyScalar(3);
      this.lights.setColorAt(i, col);
    }
    this.lights.instanceColor.needsUpdate = true;
    this.bodies.frustumCulled = false;
    this.lights.frustumCulled = false;
    scene.add(this.bodies, this.lights);
    this.dummy = new THREE.Object3D();
    this.tmp = new THREE.Vector3();
  }

  _pos(c, t, out) {
    const th = c.phase + t * c.speed;
    const r = c.r + Math.sin(th * c.wf + c.phase) * c.weave;
    out.set(Math.cos(th) * r, c.h + Math.sin(t * 0.6 + c.bob) * 0.8, Math.sin(th) * r);
    return out;
  }

  update(t) {
    const d = this.dummy;
    for (let i = 0; i < this.count; i++) {
      const c = this.cars[i];
      this._pos(c, t, d.position);
      this._pos(c, t + 0.05, this.tmp);
      d.lookAt(this.tmp);
      d.rotateY(-Math.PI / 2);
      d.updateMatrix();
      this.bodies.setMatrixAt(i, d.matrix);
      this.lights.setMatrixAt(i, d.matrix);
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.lights.instanceMatrix.needsUpdate = true;
  }
}

function mergeSimple(geos) {
  const pos = [], nrm = [];
  for (const g of geos) {
    const ng = g.toNonIndexed();
    pos.push(...ng.attributes.position.array);
    nrm.push(...ng.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

// -------------------------------------------------------------- presets
export const TIME_PRESETS = {
  midnight: {
    fog: 0x07060f, fogDensity: 0.017,
    skyTop: 0x010106, skyHorizon: 0x1c0a2a, sun: 0x000000, sunDir: [0, 0.1, -1],
    hemiSky: 0x4a4a9a, hemiGround: 0x140a18, hemiI: 1.3,
    dirColor: 0x6a7aff, dirI: 0.7, dirPos: [-20, 40, -10],
    exposure: 1.0, bloom: 0.85, glow: 1.0, rain: 0.28, waterTint: 0x020308, reflect: 0.65,
    city: [0xff2fa8, 0x00e5ff],
  },
  sunset: {
    fog: 0x3a1626, fogDensity: 0.014,
    skyTop: 0x12081e, skyHorizon: 0xff5a2a, sun: 0xff7a2a, sunDir: [-0.6, 0.06, -1],
    hemiSky: 0xff8a5a, hemiGround: 0x2a0a1a, hemiI: 0.75,
    dirColor: 0xff8a40, dirI: 1.6, dirPos: [-40, 12, -50],
    exposure: 1.0, bloom: 0.7, glow: 0.85, rain: 0.0, waterTint: 0x0a0306, reflect: 0.7,
    city: [0xff2a6a, 0xffaa30],
  },
  noon: {
    fog: 0x6c747e, fogDensity: 0.013,
    skyTop: 0x5a646e, skyHorizon: 0x8a929a, sun: 0x000000, sunDir: [0.3, 0.8, -0.2],
    hemiSky: 0xb8c2cc, hemiGround: 0x3a3d40, hemiI: 1.6,
    dirColor: 0xdfe6ee, dirI: 1.1, dirPos: [20, 50, 10],
    exposure: 0.95, bloom: 0.35, glow: 0.55, rain: 0.18, waterTint: 0x1a2028, reflect: 0.45,
    city: [0x9ab0c0, 0x9ab0c0],
  },
};

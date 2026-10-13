import * as THREE from "three";

const BASE = import.meta.env.BASE_URL;

// Direction the sunlight comes FROM. Particle brightness follows it, so each planet has a lit and a dark side.
export const SUN_DIR = new THREE.Vector3(60, 40, 90).normalize();

// Uniforms shared by every particle planet; main.js updates them once per frame.
export const planetUniforms = {
  uTime: { value: 0 },
  uScale: { value: 400 },
  uHover: { value: 0 },
  uRayO: { value: new THREE.Vector3() },
  uRayD: { value: new THREE.Vector3(0, 0, -1) },
  uLightDir: { value: SUN_DIR },
  uSprite: { value: null },
  // Master brightness for every dust planet/moon: one knob for a muted, cinematic look.
  uExposure: { value: 0.68 },
};

const idle = () => new Promise((r) => setTimeout(r, 0));

// ---------- colour / noise helpers (for the generated Saturn + Sun maps) ----------
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// Value noise on a cols x rows lattice; x wraps horizontally so the map tiles around the sphere.
function makeNoise(cols, rows, seed) {
  const r = rng(seed);
  const v = new Float32Array(cols * rows);
  for (let i = 0; i < v.length; i++) v[i] = r();
  return (x, y) => {
    const fx = x * cols, fy = y * (rows - 1);
    const x0 = Math.floor(fx), y0 = Math.min(Math.floor(fy), rows - 2);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const xa = x0 % cols, xb = (x0 + 1) % cols;
    const a = v[y0 * cols + xa], b = v[y0 * cols + xb];
    const c = v[(y0 + 1) * cols + xa], d = v[(y0 + 1) * cols + xb];
    return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
  };
}

// Paints an equirectangular map and returns its pixels.
function paintPixels(w, h, pixel) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const col = pixel(i / w, j / (h - 1));
      const o = (j * w + i) * 4;
      d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
    }
  }
  return { data: d, w, h };
}

function saturnPixels() {
  const n1 = makeNoise(10, 40, 11), n2 = makeNoise(24, 90, 12);
  const dark = hex(0xb39764), light = hex(0xf1e2b9), polar = hex(0x8f98a3);
  return paintPixels(768, 384, (x, y) => {
    const l = (y - 0.5) * 2;
    const band = 0.5 + 0.5 * Math.sin(l * 13 + 1.3 * Math.sin(l * 29));
    const fine = 0.5 + 0.5 * Math.sin(l * 74 + 3 * n1(x, y));
    const turb = (n1(x, y) - 0.5) * 0.32 + (n2(x, y) - 0.5) * 0.14;
    const t = clamp01(band * 0.62 + fine * 0.16 + turb + 0.12);
    return mix(mix(dark, light, t), polar, smooth(0.62, 1, Math.abs(l)) * 0.4);
  });
}

// ---- generated maps for the remaining bodies (no downloads) ----
const lerpHex = (a, b, t) => mix(hex(a), hex(b), clamp01(t));

// Impact craters: dark floor, bright rim. Distances are measured on the sphere (longitude shrinks toward the poles).
function craterField(count, seed, maxR = 0.05) {
  const r = rng(seed);
  const list = Array.from({ length: count }, () => ({ u: r(), v: 0.06 + r() * 0.88, s: 0.006 + Math.pow(r(), 3) * maxR }));
  return (x, y) => {
    let t = 0;
    for (const c of list) {
      let dx = Math.abs(x - c.u); if (dx > 0.5) dx = 1 - dx;
      const d = Math.hypot(dx * 2 * Math.sin(Math.PI * y), y - c.v) / c.s;
      if (d < 1) t -= 0.2 * (1 - d * d);
      else if (d < 1.3) t += 0.16 * (1.3 - d) / 0.3;
    }
    return t;
  };
}

function mercuryPixels() {
  const n1 = makeNoise(10, 20, 31), n2 = makeNoise(40, 80, 32), cr = craterField(110, 33);
  return paintPixels(512, 256, (x, y) => lerpHex(0x5a544e, 0xb3aa9e, 0.5 + (n1(x, y) - 0.5) * 0.5 + (n2(x, y) - 0.5) * 0.25 + cr(x, y)));
}
function venusPixels() {
  const n1 = makeNoise(5, 24, 41), n2 = makeNoise(14, 48, 42);
  return paintPixels(512, 256, (x, y) => {
    const l = (y - 0.5) * 2;
    return lerpHex(0xc18f4e, 0xf3e4b6, 0.55 + (n1(x + 0.08 * Math.sin(l * 6), y) - 0.5) * 0.6 + (n2(x, y) - 0.5) * 0.25 + 0.06 * Math.sin(l * 11));
  });
}
function uranusPixels() {
  const n = makeNoise(6, 30, 51);
  return paintPixels(512, 256, (x, y) => {
    const l = (y - 0.5) * 2;
    return lerpHex(0x78c4cc, 0xb6ebec, 0.5 + 0.1 * Math.sin(l * 9) + (n(x, y) - 0.5) * 0.12 + 0.08 * l * l);
  });
}
function neptunePixels() {
  const n1 = makeNoise(5, 26, 61), n2 = makeNoise(20, 52, 62);
  return paintPixels(512, 256, (x, y) => {
    const l = (y - 0.5) * 2;
    let c = lerpHex(0x1c3a9e, 0x4377dc, 0.5 + 0.2 * Math.sin(l * 8 + 1) + (n1(x, y) - 0.5) * 0.35);
    c = mix(c, hex(0xe8f1ff), smooth(0.72, 0.9, n2(x * 0.7, y)) * 0.65);
    const gds = Math.hypot((x - 0.3) / 0.07, (y - 0.38) / 0.04);
    return gds < 1 ? mix(c, hex(0x101c60), 0.75 * (1 - gds)) : c;
  });
}
function plutoPixels() {
  const n1 = makeNoise(8, 16, 71), n2 = makeNoise(30, 60, 72), cr = craterField(40, 73, 0.03);
  return paintPixels(512, 256, (x, y) => {
    let c = lerpHex(0x6e5140, 0xc9ab8e, 0.5 + (n1(x, y) - 0.5) * 0.7 + (n2(x, y) - 0.5) * 0.2 + cr(x, y) * 0.5);
    const heart = Math.min(Math.hypot(x - 0.465, (y - 0.4) * 0.5), Math.hypot(x - 0.535, (y - 0.4) * 0.5), Math.hypot(x - 0.5, (y - 0.5) * 0.5) * 1.5);
    c = mix(c, hex(0xf2e6d6), smooth(0.075, 0.04, heart) * 0.9);
    const band = smooth(0.1, 0.0, Math.abs(y - 0.5)) * smooth(0.38, 0.22, x) * smooth(0.05, 0.12, x);
    return mix(c, hex(0x40281f), band * 0.6);
  });
}

// Generic icy/rocky moon surface: mottled base + craters, optional dark spots (volcanoes) or cracks (ice shells).
function moonPixels(seed, lo, hi, { contrast = 0.7, craters = 0, spots = 0, cracks = null, cap = null } = {}) {
  const n1 = makeNoise(9, 18, seed), n2 = makeNoise(36, 72, seed + 1), n3 = makeNoise(14, 28, seed + 2);
  const cr = craters ? craterField(craters, seed + 3, 0.04) : () => 0;
  return paintPixels(512, 256, (x, y) => {
    let c = lerpHex(lo, hi, 0.5 + ((n1(x, y) - 0.5) * 0.7 + (n2(x, y) - 0.5) * 0.3) * contrast + cr(x, y));
    if (spots) c = mix(c, hex(0x2a1b12), smooth(1 - spots, 1 - spots + 0.06, n3(x, y)) * 0.85);
    if (cracks) c = mix(c, hex(cracks), smooth(0.93, 0.985, 1 - Math.abs(2 * n3(x, y) - 1)) * 0.8);
    if (cap) c = mix(c, hex(cap), smooth(0.14, 0.04, y) * 0.8);
    return c;
  });
}

// Real planet maps (NASA imagery), read into pixel arrays so each particle can take its colour from the map.
function loadPixels(file, w, h) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ data: ctx.getImageData(0, 0, w, h).data, w, h });
    };
    img.onerror = () => resolve(null);
    img.src = `${BASE}planets/${file}`;
  });
}

// Equirectangular lookup using the same orientation as THREE.SphereGeometry (so the map sits upright).
function sampleDir(px, x, y, z, out) {
  let u = Math.atan2(z, -x) / (Math.PI * 2);
  if (u < 0) u += 1;
  const v = Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI;
  const i = Math.min(px.w - 1, (u * px.w) | 0), j = Math.min(px.h - 1, (v * px.h) | 0);
  const o = (j * px.w + i) * 4;
  out[0] = px.data[o] / 255; out[1] = px.data[o + 1] / 255; out[2] = px.data[o + 2] / 255; out[3] = px.data[o + 3] / 255;
}

function randDir(out) {
  const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  out[0] = s * Math.cos(t); out[1] = u; out[2] = s * Math.sin(t);
}

function buildGeometry(pos, nrm, col, seed, n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, n * 3), 3));
  g.setAttribute("aNormal", new THREE.BufferAttribute(nrm.subarray(0, n * 3), 3));
  g.setAttribute("aColor", new THREE.BufferAttribute(col.subarray(0, n * 3), 3));
  g.setAttribute("aSeed", new THREE.BufferAttribute(seed.subarray(0, n), 1));
  return g;
}
const alloc = (n) => [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n)];

// Particles scattered over a sphere, each coloured from the planet map.
function bodyGeometry(radius, count, px, sat = 1, gam = 1) {
  const [pos, nrm, col, seed] = alloc(count);
  const d = [0, 0, 0], c = [0, 0, 0, 1];
  for (let i = 0; i < count; i++) {
    randDir(d);
    const r = radius * (1 + (Math.random() - 0.5) * 0.024);
    pos[i * 3] = d[0] * r; pos[i * 3 + 1] = d[1] * r; pos[i * 3 + 2] = d[2] * r;
    nrm[i * 3] = d[0]; nrm[i * 3 + 1] = d[1]; nrm[i * 3 + 2] = d[2];
    sampleDir(px, d[0], d[1], d[2], c);
    const lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    for (let k = 0; k < 3; k++) col[i * 3 + k] = Math.pow(Math.max(0, lum + (c[k] - lum) * sat), gam);
    seed[i] = Math.random() * 100;
  }
  return buildGeometry(pos, nrm, col, seed, count);
}

// Cloud layer: particles only where the cloud map is opaque.
function cloudGeometry(radius, count, px) {
  const [pos, nrm, col, seed] = alloc(count);
  const d = [0, 0, 0], c = [0, 0, 0, 1];
  let n = 0;
  for (let tries = 0; n < count && tries < count * 8; tries++) {
    randDir(d);
    sampleDir(px, d[0], d[1], d[2], c);
    if (c[3] < 0.35 || Math.random() > c[3]) continue;
    const r = radius * (1 + Math.random() * 0.012);
    pos[n * 3] = d[0] * r; pos[n * 3 + 1] = d[1] * r; pos[n * 3 + 2] = d[2] * r;
    nrm[n * 3] = d[0]; nrm[n * 3 + 1] = d[1]; nrm[n * 3 + 2] = d[2];
    col[n * 3] = 0.95; col[n * 3 + 1] = 0.97; col[n * 3 + 2] = 1;
    seed[n] = Math.random() * 100;
    n++;
  }
  return buildGeometry(pos, nrm, col, seed, n);
}

// Thin shell of dust around a body (atmosphere / corona).
function shellGeometry(rIn, rOut, count, color) {
  const [pos, nrm, col, seed] = alloc(count);
  const d = [0, 0, 0], c = hex(color).map((v) => v / 255);
  for (let i = 0; i < count; i++) {
    randDir(d);
    const r = rIn + Math.random() * (rOut - rIn);
    pos[i * 3] = d[0] * r; pos[i * 3 + 1] = d[1] * r; pos[i * 3 + 2] = d[2] * r;
    nrm[i * 3] = d[0]; nrm[i * 3 + 1] = d[1]; nrm[i * 3 + 2] = d[2];
    const k = 0.55 + Math.random() * 0.45;
    col[i * 3] = c[0] * k; col[i * 3 + 1] = c[1] * k; col[i * 3 + 2] = c[2] * k;
    seed[i] = Math.random() * 100;
  }
  return buildGeometry(pos, nrm, col, seed, count);
}

// Saturn's rings: C ring, bright B ring, Cassini division, A ring with the Encke gap.
const ringProfile = (t) =>
  t < 0.14 ? 0.12 : t < 0.52 ? 0.9 : t < 0.6 ? 0.04 : t < 0.9 ? (Math.abs(t - 0.835) < 0.012 ? 0.06 : 0.66) : 0;

function ringGeometry(inner, outer, count, profile = ringProfile, tint = [0.87, 0.78, 0.61]) {
  const [pos, nrm, col, seed] = alloc(count);
  let n = 0;
  for (let tries = 0; n < count && tries < count * 12; tries++) {
    const t = Math.random();
    const a = profile(t);
    if (Math.random() * 0.9 > a) continue;
    const ang = Math.random() * Math.PI * 2, r = inner + t * (outer - inner);
    pos[n * 3] = Math.cos(ang) * r; pos[n * 3 + 1] = (Math.random() - 0.5) * 0.14; pos[n * 3 + 2] = Math.sin(ang) * r;
    nrm[n * 3] = 0; nrm[n * 3 + 1] = 1; nrm[n * 3 + 2] = 0;
    const k = (0.55 + a * 0.5) * (0.8 + Math.random() * 0.35);
    col[n * 3] = tint[0] * k; col[n * 3 + 1] = tint[1] * k; col[n * 3 + 2] = tint[2] * k;
    seed[n] = Math.random() * 100;
    n++;
  }
  return buildGeometry(pos, nrm, col, seed, n);
}

const VERT = /* glsl */ `
  uniform float uTime, uSize, uScale, uInfluence, uBright, uHover, uLitMix, uTwoSided, uFade, uExposure;
  uniform vec3 uRayO, uRayD, uLightDir;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  attribute float aSeed;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
    vec3 nW = normalize(mat3(modelMatrix) * aNormal);

    // Hover: particles near the cursor's ray scatter outward (varied per particle) and brighten.
    vec3 d = wp - (uRayO + uRayD * max(dot(wp - uRayO, uRayD), 0.0));
    float dist = length(d);
    float k = (1.0 - smoothstep(0.0, uInfluence, dist)) * uHover;
    float rnd = fract(sin(aSeed * 127.1) * 43758.5453);
    vec3 away = d / max(dist, 0.0001);
    vec3 jit = vec3(rnd - 0.5, fract(rnd * 7.3) - 0.5, fract(rnd * 3.7) - 0.5);
    wp += (away * 0.8 + nW * 0.9 + jit * 0.9) * k * uInfluence * 0.5 * (0.45 + rnd);
    wp += nW * 0.035 * sin(uTime * 1.6 + aSeed * 40.0);

    float nl = dot(nW, uLightDir);
    nl = mix(nl, abs(nl), uTwoSided);
    float lit = mix(1.0, 0.14 + 0.86 * smoothstep(-0.2, 0.85, nl), uLitMix);
    float facing = dot(nW, normalize(cameraPosition - wp));
    facing = mix(facing, abs(facing), uTwoSided);
    vAlpha = mix(0.2, 1.0, smoothstep(-0.3, 0.3, facing)) * uFade;
    vColor = aColor * lit * uBright * uExposure * (1.0 + 1.6 * k);

    vec4 mv = viewMatrix * vec4(wp, 1.0);
    gl_PointSize = min(uSize * (1.0 + 1.2 * k) * uScale / -mv.z, uScale * 0.04);
    vAlpha *= smoothstep(3.0, 18.0, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uSprite;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float a = texture2D(uSprite, gl_PointCoord).a * vAlpha;
    gl_FragColor = vec4(vColor, a);
  }
`;

function particleMaterial({ size, influence, bright = 1, litMix = 1, twoSided = 0 }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...planetUniforms,
      uSize: { value: size },
      uInfluence: { value: influence },
      uBright: { value: bright },
      uLitMix: { value: litMix },
      uTwoSided: { value: twoSided },
      uFade: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// Lets an existing PointsMaterial (the hero particle core) react to the cursor the same way.
export function applyHover(material, influence = 8) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRayO = planetUniforms.uRayO;
    shader.uniforms.uRayD = planetUniforms.uRayD;
    shader.uniforms.uHover = planetUniforms.uHover;
    shader.uniforms.uInfl = { value: influence };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRayO; uniform vec3 uRayD; uniform float uHover; uniform float uInfl;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        {
          vec3 wp0 = (modelMatrix * vec4(position, 1.0)).xyz;
          vec3 d0 = wp0 - (uRayO + uRayD * max(dot(wp0 - uRayO, uRayD), 0.0));
          float dist0 = length(d0);
          float k0 = (1.0 - smoothstep(0.0, uInfl, dist0)) * uHover;
          float r0 = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          vec3 push = (d0 / max(dist0, 0.0001)) * k0 * uInfl * 0.5 * (0.4 + r0);
          transformed += transpose(mat3(modelMatrix)) * push;
        }`,
      );
  };
  material.needsUpdate = true;
}

const DAY = 4.6; // seconds of animation per real day, so every moon keeps its true orbital-period ratio

export async function createPlanet(kind, { radius, sprite, mobile, densityScale = 1 }) {
  planetUniforms.uSprite.value = sprite;
  const density = (mobile ? 8 : 18) * densityScale;
  const count = (r) => Math.round(4 * Math.PI * r * r * density);
  const size = mobile ? 0.32 : 0.26;
  const infl = Math.min(radius * 0.55, 3.6);
  const group = new THREE.Group();
  const parts = [];
  const add = (geo, mat, speed = 0) => {
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);
    parts.push({ obj: pts, speed });
    return pts;
  };
  const body = (px, bright = 1, litMix = 1, sat = 1, gam = 1) =>
    add(bodyGeometry(radius, count(radius), px, sat, gam), particleMaterial({ size, influence: infl, bright, litMix }), 0.07);
  const halo = (color, amount, rOut, sz = 0.7, bright = 1, litMix = 1) =>
    add(
      shellGeometry(radius * 1.04, radius * rOut, Math.round(count(radius) * amount), color),
      particleMaterial({ size: size * sz, influence: infl * 1.2, bright, litMix }),
      0.02,
    );

  // Moons: real relative sizes (lightly exaggerated so they read), orbit periods in true ratio,
  // tidally locked (same face to the planet), orbiting in the planet's own tilted equatorial plane.
  const sats = [];
  const makeSat = async ({ file, px, r, dist, days, retro = false, bright = 0.9, sat = 1, gam = 1, scale = [1, 1, 1], track = true, cancelZ = 0, incl = 0, phase }) => {
    const pixels = px || (await loadPixels(file, 1024, 512));
    const orbit = new THREE.Group();
    orbit.rotation.z = cancelZ;
    orbit.rotation.x = incl;
    const mesh = new THREE.Points(
      bodyGeometry(r, Math.max(900, Math.round(4 * Math.PI * r * r * density * 1.6)), pixels, sat, gam),
      particleMaterial({ size: size * 0.8, influence: Math.min(infl, r * 0.55), bright, litMix: 1 }),
    );
    mesh.scale.set(...scale);
    mesh.frustumCulled = false;
    orbit.add(mesh);
    let trackObj = null;
    if (track) {
      const n = Math.round(dist * 22);
      const rp = new Float32Array(n * 3), rn = new Float32Array(n * 3), rc = new Float32Array(n * 3), rs = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        rp[i * 3] = Math.cos(a) * dist; rp[i * 3 + 1] = (Math.random() - 0.5) * 0.1; rp[i * 3 + 2] = Math.sin(a) * dist;
        rn[i * 3 + 1] = 1; rc[i * 3] = rc[i * 3 + 1] = rc[i * 3 + 2] = 0.3; rs[i] = Math.random() * 100;
      }
      trackObj = new THREE.Points(buildGeometry(rp, rn, rc, rs, n), particleMaterial({ size: size * 0.5, influence: infl, bright: 0.3, litMix: 0, twoSided: 1 }));
      trackObj.frustumCulled = false;
      orbit.add(trackObj);
    }
    group.add(orbit);
    const sat0 = { mesh, track: trackObj, dist, r, angle: phase ?? Math.random() * Math.PI * 2, w: Math.min(1.1, (2 * Math.PI) / (days * DAY)) * (retro ? -1 : 1) };
    mesh.position.set(Math.cos(sat0.angle) * dist, 0, Math.sin(sat0.angle) * dist);
    mesh.rotation.y = Math.PI - sat0.angle;
    sats.push(sat0);
  };

  if (kind === "earth") {
    const [map, clouds] = await Promise.all([loadPixels("earth_day.jpg", 1024, 512), loadPixels("earth_clouds.png", 1024, 512)]);
    body(map, 1.1);
    if (clouds) {
      add(cloudGeometry(radius * 1.02, Math.round(count(radius) * 0.16), clouds), particleMaterial({ size: size * 0.85, influence: infl, bright: 0.6 }), 0.09);
    }
    halo(0x6aaeff, 0.08, 1.18, 0.7, 0.8);
    group.rotation.z = 0.41;
    // Moon: 0.273 Earth radii, orbit tilted ~5 deg to the ecliptic (cancelling Earth's axial tilt), 27.3-day period.
    await makeSat({ file: "moon.jpg", r: radius * 0.273, dist: radius * 1.75, days: 27.3, bright: 0.75, sat: 0.2, gam: 1.15, cancelZ: -0.41, incl: 0.2, phase: -0.25 });
  } else if (kind === "mars") {
    const map = await loadPixels("mars.jpg", 1024, 512);
    body(map, 1.1, 1, 1.4, 1.8);
    halo(0xe0925f, 0.04, 1.12, 0.65, 0.9);
    group.rotation.z = 0.44;
    // Phobos (11 km, 7.7 h) and Deimos (6 km, 30.3 h): tiny, dark, potato-shaped.
    await makeSat({ px: moonPixels(201, 0x4d4640, 0x7d756c, { craters: 30 }), r: radius * 0.045, dist: radius * 2.0, days: 0.319, bright: 0.9, scale: [1.25, 0.95, 0.85], track: false });
    await makeSat({ px: moonPixels(211, 0x514a43, 0x80776d, { craters: 14 }), r: radius * 0.03, dist: radius * 3.0, days: 1.263, bright: 0.9, scale: [1.2, 0.9, 0.85], track: false });
  } else if (kind === "jupiter") {
    const map = await loadPixels("jupiter.jpg", 1024, 512);
    body(map, 0.85, 1, 1.35, 1.9).scale.y = 0.935;
    halo(0xf0dcb8, 0.04, 1.08, 0.65, 0.8);
    group.rotation.z = 0.05;
    // Galilean moons (radii 1821 / 1561 / 2634 / 2410 km on Jupiter's 69,911 km): volcanic Io, icy Europa, giant Ganymede, dark Callisto.
    await makeSat({ px: moonPixels(301, 0xb9861c, 0xf3e18d, { contrast: 0.9, spots: 0.18 }), r: radius * 0.0261 * 1.6, dist: radius * 1.3, days: 1.769, bright: 1.1, phase: 0.4 });
    await makeSat({ px: moonPixels(311, 0xd5c7b2, 0xf6f0e4, { contrast: 0.4, cracks: 0x8a5a3c }), r: radius * 0.0223 * 1.6, dist: radius * 1.55, days: 3.551, bright: 1.1, phase: 2.2 });
    await makeSat({ px: moonPixels(321, 0x6e6459, 0xaaa296, { craters: 60 }), r: radius * 0.0377 * 1.5, dist: radius * 1.9, days: 7.155, bright: 0.95, phase: 4.1 });
    await makeSat({ px: moonPixels(331, 0x453f3a, 0x7b736b, { craters: 150, contrast: 0.5 }), r: radius * 0.0345 * 1.5, dist: radius * 2.3, days: 16.69, bright: 0.95, phase: 5.3 });
  } else if (kind === "saturn") {
    await idle();
    body(saturnPixels(), 0.78).scale.y = 0.9;
    add(
      ringGeometry(radius * 1.3, radius * 2.35, Math.round(count(radius) * 1.1)),
      particleMaterial({ size: size * 0.85, influence: infl * 1.3, bright: 0.55, twoSided: 1 }),
      0.012,
    );
    halo(0xe8d7a8, 0.04, 1.07, 0.6, 0.8);
    group.rotation.x = 0.5;
    group.rotation.z = -0.3;
    // Enceladus (252 km, 1.4 d), Rhea (764 km, 4.5 d), Titan (2575 km, 15.9 d, orange haze).
    await makeSat({ px: moonPixels(401, 0xe3edf2, 0xffffff, { contrast: 0.3, cracks: 0x9cc9e0 }), r: radius * 0.0216 * 3, dist: radius * 2.6, days: 1.37, bright: 1.1, phase: 1.0 });
    await makeSat({ px: moonPixels(411, 0x8b8a87, 0xc7c4be, { craters: 50 }), r: radius * 0.0131 * 3, dist: radius * 3.0, days: 4.52, bright: 0.95, phase: 3.0 });
    await makeSat({ px: moonPixels(421, 0xc98c3a, 0xe6ae55, { contrast: 0.25 }), r: radius * 0.0442 * 1.6, dist: radius * 3.5, days: 15.95, bright: 1.0, phase: 5.0 });
  } else if (kind === "mercury") {
    body(mercuryPixels(), 0.95, 1, 0.6, 1.1);
  } else if (kind === "venus") {
    body(venusPixels(), 0.9, 1, 1.1, 1.2);
    parts[parts.length - 1].speed = -0.01;
    halo(0xf5e6b0, 0.07, 1.1, 0.7, 0.7);
    group.rotation.z = Math.PI - 0.05;
  } else if (kind === "uranus") {
    body(uranusPixels(), 0.85, 1, 1, 1);
    halo(0x9ee6ea, 0.05, 1.08, 0.6, 0.6);
    const ringProfileU = (t) => (((t * 9) % 1) < 0.16 ? 0.4 : 0.05) * (t > 0.96 ? 2.2 : 1);
    add(ringGeometry(radius * 1.55, radius * 2.0, Math.round(count(radius) * 0.12), ringProfileU, [0.55, 0.64, 0.68]), particleMaterial({ size: size * 0.55, influence: infl, bright: 0.5, twoSided: 1 }), 0.01);
    group.rotation.z = 1.71; // axis tilted 97.8 deg: rolls on its side, so rings and moons stand almost vertical
    await makeSat({ px: moonPixels(501, 0x8a847c, 0xc4beb4, { craters: 30, cracks: 0x6e675f }), r: radius * 0.0093 * 3, dist: radius * 1.85, days: 1.413, bright: 1.0, phase: 0.8 });
    await makeSat({ px: moonPixels(511, 0x6c6762, 0xa19b93, { craters: 70 }), r: radius * 0.0311 * 1.6, dist: radius * 2.4, days: 8.706, bright: 0.95, phase: 2.6 });
    await makeSat({ px: moonPixels(521, 0x645f5a, 0x988f87, { craters: 70 }), r: radius * 0.03 * 1.6, dist: radius * 2.9, days: 13.46, bright: 0.95, phase: 4.4 });
  } else if (kind === "neptune") {
    body(neptunePixels(), 0.9, 1, 1.1, 1.1);
    halo(0x5b86ff, 0.05, 1.08, 0.6, 0.6);
    group.rotation.z = 0.5;
    // Triton: 1353 km, orbits BACKWARDS (retrograde) every 5.9 d; nitrogen ice, pinkish.
    await makeSat({ px: moonPixels(601, 0xcdb7b0, 0xf4e7e0, { contrast: 0.5, craters: 12, cap: 0xe9b8b0 }), r: radius * 0.0549 * 1.5, dist: radius * 2.6, days: 5.877, retro: true, bright: 1.05, incl: 0.5, phase: 1.5 });
  } else if (kind === "pluto") {
    body(plutoPixels(), 1.0, 1, 1.2, 1.1);
    // Charon: half Pluto's size, tidally locked to it, 6.4 d.
    await makeSat({ px: moonPixels(701, 0x6c6661, 0x9d968f, { craters: 18, cap: 0x8a3d2a }), r: radius * 0.51, dist: radius * 3.3, days: 6.387, bright: 0.95, phase: 2.0 });
  }

  const wp = new THREE.Vector3();
  return {
    group,
    radius,
    setFade: (f) => {
      group.visible = f > 0.01;
      parts.forEach((p) => { p.obj.material.uniforms.uFade.value = f; });
      sats.forEach((m) => {
        m.mesh.getWorldPosition(wp);
        const near = Math.min(1, Math.max(0, (wp.distanceTo(planetUniforms.uRayO.value) - 8 - m.r * 2) / 22));
        m.mesh.material.uniforms.uFade.value = f * near * near * (3 - 2 * near);
        if (m.track) m.track.material.uniforms.uFade.value = f;
      });
    },
    dispose: () => {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    },
    spin: (dt) => {
      parts.forEach((p) => { p.obj.rotation.y += dt * (p.speed || 0); });
      sats.forEach((m) => {
        m.angle += dt * m.w;
        m.mesh.position.set(Math.cos(m.angle) * m.dist, 0, Math.sin(m.angle) * m.dist);
        m.mesh.rotation.y = Math.PI - m.angle;
      });
    },
  };
}

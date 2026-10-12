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

function sunPixels() {
  const layers = [makeNoise(8, 4, 21), makeNoise(16, 8, 22), makeNoise(32, 16, 23), makeNoise(64, 32, 24)];
  const deep = hex(0xe8590c), mid = hex(0xff9a1f), hot = hex(0xfff0b0);
  return paintPixels(512, 256, (x, y) => {
    let v = 0, a = 0.5;
    for (const n of layers) { v += (n(x, y) - 0.5) * a * 2; a *= 0.6; }
    const t = clamp01(0.5 + v * 1.1);
    return t < 0.6 ? mix(deep, mid, t / 0.6) : mix(mid, hot, (t - 0.6) / 0.4);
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

function ringGeometry(inner, outer, count) {
  const [pos, nrm, col, seed] = alloc(count);
  let n = 0;
  for (let tries = 0; n < count && tries < count * 12; tries++) {
    const t = Math.random();
    const a = ringProfile(t);
    if (Math.random() * 0.9 > a) continue;
    const ang = Math.random() * Math.PI * 2, r = inner + t * (outer - inner);
    pos[n * 3] = Math.cos(ang) * r; pos[n * 3 + 1] = (Math.random() - 0.5) * 0.14; pos[n * 3 + 2] = Math.sin(ang) * r;
    nrm[n * 3] = 0; nrm[n * 3 + 1] = 1; nrm[n * 3 + 2] = 0;
    const k = (0.55 + a * 0.5) * (0.8 + Math.random() * 0.35);
    col[n * 3] = 0.87 * k; col[n * 3 + 1] = 0.78 * k; col[n * 3 + 2] = 0.61 * k;
    seed[n] = Math.random() * 100;
    n++;
  }
  return buildGeometry(pos, nrm, col, seed, n);
}

const VERT = /* glsl */ `
  uniform float uTime, uSize, uScale, uInfluence, uBright, uHover, uLitMix, uTwoSided;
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
    vAlpha = mix(0.2, 1.0, smoothstep(-0.3, 0.3, facing));
    vColor = aColor * lit * uBright * (1.0 + 1.6 * k);

    vec4 mv = viewMatrix * vec4(wp, 1.0);
    gl_PointSize = uSize * (1.0 + 1.2 * k) * uScale / -mv.z;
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

export async function createPlanet(kind, { radius, sprite, mobile }) {
  planetUniforms.uSprite.value = sprite;
  const density = mobile ? 8 : 18;
  const count = (r) => Math.round(4 * Math.PI * r * r * density);
  const size = mobile ? 0.32 : 0.26;
  const infl = radius * 0.55;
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

  if (kind === "earth") {
    const [map, clouds] = await Promise.all([loadPixels("earth_day.jpg", 1024, 512), loadPixels("earth_clouds.png", 1024, 512)]);
    body(map, 1.9);
    if (clouds) {
      add(cloudGeometry(radius * 1.02, Math.round(count(radius) * 0.16), clouds), particleMaterial({ size: size * 0.85, influence: infl, bright: 0.8 }), 0.09);
    }
    halo(0x6aaeff, 0.08, 1.18, 0.7, 1.4);
    group.rotation.z = 0.41;
  } else if (kind === "mars") {
    const map = await loadPixels("mars.jpg", 1024, 512);
    body(map, 1.3, 1, 1.9, 1.8);
    halo(0xe0925f, 0.04, 1.12, 0.65, 0.9);
    group.rotation.z = 0.44;
  } else if (kind === "jupiter") {
    const map = await loadPixels("jupiter.jpg", 1024, 512);
    body(map, 1.0, 1, 1.7, 1.9).scale.y = 0.935;
    halo(0xf0dcb8, 0.04, 1.08, 0.65, 0.8);
    group.rotation.z = 0.05;
  } else if (kind === "saturn") {
    await idle();
    body(saturnPixels(), 0.95).scale.y = 0.9;
    add(
      ringGeometry(radius * 1.3, radius * 2.35, Math.round(count(radius) * 1.1)),
      particleMaterial({ size: size * 0.85, influence: infl * 1.3, bright: 1.0, twoSided: 1 }),
      0.012,
    );
    halo(0xe8d7a8, 0.04, 1.07, 0.6, 0.8);
    group.rotation.x = 0.5;
    group.rotation.z = -0.3;
  } else if (kind === "sun") {
    await idle();
    body(sunPixels(), 0.8, 0);
    halo(0xff8a2a, 0.5, 1.32, 1.1, 1.0, 0);
    const glow = (scale, color, opacity) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sprite, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity,
      }));
      s.scale.set(scale, scale, 1);
      return s;
    };
    group.add(glow(radius * 3.4, 0xff9a3d, 0.55), glow(radius * 6, 0xff6a1f, 0.2));
  }

  return {
    group,
    radius,
    spin: (dt) => parts.forEach((p) => { p.obj.rotation.y += dt * (p.speed || 0); }),
  };
}

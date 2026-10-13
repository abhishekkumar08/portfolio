import "./style.css";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import Lenis from "lenis";
import { createPlanet, applyHover, planetUniforms, SUN_DIR } from "./planets.js";
import { makeBlackHole } from "./blackhole.js";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isMobile = window.matchMedia("(max-width: 768px), (pointer: coarse)").matches;
document.getElementById("yr").textContent = new Date().getFullYear();

const canvas = document.getElementById("scene");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  document.getElementById("loader").textContent = "WebGL unavailable";
}

if (renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x02030a, 0.0016);
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 2000);
  camera.position.set(0, 4, 80);

  // ---- soft round sprite ----
  const sprite = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "#ffffff");
    grd.addColorStop(0.25, "#dbe9ff");
    grd.addColorStop(1, "rgba(130,180,255,0)");
    g.fillStyle = grd;
    g.beginPath();
    g.arc(32, 32, 32, 0, 7);
    g.fill();
    return new THREE.CanvasTexture(c);
  })();

  // ---- shape generators ----
  const rand = (a, b) => a + Math.random() * (b - a);
  function sphere(n, r) {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), v = Math.random();
      const th = 2 * Math.PI * u, ph = Math.acos(2 * v - 1);
      const rr = r * (0.85 + Math.random() * 0.15);
      a[i * 3] = rr * Math.sin(ph) * Math.cos(th);
      a[i * 3 + 1] = rr * Math.sin(ph) * Math.sin(th);
      a[i * 3 + 2] = rr * Math.cos(ph);
    }
    return a;
  }
  function torus(n, R, r) {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = 2 * Math.PI * Math.random(), v = 2 * Math.PI * Math.random();
      a[i * 3] = (R + r * Math.cos(v)) * Math.cos(u);
      a[i * 3 + 1] = (R + r * Math.cos(v)) * Math.sin(u);
      a[i * 3 + 2] = r * Math.sin(v);
    }
    return a;
  }
  function cubeShell(n, s) {
    const a = new Float32Array(n * 3);
    const h = s / 2;
    for (let i = 0; i < n; i++) {
      const f = (Math.random() * 6) | 0;
      let x = rand(-h, h), y = rand(-h, h), z = rand(-h, h);
      if (f === 0) x = h; else if (f === 1) x = -h; else if (f === 2) y = h;
      else if (f === 3) y = -h; else if (f === 4) z = h; else z = -h;
      a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
    }
    return a;
  }
  // ---- label sprite ----
  function labelSprite(txt, tint) {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 180;
    const x = c.getContext("2d");
    const w = txt.length * 30 + 120, h = 96, px = (1024 - w) / 2, py = (180 - h) / 2, r = 48;
    const rr = (X, Y, W, H, R) => { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); };
    rr(px, py, w, h, r); x.fillStyle = "rgba(4,7,16,0.6)"; x.fill();
    x.lineWidth = 2.5; x.strokeStyle = tint || "#7cc6ff"; x.globalAlpha = 0.32; x.stroke(); x.globalAlpha = 1;
    x.beginPath(); x.arc(px + 34, 90, 7, 0, 7); x.fillStyle = tint || "#7cc6ff"; x.globalAlpha = 0.8; x.fill(); x.globalAlpha = 1;
    x.font = '500 42px "JetBrains Mono", monospace';
    x.fillStyle = "#8d9dbb"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(txt, 512 + 18, 92);
    const t = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, sizeAttenuation: false }));
    sp.scale.set(0.5, 0.09, 1);
    return sp;
  }


  // ---- stops (clusters + camera keyframes) ----
  // Hero: a spiral galaxy (Milky Way) - bulge, four logarithmic arms, faint halo - tilted toward the viewer.
  function makeGalaxy() {
    const N = isMobile ? 32000 : 90000;
    const R = 62;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
    const inner = [1.0, 0.82, 0.55], mid = [0.86, 0.9, 1.0], outer = [0.42, 0.6, 1.0];
    const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let i = 0; i < N; i++) {
      const k = Math.random();
      let x, y, z, c, v;
      if (k < 0.2) {
        const rad = 10 * Math.pow(Math.random(), 1.5);
        const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
        x = rad * Math.sin(ph) * Math.cos(th); y = rad * Math.cos(ph) * 0.7; z = rad * Math.sin(ph) * Math.sin(th);
        c = inner; v = Math.max(0.45, 0.95 - rad * 0.045);
      } else if (k < 0.78) {
        const r = 3 + (R - 3) * Math.pow(Math.random(), 1.45);
        const arm = (Math.random() * 4 | 0) * (Math.PI / 2);
        const ang = arm + 2.6 * Math.log(r / 3) + gauss() * (0.4 - 0.16 * r / R);
        const rr = r + gauss() * 2.2;
        x = Math.cos(ang) * rr; z = Math.sin(ang) * rr; y = gauss() * 0.9 * (1 - 0.6 * r / R);
        const t = r / R;
        c = t < 0.45 ? lerp3(inner, mid, t / 0.45) : lerp3(mid, outer, (t - 0.45) / 0.55);
        v = 0.25 + Math.random() * 0.4;
        if (Math.random() < 0.05) { c = [1.0, 0.45, 0.72]; v = 0.7; }
      } else if (k < 0.93) {
        const r = 3 + (R - 3) * Math.pow(Math.random(), 1.3);
        const ang = Math.random() * Math.PI * 2;
        x = Math.cos(ang) * r; z = Math.sin(ang) * r; y = gauss() * 0.8;
        c = lerp3(inner, outer, r / R); v = 0.15 + Math.random() * 0.15;
      } else {
        const rad = 8 + 62 * Math.pow(Math.random(), 1.8);
        const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
        x = rad * Math.sin(ph) * Math.cos(th); y = rad * Math.cos(ph) * 0.8; z = rad * Math.sin(ph) * Math.sin(th);
        c = mid; v = 0.1 + Math.random() * 0.1;
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      col[i * 3] = c[0] * v * 1.7; col[i * 3 + 1] = c[1] * v * 1.7; col[i * 3 + 2] = c[2] * v * 1.7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: isMobile ? 0.42 : 0.34, map: sprite, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true,
    });
    const pts = new THREE.Points(geo, mat);
    const group = new THREE.Group();
    group.add(pts);
    group.rotation.set(0.75, 0, -0.45);
    group.position.set(12, -8, -15);
    group.scale.setScalar(0.88);
    scene.add(group);
    return { pts, material: mat };
  }
  const core = makeGalaxy();

  // The galaxy's stars react to the cursor (scatter + brighten), same as the planets.
  applyHover(core.material, 4);

  // Every stop planet is large and deliberately cropped by the screen edge on the side opposite the text card:
  // side +1 = planet on the right (card on the left), -1 = planet on the left. Labels are the body's real name.
  const OFF = 50; // sideways camera offset: puts the planet centre near the screen edge
  const STOPS = [
    { cluster: new THREE.Vector3(0, 0, 0), camPos: new THREE.Vector3(0, 4, 80), camLook: new THREE.Vector3(0, 0, 0) },
    { cluster: new THREE.Vector3(-46, 10, -150), label: "EARTH", color: 0x7cc6ff, planet: "earth", radius: 22, side: 1,
      camPos: new THREE.Vector3(-46 - OFF, 16, -86), camLook: new THREE.Vector3(-46 - OFF, 10, -150) },
    { cluster: new THREE.Vector3(50, -8, -290), label: "MARS", color: 0xe08a62, planet: "mars", radius: 16, side: -1,
      camPos: new THREE.Vector3(50 + OFF, -2, -226), camLook: new THREE.Vector3(50 + OFF, -8, -290) },
    { cluster: new THREE.Vector3(-44, 14, -430), label: "JUPITER", color: 0xd9b88a, planet: "jupiter", radius: 40, side: 1, densityScale: 0.75,
      camPos: new THREE.Vector3(-44 - OFF, 20, -366), camLook: new THREE.Vector3(-44 - OFF, 14, -430) },
    { cluster: new THREE.Vector3(48, -6, -570), label: "SATURN", color: 0xe0cd9a, planet: "saturn", radius: 24, side: -1,
      camPos: new THREE.Vector3(48 + OFF, 0, -506), camLook: new THREE.Vector3(48 + OFF, -6, -570) },
    { cluster: new THREE.Vector3(0, 2, -712), label: "BLACK HOLE", color: 0xe8b070, labelPos: [38, 24, 0],
      camPos: new THREE.Vector3(0, 20, -648), camLook: new THREE.Vector3(0, 12, -712) },
  ];

  const planets = [];
  const labels = [];
  const bodyDefs = [];
  // Weaker machines get a lighter particle density everywhere.
  const lowEnd = isMobile || (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
  const tier = lowEnd ? 0.7 : 1;
  STOPS.forEach((s, i) => {
    if (i === 0) return;
    const lab = labelSprite(s.label, "#" + new THREE.Color(s.color).getHexString());
    const off = s.labelPos || [-s.side * 11, Math.min(s.radius * 0.8, 20), 0];
    lab.position.copy(s.cluster).add(new THREE.Vector3(...off));
    lab.userData.win = [i - 0.45, i + 0.45];
    scene.add(lab);
    labels.push(lab);
    if (!s.planet) return;
    bodyDefs.push({ kind: s.planet, opts: { radius: s.radius, densityScale: s.densityScale || 1 }, pos: s.cluster.clone(), win: [i - 0.45, i + 0.45] });
  });

  // Fly-by bodies: the rest of the planets, with no text stop; they appear only while the camera is passing them.
  // Sizes relative to Earth (22): Mercury 0.38, Venus 0.95, Pluto 0.19 are true; Uranus/Neptune (really ~4x Earth) are shrunk to fit.
  // Positions/windows were chosen so each is ahead of the camera (inside its field of view) during its window.
  const FLYBY = [
    { planet: "mercury", label: "MERCURY", tint: "#b3aa9e", pos: [-66, -12, -118], radius: 8.5, win: [0.4, 0.88] },
    { planet: "venus", label: "VENUS", tint: "#e6cf98", pos: [18, 36, -112], radius: 20, win: [0.22, 0.72] },
    { planet: "uranus", label: "URANUS", tint: "#9ee6ea", pos: [75, 4, -640], radius: 26, win: [4.2, 4.62] },
    { planet: "neptune", label: "NEPTUNE", tint: "#6a94ff", pos: [30, -6, -690], radius: 25, win: [4.25, 4.8] },
    { planet: "pluto", label: "PLUTO", tint: "#d8bfa6", pos: [14, 8, -672], radius: 4.4, win: [4.35, 4.95] },
  ];
  FLYBY.forEach((f) => {
    const lab = labelSprite(f.label, f.tint);
    lab.position.set(f.pos[0], f.pos[1] + f.radius + 5, f.pos[2]);
    lab.userData.win = f.win;
    scene.add(lab);
    labels.push(lab);
    bodyDefs.push({ kind: f.planet, opts: { radius: f.radius, densityScale: 0.7 }, pos: new THREE.Vector3(...f.pos), win: f.win, fly: true });
  });

  // Planets are built only when the scroll gets near them and freed when it moves far away (graphics memory + startup time).
  const BUILD_AHEAD = 1.3, KEEP = 2.4;
  let buildQueue = Promise.resolve();
  function syncBodies(fp) {
    for (const d of bodyDefs) {
      const gap = fp < d.win[0] ? d.win[0] - fp : fp > d.win[1] ? fp - d.win[1] : 0;
      if (!d.obj && !d.building && gap <= BUILD_AHEAD) {
        d.building = true;
        buildQueue = buildQueue.then(() => createPlanet(d.kind, { ...d.opts, densityScale: d.opts.densityScale * tier, sprite, mobile: isMobile }))
          .then((p) => {
            p.group.position.copy(d.pos);
            if (d.fly) p.win = d.win;
            scene.add(p.group);
            planets.push(p);
            d.obj = p;
            d.building = false;
            return new Promise((r) => setTimeout(r, 0));
          });
      } else if (d.obj && gap > KEEP) {
        scene.remove(d.obj.group);
        d.obj.dispose();
        planets.splice(planets.indexOf(d.obj), 1);
        d.obj = null;
      }
    }
  }
  syncBodies(0);

  // Section openers: small grey dotted lettering the camera flies past (EXPERIENCE / PROJECTS / CONTACT).
  const openers = [];
  function dottedText(str, pos, worldH, win) {
    const probe = document.createElement("canvas").getContext("2d");
    const font = '600 150px "JetBrains Mono", ui-monospace, monospace';
    probe.font = font;
    probe.letterSpacing = "26px";
    const W = Math.ceil(probe.measureText(str).width) + 160, H = 260;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.font = font;
    g.letterSpacing = "26px";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(str, W / 2 + 13, H / 2);
    const data = g.getImageData(0, 0, W, H).data;
    const hits = [];
    for (let py = 0; py < H; py += 2) for (let px = 0; px < W; px += 2) if (data[(py * W + px) * 4 + 3] > 128) hits.push(px, py);
    const n = isMobile ? 2800 : 6500;
    const a = new Float32Array(n * 3);
    const wp = worldH / 110;
    for (let k = 0; k < n; k++) {
      const h = ((Math.random() * (hits.length / 2)) | 0) * 2;
      a[k * 3] = (hits[h] - W / 2 + (Math.random() - 0.5) * 2) * wp;
      a[k * 3 + 1] = -(hits[h + 1] - H / 2 + (Math.random() - 0.5) * 2) * wp;
      a[k * 3 + 2] = (Math.random() - 0.5) * 1.6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(a, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xa4abb7, size: 0.2, map: sprite, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    }));
    pts.position.set(...pos);
    scene.add(pts);
    openers.push({ pts, win });
  }
  // Positions are ahead of the camera at the middle of each opener's spacer; windows are in stop units (0 = hero ... 5 = contact).
  dottedText("EXPERIENCE", [-30, 6, -78], 7.5, [0.1, 0.55]);
  dottedText("RAZORPAY", [-69, 9, -94], 4.2, [0.42, 0.9]);
  dottedText("UNIQODE", [3, 9, -351], 4.2, [2.25, 2.78]);
  dottedText("PROJECTS", [2, 8, -486], 4.2, [3.2, 3.8]);
  dottedText("CONTACT", [40, 10, -612], 4.2, [4.4, 4.95]);

  // ---- shared sunlight for the rock belts ----
  const sunLight = new THREE.DirectionalLight(0xfff0dd, 2.4);
  sunLight.position.copy(SUN_DIR).multiplyScalar(100);
  scene.add(sunLight, new THREE.AmbientLight(0x1a2236, 0.9));

  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const fadeBy = (d, start, span) => 1 - smooth(clamp01((d - start) / span));

  // ---- a belt of tumbling rocks (instanced lumpy meshes) + a faint dust haze ----
  function makeRockBelt(cfg) {
    const { zInner, zOuter, xSpan, ySigma, density, size, color, drift, dust, label, extra, fade } = cfg;
    const total = isMobile ? cfg.total[0] : cfg.total[1];
    const sampleU = () => { for (;;) { const u = Math.random(); if (Math.random() < density(u)) return u; } };
    const variants = [0, 1, 2].map(() => {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const pos = g.attributes.position;
      const bump = new Map();
      for (let k = 0; k < pos.count; k++) {
        const key = pos.getX(k).toFixed(3) + pos.getY(k).toFixed(3) + pos.getZ(k).toFixed(3);
        if (!bump.has(key)) bump.set(key, 0.72 + Math.random() * 0.5);
        const m = bump.get(key);
        pos.setXYZ(k, pos.getX(k) * m, pos.getY(k) * m, pos.getZ(k) * m);
      }
      g.computeVertexNormals();
      return g;
    });
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0.05, flatShading: true, transparent: true });
    const meshes = variants.map((g) => {
      const m = new THREE.InstancedMesh(g, mat, Math.ceil(total / 3));
      m.frustumCulled = false;
      scene.add(m);
      return m;
    });
    const tint = new THREE.Color();
    const rocks = [];
    for (let k = 0; k < total; k++) {
      const u = sampleU();
      const r = size();
      color(Math.random(), tint);
      meshes[k % 3].setColorAt(Math.floor(k / 3), tint);
      rocks.push({
        mesh: meshes[k % 3], idx: Math.floor(k / 3), x: (Math.random() * 2 - 1) * xSpan, y: gauss() * ySigma, z: zInner + u * (zOuter - zInner),
        sx: r * (1 + Math.random() * 0.7), sy: r * (0.55 + Math.random() * 0.5), sz: r * (0.75 + Math.random() * 0.5),
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
        wx: (Math.random() - 0.5) * 0.5, wy: (Math.random() - 0.5) * 0.5, wz: (Math.random() - 0.5) * 0.5,
        vx: drift[0] + (1 - u) * drift[1],
      });
    }
    meshes.forEach((m) => { if (m.instanceColor) m.instanceColor.needsUpdate = true; });

    const dustN = isMobile ? dust.count[0] : dust.count[1];
    const dp = new Float32Array(dustN * 3);
    for (let k = 0; k < dustN; k++) {
      dp[k * 3] = (Math.random() * 2 - 1) * (xSpan + 20);
      dp[k * 3 + 1] = gauss() * dust.ySigma;
      dp[k * 3 + 2] = zInner + sampleU() * (zOuter - zInner);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
    const dustPts = new THREE.Points(dg, new THREE.PointsMaterial({
      color: dust.color, size: 0.2, map: sprite, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: dust.opacity,
    }));
    scene.add(dustPts);

    const dummy = new THREE.Object3D();
    const place = () => {
      rocks.forEach((a) => {
        dummy.position.set(a.x, a.y, a.z);
        dummy.rotation.set(a.rx, a.ry, a.rz);
        dummy.scale.set(a.sx, a.sy, a.sz);
        dummy.updateMatrix();
        a.mesh.setMatrixAt(a.idx, dummy.matrix);
      });
      meshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
    };
    place();

    const tag = labelSprite(label.text, label.tint);
    tag.position.set(...label.pos);
    scene.add(tag);

    const extras = extra ? extra() : [];
    const parts = [...meshes, dustPts, ...extras];
    let shown = false;
    return {
      cz: (zInner + zOuter) / 2,
      fade,
      setFade: (f) => {
        shown = f > 0.01;
        parts.forEach((o) => { o.visible = f > 0.01; });
        tag.visible = f > 0.01;
        tag.material.opacity = f * 0.85;
        mat.opacity = f;
        extras.forEach((o) => { o.material.opacity = f; });
        dustPts.material.opacity = dust.opacity * f;
      },
      update: (dt) => {
        if (!shown) return;
        rocks.forEach((a) => {
          a.x += a.vx * dt;
          if (a.x > xSpan) a.x -= 2 * xSpan;
          a.rx += a.wx * dt; a.ry += a.wy * dt; a.rz += a.wz * dt;
        });
        place();
      },
    };
  }

  // Main belt between Mars and Jupiter. Real structure: 2.2-3.2 AU, densest near 2.7 AU, Kirkwood gaps at 2.50 / 2.82 / 2.95 AU
  // (Jupiter resonances), sparse, mostly dark carbonaceous C-type rocks (~75%), some bronze S-type (~17%), a few metallic M-type,
  // tilted up and down from the ecliptic, with Ceres (940 km) as the one round dwarf planet.
  const mainBelt = makeRockBelt({
    zInner: -395, zOuter: -325, xSpan: 150, ySigma: 8, total: [220, 520], drift: [0.8, 0.9], fade: [90, 110],
    density: (u) => {
      let d = Math.exp(-Math.pow((u - 0.5) / 0.3, 2));
      [[0.3, 0.02], [0.62, 0.018], [0.75, 0.014]].forEach(([c, w]) => { d *= 1 - 0.9 * Math.exp(-Math.pow((u - c) / w, 2)); });
      return d;
    },
    size: () => 0.28 + 1.9 * Math.pow(Math.random(), 4.5),
    color: (roll, t) => {
      if (roll < 0.75) t.setRGB(0.2 + Math.random() * 0.06, 0.18 + Math.random() * 0.05, 0.16 + Math.random() * 0.04);
      else if (roll < 0.92) t.setRGB(0.5 + Math.random() * 0.1, 0.4 + Math.random() * 0.08, 0.28 + Math.random() * 0.06);
      else t.setRGB(0.55, 0.55, 0.58);
    },
    dust: { color: 0x8a8279, count: [1800, 5200], ySigma: 9, opacity: 0.55 },
    label: { text: "ASTEROID BELT", tint: "#c9b8a0", pos: [-34, 20, -350] },
    extra: () => {
      const ceres = new THREE.Mesh(new THREE.SphereGeometry(2.4, 32, 24), new THREE.MeshStandardMaterial({ color: 0x5a5651, roughness: 1, metalness: 0, transparent: true }));
      ceres.position.set(-6, -7, -362);
      scene.add(ceres);
      return [ceres];
    },
  });

  // Kuiper belt beyond Neptune: 30-50 AU, far wider and more inclined than the main belt, icy bodies with reddish tholin coats,
  // an edge near 50 AU, and Pluto among them.
  const kuiperBelt = makeRockBelt({
    zInner: -692, zOuter: -660, xSpan: 190, ySigma: 16, total: [70, 150], drift: [0.25, 0.3], fade: [80, 90],
    density: (u) => Math.min(1, u / 0.12) * Math.exp(-Math.pow((u - 0.5) / 0.38, 2)) * (u > 0.9 ? 0.25 : 1),
    size: () => 0.3 + 1.2 * Math.pow(Math.random(), 4),
    color: (roll, t) => {
      if (roll < 0.4) t.setRGB(0.2 + Math.random() * 0.05, 0.22 + Math.random() * 0.05, 0.26 + Math.random() * 0.05);
      else if (roll < 0.8) t.setRGB(0.28 + Math.random() * 0.06, 0.15 + Math.random() * 0.04, 0.11 + Math.random() * 0.03);
      else t.setRGB(0.36, 0.38, 0.42);
      t.multiplyScalar(0.6);
    },
    dust: { color: 0x7a8aa8, count: [1500, 4200], ySigma: 16, opacity: 0.4 },
    label: { text: "KUIPER BELT", tint: "#9fb4d8", pos: [-30, 24, -672] },
  });
  const belts = [mainBelt, kuiperBelt];

  // The journey ends at a Gargantua-style black hole (ray-traced lensing + accretion disk), not a star.
  const blackHole = makeBlackHole({ size: 52, position: STOPS[5].cluster, mobile: isMobile });
  scene.add(blackHole.mesh);

  // ---- comets: dark nucleus, glowing coma, straight blue ion tail + broader curved yellow dust tail, both pointing away from the Sun ----
  function makeComet(pos, length) {
    const nIon = isMobile ? 1500 : 3600, nDust = isMobile ? 2400 : 5600, n = nIon + nDust;
    const p = new Float32Array(n * 3), c = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      const ion = k < nIon;
      const t = Math.pow(Math.random(), 1.4);
      let x, y, z, col, a;
      if (ion) { z = t * length; const sp = 0.25 + 1.3 * t; x = gauss() * sp; y = gauss() * sp; col = [0.45, 0.72, 1.0]; a = Math.pow(1 - t, 1.3) * 0.95; }
      else { z = t * length * 0.72; const sp = 0.6 + 4.2 * t; x = length * 0.2 * t * t + gauss() * sp; y = gauss() * sp * 0.7; col = [1.0, 0.9, 0.7]; a = Math.pow(1 - t, 1.1) * 0.6; }
      p[k * 3] = x; p[k * 3 + 1] = y; p[k * 3 + 2] = z;
      c[k * 3] = col[0] * a; c[k * 3 + 1] = col[1] * a; c[k * 3 + 2] = col[2] * a;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    const tail = new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.32, map: sprite, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const nucleus = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), new THREE.MeshStandardMaterial({ color: 0x2a2623, roughness: 1, flatShading: true, transparent: true }));
    const glow = (scale, color, opacity) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity }));
      sp.scale.set(scale, scale, 1);
      sp.userData.base = opacity;
      return sp;
    };
    const coma = [glow(6, 0xdfeaff, 0.75), glow(15, 0x7aa8ff, 0.3)];
    const group = new THREE.Group();
    group.add(tail, nucleus, ...coma);
    group.position.set(...pos);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), SUN_DIR.clone().negate());
    scene.add(group);
    return {
      pos: group.position,
      setFade: (f) => {
        group.visible = f > 0.01;
        tail.material.opacity = f;
        nucleus.material.opacity = f;
        coma.forEach((sp) => { sp.material.opacity = sp.userData.base * f; });
      },
    };
  }
  const realComets = [makeComet([-70, 28, -35], 95), makeComet([62, 20, -455], 80)];

  // ---- orbital map: concentric rings + radial scan-lines (radar), tilted ----
  const mapGroup = new THREE.Group();
  mapGroup.rotation.x = Math.PI / 2 - 0.34;
  scene.add(mapGroup);
  for (let i = 0; i < 9; i++) {
    const r = 22 + i * 7.5;
    const g = new THREE.RingGeometry(r, r + 0.05, 220);
    const m = new THREE.MeshBasicMaterial({ color: 0x2c3d72, side: THREE.DoubleSide, transparent: true, opacity: 0.28 });
    mapGroup.add(new THREE.Mesh(g, m));
  }
  {
    const spokes = 48, inner = 20, outer = 88, pos = [];
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      pos.push(Math.cos(a) * inner, Math.sin(a) * inner, 0, Math.cos(a) * outer, Math.sin(a) * outer, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    mapGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x24345f, transparent: true, opacity: 0.2 })));
  }

  // ---- scattered micro-structures ("minute things") ----
  const microGroup = new THREE.Group();
  scene.add(microGroup);
  const spinners = [];
  const palette = [0xffffff, 0x9fc6ff, 0x6ad0ff, 0xbcd3ff, 0x7cf0d0, 0xc9a3ff];
  function microCluster(kind, color, size) {
    const n = isMobile ? 90 : 170;
    const arr = kind === 0 ? sphere(n, size) : kind === 1 ? torus(n, size, size * 0.3) : cubeShell(n, size * 1.6);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({
      size: 0.3, map: sprite, color, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.9,
    }));
  }
  function wireBox(size, color) {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(size, size, size));
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.32 }));
  }
  const MICRO = isMobile ? 14 : 32;
  for (let i = 0; i < MICRO; i++) {
    const color = palette[(Math.random() * palette.length) | 0];
    const obj = Math.random() < 0.45 ? wireBox(rand(2, 5), color) : microCluster((Math.random() * 3) | 0, color, rand(2, 4));
    obj.position.set(rand(-120, 120), rand(-55, 55), rand(60, -760));
    obj.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    microGroup.add(obj);
    spinners.push({ o: obj, sx: rand(-0.25, 0.25), sy: rand(-0.25, 0.25) });
  }

  // ---- starfields (two depths) ----
  function starLayer(n, spread, depth, size, color) {
    const g = new THREE.BufferGeometry();
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      a[i * 3] = rand(-spread, spread);
      a[i * 3 + 1] = rand(-spread * 0.7, spread * 0.7);
      a[i * 3 + 2] = rand(-depth, 100);
    }
    g.setAttribute("position", new THREE.BufferAttribute(a, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({
      color, size, map: sprite, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    scene.add(p);
    return p;
  }
  starLayer(isMobile ? 3500 : 9000, 460, 960, 0.5, 0x6676aa);
  starLayer(isMobile ? 1500 : 4000, 760, 960, 0.9, 0x44507a);
  const twinkle = starLayer(isMobile ? 2500 : 6500, 300, 780, 0.32, 0x8793c0);

  // diagonal dust bands (the sweeping fine-dust look)
  function dustBand(n, len, thick, pos, rotZ, color, size) {
    const g = new THREE.BufferGeometry();
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      a[i * 3] = (Math.random() - 0.5) * len;
      a[i * 3 + 1] = (Math.random() - 0.5) * thick;
      a[i * 3 + 2] = (Math.random() - 0.5) * thick;
    }
    g.setAttribute("position", new THREE.BufferAttribute(a, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({
      color, size, map: sprite, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.5,
    }));
    p.position.copy(pos); p.rotation.z = rotZ; p.rotation.y = Math.random();
    scene.add(p);
  }
  dustBand(isMobile ? 1200 : 3200, 300, 26, new THREE.Vector3(12, -6, -36), 0.95, 0x5b74b4, 0.5);
  dustBand(isMobile ? 1000 : 2800, 260, 22, new THREE.Vector3(-22, 14, -84), 0.6, 0x4a5fa0, 0.45);

  // ---- comet streaks ----
  const comets = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Array(24 * 3).fill(0), 3));
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x8ab4ff, transparent: true, opacity: 0.5 }));
    scene.add(line);
    comets.push({ line, g, ang: Math.random() * 7, rad: rand(30, 70), y: rand(-20, 20), z: rand(-500, 0), sp: rand(0.004, 0.009) });
  }

  // ---- post-processing (bloom) ----
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    isMobile ? 0.42 : 0.5, 0.55, 0.22
  );
  composer.addPass(bloom);

  // ---- scroll (Lenis) -> camera progress ----
  let fpTarget = 0; // scroll position expressed in stop units (0 = hero ... 5 = contact), measured by where each stop's panel sits
  const lenis = new Lenis({
    smoothWheel: !reduceMotion,
    lerp: 0.08,
    wheelMultiplier: 1,
    // let the minimal résumé view scroll natively (Lenis ignores it)
    prevent: () => document.documentElement.classList.contains("minimal"),
  });
  window.__lenis = lenis;
  let anchors = [0, 1];
  function computeAnchors() {
    const vh = window.innerHeight;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    anchors = [...document.querySelectorAll("#scroll [data-stop]")]
      .sort((x, y) => x.dataset.stop - y.dataset.stop)
      .map((el) => Math.min(maxScroll, Math.max(0, el.getBoundingClientRect().top + window.scrollY + el.offsetHeight / 2 - vh / 2)));
    anchors[0] = 0;
    for (let i = 1; i < anchors.length; i++) anchors[i] = Math.max(anchors[i], anchors[i - 1] + 1);
  }
  function fpAt(y) {
    if (y <= anchors[0]) return 0;
    for (let i = 1; i < anchors.length; i++) if (y <= anchors[i]) return i - 1 + (y - anchors[i - 1]) / (anchors[i] - anchors[i - 1]);
    return anchors.length - 1;
  }
  computeAnchors();
  new ResizeObserver(() => { computeAnchors(); fpTarget = fpAt(window.scrollY); }).observe(document.getElementById("scroll"));
  window.addEventListener("load", () => { computeAnchors(); fpTarget = fpAt(window.scrollY); });
  lenis.on("scroll", (e) => { fpTarget = fpAt(e.scroll); });

  // The sideways offset that pushes each planet clear of the text card is scaled by the screen's
  // aspect ratio, so narrow windows and phones keep the planet in frame instead of cropping it.
  function layoutStops() {
    const k = Math.min(1, Math.max(0.5, camera.aspect / 1.6));
    STOPS.forEach((s) => {
      s.pos = s.camPos.clone();
      s.look = s.camLook.clone();
      s.pos.x = s.cluster.x + (s.camPos.x - s.cluster.x) * k;
      s.look.x = s.cluster.x + (s.camLook.x - s.cluster.x) * k;
    });
  }
  layoutStops();

  const smooth = (f) => f * f * (3 - 2 * f);
  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  function updateCamera() {
    const segs = STOPS.length - 1;
    const fp = Math.max(0, Math.min(segs, fpTarget));
    const i = Math.min(segs - 1, Math.floor(fp));
    const f = smooth(fp - i);
    tmpPos.copy(STOPS[i].pos).lerp(STOPS[i + 1].pos, f);
    tmpLook.copy(STOPS[i].look).lerp(STOPS[i + 1].look, f);
    camera.position.lerp(tmpPos, reduceMotion ? 1 : 0.1);
    camera.lookAt(tmpLook);
  }

  // ---- pointer (hover reaction; touch screens have no hover, so it stays off there) ----
  const pointer = { x: 0, y: 0, active: false };
  const tmpSize = new THREE.Vector2();
  window.addEventListener("pointermove", (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    pointer.active = e.pointerType !== "touch";
  });
  document.documentElement.addEventListener("mouseleave", () => { pointer.active = false; });

  // ---- panel reveal + nav ----
  const panels = document.querySelectorAll(".panel");
  const io = new IntersectionObserver(
    (entries) => entries.forEach((en) => { if (en.isIntersecting) en.target.classList.add("is-visible"); }),
    { threshold: 0.35 }
  );
  panels.forEach((p) => io.observe(p));

  // ---- render loop ----
  let last = performance.now();
  let camFp = 0; // scroll position eased the same way the camera is, so labels follow where the camera really is
  let frameN = 0;
  // Adaptive quality: if the frame rate stays low, drop the render resolution (and the black hole's trace detail) step by step.
  const quality = { pr: renderer.getPixelRatio(), acc: 0, n: 0, floor: 0.75 };
  let lastRaw = performance.now();
  function applyQuality() {
    renderer.setPixelRatio(quality.pr);
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setPixelRatio(quality.pr);
    composer.setSize(window.innerWidth, window.innerHeight);
    blackHole.setLowQuality(quality.pr < 1.1);
  }
  function frame(now) {
    const raw = now - lastRaw;
    lastRaw = now;
    if (!document.hidden && raw < 250) {
      quality.acc += raw;
      if (++quality.n >= 120) {
        const avg = quality.acc / quality.n;
        quality.acc = 0; quality.n = 0;
        if (now > 5000 && avg > 26 && quality.pr > quality.floor) { quality.pr = Math.max(quality.floor, quality.pr * 0.8); applyQuality(); }
      }
    }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    // pause the 3D render while the minimal résumé view is active
    if (document.documentElement.classList.contains("minimal")) {
      requestAnimationFrame(frame);
      return;
    }
    lenis.raf(now);
    if (++frameN % 15 === 0) syncBodies(fpTarget);
    if (!reduceMotion) {
      core.pts.rotation.y += dt * 0.02;
      planets.forEach((p) => { if (p.group.visible) p.spin(dt); });
      belts.forEach((b) => b.update(dt));
      microGroup.rotation.y += dt * 0.012;
      mapGroup.rotation.z += dt * 0.012;
      spinners.forEach((s) => { s.o.rotation.x += dt * s.sx; s.o.rotation.y += dt * s.sy; });
      twinkle.material.opacity = 0.5 + Math.sin(now * 0.0014) * 0.28;
      comets.forEach((c) => {
        c.ang += c.sp;
        const arr = c.g.attributes.position.array;
        for (let j = 23; j > 0; j--) { arr[j * 3] = arr[(j - 1) * 3]; arr[j * 3 + 1] = arr[(j - 1) * 3 + 1]; arr[j * 3 + 2] = arr[(j - 1) * 3 + 2]; }
        arr[0] = Math.sin(c.ang) * c.rad;
        arr[1] = c.y + Math.sin(c.ang * 2) * 4;
        arr[2] = c.z + Math.cos(c.ang) * c.rad;
        c.g.attributes.position.needsUpdate = true;
      });
    }
    updateCamera();

    // Planets are huge, so each one fades out with distance instead of showing through other scenes.
    const fadeAt = (pos, start = 100, span = 90) => fadeBy(camera.position.distanceTo(pos), start, span);
    camFp += (fpTarget - camFp) * (reduceMotion ? 1 : 0.1);
    const fp = camFp;
    const winFade = ([a, b], e = 0.15) => smooth(clamp01((fp - a) / e)) * smooth(clamp01((b - fp) / e));
    planets.forEach((p) => {
      const d = camera.position.distanceTo(p.group.position);
      const [fs, fw] = p.fade || [100, 90];
      const base = p.win ? winFade(p.win) : fadeBy(d, fs, fw);
      p.setFade(base * smooth(Math.min(1, Math.max(0, (d - p.radius * 0.8) / (p.radius * 0.5)))));
    });
    blackHole.update(now * 0.001, camera, reduceMotion ? 1 : fadeBy(camera.position.distanceTo(blackHole.mesh.position), 105, 85));
    belts.forEach((b) => b.setFade(fadeBy(Math.abs(camera.position.z - b.cz), b.fade[0], b.fade[1])));
    realComets.forEach((c) => c.setFade(fadeAt(c.pos, 55, 45)));
    labels.forEach((l) => { const f = winFade(l.userData.win); l.visible = f > 0.01; l.material.opacity = f * 0.85; });
    openers.forEach((o) => { const f = winFade(o.win, 0.2); o.pts.visible = f > 0.01; o.pts.material.opacity = 0.8 * f; });

    // Cursor ray for the hover reaction (eased on/off so particles scatter and settle smoothly).
    camera.updateMatrixWorld();
    renderer.getDrawingBufferSize(tmpSize);
    planetUniforms.uScale.value = tmpSize.y * 0.5;
    planetUniforms.uTime.value = now * 0.001;
    planetUniforms.uRayO.value.copy(camera.position);
    planetUniforms.uRayD.value.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position).normalize();
    const hoverTarget = pointer.active && !reduceMotion ? 1 : 0;
    planetUniforms.uHover.value += (hoverTarget - planetUniforms.uHover.value) * 0.12;

    composer.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---- resize ----
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    layoutStops();
  });

  // ---- hide loader ----
  requestAnimationFrame(() => {
    const l = document.getElementById("loader");
    setTimeout(() => l.classList.add("hidden"), 400);
  });
}

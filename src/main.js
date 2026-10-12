import "./style.css";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import Lenis from "lenis";
import { createPlanet, applyHover, planetUniforms } from "./planets.js";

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
  function spiral(n, r) {
    const a = new Float32Array(n * 3);
    const arms = 3;
    for (let i = 0; i < n; i++) {
      const t = Math.random();
      const arm = (i % arms) * (2 * Math.PI / arms);
      const ang = arm + t * Math.PI * 3;
      const rad = t * r;
      const spread = (1 - t) * 3;
      a[i * 3] = Math.cos(ang) * rad + rand(-spread, spread);
      a[i * 3 + 1] = rand(-spread, spread) * 0.6;
      a[i * 3 + 2] = Math.sin(ang) * rad + rand(-spread, spread);
    }
    return a;
  }
  // sample points from rendered text -> particle positions (name in particles)
  function textPoints(str, n) {
    const W = 320, H = 140;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.font = "bold 120px Inter, system-ui, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(str, W / 2, H / 2 + 8);
    const data = x.getImageData(0, 0, W, H).data;
    const hits = [];
    for (let py = 0; py < H; py += 1)
      for (let px = 0; px < W; px += 1)
        if (data[(py * W + px) * 4 + 3] > 128) hits.push(px, py);
    const a = new Float32Array(n * 3);
    const s = 0.1;
    for (let i = 0; i < n; i++) {
      const k = ((Math.random() * (hits.length / 2)) | 0) * 2;
      const px = hits.length ? hits[k] : W / 2;
      const py = hits.length ? hits[k + 1] : H / 2;
      a[i * 3] = (px - W / 2) * s;
      a[i * 3 + 1] = -(py - H / 2) * s;
      a[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
    }
    return a;
  }

  // ---- morphing cluster factory ----
  function makeCluster({ count, shapes, color, size, pos }) {
    const cur = shapes[0].slice();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(cur, 3));
    const mat = new THREE.PointsMaterial({
      size, map: sprite, color, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, opacity: 0.95,
    });
    const pts = new THREE.Points(geo, mat);
    pts.position.copy(pos);
    scene.add(pts);
    return { pts, geo, cur, shapes, from: 0, to: 0, t: 1 };
  }
  function triggerMorph(cl) {
    cl.from = cl.to;
    cl.to = (cl.to + 1) % cl.shapes.length;
    cl.cur.set(cl.shapes[cl.from]);
    cl.t = 0;
  }
  function stepMorph(cl, dt) {
    if (cl.t >= 1) return;
    cl.t = Math.min(1, cl.t + dt * 0.45);
    const A = cl.shapes[cl.from], B = cl.shapes[cl.to], C = cl.cur;
    const e = cl.t < 0.5 ? 2 * cl.t * cl.t : 1 - Math.pow(-2 * cl.t + 2, 2) / 2;
    for (let i = 0; i < C.length; i++) C[i] = A[i] + (B[i] - A[i]) * e;
    cl.geo.attributes.position.needsUpdate = true;
  }

  // ---- label sprite ----
  function labelSprite(txt, tint) {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 180;
    const x = c.getContext("2d");
    const w = txt.length * 30 + 120, h = 96, px = (1024 - w) / 2, py = (180 - h) / 2, r = 48;
    const rr = (X, Y, W, H, R) => { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); };
    // dark chip for contrast against the bloom
    rr(px, py, w, h, r); x.fillStyle = "rgba(4,7,16,0.72)"; x.fill();
    x.lineWidth = 2.5; x.strokeStyle = tint || "#7cc6ff"; x.globalAlpha = 0.5; x.stroke(); x.globalAlpha = 1;
    // small tint dot
    x.beginPath(); x.arc(px + 34, 90, 7, 0, 7); x.fillStyle = tint || "#7cc6ff"; x.fill();
    x.font = '500 42px "JetBrains Mono", monospace';
    x.fillStyle = "#aec2e6"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(txt, 512 + 18, 92);
    const t = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
    sp.scale.set(46, 8.1, 1);
    return sp;
  }

  // ---- stops (clusters + camera keyframes) ----
  const COUNT = isMobile ? 6000 : 14000;
  const core = makeCluster({
    count: COUNT, color: 0xaed4ff, size: 0.42, pos: new THREE.Vector3(0, 0, 0),
    shapes: [sphere(COUNT, 16), textPoints("AK", COUNT), spiral(COUNT, 22), torus(COUNT, 15, 5), cubeShell(COUNT, 24)],
  });

  // The cluster particles react to the cursor (scatter + brighten), same as the planets.
  applyHover(core.pts.material, 8);

  // camLook is offset from the planet so it lands on the side OPPOSITE the text
  // (left-text stops -> planet right of frame, and vice-versa).
  const STOPS = [
    { cluster: new THREE.Vector3(0, 0, 0), camPos: new THREE.Vector3(0, 4, 80), camLook: new THREE.Vector3(0, 0, 0) },
    { cluster: new THREE.Vector3(-46, 10, -150), label: "RAZORPAY", color: 0x7cf0d0, planet: "earth", radius: 9,
      camPos: new THREE.Vector3(-86, 16, -86), camLook: new THREE.Vector3(-86, 10, -150) },
    { cluster: new THREE.Vector3(50, -8, -290), label: "PLATFORM", color: 0x8ab4ff, planet: "mars", radius: 7,
      camPos: new THREE.Vector3(90, -2, -226), camLook: new THREE.Vector3(90, -8, -290) },
    { cluster: new THREE.Vector3(-44, 14, -430), label: "UNIQODE", color: 0xc9a3ff, planet: "jupiter", radius: 13,
      camPos: new THREE.Vector3(-74, 20, -366), camLook: new THREE.Vector3(-74, 14, -430) },
    { cluster: new THREE.Vector3(48, -6, -570), label: "PROJECTS", color: 0x9ad8ff, planet: "saturn", radius: 9.5,
      camPos: new THREE.Vector3(78, 0, -506), camLook: new THREE.Vector3(78, -6, -570) },
    { cluster: new THREE.Vector3(0, 0, -710), label: "CONTACT", color: 0xffd38a, planet: "sun", radius: 12, hideLabel: true,
      camPos: new THREE.Vector3(0, 20, -648), camLook: new THREE.Vector3(0, 29, -710) },
  ];

  const planets = [];
  STOPS.forEach((s, i) => {
    if (!s.planet) return;
    if (!s.hideLabel) {
      const lab = labelSprite(s.label, "#" + new THREE.Color(s.color).getHexString());
      lab.position.copy(s.cluster).add(new THREE.Vector3(0, s.radius + 11, 0));
      scene.add(lab);
    }
    // Built one after another so texture work never blocks a frame for long.
    setTimeout(() => {
      createPlanet(s.planet, { radius: s.radius, sprite, mobile: isMobile }).then((p) => {
        p.group.position.copy(s.cluster);
        scene.add(p.group);
        planets.push(p);
      });
    }, 300 * i);
  });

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
  let progress = 0;
  const lenis = new Lenis({
    smoothWheel: !reduceMotion,
    lerp: 0.08,
    wheelMultiplier: 1,
    // let the minimal résumé view scroll natively (Lenis ignores it)
    prevent: () => document.documentElement.classList.contains("minimal"),
  });
  window.__lenis = lenis;
  lenis.on("scroll", (e) => { progress = e.progress || 0; });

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
    const fp = Math.max(0, Math.min(segs, progress * segs));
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
  if (!reduceMotion) {
    setInterval(() => triggerMorph(core), 4200);
  }
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    // pause the 3D render while the minimal résumé view is active
    if (document.documentElement.classList.contains("minimal")) {
      requestAnimationFrame(frame);
      return;
    }
    lenis.raf(now);
    if (!reduceMotion) {
      stepMorph(core, dt);
      core.pts.rotation.y += dt * 0.035;
      planets.forEach((p) => p.spin(dt));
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

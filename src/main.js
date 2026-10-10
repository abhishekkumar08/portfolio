import "./style.css";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import Lenis from "lenis";

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
document.getElementById("yr").textContent = new Date().getFullYear();

const canvas = document.getElementById("scene");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  document.getElementById("loader").textContent = "WebGL unavailable";
}

if (renderer) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
  const COUNT = 9000;
  const core = makeCluster({
    count: COUNT, color: 0xaed4ff, size: 0.55, pos: new THREE.Vector3(0, 0, 0),
    shapes: [sphere(COUNT, 16), spiral(COUNT, 22), torus(COUNT, 15, 5), cubeShell(COUNT, 24)],
  });

  // camLook is offset from the cluster so the glowing mass lands on the side
  // OPPOSITE the text (left-text stops -> cluster right of frame, and vice-versa).
  const STOPS = [
    { cluster: new THREE.Vector3(0, 0, 0), camPos: new THREE.Vector3(0, 4, 80), camLook: new THREE.Vector3(0, 0, 0) },
    { cluster: new THREE.Vector3(-46, 10, -150), label: "RAZORPAY", color: 0x7cf0d0, shape: () => cubeShell(3600, 16),
      camPos: new THREE.Vector3(-86, 16, -86), camLook: new THREE.Vector3(-86, 10, -150) },
    { cluster: new THREE.Vector3(50, -10, -300), label: "PLATFORM", color: 0x8ab4ff, shape: () => torus(3600, 11, 3.2),
      camPos: new THREE.Vector3(90, -4, -236), camLook: new THREE.Vector3(90, -10, -300) },
    { cluster: new THREE.Vector3(-42, 16, -450), label: "PROJECTS", color: 0xc9a3ff, shape: () => sphere(3600, 11),
      camPos: new THREE.Vector3(-82, 22, -386), camLook: new THREE.Vector3(-82, 16, -450) },
    { cluster: new THREE.Vector3(0, 0, -600), label: "CONTACT", color: 0xffd38a, shape: () => spiral(4200, 16), hideLabel: true,
      camPos: new THREE.Vector3(0, 20, -540), camLook: new THREE.Vector3(0, 18, -600) },
  ];

  const satellites = [];
  STOPS.forEach((s) => {
    if (!s.shape) return;
    const arr = s.shape();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.5, map: sprite, color: s.color, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95,
    }));
    pts.position.copy(s.cluster);
    scene.add(pts);
    if (!s.hideLabel) {
      const lab = labelSprite(s.label, "#" + new THREE.Color(s.color).getHexString());
      lab.position.copy(s.cluster).add(new THREE.Vector3(0, 24, 0));
      scene.add(lab);
    }
    satellites.push(pts);
  });

  // ---- orbital rings around core ----
  for (let i = 0; i < 6; i++) {
    const r = 26 + i * 10;
    const g = new THREE.RingGeometry(r, r + 0.08, 160);
    const m = new THREE.MeshBasicMaterial({ color: 0x2b3a6b, side: THREE.DoubleSide, transparent: true, opacity: 0.45 });
    const ring = new THREE.Mesh(g, m);
    ring.rotation.x = Math.PI / 2 + (i - 2.5) * 0.1;
    ring.rotation.z = i * 0.2;
    scene.add(ring);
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
  starLayer(4000, 400, 800, 0.7, 0x6676aa);
  starLayer(2500, 700, 800, 1.4, 0x3a466e);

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
    0.5, 0.55, 0.22
  );
  composer.addPass(bloom);

  // ---- scroll (Lenis) -> camera progress ----
  let progress = 0;
  const lenis = new Lenis({ smoothWheel: !reduceMotion, lerp: 0.08, wheelMultiplier: 1 });
  lenis.on("scroll", (e) => { progress = e.progress || 0; });

  const smooth = (f) => f * f * (3 - 2 * f);
  const tmpPos = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();
  function updateCamera() {
    const segs = STOPS.length - 1;
    const fp = Math.max(0, Math.min(segs, progress * segs));
    const i = Math.min(segs - 1, Math.floor(fp));
    const f = smooth(fp - i);
    tmpPos.copy(STOPS[i].camPos).lerp(STOPS[i + 1].camPos, f);
    tmpLook.copy(STOPS[i].camLook).lerp(STOPS[i + 1].camLook, f);
    camera.position.lerp(tmpPos, reduceMotion ? 1 : 0.1);
    camera.lookAt(tmpLook);
  }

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
    lenis.raf(now);
    if (!reduceMotion) {
      stepMorph(core, dt);
      core.pts.rotation.y += dt * 0.035;
      satellites.forEach((p, k) => { p.rotation.y += dt * (0.12 + k * 0.02); p.rotation.x += dt * 0.03; });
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
  });

  // ---- hide loader ----
  requestAnimationFrame(() => {
    const l = document.getElementById("loader");
    setTimeout(() => l.classList.add("hidden"), 400);
  });
}

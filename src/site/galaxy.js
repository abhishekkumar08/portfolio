import * as THREE from "three";

// A small procedural spiral galaxy for the hero: a bulge, four logarithmic arms and a faint halo.
// Cheap on purpose: one Points draw call, no post-processing, paused when off-screen or hidden.

function sprite() {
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
}

function buildGalaxy(count) {
  const R = 62;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
  const inner = [1.0, 0.82, 0.55], mid = [0.86, 0.9, 1.0], outer = [0.42, 0.6, 1.0];
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  for (let i = 0; i < count; i++) {
    const k = Math.random();
    let x, y, z, c, v;
    if (k < 0.2) {
      const rad = 10 * Math.pow(Math.random(), 1.5);
      const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
      x = rad * Math.sin(ph) * Math.cos(th); y = rad * Math.cos(ph) * 0.7; z = rad * Math.sin(ph) * Math.sin(th);
      c = inner; v = Math.max(0.45, 0.95 - rad * 0.045);
    } else if (k < 0.78) {
      const r = 3 + (R - 3) * Math.pow(Math.random(), 1.45);
      const arm = ((Math.random() * 4) | 0) * (Math.PI / 2);
      const ang = arm + 2.6 * Math.log(r / 3) + gauss() * (0.4 - (0.16 * r) / R);
      const rr = r + gauss() * 2.2;
      x = Math.cos(ang) * rr; z = Math.sin(ang) * rr; y = gauss() * 0.9 * (1 - (0.6 * r) / R);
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
    col[i * 3] = c[0] * v * 1.5; col[i * 3 + 1] = c[1] * v * 1.5; col[i * 3 + 2] = c[2] * v * 1.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

export function startGalaxy(canvas, { still = false } = {}) {
  const narrow = window.innerWidth < 900;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, narrow ? 1.25 : 1.5));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  camera.position.set(0, 4, 118);

  const mat = new THREE.PointsMaterial({
    size: narrow ? 0.46 : 0.36, map: sprite(), vertexColors: true, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const pts = new THREE.Points(buildGalaxy(narrow ? 16000 : 42000), mat);
  const group = new THREE.Group();
  group.add(pts);
  group.rotation.set(0.95, 0, -0.4);
  scene.add(group);

  const place = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    group.position.set(w < 900 ? 0 : 40, w < 900 ? 10 : -2, 0);
    group.scale.setScalar(w < 900 ? 0.72 : 0.95);
  };
  place();
  window.addEventListener("resize", place);

  let visible = true;
  let raf = 0;
  const frame = (now) => {
    raf = 0;
    if (!visible || document.hidden) return;
    pts.rotation.y = now * 0.00004;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  };
  const run = () => { if (!raf && !still) raf = requestAnimationFrame(frame); };

  if (still) {
    pts.rotation.y = 0.6;
    renderer.render(scene, camera);
  } else {
    new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (visible) run();
    }).observe(canvas);
    document.addEventListener("visibilitychange", run);
    run();
  }
  requestAnimationFrame(() => canvas.classList.add("on"));
}

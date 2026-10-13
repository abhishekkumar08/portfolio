import * as THREE from "three";

// A Gargantua-style black hole drawn by ray-tracing light through Schwarzschild spacetime, one ray per pixel.
// Units are M (half the Schwarzschild radius): horizon r = 2, photon ring ~3, shadow edge b = 3*sqrt(3) ~ 5.2.
// Light follows u'' = -u + 3u^2 (u = 1/r, angle phi along the ray). Each time the ray crosses the disk plane inside the disk
// radii it picks up glowing gas, so the far side of the disk is bent over the top and under the bottom of the shadow.
const HALF = 16.0; // half-width of the quad, in M

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime, uFade, uTheta, uStep;
  const float PI = 3.14159265;
  const float HALF = ${HALF.toFixed(1)};
  const float R_IN = 6.0;
  const float R_OUT = 13.0;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }

  void main() {
    vec2 q = (vUv - 0.5) * 2.0 * HALF;
    float b = length(q);
    float sinA = b > 1e-4 ? q.y / b : 0.0;

    // disk plane normal s and observer direction n in screen space; the ray plane holds n and the in-screen direction of q
    float th = uTheta;
    vec3 n = vec3(0.0, 0.0, 1.0);
    vec3 s = vec3(0.0, sin(th), cos(th));
    vec3 e1 = vec3(1.0, 0.0, 0.0);
    vec3 e2 = cross(s, e1);
    vec3 eb = b > 1e-4 ? vec3(q / b, 0.0) : vec3(1.0, 0.0, 0.0);

    float A = cos(th), B = sin(th) * sinA;
    float nextC = mod(atan(-A, B), PI);

    float u = 0.0, w = 1.0 / max(b, 1e-3), phi = 0.0;
    vec3 col = vec3(0.0);
    float acc = 0.0;
    bool captured = false;

    for (int i = 0; i < 520; i++) {
      if (phi > 14.5) break;
      float acc2 = -u + 3.0 * u * u;
      w += acc2 * uStep;
      u += w * uStep;
      phi += uStep;

      if (u >= 0.5) { captured = true; break; }
      if (u <= 0.0 && phi > 0.2) break;

      if (phi >= nextC) {
        nextC += PI;
        float r = 1.0 / max(u, 1e-4);
        if (r > R_IN && r < R_OUT) {
          vec3 P = r * (cos(phi) * n + sin(phi) * eb);
          float psi = atan(dot(P, e2), dot(P, e1));
          float rot = psi - uTime * 0.42 * pow(R_IN / r, 1.5);
          float streak = noise(vec2(rot * 5.0, r * 1.6)) * 0.6 + noise(vec2(rot * 14.0, r * 4.5)) * 0.4;
          float dens = smoothstep(R_IN, R_IN + 0.7, r) * (1.0 - smoothstep(R_OUT - 3.5, R_OUT, r));
          float heat = pow(R_IN / r, 1.7);

          vec3 tdir = normalize(cross(s, P));
          float v = sqrt(1.0 / r);
          float g = 1.0 / (sqrt(1.0 - v * v) * (1.0 - v * dot(tdir, n)));
          float dop = mix(1.0, clamp(pow(g, 2.6), 0.35, 2.4), 0.55);

          vec3 hot = vec3(1.0, 0.74, 0.42), cool = vec3(0.85, 0.28, 0.05);
          vec3 c = mix(cool, hot, smoothstep(0.0, 1.0, heat * 1.15));
          float inten = heat * (0.3 + 1.1 * streak) * dens * dop * 0.95;
          float a = clamp(inten, 0.0, 1.0) * 0.92;
          col += c * inten * (1.0 - acc);
          acc += a * (1.0 - acc);
        }
      }
    }

    float alpha = captured ? 1.0 : acc;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * uFade, alpha * uFade);
  }
`;

export function makeBlackHole({ size = 52, position, mobile = false }) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 }, uTheta: { value: 1.43 }, uStep: { value: mobile ? 0.05 : 0.028 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: true,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * 2, size * 2), mat);
  mesh.position.copy(position);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    setLowQuality: (low) => { mat.uniforms.uStep.value = low ? 0.05 : mobile ? 0.05 : 0.028; },
    update: (t, camera, fade) => {
      mesh.visible = fade > 0.01;
      if (!mesh.visible) return;
      mesh.quaternion.copy(camera.quaternion);
      mat.uniforms.uTime.value = t;
      mat.uniforms.uFade.value = fade;
    },
  };
}

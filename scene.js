import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export const METALS = {
  yellow: { color: "#d4a44a", rough: 0.075 },
  white: { color: "#dcd9d3", rough: 0.07 },
  rose: { color: "#c98b7c", rough: 0.075 },
  platinum: { color: "#e4e4e1", rough: 0.12 },
};

export const STONES = {
  diamond: { color: "#f4f7ff", ior: 2.417, trans: 0.72, disp: 0.06, irid: 0.22 },
  sapphire: { color: "#1f4aa8", ior: 1.77, trans: 0.45, disp: 0.02, irid: 0 },
  emerald: { color: "#168a56", ior: 1.58, trans: 0.45, disp: 0.01, irid: 0 },
  ruby: { color: "#b3123a", ior: 1.77, trans: 0.45, disp: 0.02, irid: 0 },
};

const HDRI_URLS = [
  "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr",
  "https://cdn.jsdelivr.net/gh/pmndrs/drei-assets@master/hdri/studio_small_03_1k.hdr",
];

const isMobile = window.innerWidth < 860 || /Mobi|Android/i.test(navigator.userAgent);
const SHAPE_NORM = { round: 1, oval: 0.86, princess: 0.86, pear: 0.78 };
const SHAPE_OFF = { pear: -0.45 };
const PEAR_D = 1.9;
const PEAR_B = Math.acos(1 / PEAR_D);
const HEAD_Y = 1.07;

/** Outline radius of a stone shape for an angle in the XZ plane (x = cos a, z = sin a). */
function shapeRadius(shape, a) {
  if (shape === "oval") {
    const c = Math.cos(a), s = Math.sin(a) / 1.38;
    return 1 / Math.sqrt(c * c + s * s);
  }
  if (shape === "princess") {
    const n = 10, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    return Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n);
  }
  if (shape === "pear") {
    let d = Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2)));
    if (d >= PEAR_B) return 1;
    return PEAR_D / (Math.cos(d) + (Math.sin(d) * (PEAR_D - Math.cos(PEAR_B))) / Math.sin(PEAR_B));
  }
  return 1;
}

/** Faceted brilliant-style cut following any outline. Table +Y, culet −Y, girdle at y=0. */
function createCut(shape, R) {
  const k = shape === "oval" || shape === "pear" ? 16 : 8;
  const off = (SHAPE_OFF[shape] || 0) * R;
  const pos = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const push = (p, q, r) => pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
  const ring = (n, f, y, o = 0) =>
    Array.from({ length: n }, (_, i) => {
      const a = o + (i / n) * Math.PI * 2;
      const s = shapeRadius(shape, a) * R * f;
      return V(Math.cos(a) * s, y, Math.sin(a) * s + off);
    });
  const crownH = R * 0.32, girdleH = R * 0.055, pavH = R * 0.86;
  const yTable = girdleH * 0.5 + crownH, yGup = girdleH * 0.5, yGdn = -girdleH * 0.5;
  const yCulet = yGdn - pavH, yStar = yGup + crownH * 0.42;
  const T = ring(k, 0.5, yTable, Math.PI / k);
  const S = ring(k, 0.76, yStar, 0);
  const GU = ring(2 * k, 1, yGup);
  const GL = ring(2 * k, 1, yGdn);
  const P = ring(k, 0.52, yGdn - pavH * 0.45, Math.PI / k);
  const C = V(0, yCulet, off), TC = V(0, yTable, off);
  const K2 = 2 * k;
  for (let i = 0; i < k; i++) push(TC, T[i], T[(i + 1) % k]);
  for (let i = 0; i < k; i++) push(T[i], T[(i + 1) % k], S[(i + 1) % k]);
  for (let i = 0; i < k; i++) {
    const s0 = S[i], s1 = S[(i + 1) % k];
    const gE = GU[(2 * i) % K2], gM = GU[(2 * i + 1) % K2], gN = GU[(2 * i + 2) % K2];
    push(T[i], s1, gM); push(s0, gE, gM); push(s1, gM, gN); push(s0, gM, s1);
  }
  for (let i = 0; i < K2; i++) {
    push(GU[i], GL[i], GU[(i + 1) % K2]);
    push(GL[i], GL[(i + 1) % K2], GU[(i + 1) % K2]);
  }
  for (let i = 0; i < k; i++) {
    const g0 = GL[(2 * i) % K2], g1 = GL[(2 * i + 1) % K2], g2 = GL[(2 * i + 2) % K2];
    const p0 = P[i], p1 = P[(i + 1) % k];
    push(g0, p0, g1); push(g2, g1, p1); push(g1, p0, p1); push(p0, C, p1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function smoothstep(e0, e1, x) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Comfort-fit shank: D-shaped profile swept around Z, gap at the top for the head. */
function createShankGeometry({
  radius = 1,
  thickness = 0.132,
  width = 0.108,
  tubularSegs = 160,
  profileSegs = 24,
  gap = 0,
} = {}) {
  const halfGap = gap / 2;
  const closed = gap <= 0.0001;
  const theta0 = closed ? 0 : Math.PI / 2 + halfGap;
  const theta1 = closed ? Math.PI * 2 : Math.PI / 2 - halfGap + Math.PI * 2;
  const arc = theta1 - theta0;

  const profile = [];
  for (let i = 0; i < profileSegs; i++) {
    const a = (i / profileSegs) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const rx = c >= 0 ? thickness * 0.52 : thickness * 0.4;
    const ry = width * 0.5;
    profile.push(new THREE.Vector2(rx * c, ry * s));
  }

  const positions = [];
  const rings = closed ? tubularSegs : tubularSegs + 1;
  for (let i = 0; i < rings; i++) {
    const t = i / tubularSegs;
    const theta = theta0 + t * arc;
    let taper = 1;
    let lift = 0;
    if (closed) {
      const d = Math.abs(Math.atan2(Math.sin(theta - Math.PI / 2), Math.cos(theta - Math.PI / 2)));
      const nearTop = 1 - smoothstep(0.2, 0.7, d);
      taper = 1 - 0.16 * nearTop;
      lift = 0.012 * nearTop;
    } else {
      const end = Math.min(t, 1 - t);
      taper = 1 - 0.26 * (1 - smoothstep(0, 0.2, end));
      lift = 0.05 * (1 - smoothstep(0.06, 0.22, end));
    }
    const ox = Math.cos(theta);
    const oy = Math.sin(theta);
    const cx = ox * (radius + lift);
    const cy = oy * (radius + lift);
    for (let j = 0; j < profileSegs; j++) {
      const p = profile[j];
      const u = p.x * taper;
      const v = p.y * (0.92 + 0.08 * taper);
      positions.push(cx + ox * u, cy + oy * u, v);
    }
  }

  const indices = [];
  const ringCount = closed ? tubularSegs : tubularSegs + 1;
  const stitch = closed ? tubularSegs : tubularSegs;
  for (let i = 0; i < stitch; i++) {
    const i0 = i;
    const i1 = closed ? (i + 1) % tubularSegs : i + 1;
    for (let j = 0; j < profileSegs; j++) {
      const a = i0 * profileSegs + j;
      const b = i0 * profileSegs + ((j + 1) % profileSegs);
      const c = i1 * profileSegs + j;
      const d = i1 * profileSegs + ((j + 1) % profileSegs);
      indices.push(a, c, b, b, c, d);
    }
  }

  if (!closed) {
    function ringCenter(ringIndex) {
      let x = 0;
      let y = 0;
      let z = 0;
      const base = ringIndex * profileSegs * 3;
      for (let j = 0; j < profileSegs; j++) {
        x += positions[base + j * 3];
        y += positions[base + j * 3 + 1];
        z += positions[base + j * 3 + 2];
      }
      return [x / profileSegs, y / profileSegs, z / profileSegs];
    }
    const si = positions.length / 3;
    positions.push(...ringCenter(0));
    const ei = positions.length / 3;
    positions.push(...ringCenter(tubularSegs));
    for (let j = 0; j < profileSegs; j++) {
      const a = j;
      const b = (j + 1) % profileSegs;
      indices.push(si, b, a);
      const a2 = tubularSegs * profileSegs + j;
      const b2 = tubularSegs * profileSegs + ((j + 1) % profileSegs);
      indices.push(ei, a2, b2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function createContactShadow(y = -1.12) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  g.addColorStop(0, "rgba(20, 16, 10, 0.32)");
  g.addColorStop(0.45, "rgba(20, 16, 10, 0.1)");
  g.addColorStop(1, "rgba(20, 16, 10, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.2),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.renderOrder = -1;
  return mesh;
}

function loadHdri(pmrem, scene) {
  return new Promise((resolve) => {
    const tryUrl = (i) => {
      if (i >= HDRI_URLS.length) {
        resolve(false);
        return;
      }
      const loader = new RGBELoader();
      loader.load(
        HDRI_URLS[i],
        (hdr) => {
          const env = pmrem.fromEquirectangular(hdr).texture;
          scene.environment = env;
          hdr.dispose();
          resolve(true);
        },
        undefined,
        () => tryUrl(i + 1)
      );
    };
    tryUrl(0);
  });
}


export async function initScene(canvas, initialState, { onAutoRotate } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, preserveDrawingBuffer: true,
    powerPreference: "high-performance", failIfMajorPerformanceCaveat: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 60);
  const HOME = { pos: new THREE.Vector3(2.55, 2.3, 5.0), target: new THREE.Vector3(0, 0.36, 0) };
  const THUMB = { pos: new THREE.Vector3(1.75, 2.35, 3.55), target: new THREE.Vector3(0, 0.62, 0.18) };
  camera.position.copy(HOME.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(HOME.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 2.1;
  controls.maxDistance = 9;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 1.3;
  controls.addEventListener("start", () => {
    if (controls.autoRotate) {
      controls.autoRotate = false;
      onAutoRotate && onAutoRotate(false);
    }
  });

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = roomEnv;
  scene.environmentRotation.set(0, 3.2, 0);
  const hdrReady = loadHdri(pmrem, scene).catch(() => false);

  const key = new THREE.DirectionalLight(0xfff4e8, 0.28);
  key.position.set(-3.2, 5.2, 3.6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xe8f0ff, 0.18);
  rim.position.set(3.8, 1.6, -2.8);
  scene.add(rim);

  const ring = new THREE.Group();
  ring.rotation.x = 0.3;
  scene.add(ring);

  const bandMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(METALS.yellow.color), metalness: 1, roughness: 0.075,
    envMapIntensity: 1.35, clearcoat: 1, clearcoatRoughness: 0.06,
  });
  const gemMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(STONES.diamond.color), metalness: 0.05, roughness: 0.03, transmission: 0.72,
    ior: 2.417, thickness: 0.85, specularIntensity: 1, specularColor: new THREE.Color(0xffffff),
    envMapIntensity: 2.15, iridescence: 0.22, iridescenceIOR: 2.5, iridescenceThicknessRange: [120, 420],
    clearcoat: 1, clearcoatRoughness: 0.04, transparent: true, flatShading: true, dispersion: 0.06,
  });
  const meleeMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, metalness: 0, roughness: 0.02, ior: 2.4, specularIntensity: 1,
    envMapIntensity: 3, clearcoat: 1, clearcoatRoughness: 0.02, flatShading: true,
  });

  ring.add(new THREE.Mesh(createShankGeometry({ tubularSegs: isMobile ? 112 : 176, profileSegs: isMobile ? 18 : 28 }), bandMat));
  scene.add(createContactShadow(-1.03));

  let head = null;
  let cur = {};
  const Y = new THREE.Vector3(0, 1, 0);

  function seg(group, a, b, r0, r1 = r0) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, 14), bandMat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(Y, dir.normalize());
    group.add(m);
  }
  function bead(group, p, r) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), bandMat);
    m.position.copy(p);
    group.add(m);
  }

  function build(s) {
    if (head) {
      head.traverse((o) => o.geometry && o.geometry.dispose());
      ring.remove(head);
    }
    head = new THREE.Group();
    ring.add(head);
    const shape = s.shape;
    const R = 0.32 * Math.cbrt(s.carat) * SHAPE_NORM[shape];
    const off = (SHAPE_OFF[shape] || 0) * R;
    const g = HEAD_Y + 0.89 * R + 0.035;
    const O = (a, f) => {
      const k = shapeRadius(shape, a) * R * f;
      return [Math.cos(a) * k, Math.sin(a) * k + off];
    };

    const gem = new THREE.Mesh(createCut(shape, R), gemMat);
    gem.position.y = g;
    if (shape === "round") gem.rotation.y = Math.PI / 16;
    head.add(gem);

    const galPts = [];
    for (let i = 0; i < 72; i++) {
      const [x, z] = O((i / 72) * Math.PI * 2, 0.6);
      galPts.push(new THREE.Vector3(x, g - 0.55 * R, z));
    }
    head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(galPts, true), 120, 0.011 + 0.02 * R, 8, true), bandMat));

    for (const sign of [-1, 1]) {
      const th = Math.PI / 2 + sign * 0.42;
      const [gx, gz] = O(sign > 0 ? Math.PI : 0, 0.6);
      seg(head, new THREE.Vector3(Math.cos(th), Math.sin(th), 0), new THREE.Vector3(gx, g - 0.55 * R, gz), 0.05, 0.03);
    }

    const PRONGS = {
      round: [0, 1, 2, 3, 4, 5].map((i) => Math.PI / 6 + (i * Math.PI) / 3),
      oval: [0, 1, 2, 3, 4, 5].map((i) => Math.PI / 6 + (i * Math.PI) / 3),
      princess: [1, 3, 5, 7].map((i) => (i * Math.PI) / 4),
      pear: [Math.PI / 2, Math.PI / 2 + 2.0, Math.PI / 2 - 2.0, -Math.PI / 2 + 0.6, -Math.PI / 2 - 0.6],
    }[shape];
    const pr = (s.setting === "halo" ? 0.006 : 0.008) + 0.022 * R;
    for (const a of PRONGS) {
      const [x0, z0] = O(a, 0.6), [x1, z1] = O(a, 1.03), [x2, z2] = O(a, 0.9);
      const p0 = new THREE.Vector3(x0, g - 0.55 * R, z0);
      const p1 = new THREE.Vector3(x1, g, z1);
      const p2 = new THREE.Vector3(x2, g + 0.2 * R, z2);
      seg(head, p0, p1, pr);
      bead(head, p1, pr);
      seg(head, p1, p2, pr, pr * 0.85);
      bead(head, p2, pr * 1.2);
    }

    const pq = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const m4 = new THREE.Matrix4();

    if (s.setting === "halo") {
      const m = 0.026 + 0.035 * R;
      const N = 240, raw = [];
      for (let i = 0; i < N; i++) raw.push(O((i / N) * Math.PI * 2, 1));
      const outl = raw.map((p, i) => {
        const a = raw[(i + N - 1) % N], b = raw[(i + 1) % N];
        let nx = b[1] - a[1], nz = -(b[0] - a[0]);
        const l = Math.hypot(nx, nz) || 1;
        nx /= l; nz /= l;
        if (nx * p[0] + nz * (p[1] - off) < 0) { nx = -nx; nz = -nz; }
        const d = m + 0.012;
        return [p[0] + nx * d, p[1] + nz * d];
      });
      const cum = [0];
      for (let i = 1; i <= N; i++) {
        const a = outl[i - 1], b = outl[i % N];
        cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      const L = cum[N];
      const n = Math.max(10, Math.floor(L / (2 * m * 1.1)));
      const yh = g - 0.06 * R;
      const meleeGeo = createCut("round", m);
      const im = new THREE.InstancedMesh(meleeGeo, meleeMat, n);
      im.frustumCulled = false;
      let j = 0;
      for (let i = 0; i < n; i++) {
        const t = (i / n) * L;
        while (j < N - 1 && cum[j + 1] < t) j++;
        const a = outl[j], b = outl[(j + 1) % N];
        const u = (t - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
        m4.compose(new THREE.Vector3(a[0] + (b[0] - a[0]) * u, yh, a[1] + (b[1] - a[1]) * u), pq, one);
        im.setMatrixAt(i, m4);
      }
      im.instanceMatrix.needsUpdate = true;
      head.add(im);
      const fr = outl.filter((_, i) => i % 3 === 0).map((p) => new THREE.Vector3(p[0], yh - m * 0.75, p[1]));
      head.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fr, true), 160, m * 0.62, 8, true), bandMat));
    }

    if (s.setting === "pave") {
      const m = 0.023;
      const step = (2 * m * 1.12) / 1.07;
      const angs = [];
      for (let d = 0.34; d <= 1.38; d += step) angs.push(Math.PI / 2 + d, Math.PI / 2 - d);
      const im = new THREE.InstancedMesh(createCut("round", m), meleeMat, angs.length);
      im.frustumCulled = false;
      angs.forEach((th, i) => {
        const d = Math.abs(th - Math.PI / 2);
        const nearTop = 1 - smoothstep(0.2, 0.7, d);
        const rOut = 1 + 0.012 * nearTop + 0.132 * 0.52 * (1 - 0.16 * nearTop);
        const dir = new THREE.Vector3(Math.cos(th), Math.sin(th), 0);
        const q = new THREE.Quaternion().setFromUnitVectors(Y, dir);
        m4.compose(dir.clone().multiplyScalar(rOut - 0.15 * m), q, one);
        im.setMatrixAt(i, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      head.add(im);
    }
  }

  function applyMetal(name) {
    const m = METALS[name];
    bandMat.color.set(m.color);
    bandMat.roughness = m.rough;
  }
  function applyStone(name) {
    const st = STONES[name];
    gemMat.color.set(st.color);
    gemMat.attenuationColor.set(name === "diamond" ? "#ffffff" : st.color);
    gemMat.attenuationDistance = name === "diamond" ? Infinity : 0.35;
    gemMat.ior = st.ior;
    gemMat.transmission = st.trans;
    gemMat.dispersion = st.disp;
    gemMat.iridescence = st.irid;
  }

  function update(s) {
    if (!head || s.shape !== cur.shape || s.setting !== cur.setting || s.carat !== cur.carat) build(s);
    applyMetal(s.metal);
    applyStone(s.stone);
    cur = { ...s };
  }

  let W = 1, H = 1;
  function resize() {
    const p = canvas.parentElement;
    W = Math.max(1, p.clientWidth);
    H = Math.max(1, p.clientHeight);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  resize();
  new ResizeObserver(resize).observe(canvas.parentElement);

  const render = () => renderer.render(scene, camera);
  update(initialState);
  let ready = false;
  (function loop() {
    controls.update();
    render();
    ready = true;
    requestAnimationFrame(loop);
  })();

  function resetView() {
    camera.position.copy(HOME.pos);
    controls.target.copy(HOME.target);
    controls.update();
  }

  function thumbnail(s, size = 360) {
    const keep = { pos: camera.position.clone(), target: controls.target.clone(), state: { ...cur } };
    renderer.setSize(size, size, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    camera.position.copy(THUMB.pos);
    camera.lookAt(THUMB.target);
    update(s);
    render();
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d");
    const gr = ctx.createRadialGradient(size / 2, size * 0.42, 10, size / 2, size / 2, size * 0.75);
    gr.addColorStop(0, "#ffffff");
    gr.addColorStop(1, "#f1ece4");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, 0, 0, size, size);
    const url = c.toDataURL("image/jpeg", 0.88);
    update(keep.state);
    camera.position.copy(keep.pos);
    controls.target.copy(keep.target);
    resize();
    controls.update();
    render();
    return url;
  }

  function stats() {
    render();
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    ctx.drawImage(canvas, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;
    let filled = 0, hash = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] > 10) filled++;
      hash = (hash * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + d[i + 3]) % 1000000007;
    }
    return { filled, total: 64 * 64, hash };
  }

  return {
    update,
    resetView,
    setAutoRotate(v) { controls.autoRotate = !!v; },
    isAutoRotate: () => controls.autoRotate,
    render,
    thumbnail,
    stats,
    hdrReady: Promise.race([hdrReady, new Promise((r) => setTimeout(() => r(false), 6000))]),
    get isReady() { return ready; },
    canvas,
    debug: { scene, camera, controls, renderer, ring, roomEnv, bandMat },
  };
}

import * as THREE from '../vendor/three.module.min.js';

// 固定單一離屏緩衝區尺寸（只分配一次，禁止在每幀呼叫 setSize 造成 GPU 重配卡頓）
const BUFFER_W = 640;
const BUFFER_H = 384;

let sharedRenderer = null;
let studioEnvMap = null;
const scenes = {};
const clock = new THREE.Clock();

function createStudioEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0d1016);

  const addPanel = (color, intensity, w, h, pos) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  addPanel(0xfffdf8, 3.2, 16, 10, [0, 11, 2]);
  addPanel(0xffffff, 4.0, 9, 14, [-12, 5, 8]);
  addPanel(0xe0ecff, 2.5, 10, 12, [13, 4, 6]);
  addPanel(0xffe1a8, 1.8, 12, 8, [6, -6, 10]);
  addPanel(0xff9eb5, 0.9, 10, 6, [-8, -5, -10]);
  addPanel(0x88f5c4, 0.85, 10, 6, [8, -4, -10]);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
}

function createBaseScene(camZ) {
  const scene = new THREE.Scene();
  scene.environment = studioEnvMap;

  const camera = new THREE.PerspectiveCamera(34, 1.35, 0.1, 50);
  camera.position.set(0, 0, camZ);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a2f3a, 1.15));

  const key = new THREE.DirectionalLight(0xfffdf7, 2.8);
  key.position.set(-4, 6, 7);
  scene.add(key);

  const rim = new THREE.DirectionalLight(0xe0efff, 2.0);
  rim.position.set(6, 3, -4);
  scene.add(rim);

  const warmFill = new THREE.PointLight(0xffd78a, 1.8, 18);
  warmFill.position.set(3, -3, 5);
  scene.add(warmFill);

  const root = new THREE.Group();
  scene.add(root);

  return { scene, camera, root, hover: 0, targetHover: 0, px: 0, py: 0, dragX: 0, dragY: 0, animate: () => {} };
}

function makePolaroidTexture(c1, c2, c3, accentDot) {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 192;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 192, 192);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.55, c2);
  grad.addColorStop(1, c3);
  g.fillStyle = grad;
  g.fillRect(0, 0, 192, 192);

  const bokeh = g.createRadialGradient(134, 56, 4, 134, 56, 64);
  bokeh.addColorStop(0, accentDot);
  bokeh.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = bokeh;
  g.fillRect(0, 0, 192, 192);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 單一通道光學玻璃材質（避免高耗能雙通道 transmission render pass，仍保留清漆高光與環境反射）
function opticalGlassMat(color, opacity = 0.44, iridescence = 0.25) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.14,
    roughness: 0.06,
    transparent: true,
    opacity,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    iridescence,
    envMapIntensity: 1.9,
    depthWrite: false
  });
}

function buildHero(entry) {
  const g = new THREE.Group();
  const rubyGlass = new THREE.MeshPhysicalMaterial({
    color: 0xc80e28, metalness: 0.14, roughness: 0.05,
    clearcoat: 1.0, clearcoatRoughness: 0.02, iridescence: 0.28, envMapIntensity: 1.55
  });
  const goldMetal = new THREE.MeshPhysicalMaterial({
    color: 0xe8c474, metalness: 0.96, roughness: 0.16, clearcoat: 0.5, envMapIntensity: 1.5
  });
  const crystalMat = opticalGlassMat(0xffffff, 0.58, 0.45);

  const ball = new THREE.Mesh(new THREE.SphereGeometry(1.06, 44, 44), rubyGlass);
  g.add(ball);

  const capPts = [
    new THREE.Vector2(0.01, 0.34), new THREE.Vector2(0.28, 0.34),
    new THREE.Vector2(0.32, 0.24), new THREE.Vector2(0.36, 0.08), new THREE.Vector2(0.34, 0.0)
  ];
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capPts, 32), goldMetal);
  cap.position.y = 0.96;
  g.add(cap);

  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.028, 14, 32), goldMetal);
  loop.position.y = 1.38;
  g.add(loop);

  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.022, 16, 72), goldMetal);
  ring1.rotation.set(1.15, 0.35, 0);
  g.add(ring1);

  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.016, 14, 72), crystalMat);
  ring2.rotation.set(-0.85, 0.6, 0.4);
  g.add(ring2);

  const stars = new THREE.Group();
  const starGeo = new THREE.OctahedronGeometry(0.085, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const m = new THREE.Mesh(starGeo, i % 2 === 0 ? goldMetal : crystalMat);
    m.position.set(Math.cos(a) * 1.68, Math.sin(a * 2) * 0.55, Math.sin(a) * 1.68);
    m.scale.set(0.7, 1.3, 0.7);
    stars.add(m);
  }
  g.add(stars);

  entry.root.add(g);
  entry.animate = (t) => {
    g.position.y = Math.sin(t * 1.2) * 0.07;
    ball.rotation.y = t * 0.22;
    ring1.rotation.z = t * 0.4;
    ring2.rotation.z = -t * 0.28;
    stars.rotation.y = t * 0.34;
  };
}

function buildGame01(entry) {
  const wrap = new THREE.Group();
  wrap.position.set(0.75, -0.05, 0);

  const brass = new THREE.MeshPhysicalMaterial({ color: 0xe6c173, metalness: 0.96, roughness: 0.16, clearcoat: 0.45, envMapIntensity: 1.5 });
  const lensGlass = opticalGlassMat(0xdcfce7, 0.36, 0.35);
  const darkAnodized = new THREE.MeshPhysicalMaterial({ color: 0x2a1f16, metalness: 0.65, roughness: 0.28, clearcoat: 0.7 });

  const mag = new THREE.Group();
  mag.add(new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.105, 22, 64), brass));
  mag.add(new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.032, 14, 48), brass));
  const lensGeo = new THREE.SphereGeometry(0.87, 36, 20);
  lensGeo.scale(1, 1, 0.18);
  mag.add(new THREE.Mesh(lensGeo, lensGlass));

  const hPts = [
    new THREE.Vector2(0.01, 0.0), new THREE.Vector2(0.11, 0.04), new THREE.Vector2(0.14, 0.25),
    new THREE.Vector2(0.12, 1.15), new THREE.Vector2(0.09, 1.38), new THREE.Vector2(0.01, 1.44)
  ];
  const handleGroup = new THREE.Group();
  handleGroup.add(new THREE.Mesh(new THREE.LatheGeometry(hPts, 28), darkAnodized));
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.145, 0.16, 24), brass);
  collar.position.y = 1.24;
  handleGroup.add(collar);
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.11, 20, 20), brass);
  pommel.position.y = 0.05;
  handleGroup.add(pommel);
  handleGroup.position.set(0.68, -0.68, 0);
  handleGroup.rotation.z = -Math.PI * 0.75;
  mag.add(handleGroup);
  mag.position.set(-0.35, 0.18, 0.28);
  mag.rotation.set(0.18, -0.35, 0.15);
  wrap.add(mag);

  const charm = new THREE.Group();
  const goldWarm = new THREE.MeshPhysicalMaterial({ color: 0xd99b43, metalness: 0.88, roughness: 0.22, clearcoat: 0.65, envMapIntensity: 1.4 });
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0xfffaf0, metalness: 0.1, roughness: 0.12, clearcoat: 1.0 });

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 26, 26), goldWarm);
  head.scale.set(1.05, 1.0, 0.55);
  head.position.y = 0.54;
  charm.add(head);

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.42, 12, 24), goldWarm);
  body.scale.set(1.05, 1.0, 0.58);
  charm.add(body);

  const armGeo = new THREE.CapsuleGeometry(0.11, 0.34, 10, 16);
  [[-0.36, 0.14, 1.15], [0.36, 0.14, -1.15]].forEach(([x, y, rz]) => {
    const a = new THREE.Mesh(armGeo, goldWarm);
    a.position.set(x, y, 0);
    a.rotation.z = rz;
    a.scale.z = 0.65;
    charm.add(a);
  });

  const legGeo = new THREE.CapsuleGeometry(0.12, 0.34, 10, 16);
  [[-0.19, -0.44, -0.25], [0.19, -0.44, 0.25]].forEach(([x, y, rz]) => {
    const l = new THREE.Mesh(legGeo, goldWarm);
    l.position.set(x, y, 0);
    l.rotation.z = rz;
    l.scale.z = 0.65;
    charm.add(l);
  });

  [[-0.1, 0.58, 0.16], [0.1, 0.58, 0.16], [0, 0.12, 0.15], [0, -0.06, 0.15]].forEach(p => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 12), pearl);
    d.position.set(p[0], p[1], p[2]);
    charm.add(d);
  });

  charm.position.set(0.55, -0.1, -0.48);
  charm.rotation.set(0.1, -0.28, -0.14);
  wrap.add(charm);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.014, 12, 64), brass);
  ring.rotation.x = Math.PI * 0.45;
  ring.position.y = -0.82;
  wrap.add(ring);

  entry.root.add(wrap);
  entry.animate = (t) => {
    mag.position.y = 0.18 + Math.sin(t * 1.3) * 0.07;
    mag.rotation.y = -0.35 + Math.sin(t * 0.75) * 0.16;
    charm.position.y = -0.1 + Math.cos(t * 1.3) * 0.06;
    charm.rotation.y = -0.28 + Math.sin(t * 0.65) * 0.22;
    ring.rotation.z = t * 0.2;
  };
}

function buildGame02(entry) {
  const wrap = new THREE.Group();
  wrap.position.set(0.45, -0.08, 0);

  const rubyMat = new THREE.MeshPhysicalMaterial({ color: 0xd90b24, metalness: 0.14, roughness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.015, iridescence: 0.22, envMapIntensity: 1.65 });
  const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xebd087, metalness: 0.96, roughness: 0.15, clearcoat: 0.5, envMapIntensity: 1.5 });

  wrap.add(new THREE.Mesh(new THREE.SphereGeometry(1.12, 48, 48), rubyMat));

  const capPts = [
    new THREE.Vector2(0.01, 0.36), new THREE.Vector2(0.28, 0.36),
    new THREE.Vector2(0.32, 0.22), new THREE.Vector2(0.37, 0.06), new THREE.Vector2(0.34, 0.0)
  ];
  const cap = new THREE.Mesh(new THREE.LatheGeometry(capPts, 32), goldMat);
  cap.position.y = 1.02;
  wrap.add(cap);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 14, 32), goldMat);
  ring.position.y = 1.46;
  wrap.add(ring);

  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 8), goldMat);
  wire.position.y = 2.22;
  wrap.add(wire);

  const orbit = new THREE.Group();
  const halo = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.014, 12, 72), goldMat);
  halo.rotation.set(1.25, 0.25, 0);
  orbit.add(halo);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), goldMat);
    p.position.set(Math.cos(a) * 1.52, Math.sin(a) * 0.35, Math.sin(a) * 1.46);
    orbit.add(p);
  }
  wrap.add(orbit);

  entry.root.add(wrap);
  entry.animate = (t) => {
    wrap.position.y = -0.08 + Math.sin(t * 1.15) * 0.06;
    wrap.rotation.z = Math.sin(t * 0.85) * 0.045;
    orbit.rotation.y = t * 0.34;
  };
}

function createPuzzleShape() {
  const s = new THREE.Shape();
  const r = 0.16, w = 1.35, h = 1.35, x0 = -w / 2, y0 = -h / 2;
  s.moveTo(x0 + r, y0);
  s.lineTo(-0.22, y0);
  s.bezierCurveTo(-0.15, y0 + 0.08, -0.32, y0 + 0.36, 0, y0 + 0.36);
  s.bezierCurveTo(0.32, y0 + 0.36, 0.15, y0 + 0.08, 0.22, y0);
  s.lineTo(x0 + w - r, y0);
  s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  s.lineTo(x0 + w, -0.22);
  s.bezierCurveTo(x0 + w + 0.08, -0.15, x0 + w + 0.38, -0.34, x0 + w + 0.38, 0);
  s.bezierCurveTo(x0 + w + 0.38, 0.34, x0 + w + 0.08, 0.15, x0 + w, 0.22);
  s.lineTo(x0 + w, y0 + h - r);
  s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  s.lineTo(0.22, y0 + h);
  s.bezierCurveTo(0.15, y0 + h + 0.08, 0.34, y0 + h + 0.38, 0, y0 + h + 0.38);
  s.bezierCurveTo(-0.34, y0 + h + 0.38, -0.15, y0 + h + 0.08, -0.22, y0 + h);
  s.lineTo(x0 + r, y0 + h);
  s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  s.lineTo(x0, y0 + r);
  s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}

function buildGame03(entry) {
  const wrap = new THREE.Group();
  wrap.position.set(0.45, -0.04, 0);

  const extrudeGeo = new THREE.ExtrudeGeometry(createPuzzleShape(), {
    depth: 0.24, bevelEnabled: true, bevelSegments: 5, steps: 1,
    bevelSize: 0.085, bevelThickness: 0.085, curveSegments: 20
  });
  extrudeGeo.center();

  const emeraldGlass = new THREE.MeshPhysicalMaterial({ color: 0x10966b, metalness: 0.18, roughness: 0.14, clearcoat: 1.0, clearcoatRoughness: 0.05, iridescence: 0.2, envMapIntensity: 1.55 });
  const silverGlass = new THREE.MeshPhysicalMaterial({ color: 0xdce6e2, metalness: 0.78, roughness: 0.16, clearcoat: 1.0, envMapIntensity: 1.45 });

  const p1 = new THREE.Mesh(extrudeGeo, emeraldGlass);
  p1.rotation.set(0.25, -0.45, 0.14);
  p1.scale.setScalar(0.86);
  wrap.add(p1);

  const p2 = new THREE.Mesh(extrudeGeo, silverGlass);
  p2.scale.setScalar(0.56);
  p2.position.set(-0.78, 0.56, -0.58);
  p2.rotation.set(-0.22, 0.65, -0.35);
  wrap.add(p2);

  entry.root.add(wrap);
  entry.animate = (t) => {
    p1.position.y = Math.sin(t * 1.2) * 0.07;
    p1.rotation.y = -0.45 + Math.sin(t * 0.7) * 0.22;
    p2.position.x = -0.78 + Math.sin(t * 1.0) * 0.10;
    p2.position.y = 0.56 + Math.cos(t * 1.0) * 0.07;
    p2.rotation.y = 0.65 - Math.sin(t * 0.75) * 0.20;
  };
}

function buildGame04(entry) {
  const wrap = new THREE.Group();
  wrap.position.set(0.42, 0.02, 0);

  const roundedRect = (w, h, r) => {
    const sh = new THREE.Shape();
    const x = -w / 2, y = -h / 2;
    sh.moveTo(x + r, y);
    sh.lineTo(x + w - r, y);
    sh.quadraticCurveTo(x + w, y, x + w, y + r);
    sh.lineTo(x + w, y + h - r);
    sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h);
    sh.quadraticCurveTo(x, y + h, x, y + h - r);
    sh.lineTo(x, y + r);
    sh.quadraticCurveTo(x, y, x + r, y);
    return sh;
  };

  const frameGeo = new THREE.ExtrudeGeometry(roundedRect(1.18, 1.44, 0.09), {
    depth: 0.045, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.02, bevelThickness: 0.02
  });
  frameGeo.center();

  const porcelain = new THREE.MeshPhysicalMaterial({ color: 0xfdfcf9, metalness: 0.04, roughness: 0.2, clearcoat: 0.85, clearcoatRoughness: 0.12 });

  const makeCard = (tex) => {
    const grp = new THREE.Group();
    grp.add(new THREE.Mesh(frameGeo, porcelain));
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.12, clearcoat: 1.0 }));
    photo.position.set(0, 0.11, 0.046);
    grp.add(photo);
    return grp;
  };

  const cardA = makeCard(makePolaroidTexture('#FDE68A', '#D97706', '#78350F', 'rgba(255,250,220,0.85)'));
  cardA.position.set(-0.56, -0.05, -0.28);
  cardA.rotation.set(0.08, -0.22, 0.18);
  wrap.add(cardA);

  const cardB = makeCard(makePolaroidTexture('#34D399', '#166534', '#052E16', 'rgba(255,235,160,0.75)'));
  cardB.position.set(0.26, 0.06, 0.24);
  cardB.rotation.set(-0.06, -0.34, -0.10);
  wrap.add(cardB);

  const rubyPin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 20), new THREE.MeshPhysicalMaterial({ color: 0xd70015, roughness: 0.06, clearcoat: 1.0, metalness: 0.1 }));
  rubyPin.scale.set(1, 1, 0.65);
  rubyPin.position.set(0, 0.66, 0.08);
  cardB.add(rubyPin);

  const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 1.75, 8, 16), new THREE.MeshPhysicalMaterial({ color: 0xd9b161, metalness: 0.95, roughness: 0.18 }));
  bar.rotation.z = Math.PI / 2;
  bar.position.set(-0.1, -0.96, 0.1);
  wrap.add(bar);

  entry.root.add(wrap);
  entry.animate = (t) => {
    cardA.position.y = -0.05 + Math.sin(t * 1.1) * 0.06;
    cardB.position.y = 0.06 + Math.cos(t * 1.1) * 0.06;
    wrap.rotation.y = Math.sin(t * 0.6) * 0.16;
  };
}

function buildGame05(entry) {
  const wrap = new THREE.Group();
  wrap.position.set(0.38, 0, 0);

  const sh = new THREE.Shape();
  sh.moveTo(0.28, 1.12);
  sh.lineTo(-0.56, -0.08);
  sh.lineTo(-0.02, -0.08);
  sh.lineTo(-0.26, -1.12);
  sh.lineTo(0.58, 0.12);
  sh.lineTo(0.05, 0.12);
  sh.closePath();

  const boltGeo = new THREE.ExtrudeGeometry(sh, {
    depth: 0.22, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.085, bevelThickness: 0.11
  });
  boltGeo.center();

  const goldMat = new THREE.MeshPhysicalMaterial({ color: 0xf7c954, metalness: 0.97, roughness: 0.13, clearcoat: 0.7, emissive: 0x3b2200, emissiveIntensity: 0.35, envMapIntensity: 1.7 });
  const bolt = new THREE.Mesh(boltGeo, goldMat);
  bolt.rotation.set(0.12, -0.35, -0.08);
  wrap.add(bolt);

  const ringMat = opticalGlassMat(0xc084fc, 0.62, 0.85);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.055, 18, 64), ringMat);
  ring.rotation.set(1.18, 0.45, 0);
  wrap.add(ring);

  entry.root.add(wrap);
  entry.animate = (t) => {
    bolt.position.y = Math.sin(t * 1.45) * 0.07;
    bolt.rotation.y = -0.35 + Math.sin(t * 0.85) * 0.28;
    ring.rotation.z = t * 0.45;
    ring.rotation.x = 1.18 + Math.sin(t * 0.65) * 0.12;
  };
}

function buildGame06(entry) {
  const wrap = new THREE.Group();
  wrap.position.set(1.25, 0, 0);

  const chromeMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf1f8, metalness: 0.96, roughness: 0.07, clearcoat: 1.0, clearcoatRoughness: 0.03, iridescence: 0.25, envMapIntensity: 1.65 });
  const glassRingMat = opticalGlassMat(0x93c5fd, 0.56, 0.45);

  const pts = [
    new THREE.Vector3(-0.46, 0.46, 0), new THREE.Vector3(-0.36, 0.88, 0.05),
    new THREE.Vector3(0.08, 1.02, 0.08), new THREE.Vector3(0.48, 0.78, 0.02),
    new THREE.Vector3(0.46, 0.36, -0.02), new THREE.Vector3(0.14, 0.08, 0),
    new THREE.Vector3(0.0, -0.18, 0), new THREE.Vector3(0.0, -0.44, 0)
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const qGroup = new THREE.Group();
  qGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 56, 0.175, 20, false), chromeMat));

  const capGeo = new THREE.SphereGeometry(0.175, 20, 20);
  [pts[0], pts[pts.length - 1]].forEach(p => {
    const cap = new THREE.Mesh(capGeo, chromeMat);
    cap.position.copy(p);
    qGroup.add(cap);
  });

  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.21, 28, 28), chromeMat);
  dot.position.set(0, -0.92, 0.04);
  qGroup.add(dot);

  qGroup.rotation.y = -0.32;
  wrap.add(qGroup);

  const r1 = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.024, 16, 72), glassRingMat);
  r1.rotation.set(1.12, 0.38, 0);
  wrap.add(r1);

  const r2 = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.016, 14, 64), chromeMat);
  r2.rotation.set(-0.92, -0.45, 0.3);
  wrap.add(r2);

  entry.root.add(wrap);
  entry.animate = (t) => {
    qGroup.position.y = Math.sin(t * 1.15) * 0.06;
    qGroup.rotation.y = -0.32 + Math.sin(t * 0.68) * 0.28;
    dot.position.y = -0.92 + Math.cos(t * 1.45) * 0.045;
    r1.rotation.z = t * 0.28;
    r2.rotation.z = -t * 0.38;
  };
}

export function initThreeStage() {
  sharedRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  sharedRenderer.setPixelRatio(1);
  sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  sharedRenderer.toneMappingExposure = 1.28;
  sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
  sharedRenderer.setSize(BUFFER_W, BUFFER_H, false);
  sharedRenderer.setScissorTest(true);

  studioEnvMap = createStudioEnvironment(sharedRenderer);

  scenes.hero = createBaseScene(5.5); buildHero(scenes.hero);
  scenes['01'] = createBaseScene(6.35); buildGame01(scenes['01']);
  scenes['02'] = createBaseScene(6.35); buildGame02(scenes['02']);
  scenes['03'] = createBaseScene(6.35); buildGame03(scenes['03']);
  scenes['04'] = createBaseScene(6.35); buildGame04(scenes['04']);
  scenes['05'] = createBaseScene(6.35); buildGame05(scenes['05']);
  scenes['06'] = createBaseScene(6.35); buildGame06(scenes['06']);
}

export function getThreeScene(id) {
  return scenes[id] || null;
}

export function renderSceneToCanvas(id, targetCanvas, isModal = false, staticTime = null) {
  const entry = scenes[id];
  if (!sharedRenderer || !entry || !targetCanvas) return;

  const cw = targetCanvas.clientWidth;
  const ch = targetCanvas.clientHeight;
  if (cw < 10 || ch < 10) return;

  // 限制 DPR 上限為 1.5（視覺同樣銳利，GPU 像素填充量直接省 44%）
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const pw = Math.round(cw * dpr);
  const ph = Math.round(ch * dpr);

  if (targetCanvas.width !== pw || targetCanvas.height !== ph) {
    targetCanvas.width = pw;
    targetCanvas.height = ph;
  }

  // 在固定 BUFFER_W × BUFFER_H 內使用 viewport/scissor 裁切渲染，0 次 framebuffer 重配！
  const aspect = cw / ch;
  let rw = Math.min(pw, BUFFER_W);
  let rh = Math.round(rw / aspect);
  if (rh > BUFFER_H) {
    rh = BUFFER_H;
    rw = Math.max(1, Math.round(rh * aspect));
  }

  sharedRenderer.setViewport(0, 0, rw, rh);
  sharedRenderer.setScissor(0, 0, rw, rh);
  entry.camera.aspect = aspect;

  const isNarrow = cw < 460;
  const objX = entry.root.children[0]?.position.x || 0;
  if (isModal) {
    entry.camera.position.set(objX, -0.06, isNarrow ? 5.65 : 5.15);
    entry.camera.lookAt(objX, -0.06, 0);
  } else if (id === 'hero') {
    entry.camera.position.set(0, 0, 5.5);
    entry.camera.lookAt(0, 0, 0);
  } else if (isNarrow) {
    const targetX = objX * 0.72;
    entry.camera.position.set(targetX, -0.20, 7.15);
    entry.camera.lookAt(targetX, -0.16, 0);
  } else {
    entry.camera.position.set(0, -0.14, 6.35);
    entry.camera.lookAt(0, -0.06, 0);
  }
  entry.camera.updateProjectionMatrix();

  entry.hover += (entry.targetHover - entry.hover) * 0.12;
  const baseScale = isModal ? 0.96 : (id === 'hero' ? 0.92 : 0.84);
  entry.root.scale.setScalar(baseScale * (1 + entry.hover * 0.06));

  if (isModal) {
    entry.root.rotation.y += (entry.dragX - entry.root.rotation.y) * 0.14;
    entry.root.rotation.x += (entry.dragY - entry.root.rotation.x) * 0.14;
  } else {
    entry.root.rotation.y += (entry.px * 0.30 - entry.root.rotation.y) * 0.1;
    entry.root.rotation.x += (entry.py * 0.20 - entry.root.rotation.x) * 0.1;
  }

  const t = staticTime !== null ? staticTime : clock.getElapsedTime();
  entry.animate(t);

  sharedRenderer.clear();
  sharedRenderer.render(entry.scene, entry.camera);

  // WebGL 座標原點在左下角，轉貼到 2D Canvas 需取 domElement 底部 (BUFFER_H - rh)
  const ctx = targetCanvas.getContext('2d');
  ctx.clearRect(0, 0, pw, ph);
  ctx.drawImage(sharedRenderer.domElement, 0, BUFFER_H - rh, rw, rh, 0, 0, pw, ph);
}

// Reuse the lobby renderer for the three sealed portraits.
export async function flipPortrait(file) {
  if (!file || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const image=file.querySelector('img');
  if (!sharedRenderer || document.body.classList.contains('mode-eco')) {
    file.animate([{transform:'perspective(800px) rotateY(-95deg)'},{transform:'rotate(-2deg)'}],{duration:420,easing:'ease-out'});
    return;
  }
  file.style.visibility='hidden';
  const overlay=document.createElement('canvas');
  const textures=[], materials=[];
  const shape=new THREE.PlaneGeometry(2,2);
  try {
    await image.decode();
    if (!file.isConnected) return;
    const h=overlay.height=BUFFER_H;
    const w=overlay.width=Math.min(BUFFER_W,Math.round(h*file.offsetWidth/file.offsetHeight));
    overlay.style.cssText='position:absolute;inset:0;width:100%;height:100%;visibility:visible;pointer-events:none';
    file.append(overlay);
    const ctx=overlay.getContext('2d');
    const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,10);
    camera.position.z=3;
    for(const front of [true,false]) {
      const art=document.createElement('canvas');
      art.width=w; art.height=h;
      const g=art.getContext('2d');
      g.fillStyle='#ffe0a5'; g.fillRect(0,0,w,h);
      g.fillStyle=front?'white':'#651d30'; g.fillRect(6,6,w-12,h-12);
      if(front) {
        const scale=Math.min((w-12)/image.naturalWidth,(h-12)/image.naturalHeight);
        const x=image.naturalWidth*scale,y=image.naturalHeight*scale;
        g.drawImage(image,(w-x)/2,(h-y)/2,x,y);
      } else {
        g.strokeStyle=g.fillStyle='#ffe0a5'; g.strokeRect(14,14,w-28,h-28);
        g.font='bold 145px Georgia'; g.textAlign='center'; g.fillText('?',w/2,h/2+46);
      }
      const map=new THREE.CanvasTexture(art);
      map.colorSpace=THREE.SRGBColorSpace;
      textures.push(map);
      const mat=new THREE.MeshBasicMaterial({map});
      materials.push(mat);
      const face=new THREE.Mesh(shape,mat);
      if(!front) face.rotation.y=Math.PI;
      scene.add(face);
    }
    const start=performance.now();
    while(file.isConnected) {
      const t=Math.min(1,(performance.now()-start)/660);
      scene.rotation.y=Math.PI*(1-t)**2;
      sharedRenderer.setViewport(0,0,w,h);
      sharedRenderer.setScissor(0,0,w,h);
      sharedRenderer.clear();
      sharedRenderer.render(scene,camera);
      ctx.clearRect(0,0,w,h);
      ctx.drawImage(sharedRenderer.domElement,0,BUFFER_H-h,w,h,0,0,w,h);
      if(t>=1) break;
      await new Promise(requestAnimationFrame);
    }
  } catch(error) {
    console.warn('Portrait animation unavailable',error);
  } finally {
    overlay.remove();
    file.style.visibility='';
    [shape,...textures,...materials].forEach(resource=>resource.dispose());
  }
}

// Bake one front-facing figure for the quiz grid and the identical printed cards.
let snowSprite;
export function snowFigure(){
  if(snowSprite)return snowSprite;
  const scene=new THREE.Scene(),cam=new THREE.OrthographicCamera(-2,2,2,-2,.1,20);
  cam.position.z=8;
  scene.environment=studioEnvMap;
  const light=new THREE.DirectionalLight(0xe9faff,3);
  light.position.set(-3,6,5);
  scene.add(light,new THREE.HemisphereLight(0xdaf8ff,0x6652dc,1.4));
  const snow=0xf7ffff,ink=0x172449,blue=0x4055bd,gold=0xffa62b;
  function part(color,x,y,z,w,h,d,angle=0){
    const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,48,32),new THREE.MeshStandardMaterial({color,roughness:.52}));
    mesh.scale.set(w,h,d);mesh.position.set(x,y,z);mesh.rotation.z=angle;scene.add(mesh);
  }
  for(const side of [-1,1]){
    part(ink,side*1.14,-.86,0,.055,.67,.055,-side*.91);
    part(blue,side*1.63,-.46,.01,.21,.28,.18,-side*.57);
    part(blue,side*1.43,-.42,.02,.105,.155,.1);
  }
  part(snow,0,-1.1,0,1.09,.89,.96);
  part(blue,.7,-1,.85,.22,.57,.105,.29);
  part(blue,0,-.55,.4,1.02,.265,.8);
  part(ink,0,-.48,.55,1,.205,.7);
  part(snow,0,.35,.06,1.28,1,1);
  part(blue,-.08,1.12,0,1.12,.65,.9,-.08);
  part(snow,-.6,1.76,.1,.23,.23,.23);
  part(ink,0,1.03,.46,1.24,.235,.73,-.06);
  part(gold,.68,.99,1.15,.095,.095,.08);
  part(gold,0,-.08,1.06,.17,.105,.13);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=384;
  sharedRenderer.setViewport(0,0,384,384);
  sharedRenderer.setScissor(0,0,384,384);
  sharedRenderer.clear();sharedRenderer.render(scene,cam);
  canvas.getContext('2d').drawImage(sharedRenderer.domElement,0,0,384,384,0,0,384,384);
  snowSprite=canvas.toDataURL();
  scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose()});
  return snowSprite;
}

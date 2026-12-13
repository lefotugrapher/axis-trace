import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// z is up, so the maths below reads like the textbook diagram.
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

export const L = 2; // axis length
export const PAPER = 0xeef1f4;
export const COLORS = { x: 0xd62f3d, y: 0x1f5fd6, z: 0x12894b };

function makeAxis(name, dir, doubleEnded = false) {
  const color = COLORS[name];
  const group = new THREE.Group();
  const solid = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
  const faint = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3 });
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

  const rod = (radius, length, centre, material) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 20), material);
    mesh.quaternion.copy(turn);
    mesh.position.copy(dir).multiplyScalar(centre);
    group.add(mesh);
  };
  rod(0.03, L - 0.24, (L - 0.24) / 2, solid);
  if (doubleEnded) rod(0.03, L - 0.24, -(L - 0.24) / 2, solid);
  else rod(0.012, L, -L / 2, faint); // negative half

  for (const end of doubleEnded ? [1, -1] : [1]) {
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 24), solid);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().multiplyScalar(end));
    head.position.copy(dir).multiplyScalar(end * (L - 0.13));
    group.add(head);
  }

  const el = document.createElement('div');
  el.className = 'axis-label';
  el.textContent = name;
  el.style.color = '#' + color.toString(16).padStart(6, '0');
  const label = new CSS2DObject(el);
  label.position.copy(dir).multiplyScalar(L + 0.24);
  group.add(label);
  return group;
}

function ring(radius, z, color, opacity) {
  const pts = [];
  for (let i = 0; i < 128; i++) {
    const a = (i / 128) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, z));
  }
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
  );
}

function disc(color, opacity) {
  const group = new THREE.Group();
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(L, 96),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  group.add(face, ring(L, 0, color, 0.55));
  return group;
}

// A curved arrow along part of a circle, drawn like a pen stroke.
function arcArrow(point, from, to) {
  const material = new THREE.MeshBasicMaterial({ color: 0x1b2533 });
  const curve = new THREE.CatmullRomCurve3(
    Array.from({ length: 40 }, (_, i) => point(THREE.MathUtils.degToRad(from + ((to - from) * i) / 39))),
  );
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.018, 8), material));
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 16), material);
  head.position.copy(curve.getPoint(1));
  head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangent(1));
  group.add(head);
  return group;
}

const HALF_HEIGHT = 2.9; // how much of the scene fits above and below the centre
const DISTANCE = 60; // far away, so Front and Above show true shapes
const VIEWS = {
  front: [0, -1, 0],
  top: [0, -0.0001, 1],
  angle: [0.62, -0.74, 0.34],
};

export function createScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAPER);

  const camera = new THREE.PerspectiveCamera(6, 1, 1, 300);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const labels = new CSS2DRenderer();
  labels.domElement.style.cssText = 'position:absolute;inset:0;pointer-events:none';
  container.appendChild(labels.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = DISTANCE / 2;
  controls.maxDistance = DISTANCE * 2;

  const setView = (name) => {
    camera.position.set(...VIEWS[name]).setLength(DISTANCE);
    controls.update();
  };
  setView('front');

  scene.add(new THREE.HemisphereLight(0xffffff, 0x8892a6, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(3, -4, 6);
  scene.add(sun);

  // Fixed references: a floor grid and a faint sphere that the z tip travels on.
  const guides = new THREE.Group();
  scene.add(guides);
  const grid = new THREE.GridHelper(6, 12, 0xaab4c2, 0xcdd4de);
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -L - 0.15;
  guides.add(grid);
  for (const lat of [-60, -30, 0, 30, 60]) {
    const a = THREE.MathUtils.degToRad(lat);
    guides.add(ring(L * Math.cos(a), L * Math.sin(a), 0x7d8898, lat === 0 ? 0.45 : 0.18));
  }

  // The moving frame: x, y, z stay at right angles to each other.
  const frame = new THREE.Group();
  const axes = {
    x: makeAxis('x', new THREE.Vector3(1, 0, 0)),
    y: makeAxis('y', new THREE.Vector3(0, 1, 0)),
    z: makeAxis('z', new THREE.Vector3(0, 0, 1), true),
  };
  frame.add(axes.x, axes.y, axes.z);
  const xyPlane = disc(0x7a4fc4, 0.1); // the plane x and y turn in
  frame.add(xyPlane);
  scene.add(frame);

  // The upright plane that z sits in.
  const zPlane = new THREE.Group();
  const zDisc = disc(COLORS.z, 0.08);
  zDisc.rotation.x = Math.PI / 2;
  zPlane.add(zDisc);
  scene.add(zPlane);

  // Force 2: the z axis tips over inside the upright plane (top and bottom arrows).
  const R = L + 0.42;
  const inPlane = (end) => (a) => new THREE.Vector3(-end * R * Math.sin(a), 0, end * R * Math.cos(a));
  const tipArrows = new THREE.Group();
  tipArrows.add(arcArrow(inPlane(1), 9, 38), arcArrow(inPlane(-1), 9, 38));
  // Force 1: spin around the vertical.
  const spinArrow = arcArrow((b) => new THREE.Vector3(0.68 * Math.cos(b), 0.68 * Math.sin(b), 0), 115, 420);
  const arrows = new THREE.Group();
  arrows.add(tipArrows, spinArrow);
  scene.add(arrows);

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = container;
    camera.aspect = w / h;
    // Keep the whole figure in view on tall, narrow screens.
    const half = HALF_HEIGHT / DISTANCE;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half / Math.min(1, camera.aspect)));
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    labels.setSize(w, h);
  };
  new ResizeObserver(resize).observe(container);
  resize();

  const right = new THREE.Vector3();
  const render = () => {
    controls.update();
    // Seen level, a flat ring looks like a line, so lean the spin arrow towards the viewer.
    const elevation = Math.asin(camera.position.z / camera.position.length());
    const lean = Math.max(0, THREE.MathUtils.degToRad(22) - Math.abs(elevation));
    spinArrow.quaternion.setFromAxisAngle(right.setFromMatrixColumn(camera.matrixWorld, 0), lean);
    renderer.render(scene, camera);
    labels.render(scene, camera);
  };

  return { scene, frame, axes, xyPlane, zPlane, guides, arrows, tipArrows, controls, setView, renderer, render };
}

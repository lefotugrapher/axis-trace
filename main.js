import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { createScene, L, PAPER, COLORS } from './scene.js';

const view = createScene(document.getElementById('stage'));
const $ = (id) => document.getElementById(id);

/* ---------- path left behind by an axis tip ---------- */

const MAX = 7200; // about two minutes of path

class Trail {
  constructor(color, width) {
    this.color = new THREE.Color(color);
    this.old = new THREE.Color(PAPER);
    const geometry = new LineGeometry();
    geometry.setPositions(new Float32Array((MAX + 1) * 3));
    geometry.setColors(new Float32Array((MAX + 1) * 3));
    this.line = new Line2(geometry, new LineMaterial({ vertexColors: true, linewidth: width }));
    this.line.frustumCulled = false;
    view.scene.add(this.line);
    this.clear();
  }

  clear() {
    this.head = 0;
    this.count = 0;
    this.last = null;
    this.line.geometry.instanceCount = 0;
  }

  // Segments live in a ring buffer: the newest overwrites the oldest.
  push(p) {
    if (this.last) {
      const data = this.line.geometry.attributes.instanceStart.data;
      data.array.set([this.last.x, this.last.y, this.last.z, p.x, p.y, p.z], this.head * 6);
      data.needsUpdate = true;
      this.head = (this.head + 1) % MAX;
      this.count = Math.min(this.count + 1, MAX);
    }
    this.last = p.clone();
    this.line.geometry.instanceCount = this.count;
  }

  // Older parts of the path fade towards the background.
  fade() {
    const data = this.line.geometry.attributes.instanceColorStart.data;
    const c = new THREE.Color();
    for (let i = 0; i < this.count; i++) {
      const age = (this.head - 1 - i + MAX) % MAX;
      c.copy(this.old).lerp(this.color, Math.max(0.4, 1 - age / MAX));
      data.array.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
    }
    data.needsUpdate = true;
  }
}

const trails = {
  top: new Trail(COLORS.z, 4.5),
  bottom: new Trail(COLORS.z, 4.5),
  x: new Trail(COLORS.x, 2),
  y: new Trail(COLORS.y, 2),
};

/* ---------- motion: two rotations at once ---------- */

const DT = 1 / 60;
const HOLD = 2.5; // seconds the finished S stays on screen

const state = {
  playing: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  spin: 0, // angle turned around the vertical (force 1)
  tumble: 0, // angle z has tipped over (force 2)
  hold: 0,
  perpetual: false, // true: never stop or restart
};

const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const qTumble = new THREE.Quaternion();
const tip = new THREE.Vector3();

// z tips over inside an upright plane, and that plane spins around the vertical.
function pose() {
  view.frame.quaternion
    .setFromAxisAngle(Z, state.spin)
    .multiply(qTumble.setFromAxisAngle(Y, -state.tumble));
  view.zPlane.rotation.z = state.spin;
  view.tipArrows.rotation.z = state.spin;
}

function record() {
  const q = view.frame.quaternion;
  trails.top.push(tip.set(0, 0, L).applyQuaternion(q));
  trails.bottom.push(tip.set(0, 0, -L).applyQuaternion(q));
  trails.x.push(tip.set(L, 0, 0).applyQuaternion(q));
  trails.y.push(tip.set(0, L, 0).applyQuaternion(q));
}

function step() {
  if (state.hold > 0) {
    state.hold -= DT;
    if (state.hold <= 0) restart();
    return;
  }
  const spin = Number($('spin').value) * DT;
  const tumble = Number($('tumble').value) * DT;
  let part = 1;
  // Stop exactly when z has tipped from straight up to straight down.
  if (!state.perpetual && tumble > 0 && state.tumble + tumble >= Math.PI) {
    part = (Math.PI - state.tumble) / tumble;
    state.hold = HOLD;
  }
  state.spin += spin * part;
  state.tumble += tumble * part;
  pose();
  record();
}

function refresh() {
  for (const t of Object.values(trails)) t.fade();
  const v = tip.set(0, 0, 1).applyQuaternion(view.frame.quaternion);
  const f = (n) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
  $('readout').textContent = `x ${f(v.x)}, y ${f(v.y)}, z ${f(v.z)}`;
}

function restart() {
  state.spin = 0;
  state.tumble = 0;
  state.hold = 0;
  for (const t of Object.values(trails)) t.clear();
  pose();
  record();
  // With motion paused, draw the whole half turn so the S is still visible.
  if (!state.playing && Number($('tumble').value) > 0) {
    for (let i = 0; i < MAX && state.tumble < Math.PI - 1e-6; i++) step();
  }
  refresh();
}

/* ---------- controls ---------- */

function showValues() {
  const spin = Number($('spin').value);
  const tumble = Number($('tumble').value);
  $('spinOut').textContent = spin.toFixed(2);
  $('tumbleOut').textContent = tumble.toFixed(2);
  $('note').textContent = spin === tumble && spin > 0
    ? 'Both forces are equal, which makes the S.'
    : 'The forces differ, so the shape changes. Set them equal for the S.';
}

function togglePlay() {
  state.playing = !state.playing;
  $('play').textContent = state.playing ? 'Pause' : 'Play';
}

const viewButtons = document.querySelectorAll('[data-view]');
const press = (name) => viewButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === name)));
viewButtons.forEach((b) => b.addEventListener('click', () => {
  view.setView(b.dataset.view);
  press(b.dataset.view);
}));
view.controls.addEventListener('start', () => press(null));

for (const id of ['spin', 'tumble']) {
  $(id).addEventListener('input', () => { showValues(); restart(); });
}
$('forever').addEventListener('click', () => {
  state.perpetual = !state.perpetual;
  $('forever').setAttribute('aria-pressed', String(state.perpetual));
  $('forever').textContent = state.perpetual ? 'Perpetual motion: on' : 'Perpetual motion';
  if (!state.perpetual) return restart();
  state.hold = 0; // carry on from where z is now
  if (!state.playing) togglePlay();
});
$('restart').addEventListener('click', restart);
$('play').addEventListener('click', togglePlay);

const parts = {
  showAxisX: [view.axes.x],
  showAxisY: [view.axes.y],
  showAxisZ: [view.axes.z],
  showArrows: [view.arrows],
  showBottom: [trails.bottom.line],
  showXYTrails: [trails.x.line, trails.y.line],
  showXY: [view.xyPlane],
  showZ: [view.zPlane],
  showGuides: [view.guides],
};
for (const [id, objects] of Object.entries(parts)) {
  const apply = () => objects.forEach((o) => { o.visible = $(id).checked; });
  $(id).addEventListener('change', apply);
  apply(); // browsers can restore ticked boxes after a reload
}

addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.target.closest('button, input')) return;
  e.preventDefault();
  togglePlay();
});

$('play').textContent = state.playing ? 'Pause' : 'Play';
showValues();
restart();

// Fixed time step, so the path looks the same on 60 Hz and 120 Hz screens.
let before = performance.now();
let owed = 0;
view.renderer.setAnimationLoop((now) => {
  owed += Math.min(0.1, (now - before) / 1000);
  before = now;
  if (state.playing) {
    let moved = false;
    for (; owed >= DT; owed -= DT) { step(); moved = true; }
    if (moved) refresh();
  } else {
    owed = 0;
  }
  view.render();
});

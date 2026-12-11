import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';
import { CATEGORIES, EVENT, LOGE, freeCount, generateLoges, generateSections, type Loge, type Seat, type Section } from './data';
import { createAmbience } from './audio';
import { buildStadium } from './stadium';
import { loadTickets, logeTicket, newOrderRef, renderTickets, saveTickets, seatTicket, type Ticket } from './tickets';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;
const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
const isMobile = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const MAX_QTY = 6;

// ---------- Rendu 3D ----------
const canvas = $<HTMLCanvasElement>('#scene');

function createRenderer() {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
  } catch {
    $('#loader').innerHTML = '<p>WebGL n’est pas disponible sur cet appareil.</p>';
    throw new Error('WebGL indisponible');
  }
}
const renderer = createRenderer();
// Musique : « Générique Gaïndé Yi » de @zoom_beat (TikTok), jouée sous la foule.
const ambience = createAmbience({ musicUrl: `${import.meta.env.BASE_URL}music/zoom-beat.mp4` });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2500);

const { sections, seats } = generateSections();
const loges = generateLoges();
// Billets déjà achetés lors d’une visite précédente : leurs places restent vendues.
const tickets: Ticket[] = loadTickets();
function applyTickets() {
  for (const t of tickets) {
    if (t.seatIndex !== undefined && seats[t.seatIndex]) seats[t.seatIndex].status = 'sold';
    const l = loges.find((x) => x.id === t.logeId);
    if (l) l.status = 'sold';
  }
}
applyTickets();
const stadium = buildStadium(scene, sections, seats, loges, { maxAniso: renderer.capabilities.getMaxAnisotropy(), mobile: isMobile });

let composer: EffectComposer | null = null;
if (!isMobile) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.5, 0.85));
  composer.addPass(new OutputPass());
}

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.minDistance = 90;
controls.maxDistance = 850;
controls.minPolarAngle = 0.15;
controls.maxPolarAngle = 1.32;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.35;
controls.enabled = false;
controls.addEventListener('start', () => (controls.autoRotate = false));

// ---------- État ----------
type Mode = 'exterior' | 'overview' | 'seat';
let mode: Mode = 'exterior';
let flying = false;
let hovered: Section | null = null;
let hoveredLoge: Loge | null = null;
let selectedSection: Section | null = null;
let selectedLoge: Loge | null = null;
let selectedSeat: Seat | null = null;
let qty = 1;
let group: Seat[] = [];

type CartItem = { key: string; kind: 'seats'; section: Section; seats: Seat[] } | { key: string; kind: 'loge'; loge: Loge };
const cart: CartItem[] = [];

const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const look = new THREE.Vector3();
let yaw = 0;
let pitchAng = 0;

// ---------- Couleurs des sièges ----------
// Couleurs réelles du stade : anneau inférieur orange/jaune, anneau supérieur rouge,
// et « GAINDE » écrit en sièges verts dans l'anneau supérieur, côté opposé à la tribune d'honneur.
const SEAT_COLORS = {
  cart: new THREE.Color('#4fc3f7'),
  selected: new THREE.Color('#ffffff').multiplyScalar(2),
};
const gaindeMask = (() => {
  const W = 360;
  const H = 40;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#fff';
  c.font = '900 38px Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('GAINDE', W / 2, H / 2 + 2);
  const data = c.getImageData(0, 0, W, H).data;
  const HALF = 0.27; // demi-largeur angulaire du mot, centré sur le côté opposé (θ = -π/2)
  return (s: Seat) => {
    if (s.section.tier.id !== 2) return false;
    const d = Math.atan2(Math.sin(s.theta + Math.PI / 2), Math.cos(s.theta + Math.PI / 2));
    const fx = (d + HALF) / (2 * HALF);
    const rows = s.section.tier.rows;
    const fy = 1 - (s.row - 3) / (rows - 5);
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return false;
    return data[(Math.floor(fy * (H - 1)) * W + Math.floor(fx * (W - 1))) * 4] > 128;
  };
})();
const baseColors = seats.map((s) => {
  const r = ((s.i * 2654435761) % 1000) / 1000;
  if (gaindeMask(s)) return new THREE.Color('#1f9e48');
  // Tribune d’honneur : sièges rembourrés gris anthracite à liseré doré
  if (s.section.category === 'vip') return new THREE.Color('#3a3f4a').lerp(new THREE.Color('#c9a24e'), 0.18 + r * 0.1);
  if (s.section.tier.id === 1) return new THREE.Color('#f39a24').lerp(new THREE.Color('#e9741f'), r * 0.6);
  return new THREE.Color('#d42a2a').lerp(new THREE.Color('#b51f22'), r * 0.6);
});
const soldColors = baseColors.map((c) => c.clone().multiplyScalar(0.22));

function seatColor(s: Seat) {
  if (group.includes(s)) return SEAT_COLORS.selected;
  if (s.status === 'cart') return SEAT_COLORS.cart;
  if (s.status === 'sold') return soldColors[s.i];
  return baseColors[s.i];
}
function repaint(list: Seat[]) {
  for (const s of list) stadium.seatMesh.setColorAt(s.i, seatColor(s));
  stadium.seatMesh.instanceColor!.needsUpdate = true;
}
repaint(seats);

// ---------- Caméra ----------
function overviewPosition() {
  const vfov = THREE.MathUtils.degToRad(45);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  const dist = Math.max(128 / Math.tan(hfov / 2), 80 / Math.tan(vfov / 2));
  return new THREE.Vector3(0, 0.62, 1).normalize().multiplyScalar(dist);
}

const EXT_TARGET = new THREE.Vector3(0, 20, 0);
function exteriorDistance() {
  const vfov = THREE.MathUtils.degToRad(45);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  return Math.max(175 / Math.tan(hfov / 2), 95 / Math.tan(vfov / 2));
}
const exteriorAt = (angle: number, dist: number, height: number) =>
  new THREE.Vector3(Math.sin(angle) * dist, height, Math.cos(angle) * dist);

type Ctrl = (p0: THREE.Vector3, end: THREE.Vector3) => [THREE.Vector3, THREE.Vector3];
// Trajectoire par défaut : courbe de Bézier qui passe au-dessus du terrain (évite le toit).
const inward = (p: THREE.Vector3) => new THREE.Vector3(p.x * 0.4, p.y + 22, p.z * 0.4);
const overTheRoof: Ctrl = (p0, end) => [
  new THREE.Vector3(p0.x * 0.75, Math.max(p0.y, end.y) + 90, p0.z * 0.75),
  new THREE.Vector3(end.x * 1.05, end.y + 70, end.z * 1.05),
];

let tween: gsap.core.Tween | null = null;
function flyTo(end: THREE.Vector3, endLook: THREE.Vector3, fov: number, duration: number, onDone?: () => void, ctrl?: Ctrl) {
  tween?.kill();
  flying = true;
  controls.enabled = false;
  const p0 = camera.position.clone();
  const l0 = look.clone();
  const [c1, c2] = ctrl ? ctrl(p0, end) : [inward(p0), inward(end)];
  const st = { t: 0, fov: camera.fov };
  tween = gsap.to(st, {
    t: 1,
    fov,
    duration,
    ease: 'power2.inOut',
    onUpdate: () => {
      const t = st.t;
      const u = 1 - t;
      camera.position
        .set(0, 0, 0)
        .addScaledVector(p0, u * u * u)
        .addScaledVector(c1, 3 * u * u * t)
        .addScaledVector(c2, 3 * u * t * t)
        .addScaledVector(end, t * t * t);
      look.lerpVectors(l0, endLook, t);
      camera.fov = st.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(look);
    },
    onComplete: () => {
      flying = false;
      tween = null;
      onDone?.();
    },
  });
}

function enterOverviewControls() {
  controls.target.copy(ORIGIN);
  controls.minDistance = 90;
  controls.maxDistance = 850;
  controls.maxPolarAngle = 1.32;
  controls.enabled = true;
  controls.update();
}

function enterExteriorControls() {
  controls.target.copy(EXT_TARGET);
  controls.minDistance = 170;
  controls.maxDistance = 900;
  controls.maxPolarAngle = 1.5;
  controls.autoRotate = true;
  controls.enabled = true;
  controls.update();
}

function applySeatLook() {
  const eye = camera.position;
  const dir = ORIGIN.clone().sub(eye);
  const dist = dir.length();
  dir.normalize().applyAxisAngle(UP, yaw);
  const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
  dir.applyAxisAngle(right, pitchAng);
  look.copy(eye).addScaledVector(dir, dist);
  camera.lookAt(look);
}

// ---------- Sélection ----------
const qtyAvailable = (seat: Seat) => {
  const row = seat.section.rows[seat.row - 1];
  let n = 0;
  for (let k = seat.num - 1; k < row.length && n < MAX_QTY && row[k].status === 'free'; k++) n++;
  return n;
};

function computeGroup() {
  const old = group;
  if (!selectedSeat) group = [];
  else {
    const row = selectedSeat.section.rows[selectedSeat.row - 1];
    group = row.slice(selectedSeat.num - 1, selectedSeat.num - 1 + qty);
  }
  repaint([...old, ...group]);
}

function suggestSeat(section: Section): Seat | null {
  const free = section.seats.filter((s) => s.status === 'free');
  if (!free.length) return null;
  const rows = section.rows.length;
  const score = (s: Seat) => {
    const len = section.rows[s.row - 1].length;
    return Math.abs(s.row - rows * 0.45) + Math.abs(s.num - (len + 1) / 2) * 0.35;
  };
  return free.reduce((best, s) => (score(s) < score(best) ? s : best));
}

function clearLoge() {
  if (selectedLoge) {
    const l = selectedLoge;
    selectedLoge = null;
    stadium.setLogeState(l, 'none');
  }
}

function selectLoge(loge: Loge) {
  if (selectedSection) stadium.setSectionState(selectedSection, 'none');
  selectedSection = null;
  selectedSeat = null;
  computeGroup();
  clearLoge();
  selectedLoge = loge;
  stadium.setLogeState(loge, 'selected');
  renderPanel();
  mode = 'seat';
  yaw = 0;
  pitchAng = 0;
  setHovered(null);
  setHoveredLoge(null);
  updateModeUi();
  const eye = stadium.logeEye(loge);
  flyTo(eye, ORIGIN, isMobile ? 62 : 55, camera.position.distanceTo(eye) > 60 ? 2.4 : 1.4);
}

function selectSection(section: Section) {
  clearLoge();
  if (selectedSection && selectedSection !== section) stadium.setSectionState(selectedSection, 'none');
  selectedSection = section;
  stadium.setSectionState(section, 'selected');
  buildSeatMap(section);
  const seat = suggestSeat(section);
  if (seat) selectSeat(seat);
  else {
    selectedSeat = null;
    computeGroup();
    renderPanel();
  }
}

function selectSeat(seat: Seat) {
  if (seat.status !== 'free') return;
  selectedSeat = seat;
  qty = Math.max(1, Math.min(qty, qtyAvailable(seat)));
  computeGroup();
  renderPanel();
  mode = 'seat';
  yaw = 0;
  pitchAng = 0;
  setHovered(null);
  updateModeUi();
  const eye = stadium.seatEye(seat);
  flyTo(eye, ORIGIN, isMobile ? 62 : 55, camera.position.distanceTo(eye) > 60 ? 2.4 : 1.4);
}

function goOverview() {
  clearLoge();
  if (selectedSection) stadium.setSectionState(selectedSection, 'none');
  selectedSection = null;
  selectedSeat = null;
  computeGroup();
  renderPanel();
  const from = mode;
  updateModeUiFor('overview');
  if (from === 'exterior') flyTo(overviewPosition(), ORIGIN, 45, 3, enterOverviewControls, overTheRoof);
  else flyTo(overviewPosition(), ORIGIN, 45, 2.0, enterOverviewControls);
}

function goExterior() {
  clearLoge();
  setHoveredLoge(null);
  if (selectedSection) stadium.setSectionState(selectedSection, 'none');
  selectedSection = null;
  selectedSeat = null;
  computeGroup();
  renderPanel();
  setHovered(null);
  updateModeUiFor('exterior');
  const angle = Math.atan2(camera.position.x, camera.position.z);
  flyTo(exteriorAt(angle, exteriorDistance(), 40), EXT_TARGET, 45, 3, enterExteriorControls, overTheRoof);
}

function updateModeUiFor(m: Mode) {
  mode = m;
  yaw = 0;
  pitchAng = 0;
  updateModeUi();
}

function setHovered(s: Section | null) {
  if (s === hovered) return;
  if (hovered && hovered !== selectedSection) stadium.setSectionState(hovered, 'none');
  hovered = s;
  if (s && s !== selectedSection) stadium.setSectionState(s, 'hover');
  canvas.style.cursor = s || hoveredLoge ? 'pointer' : '';
  renderTooltip();
}

function setHoveredLoge(l: Loge | null) {
  if (l === hoveredLoge) return;
  if (hoveredLoge && hoveredLoge !== selectedLoge) stadium.setLogeState(hoveredLoge, 'none');
  hoveredLoge = l;
  if (l && l !== selectedLoge) stadium.setLogeState(l, 'hover');
  canvas.style.cursor = l || hovered ? 'pointer' : '';
  renderTooltip();
}

// ---------- Interaction pointeur ----------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pointer = { x: 0, y: 0, inside: false, dirty: false };
let down: { x: number; y: number; t: number } | null = null;
let lastDrag: { x: number; y: number } | null = null;

const pickables = [...stadium.sectionMeshes, ...stadium.logeMeshes];
function pick(): { section: Section | null; loge: Loge | null } {
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickables, false)[0];
  return {
    section: (hit?.object.userData.section as Section) ?? null,
    loge: (hit?.object.userData.loge as Loge) ?? null,
  };
}

canvas.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  pointer.inside = true;
  pointer.dirty = true;
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  if (mode === 'seat' && !flying && lastDrag) {
    yaw -= (e.clientX - lastDrag.x) * 0.0035;
    pitchAng -= (e.clientY - lastDrag.y) * 0.003;
    yaw = THREE.MathUtils.clamp(yaw, -1.2, 1.2);
    pitchAng = THREE.MathUtils.clamp(pitchAng, -0.45, 0.45);
    lastDrag = { x: e.clientX, y: e.clientY };
  }
  if (!e.pointerType || e.pointerType === 'mouse') renderTooltip();
});
canvas.addEventListener('pointerleave', () => {
  pointer.inside = false;
  setHovered(null);
  setHoveredLoge(null);
});
canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, t: performance.now() };
  if (mode === 'seat') lastDrag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('pointerup', (e) => {
  lastDrag = null;
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const quick = performance.now() - down.t < 500;
  down = null;
  if (e.target !== canvas || moved > 6 || !quick || flying || mode === 'exterior') return;
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  const p = pick();
  if (p.loge) {
    controls.autoRotate = false;
    selectLoge(p.loge);
  } else if (p.section) {
    controls.autoRotate = false;
    selectSection(p.section);
  }
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!ticketsOverlay.hidden) ticketsOverlay.hidden = true;
    else if (drawer.classList.contains('open')) closeDrawer();
    else if (mode === 'seat' && !flying) goOverview();
  }
});

// ---------- UI ----------
const tooltip = $('#tooltip');
const panel = $('#panel');
const cta = $('#cta');
const addBtn = $<HTMLButtonElement>('#add-btn');
const drawer = $('#drawer');
const backdrop = $('#backdrop');
const drawerBody = $('#drawer-body');

$('#event').innerHTML = `
  <div class="comp">${EVENT.competition}</div>
  <div class="teams">${EVENT.home} <span class="vs">vs</span> ${EVENT.away}</div>
  <div class="meta"><span><b>${EVENT.date}</b> · ${EVENT.time}</span><span>${EVENT.stadium}, ${EVENT.city}</span></div>`;

$('#legend').innerHTML = Object.values(CATEGORIES)
  .map((c) => `<li><span><i style="background:${c.color}"></i>${c.label}</span><b>${fmt(c.price)}</b></li>`)
  .join('') +
  `<li><span><i style="background:#ffd36b"></i>Loge VIP (${LOGE.capacity} pers.)</span><b>${fmt(LOGE.price)}</b></li>`;

function renderTooltip() {
  if ((!hovered && !hoveredLoge) || flying || !pointer.inside || isMobile) {
    tooltip.hidden = true;
    return;
  }
  if (hoveredLoge) {
    const st = hoveredLoge.status === 'free' ? 'Disponible' : hoveredLoge.status === 'cart' ? 'Dans votre panier' : 'Déjà réservée';
    tooltip.innerHTML = `
      <div class="t-title">Loge VIP ${hoveredLoge.id} <span class="badge" style="background:#ffd36b">LOGE</span></div>
      <div class="t-row"><b>${fmt(LOGE.price)}</b> · ${LOGE.capacity} personnes</div>
      <div class="t-row">${st}</div>`;
  } else if (hovered) {
  const c = CATEGORIES[hovered.category];
  const free = freeCount(hovered);
  tooltip.innerHTML = `
    <div class="t-title">Section ${hovered.id} <span class="badge" style="background:${c.color}">${c.label}</span></div>
    <div class="t-row"><b>${fmt(c.price)}</b> · ${free > 0 ? `${free} places libres` : 'Complet'}</div>
    <div class="t-row">${hovered.tier.label}</div>`;
  }
  tooltip.hidden = false;
  const w = tooltip.offsetWidth;
  const x = pointer.x + 18 + w > window.innerWidth ? pointer.x - w - 14 : pointer.x + 18;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${pointer.y + 16}px`;
}

function updateModeUi() {
  ambience.setMode(mode);
  $('#back-btn').hidden = mode !== 'seat';
  $('#hint').hidden = mode === 'seat';
  $('#hint').textContent =
    mode === 'exterior'
      ? 'Stade Abdoulaye Wade, Diamniadio · Entrez dans le stade pour choisir votre place'
      : 'Survolez le stade et cliquez sur une section pour choisir votre place';
  $('#seat-hint').hidden = mode !== 'seat';
  $('#ext-btn').textContent = mode === 'exterior' ? 'Entrer dans le stade' : 'Vue extérieure';
  $('#ext-btn').classList.toggle('primary', mode === 'exterior');
  $('#light-btn').hidden = mode === 'seat';
}

let dotEls: HTMLButtonElement[] = [];
function buildSeatMap(section: Section) {
  const map = $('#seatmap');
  map.style.setProperty('--c', CATEGORIES[section.category].color);
  map.innerHTML = '';
  dotEls = [];
  for (let r = section.rows.length - 1; r >= 0; r--) {
    const rowEl = document.createElement('div');
    rowEl.className = 'srow';
    rowEl.innerHTML = `<span class="rn">${r + 1}</span>`;
    for (const s of section.rows[r]) {
      const b = document.createElement('button');
      b.className = 'dot';
      b.dataset.i = String(s.i);
      b.title = `Rang ${s.row}, siège ${s.num}`;
      b.setAttribute('aria-label', b.title);
      rowEl.appendChild(b);
      dotEls.push(b);
    }
    map.appendChild(rowEl);
  }
}
$('#seatmap').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.dot');
  if (!b) return;
  const seat = seats[Number(b.dataset.i)];
  if (seat.status === 'free') selectSeat(seat);
});

function updateSeatMap() {
  for (const b of dotEls) {
    const s = seats[Number(b.dataset.i)];
    const state = group.includes(s) ? 'selected' : s.status;
    b.className = `dot ${state}`;
    b.disabled = s.status !== 'free';
  }
}

function renderLogePanel(l: Loge) {
  panel.hidden = false;
  cta.hidden = false;
  panel.classList.add('loge-mode');
  $('#p-tier').textContent = 'Tribune d’honneur · Loges VIP';
  $('#p-title').textContent = `Loge VIP ${l.id}`;
  const badge = $('#p-badge');
  badge.textContent = 'Loge';
  badge.style.background = '#ffd36b';
  const status =
    l.status === 'free'
      ? '<span class="l-status ok">Disponible</span>'
      : l.status === 'cart'
        ? '<span class="l-status cart">Dans votre panier</span>'
        : '<span class="l-status off">Déjà réservée pour ce match</span>';
  $('#loge-info').innerHTML = `
    <div class="seat-info">
      <div><span>Capacité</span><strong>${LOGE.capacity} pers.</strong></div>
      <div><span>Emplacement</span><strong>Centre</strong></div>
      <div><span>Prix de la loge</span><strong>${fmt(LOGE.price)}</strong></div>
    </div>
    ${status}
    <ul class="services">${LOGE.services.map((x) => `<li>${x}</li>`).join('')}</ul>
    <p class="note">Vue réelle depuis le balcon de la loge. Faites glisser pour regarder autour de vous.</p>`;
  $('#cta-label').textContent = `Loge entière · ${LOGE.capacity} personnes`;
  $('#cta-total').textContent = fmt(LOGE.price);
  addBtn.textContent = l.status === 'free' ? 'Réserver la loge' : l.status === 'cart' ? 'Déjà au panier' : 'Indisponible';
  addBtn.disabled = l.status !== 'free';
}

function renderPanel() {
  if (selectedLoge) return renderLogePanel(selectedLoge);
  panel.classList.remove('loge-mode');
  addBtn.textContent = 'Ajouter au panier';
  const s = selectedSection;
  if (!s) {
    panel.hidden = true;
    cta.hidden = true;
    return;
  }
  const c = CATEGORIES[s.category];
  panel.hidden = false;
  cta.hidden = false;
  $('#p-tier').textContent = s.tier.label;
  $('#p-title').textContent = `Section ${s.id}`;
  const badge = $('#p-badge');
  badge.textContent = c.label;
  badge.style.background = c.color;
  $('#p-row').textContent = selectedSeat ? String(selectedSeat.row) : '—';
  $('#p-seat').textContent = selectedSeat
    ? group.length > 1
      ? `${group[0].num}–${group[group.length - 1].num}`
      : String(selectedSeat.num)
    : '—';
  $('#p-price').textContent = fmt(c.price);
  $('#qty').textContent = String(qty);
  const maxQ = selectedSeat ? qtyAvailable(selectedSeat) : 0;
  $<HTMLButtonElement>('#qty-minus').disabled = !selectedSeat || qty <= 1;
  $<HTMLButtonElement>('#qty-plus').disabled = !selectedSeat || qty >= maxQ;
  $('#p-note').textContent = !selectedSeat
    ? freeCount(s) === 0
      ? 'Cette section est complète. Choisissez une autre section.'
      : 'Choisissez un siège libre sur le plan.'
    : qty >= maxQ && maxQ < MAX_QTY
      ? `Maximum ${maxQ} billet(s) côte à côte à partir de ce siège.`
      : c.desc;
  updateSeatMap();
  $('#cta-label').textContent = selectedSeat ? `${qty} billet${qty > 1 ? 's' : ''} · ${c.label}` : 'Aucun siège choisi';
  $('#cta-total').textContent = fmt(selectedSeat ? c.price * qty : 0);
  addBtn.disabled = !selectedSeat;
}

$('#qty-minus').addEventListener('click', () => {
  qty = Math.max(1, qty - 1);
  computeGroup();
  renderPanel();
});
$('#qty-plus').addEventListener('click', () => {
  if (!selectedSeat) return;
  qty = Math.min(qtyAvailable(selectedSeat), qty + 1);
  computeGroup();
  renderPanel();
});
$('#p-close').addEventListener('click', goOverview);
$('#back-btn').addEventListener('click', goOverview);

let toastTimer = 0;
function toast(msg: string) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.hidden = true), 2200);
}

// ---------- Panier ----------
const itemPrice = (it: CartItem) => (it.kind === 'loge' ? LOGE.price : CATEGORIES[it.section.category].price * it.seats.length);
const itemCount = (it: CartItem) => (it.kind === 'loge' ? LOGE.capacity : it.seats.length);
const cartTotal = () => cart.reduce((n, it) => n + itemPrice(it), 0);
const cartCount = () => cart.reduce((n, it) => n + itemCount(it), 0);

function updateCartCount() {
  $('#cart-count').textContent = String(cartCount());
  const btn = $('#cart-btn');
  btn.classList.remove('bump');
  void btn.offsetWidth;
  btn.classList.add('bump');
}

addBtn.addEventListener('click', () => {
  if (selectedLoge) {
    const l = selectedLoge;
    if (l.status !== 'free') return;
    l.status = 'cart';
    cart.push({ key: `loge-${l.id}`, kind: 'loge', loge: l });
    stadium.setLogeState(l, 'selected');
    renderPanel();
    updateCartCount();
    toast(`Loge VIP ${l.id} ajoutée au panier`);
    return;
  }
  if (!selectedSeat || !group.length) return;
  const added = [...group];
  for (const s of added) s.status = 'cart';
  cart.push({ key: `${Date.now()}-${added[0].i}`, kind: 'seats', section: added[0].section, seats: added });
  selectedSeat = null;
  computeGroup();
  repaint(added);
  renderPanel();
  updateCartCount();
  toast(`${added.length} billet${added.length > 1 ? 's' : ''} ajouté${added.length > 1 ? 's' : ''} au panier`);
});

type DrawerView = 'cart' | 'pay' | 'done';
function openDrawer(view: DrawerView = 'cart') {
  renderDrawer(view);
  backdrop.hidden = false;
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
}
function closeDrawer() {
  drawer.classList.remove('open');
  drawer.setAttribute('aria-hidden', 'true');
  backdrop.hidden = true;
}
$('#cart-btn').addEventListener('click', () => openDrawer('cart'));
$('#drawer-close').addEventListener('click', closeDrawer);
backdrop.addEventListener('click', closeDrawer);

function renderDrawer(view: DrawerView, ref = '') {
  const title = $('#drawer-title');
  if (view === 'cart') {
    title.textContent = 'Votre panier';
    if (!cart.length) {
      drawerBody.innerHTML = `<p class="empty">Votre panier est vide.<br/>Choisissez une section dans le stade.</p>`;
      return;
    }
    drawerBody.innerHTML =
      cart
        .map((it) => {
          if (it.kind === 'loge') {
            return `<div class="item">
            <span class="bar" style="background:#ffd36b"></span>
            <div class="info"><strong>Loge VIP ${it.loge.id} · Tribune d’honneur</strong>Loge entière · ${LOGE.capacity} personnes<br/>Buffet, salon VIP, parking
              <br/><button class="remove" data-key="${it.key}">Retirer</button></div>
            <div class="price">${fmt(LOGE.price)}</div>
          </div>`;
          }
          const c = CATEGORIES[it.section.category];
          const nums = it.seats.length > 1 ? `Sièges ${it.seats[0].num}–${it.seats[it.seats.length - 1].num}` : `Siège ${it.seats[0].num}`;
          return `<div class="item">
            <span class="bar" style="background:${c.color}"></span>
            <div class="info"><strong>Section ${it.section.id} · ${c.label}</strong>Rang ${it.seats[0].row} · ${nums}<br/>${it.seats.length} × ${fmt(c.price)}
              <br/><button class="remove" data-key="${it.key}">Retirer</button></div>
            <div class="price">${fmt(c.price * it.seats.length)}</div>
          </div>`;
        })
        .join('') +
      `<div class="summary">
        <div class="line"><span>${cartCount()} billet(s)</span><span>${EVENT.home} vs ${EVENT.away}</span></div>
        <div class="line total"><span>Total</span><span>${fmt(cartTotal())}</span></div>
        <button class="cta-btn wide" id="go-pay">Payer</button>
      </div>`;
    return;
  }
  if (view === 'pay') {
    title.textContent = 'Paiement';
    drawerBody.innerHTML = `
      <p class="demo">Démonstration : aucun paiement réel n’est effectué.</p>
      <label class="field">Nom sur les billets<input id="holder" autocomplete="off" placeholder="Prénom Nom" /></label>
      <div class="methods">
        <label class="method"><input type="radio" name="m" value="wave" checked /> Wave</label>
        <label class="method"><input type="radio" name="m" value="om" /> Orange Money</label>
        <label class="method"><input type="radio" name="m" value="card" /> Carte bancaire</label>
      </div>
      <div class="summary">
        <div class="line total"><span>Total</span><span>${fmt(cartTotal())}</span></div>
        <button class="cta-btn wide" id="confirm-pay">Confirmer la commande</button>
        <button class="link-btn" id="back-cart">← Retour au panier</button>
      </div>`;
    return;
  }
  title.textContent = 'Commande confirmée';
  drawerBody.innerHTML = `
    <div class="done">
      <div class="check">✓</div>
      <p>Vos places pour <b>${EVENT.home} vs ${EVENT.away}</b> sont réservées.</p>
      <div class="ref">${ref}</div>
      <p>${tickets.filter((t) => t.order === ref).length} billet(s) électronique(s) avec QR code.</p>
      <button class="cta-btn" id="see-tickets" data-order="${ref}">Voir mes billets</button>
      <button class="link-btn" id="done-close">Retour au stade</button>
      <p class="demo">Démonstration : ces billets ne sont pas valables pour entrer au stade.</p>
    </div>`;
}

drawerBody.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const rm = el.closest<HTMLElement>('.remove');
  if (rm) {
    const idx = cart.findIndex((it) => it.key === rm.dataset.key);
    if (idx >= 0) {
      const [it] = cart.splice(idx, 1);
      if (it.kind === 'loge') {
        it.loge.status = 'free';
        stadium.setLogeState(it.loge, it.loge === selectedLoge ? 'selected' : 'none');
      } else {
        for (const s of it.seats) s.status = 'free';
        repaint(it.seats);
      }
      renderPanel();
      updateCartCount();
      renderDrawer('cart');
    }
    return;
  }
  if (el.id === 'go-pay') renderDrawer('pay');
  else if (el.id === 'back-cart') renderDrawer('cart');
  else if (el.id === 'confirm-pay') {
    const holder = ($<HTMLInputElement>('#holder')?.value || '').trim().slice(0, 40) || 'Spectateur';
    const order = newOrderRef();
    let n = 0;
    const issued: Ticket[] = [];
    for (const it of cart) {
      if (it.kind === 'loge') issued.push(logeTicket(order, ++n, it.loge, holder));
      else for (const st of it.seats) issued.push(seatTicket(order, ++n, st, holder));
    }
    tickets.unshift(...issued);
    saveTickets(tickets);
    updateTicketsBtn();
    const sold = cart.flatMap((it) => (it.kind === 'seats' ? it.seats : []));
    for (const s of sold) s.status = 'sold';
    repaint(sold);
    for (const it of cart) {
      if (it.kind !== 'loge') continue;
      it.loge.status = 'sold';
      stadium.setLogeState(it.loge, it.loge === selectedLoge ? 'selected' : 'none');
    }
    cart.length = 0;
    updateCartCount();
    renderPanel();
    renderDrawer('done', order);
  } else if (el.id === 'see-tickets') {
    closeDrawer();
    openTickets(el.dataset.order);
  } else if (el.id === 'done-close') closeDrawer();
});

// ---------- Son d'ambiance ----------
// Activé par défaut ; démarre au premier clic (les navigateurs bloquent le son avant un geste).
let soundOn = localStorage.getItem('tribuna.sound') !== 'off';
const soundBtn = $('#sound-btn');
function renderSoundBtn() {
  soundBtn.textContent = soundOn ? '🔊 Musique' : '🔇 Musique';
  soundBtn.setAttribute('aria-pressed', String(soundOn));
  soundBtn.title = (soundOn ? 'Couper le son' : 'Activer le son') + ' · Musique : « Générique Gaïndé Yi » de @zoom_beat';
}
soundBtn.addEventListener('click', () => {
  // si le son est « activé » mais que le navigateur l'a bloqué, le bouton le lance au lieu de le couper
  if (soundOn && !ambience.playing) {
    ambience.start();
    ambience.setEnabled(true);
    return;
  }
  soundOn = !soundOn;
  localStorage.setItem('tribuna.sound', soundOn ? 'on' : 'off');
  if (soundOn) ambience.start();
  ambience.setEnabled(soundOn);
  renderSoundBtn();
});
// Le son ne peut démarrer qu'après un vrai geste : sur téléphone c'est la fin du toucher
// (touchend / pointerup), pas son début. On réessaie à chaque geste tant que ça ne joue pas.
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;
function unlockSound() {
  // reste à l'écoute : au retour sur l'onglet, le téléphone peut avoir remis le son en pause
  if (!soundOn || ambience.playing) return;
  ambience.start();
  ambience.setEnabled(true);
}
for (const ev of UNLOCK_EVENTS) window.addEventListener(ev, unlockSound, true);
renderSoundBtn();

// ---------- Mes billets ----------
const ticketsOverlay = $('#tickets-overlay');
function updateTicketsBtn() {
  const btn = $('#tickets-btn');
  btn.hidden = tickets.length === 0;
  $('#tickets-count').textContent = String(tickets.length);
}
async function openTickets(order?: string) {
  const list = order ? tickets.filter((t) => t.order === order) : tickets;
  $('#tickets-title').textContent = order ? `Commande ${order}` : `Mes billets (${tickets.length})`;
  $('#tickets-all').hidden = !order || list.length === tickets.length;
  ticketsOverlay.hidden = false;
  await renderTickets($('#tickets-list'), list);
}
$('#tickets-btn').addEventListener('click', () => openTickets());
$('#tickets-all').addEventListener('click', () => openTickets());
$('#tickets-close').addEventListener('click', () => (ticketsOverlay.hidden = true));
$('#tickets-print').addEventListener('click', () => window.print());
$('#tickets-reset').addEventListener('click', () => {
  if (!confirm('Effacer tous les billets de démonstration et libérer leurs places ?')) return;
  for (const t of tickets) {
    if (t.seatIndex !== undefined && seats[t.seatIndex]) seats[t.seatIndex].status = 'free';
    const l = loges.find((x) => x.id === t.logeId);
    if (l) {
      l.status = 'free';
      stadium.setLogeState(l, l === selectedLoge ? 'selected' : 'none');
    }
  }
  repaint(seats);
  tickets.length = 0;
  saveTickets(tickets);
  updateTicketsBtn();
  renderPanel();
  ticketsOverlay.hidden = true;
  toast('Billets de démonstration effacés');
});
updateTicketsBtn();

// ---------- Boucle ----------
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer?.setSize(w, h);
}
window.addEventListener('resize', onResize);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  stadium.update(clock.getElapsedTime());
  if (!flying) {
    if (mode !== 'seat') {
      controls.update();
      look.copy(controls.target);
    } else applySeatLook();
  }
  if (pointer.dirty && pointer.inside && !flying && !down && !isMobile && mode !== 'exterior') {
    pointer.dirty = false;
    const p = pick();
    setHovered(p.section);
    setHoveredLoge(p.loge);
  }
  if (composer) composer.render();
  else renderer.render(scene, camera);
});

// Intro cinématique : plan large de la façade éclairée, tour du stade, puis plongée dans l'arène.
function playIntro() {
  const d0 = exteriorDistance() * 1.15;
  const st = { a: -0.9, dist: d0, h: 9, ly: 26 };
  const place = () => {
    camera.position.copy(exteriorAt(st.a, st.dist, st.h));
    look.set(0, st.ly, 0);
    camera.lookAt(look);
  };
  place();
  flying = true;
  updateModeUiFor('exterior');
  $('#skip-intro').hidden = false;
  tween = gsap.to(st, {
    a: 0.55,
    dist: exteriorDistance() * 0.95,
    h: 70,
    ly: 10,
    duration: 8,
    ease: 'sine.inOut',
    onUpdate: place,
    onComplete: endIntro,
  });
}
function endIntro() {
  $('#skip-intro').hidden = true;
  updateModeUiFor('overview');
  flyTo(overviewPosition(), ORIGIN, 45, 3.2, enterOverviewControls, overTheRoof);
}
$('#skip-intro').addEventListener('click', () => {
  tween?.kill();
  endIntro();
});
let facadeWhite = false;
$('#light-btn').addEventListener('click', () => {
  facadeWhite = !facadeWhite;
  stadium.exterior.setWhite(facadeWhite);
  $('#light-btn').textContent = facadeWhite ? 'Façade : blanche' : 'Façade : tricolore';
  $('#light-btn').setAttribute('aria-pressed', String(facadeWhite));
});
$('#ext-btn').addEventListener('click', () => {
  if (!$('#skip-intro').hidden) return; // pendant l'intro, utiliser « Passer l'intro »
  if (mode === 'exterior') goOverview();
  else goExterior();
});

updateModeUi();
requestAnimationFrame(() => {
  $('#loader').classList.add('done');
  playIntro();
});

// Accès de débogage (console) : window.__tribuna
Object.assign(window, { __tribuna: { sections, seats, loges, selectLoge, selectSection, goOverview, goExterior, state: () => ({ mode, flying }) } });

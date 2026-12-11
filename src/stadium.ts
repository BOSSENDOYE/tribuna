// Construction procédurale du stade : terrain, tribunes par sections, sièges instanciés, toit, lumières.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildExterior, type Exterior } from './exterior';
import {
  BACKWALL,
  CATEGORIES,
  EVENT,
  PITCH,
  TIERS,
  contour,
  tierBack,
  tierTop,
  type Loge,
  type Seat,
  type Section,
  type Tier,
} from './data';

type V3 = [number, number, number];
const P = (t: number, d: number, y: number): V3 => {
  const p = contour(t, d);
  return [p.x, y, p.z];
};

class GeoBuilder {
  pos: number[] = [];
  uv: number[] = [];
  quad(a: V3, b: V3, c: V3, d: V3, uv?: [number, number, number, number]) {
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    if (uv) {
      const [u0, v0, u1, v1] = uv;
      this.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (this.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    return g;
  }
}

/** Gradins en escalier d’un anneau entre deux angles. `push` décale vers l’arrière/le bas (sous-couche). */
function steppedGeometry(tier: Tier, ta: number, tb: number, segments: number, push = 0) {
  const g = new GeoBuilder();
  const { d0, y0, rows, rowDepth: rd, rowRise: rr } = tier;
  for (let k = 0; k < segments; k++) {
    const t0 = ta + ((tb - ta) * k) / segments;
    const t1 = ta + ((tb - ta) * (k + 1)) / segments;
    g.quad(P(t0, d0 + push, tier.base), P(t1, d0 + push, tier.base), P(t1, d0 + push, y0 - push), P(t0, d0 + push, y0 - push));
    for (let r = 0; r < rows; r++) {
      const dIn = d0 + r * rd;
      const dOut = dIn + rd + push;
      const y = y0 + r * rr - push;
      g.quad(P(t0, dIn, y), P(t1, dIn, y), P(t1, dOut, y), P(t0, dOut, y));
      const yNext = r < rows - 1 ? y + rr : y + BACKWALL;
      g.quad(P(t0, dOut, y), P(t1, dOut, y), P(t1, dOut, yNext), P(t0, dOut, yNext));
    }
  }
  return g.build();
}

function ringSurface(dIn: number, yIn: number, dOut: number, yOut: number, M = 240) {
  const g = new GeoBuilder();
  for (let k = 0; k < M; k++) {
    const t0 = (k / M) * Math.PI * 2;
    const t1 = ((k + 1) / M) * Math.PI * 2;
    g.quad(P(t0, dIn, yIn), P(t1, dIn, yIn), P(t1, dOut, yOut), P(t0, dOut, yOut));
  }
  return g.build();
}

function ringWall(d: number, y0: number, y1: number, M = 240, uRepeat = 1) {
  const g = new GeoBuilder();
  for (let k = 0; k < M; k++) {
    const t0 = (k / M) * Math.PI * 2;
    const t1 = ((k + 1) / M) * Math.PI * 2;
    const u0 = (k / M) * uRepeat;
    const u1 = ((k + 1) / M) * uRepeat;
    g.quad(P(t0, d, y0), P(t1, d, y0), P(t1, d, y1), P(t0, d, y1), [u0, 0, u1, 1]);
  }
  return g.build();
}

function ringTube(d: number, y: number, radius: number, color: THREE.ColorRepresentation, boost: number) {
  const pts: THREE.Vector3[] = [];
  const M = 240;
  for (let k = 0; k < M; k++) pts.push(new THREE.Vector3(...P((k / M) * Math.PI * 2, d, y)));
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(boost) });
  return new THREE.Mesh(new THREE.TubeGeometry(curve, M * 2, radius, 6, true), mat);
}

function pitchTexture(maxAniso: number) {
  const S = 16; // pixels par mètre
  const W = 115;
  const H = 78;
  const cv = document.createElement('canvas');
  cv.width = W * S;
  cv.height = H * S;
  const c = cv.getContext('2d')!;
  const stripes = 18;
  for (let i = 0; i < stripes; i++) {
    c.fillStyle = i % 2 ? '#2b7a35' : '#2f853a';
    c.fillRect((cv.width / stripes) * i, 0, cv.width / stripes + 1, cv.height);
  }
  const X = (x: number) => (x + W / 2) * S;
  const Y = (z: number) => (z + H / 2) * S;
  const L = PITCH.length / 2;
  const Wd = PITCH.width / 2;
  c.strokeStyle = 'rgba(255,255,255,0.92)';
  c.fillStyle = 'rgba(255,255,255,0.92)';
  c.lineWidth = 0.12 * S;
  c.strokeRect(X(-L), Y(-Wd), PITCH.length * S, PITCH.width * S);
  c.beginPath();
  c.moveTo(X(0), Y(-Wd));
  c.lineTo(X(0), Y(Wd));
  c.stroke();
  c.beginPath();
  c.arc(X(0), Y(0), 9.15 * S, 0, Math.PI * 2);
  c.stroke();
  const spot = (x: number) => {
    c.beginPath();
    c.arc(X(x), Y(0), 0.25 * S, 0, Math.PI * 2);
    c.fill();
  };
  spot(0);
  for (const side of [-1, 1]) {
    const gx = side * L;
    c.strokeRect(Math.min(X(gx), X(gx - side * 16.5)), Y(-20.16), 16.5 * S, 40.32 * S);
    c.strokeRect(Math.min(X(gx), X(gx - side * 5.5)), Y(-9.16), 5.5 * S, 18.32 * S);
    const px = gx - side * 11;
    spot(px);
    const a = Math.acos(5.5 / 9.15);
    c.beginPath();
    if (side < 0) c.arc(X(px), Y(0), 9.15 * S, -a, a);
    else c.arc(X(px), Y(0), 9.15 * S, Math.PI - a, Math.PI + a);
    c.stroke();
    for (const zs of [-1, 1]) {
      c.beginPath();
      c.arc(X(gx), Y(zs * Wd), 1 * S, 0, Math.PI * 2);
      c.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function ledTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#03060c';
  c.fillRect(0, 0, cv.width, cv.height);
  c.font = '700 34px Sora, Inter, sans-serif';
  c.textBaseline = 'middle';
  c.fillStyle = '#fcd116';
  c.fillText('TRIBUNA', 24, 34);
  c.fillStyle = '#e9eef8';
  c.fillText(`${EVENT.home.toUpperCase()} × ${EVENT.away.toUpperCase()}`, 250, 34);
  c.fillStyle = '#00a651';
  c.fillText('• ALLEZ LES LIONS •', 680, 34);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function screenTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 448;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#05080f';
  c.fillRect(0, 0, 1024, 448);
  c.fillStyle = '#0f2a18';
  c.fillRect(0, 0, 1024, 90);
  c.fillStyle = '#ffffff';
  c.font = '700 54px Sora, Inter, sans-serif';
  c.textAlign = 'center';
  c.fillText('STADE DU SENEGAL', 512, 64);
  c.font = '700 64px Sora, Inter, sans-serif';
  c.fillText(`${EVENT.homeCode}   0 – 0   ${EVENT.awayCode}`, 512, 230);
  c.font = '500 40px Inter, sans-serif';
  c.fillStyle = '#fcd116';
  c.fillText(`${EVENT.time} · Coup d’envoi`, 512, 330);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function logeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 96;
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, 96);
  g.addColorStop(0, '#ffe7b8');
  g.addColorStop(1, '#c98f3c');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 96);
  c.fillStyle = 'rgba(40, 24, 10, 0.5)';
  for (let x = 30; x < 230; x += 34) c.fillRect(x, 50, 14, 34); // fauteuils
  c.fillStyle = '#121418';
  c.fillRect(0, 0, 8, 96);
  c.fillRect(248, 0, 8, 96);
  c.fillRect(0, 0, 256, 6);
  c.fillRect(0, 42, 256, 3); // garde-corps
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function presTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#ffe9bf';
  c.fillRect(0, 0, 512, 128);
  c.fillStyle = '#121418';
  for (let x = 0; x <= 512; x += 64) c.fillRect(x - 3, 0, 6, 128);
  c.fillStyle = '#b8892f';
  c.fillRect(0, 0, 512, 12);
  c.fillRect(0, 116, 512, 12);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export type SectionState = 'none' | 'hover' | 'selected';

export interface Stadium {
  sectionMeshes: THREE.Mesh[];
  seatMesh: THREE.InstancedMesh;
  setSectionState(section: Section, state: SectionState): void;
  seatEye(seat: Seat): THREE.Vector3;
  logeMeshes: THREE.Mesh[];
  setLogeState(loge: Loge, state: SectionState): void;
  logeEye(loge: Loge): THREE.Vector3;
  exterior: Exterior;
  update(time: number): void;
}

export function buildStadium(
  scene: THREE.Scene,
  sections: Section[],
  seats: Seat[],
  loges: Loge[],
  opts: { maxAniso: number; mobile: boolean },
): Stadium {
  const surround = new THREE.Mesh(new THREE.PlaneGeometry(140, 104), new THREE.MeshStandardMaterial({ color: '#163a22', roughness: 1 }));
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.03;
  scene.add(surround);

  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(115, 78), new THREE.MeshStandardMaterial({ map: pitchTexture(opts.maxAniso), roughness: 0.95 }));
  pitch.rotation.x = -Math.PI / 2;
  scene.add(pitch);

  // Buts
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25 });
  for (const side of [-1, 1]) {
    const x = side * (PITCH.length / 2);
    const goal = new THREE.Group();
    for (const z of [-3.66, 3.66]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.44, 8), white);
      post.position.set(x, 1.22, z);
      goal.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.44, 8), white);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(x, 2.44, 0);
    goal.add(bar);
    const net = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2.44, 7.32),
      new THREE.MeshBasicMaterial({ color: '#dfe6f2', wireframe: true, transparent: true, opacity: 0.18 }),
    );
    net.position.set(x + side * 1, 1.22, 0);
    goal.add(net);
    scene.add(goal);
  }

  // Panneaux LED autour du terrain
  const led = ledTexture();
  scene.add(new THREE.Mesh(ringWall(0.6, 0.1, 1.0, 360, 14), new THREE.MeshBasicMaterial({ map: led, side: THREE.DoubleSide })));
  led.repeat.set(1, 1);

  // Sous-couche continue (allées) + sections cliquables
  const underMat = new THREE.MeshStandardMaterial({ color: '#0d1119', roughness: 0.95, side: THREE.DoubleSide });
  for (const tier of TIERS) {
    scene.add(new THREE.Mesh(steppedGeometry(tier, 0, Math.PI * 2, 220, 0.04), underMat));
  }

  const sectionMeshes: THREE.Mesh[] = [];
  const meshBySection = new Map<Section, THREE.Mesh>();
  for (const s of sections) {
    const mat = new THREE.MeshStandardMaterial({
      color: '#1a2030',
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(CATEGORIES[s.category].color),
      emissiveIntensity: 0,
    });
    const mesh = new THREE.Mesh(steppedGeometry(s.tier, s.thetaA, s.thetaB, 12), mat);
    mesh.userData.section = s;
    sectionMeshes.push(mesh);
    meshBySection.set(s, mesh);
    scene.add(mesh);
  }

  // Coursive entre anneaux, mur arrière, façade, toit
  const lower = TIERS[0];
  const upper = TIERS[1];
  const structMat = new THREE.MeshStandardMaterial({ color: '#121722', roughness: 0.8, metalness: 0.2, side: THREE.DoubleSide });
  scene.add(new THREE.Mesh(ringSurface(tierBack(lower), upper.base, upper.d0, upper.base), structMat));
  const upperTopY = tierTop(upper) + BACKWALL;
  const FACADE_D = tierBack(upper) + 2.6;
  const ROOF_OUT_Y = upperTopY + 3.5;
  const ROOF_IN_Y = ROOF_OUT_Y + 3;
  const ROOF_IN_D = 14; // le toit couvre presque toutes les tribunes
  scene.add(new THREE.Mesh(ringSurface(tierBack(upper), upperTopY, FACADE_D, upperTopY), structMat));
  const exterior = buildExterior(scene, { facadeD: FACADE_D, topY: ROOF_OUT_Y, roofInD: ROOF_IN_D, roofInY: ROOF_IN_Y, mobile: opts.mobile, maxAniso: opts.maxAniso });

  // Anneaux lumineux
  scene.add(ringTube(ROOF_IN_D, ROOF_IN_Y - 0.3, 0.35, '#eaf1ff', 2.2));
  // Anneau de panneaux LED publicitaires entre les deux tribunes
  const ledRing = ledTexture();
  const ledRingMat = new THREE.MeshBasicMaterial({ map: ledRing, side: THREE.DoubleSide, color: new THREE.Color('#ffffff').multiplyScalar(1.3) });
  scene.add(new THREE.Mesh(ringWall(upper.d0 - 0.12, upper.base + 0.3, upper.base + 2.3, 360, 22), ledRingMat));

  // Tribune d’honneur : loges VIP vitrées entre les deux anneaux et loge présidentielle au centre
  const VIP_HALF = 0.2;
  const logeTex = logeTexture();
  const vipWall = (d: number, y0: number, y1: number, ta: number, tb: number, uRepeat: number) => {
    const g = new GeoBuilder();
    const n = 60;
    for (let k = 0; k < n; k++) {
      const t0 = ta + ((tb - ta) * k) / n;
      const t1 = ta + ((tb - ta) * (k + 1)) / n;
      g.quad(P(t0, d, y0), P(t1, d, y0), P(t1, d, y1), P(t0, d, y1), [(k / n) * uRepeat, 0, ((k + 1) / n) * uRepeat, 1]);
    }
    return g.build();
  };
  // Fond sombre derrière les loges, puis une vitre éclairée cliquable par loge
  scene.add(
    new THREE.Mesh(
      vipWall(tierBack(lower) + 0.25, upper.base, upper.y0 - 0.3, Math.PI / 2 - VIP_HALF, Math.PI / 2 + VIP_HALF, 1),
      new THREE.MeshStandardMaterial({ color: '#15171c', side: THREE.DoubleSide }),
    ),
  );
  const logeMeshes: THREE.Mesh[] = [];
  const meshByLoge = new Map<Loge, THREE.Mesh>();
  for (const l of loges) {
    const mat = new THREE.MeshStandardMaterial({ map: logeTex, emissiveMap: logeTex, emissive: '#ffffff', emissiveIntensity: 1, roughness: 0.2, metalness: 0.3, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(vipWall(tierBack(lower) + 0.1, upper.base + 0.15, upper.y0 - 0.5, l.thetaA, l.thetaB, 1), mat);
    mesh.userData.loge = l;
    logeMeshes.push(mesh);
    meshByLoge.set(l, mesh);
    scene.add(mesh);
  }
  const paintLoge = (l: Loge, ui: SectionState) => {
    const mat = meshByLoge.get(l)!.material as THREE.MeshStandardMaterial;
    const base = l.status === 'sold' ? 0.18 : 1;
    mat.emissive.set(ui === 'selected' ? '#ffd36b' : l.status === 'cart' ? '#8fd6ff' : '#ffffff');
    mat.emissiveIntensity = ui === 'selected' ? 1.9 : ui === 'hover' ? Math.max(base, 0.5) * 1.6 : base;
  };
  loges.forEach((l) => paintLoge(l, 'none'));

  // Bandeau doré qui délimite la tribune d’honneur
  const gold = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e3b24f').multiplyScalar(1.6) });
  scene.add(new THREE.Mesh(vipWall(lower.d0 - 0.05, 0.9, 1.15, Math.PI / 2 - VIP_HALF, Math.PI / 2 + VIP_HALF, 1), gold));
  scene.add(new THREE.Mesh(vipWall(tierBack(lower) + 0.05, upper.y0 - 0.45, upper.y0 - 0.2, Math.PI / 2 - VIP_HALF, Math.PI / 2 + VIP_HALF, 1), gold));
  // plafond des loges, sous l’anneau supérieur
  {
    const g = new GeoBuilder();
    const n = 60;
    for (let k = 0; k < n; k++) {
      const t0 = Math.PI / 2 - VIP_HALF + (2 * VIP_HALF * k) / n;
      const t1 = Math.PI / 2 - VIP_HALF + (2 * VIP_HALF * (k + 1)) / n;
      g.quad(P(t0, tierBack(lower), upper.y0 - 0.2), P(t1, tierBack(lower), upper.y0 - 0.2), P(t1, upper.d0, upper.y0 - 0.2), P(t0, upper.d0, upper.y0 - 0.2));
    }
    scene.add(new THREE.Mesh(g.build(), new THREE.MeshStandardMaterial({ color: '#1a1d24', side: THREE.DoubleSide })));
  }
  // Loge présidentielle : avancée vitrée au centre
  {
    const [x, , z] = P(Math.PI / 2, tierBack(lower) - 0.9, 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(14, 3.6, 2), [
      new THREE.MeshStandardMaterial({ color: '#1a1d24' }),
      new THREE.MeshStandardMaterial({ color: '#1a1d24' }),
      new THREE.MeshStandardMaterial({ color: '#1a1d24' }),
      new THREE.MeshStandardMaterial({ color: '#1a1d24' }),
      new THREE.MeshStandardMaterial({ map: presTexture(), emissive: '#ffffff', emissiveMap: presTexture(), emissiveIntensity: 1 }),
      new THREE.MeshStandardMaterial({ color: '#1a1d24' }),
    ]);
    box.position.set(x, upper.base + 1.9, z);
    box.lookAt(0, upper.base + 1.9, 0);
    scene.add(box);
  }

  // Écrans géants suspendus sous le toit, aux deux extrémités
  const screenTex = screenTexture();
  for (const t of [0, Math.PI]) {
    const [x, , z] = P(t, ROOF_IN_D + 6, 0);
    const scr = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 0.6), [
      ...Array(4).fill(new THREE.MeshStandardMaterial({ color: '#15181f' })),
      new THREE.MeshBasicMaterial({ map: screenTex, color: new THREE.Color('#ffffff').multiplyScalar(1.2) }),
      new THREE.MeshStandardMaterial({ color: '#15181f' }),
    ]);
    scr.position.set(x, ROOF_IN_Y - 6, z);
    scr.lookAt(0, ROOF_IN_Y - 9, 0);
    scene.add(scr);
  }

  // Projecteurs sous le toit
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff').multiplyScalar(3) });
  for (const t of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    const [x, , z] = P(t, ROOF_IN_D + 2, 0);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(6, 0.6, 2), lampMat);
    lamp.position.set(x, ROOF_IN_Y - 1, z);
    lamp.lookAt(0, ROOF_IN_Y - 1, 0);
    scene.add(lamp);
    const spot = new THREE.SpotLight('#f2f6ff', 1.5, 0, 0.75, 0.7, 0);
    spot.position.set(x, ROOF_IN_Y - 1.5, z);
    spot.target.position.set(x * 0.25, 0, z * 0.25);
    scene.add(spot, spot.target);
  }
  scene.add(new THREE.HemisphereLight('#9fb4e6', '#0b0e15', 0.9));
  const moon = new THREE.DirectionalLight('#c9d6ff', 0.6);
  moon.position.set(-80, 140, 60);
  scene.add(moon);

  // Sièges instanciés
  const base = new THREE.BoxGeometry(0.44, 0.09, 0.42);
  base.translate(0, 0.42, 0.03);
  const back = new THREE.BoxGeometry(0.44, 0.5, 0.07);
  back.translate(0, 0.66, -0.19);
  const seatGeo = mergeGeometries([base, back])!;
  const seatMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
  const seatMesh = new THREE.InstancedMesh(seatGeo, seatMat, seats.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (const s of seats) {
    dummy.position.set(s.x, s.y, s.z);
    dummy.lookAt(0, s.y, 0);
    dummy.updateMatrix();
    seatMesh.setMatrixAt(s.i, dummy.matrix);
    seatMesh.setColorAt(s.i, color.set('#000000'));
  }
  seatMesh.instanceMatrix.needsUpdate = true;
  scene.add(seatMesh);

  return {
    exterior,
    logeMeshes,
    setLogeState: paintLoge,
    logeEye(l) {
      const t = (l.thetaA + l.thetaB) / 2;
      const [x, , z] = P(t, tierBack(lower) - 0.6, 0); // sur le balcon, devant la vitre
      return new THREE.Vector3(x, upper.base + 1.75, z);
    },
    update(time) {
      exterior.update(time);
      ledRing.offset.x = -time * 0.02;
      led.offset.x = time * 0.015;
    },
    sectionMeshes,
    seatMesh,
    setSectionState(section, state) {
      const mat = meshBySection.get(section)!.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = state === 'selected' ? 0.55 : state === 'hover' ? 0.3 : 0;
    },
    seatEye(seat) {
      const v = new THREE.Vector3(seat.x, 0, seat.z);
      const back = v.clone().normalize().multiplyScalar(0.12);
      return v.add(back).setY(seat.y + 1.32);
    },
  };
}

// Extérieur du stade, d'après des photos du Stade Abdoulaye Wade (Diamniadio) :
// volume en « coussin » bombé, peau de lames métalliques horizontales éclairée en bandes LED
// vert / jaune / rouge (ou blanc), lettrage « STADE DU SENEGAL », rez-de-chaussée vitré,
// toit couleur bronze à panneaux radiaux, esplanade avec lampadaires, parkings solaires et autoroute.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { contour } from './data';

const TAU = Math.PI * 2;
export const PORTALS = 40;

export interface Exterior {
  update(time: number): void;
  setWhite(white: boolean): void;
}

interface Opts {
  facadeD: number; // pied de la façade
  topY: number; // hauteur du haut des tribunes / départ du toit
  roofInD: number;
  roofInY: number;
  mobile: boolean;
  maxAniso: number;
}

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return { cv, c: cv.getContext('2d')! };
}

function radialTexture() {
  const { cv, c } = canvas(128, 128);
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

function fadeTexture() {
  const { cv, c } = canvas(4, 128);
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  c.fillStyle = g;
  c.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(cv);
}

function roadTexture() {
  const { cv, c } = canvas(256, 64);
  c.fillStyle = '#16191f';
  c.fillRect(0, 0, 256, 64);
  c.fillStyle = 'rgba(255,255,255,0.7)';
  c.fillRect(0, 30, 120, 4);
  c.fillStyle = 'rgba(255,255,255,0.4)';
  c.fillRect(0, 2, 256, 2);
  c.fillRect(0, 60, 256, 2);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Vitrage du rez-de-chaussée : verre éclairé, montants sombres. */
function glazingTexture() {
  const { cv, c } = canvas(256, 64);
  const g = c.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, '#6b5a44');
  g.addColorStop(0.25, '#ffe2b8');
  g.addColorStop(1, '#fff3de');
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 64);
  c.fillStyle = '#1a1d24';
  for (let x = 0; x < 256; x += 32) c.fillRect(x, 0, 4, 64);
  c.fillRect(0, 0, 256, 8);
  c.fillRect(0, 34, 256, 2);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Panneaux radiaux du toit (bronze) avec joints. */
function roofTexture() {
  const { cv, c } = canvas(64, 256);
  c.fillStyle = '#7d5a40';
  c.fillRect(0, 0, 64, 256);
  const g = c.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(0,0,0,0.12)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 256);
  c.fillStyle = '#2b1e16';
  c.fillRect(0, 0, 3, 256);
  for (let y = 0; y < 256; y += 64) c.fillRect(0, y, 64, 2);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function signTexture() {
  const { cv, c } = canvas(2048, 512);
  c.clearRect(0, 0, 2048, 512);
  c.fillStyle = '#ffffff';
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.font = '700 190px Sora, Inter, Arial, sans-serif';
  c.fillText('STADE DU SENEGAL', 30, 230);
  c.font = '600 120px Sora, Inter, Arial, sans-serif';
  c.fillText('Me ABDOULAYE WADE', 70, 420);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function windowsTexture() {
  const { cv, c } = canvas(128, 128);
  c.fillStyle = '#0c0f15';
  c.fillRect(0, 0, 128, 128);
  for (let y = 8; y < 128; y += 20) {
    for (let x = 6; x < 128; x += 16) {
      if (Math.random() < 0.55) {
        c.fillStyle = Math.random() < 0.7 ? '#ffd9a1' : '#cfe0ff';
        c.fillRect(x, y, 9, 9);
      }
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Surface de révolution le long du contour. `profile` donne (d, y) pour v ∈ [0, 1]. */
function revolve(
  profile: (v: number) => THREE.Vector2,
  M: number,
  V: number,
  opts: { ta?: number; tb?: number; uRepeat?: number; flipU?: boolean; offset?: number } = {},
) {
  const ta = opts.ta ?? 0;
  const tb = opts.tb ?? TAU;
  const uRepeat = opts.uRepeat ?? 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const prof = Array.from({ length: V + 1 }, (_, j) => profile(j / V));
  for (let k = 0; k <= M; k++) {
    const t = ta + ((tb - ta) * k) / M;
    for (let j = 0; j <= V; j++) {
      const p = contour(t, prof[j].x + (opts.offset ?? 0));
      pos.push(p.x, prof[j].y, p.z);
      const u = (k / M) * uRepeat;
      uv.push(opts.flipU ? uRepeat - u : u, j / V);
    }
  }
  for (let k = 0; k < M; k++) {
    for (let j = 0; j < V; j++) {
      const a = k * (V + 1) + j;
      const b = (k + 1) * (V + 1) + j;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const flat = (dIn: number, dOut: number, y: number) => (v: number) => new THREE.Vector2(dIn + (dOut - dIn) * v, y);
const slope = (dIn: number, yIn: number, dOut: number, yOut: number) => (v: number) =>
  new THREE.Vector2(dIn + (dOut - dIn) * v, yIn + (yOut - yIn) * v);

function palmGeometries() {
  const trunk = new THREE.CylinderGeometry(0.22, 0.4, 9, 6);
  trunk.translate(0, 4.5, 0);
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const f = new THREE.PlaneGeometry(1.1, 4.6);
    f.rotateX(-Math.PI / 2);
    f.translate(0, 0, 2.3);
    f.rotateX(0.45 + (i % 2) * 0.2);
    f.rotateY((i / 9) * TAU);
    f.translate(0, 9, 0);
    fronds.push(f);
  }
  return { trunk, crown: mergeGeometries(fronds)! };
}

const FACADE_VERT = `
  varying vec2 vUv;
  varying vec3 vW;
  varying vec3 vN;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FACADE_FRAG = `
  uniform float uTime;
  uniform float uWhite;
  varying vec2 vUv;
  varying vec3 vW;
  varying vec3 vN;
  vec3 tri(float x) {
    vec3 g = vec3(0.0, 0.85, 0.32);
    vec3 y = vec3(1.0, 0.78, 0.04);
    vec3 r = vec3(1.0, 0.07, 0.08);
    float m = mod(x, 3.0);
    float f = smoothstep(0.45, 1.0, fract(m));
    if (m < 1.0) return mix(g, y, f);
    if (m < 2.0) return mix(y, r, f);
    return mix(r, g, f);
  }
  void main() {
    float v = vUv.y;
    // bandes de couleur qui tournent lentement autour du stade
    vec3 col = tri(vUv.x * 9.0 + uTime * 0.04);
    col = mix(col, vec3(0.5, 0.56, 0.68), uWhite);
    // lames horizontales
    float line = smoothstep(0.78, 1.0, abs(fract(vW.y * 1.35) - 0.5) * 2.0);
    float slat = 1.0 - 0.3 * line;
    // éclairage plus fort à mi-hauteur, plus doux en haut (le bombé qui s'enroule vers le toit)
    float prof = smoothstep(0.0, 0.18, v) * (1.0 - 0.75 * smoothstep(0.62, 1.0, v));
    float facing = 0.75 + 0.25 * clamp(vN.y * -0.5 + 0.7, 0.0, 1.0);
    vec3 c = col * slat * facing * (0.18 + 1.25 * prof);
    // reflet métallique argenté sur le haut
    c += vec3(0.10, 0.11, 0.13) * smoothstep(0.6, 1.0, v);
    gl_FragColor = vec4(c, 1.0);
  }`;

export function buildExterior(scene: THREE.Scene, o: Opts): Exterior {
  const F = o.facadeD;
  const M = o.mobile ? 260 : 480;
  const baseY = 6; // hauteur du rez-de-chaussée vitré
  const rollD = F - 4; // fin de l'enroulement de la façade vers le toit
  const rollY = o.topY + 2.6;

  // ---------- Ciel, étoiles, lumières de la ville ----------
  scene.background = new THREE.Color('#05070d');
  scene.fog = new THREE.FogExp2('#0b1020', 0.0011);
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1900, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vP;
          void main(){
            float h = clamp(vP.y, 0.0, 1.0);
            vec3 top = vec3(0.01, 0.018, 0.05);
            vec3 hor = vec3(0.06, 0.08, 0.16);
            vec3 c = mix(hor, top, pow(h, 0.45));
            c += vec3(0.12, 0.07, 0.04) * pow(1.0 - h, 12.0);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    ),
  );
  const starPos: number[] = [];
  for (let i = 0; i < 1600; i++) {
    const th = Math.random() * TAU;
    const ph = Math.random() * Math.PI * 0.42;
    starPos.push(1500 * Math.sin(ph) * Math.cos(th), 1500 * Math.cos(ph), 1500 * Math.sin(ph) * Math.sin(th));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#a9b8dc', size: 1.3, sizeAttenuation: false, fog: false })));

  const cityPos: number[] = [];
  const cityCol: number[] = [];
  const warm = [new THREE.Color('#ffcf8a'), new THREE.Color('#ffe9c4'), new THREE.Color('#9fc4ff')];
  for (let i = 0; i < 3000; i++) {
    const th = Math.random() * TAU;
    const r = 520 + Math.random() * 1000;
    cityPos.push(r * Math.cos(th), 0.5 + Math.random() * 5, r * Math.sin(th));
    const c = warm[i % 3];
    cityCol.push(c.r, c.g, c.b);
  }
  const cityGeo = new THREE.BufferGeometry();
  cityGeo.setAttribute('position', new THREE.Float32BufferAttribute(cityPos, 3));
  cityGeo.setAttribute('color', new THREE.Float32BufferAttribute(cityCol, 3));
  scene.add(new THREE.Points(cityGeo, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false })));

  // ---------- Sol, podium, esplanade ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3200, 3200), new THREE.MeshStandardMaterial({ color: '#0a0c10', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  scene.add(ground);

  const podium = new THREE.MeshStandardMaterial({ color: '#4b4e56', roughness: 0.8 });
  scene.add(new THREE.Mesh(revolve(flat(F - 2, F + 12, 0.8), M, 1), podium));
  scene.add(new THREE.Mesh(revolve(slope(F + 12, 0.8, F + 12.5, 0), M, 1), podium));
  const plazaOut = F + 70;
  scene.add(new THREE.Mesh(revolve(flat(F + 12.5, plazaOut, 0.01), M, 1), new THREE.MeshStandardMaterial({ color: '#33363d', roughness: 0.9 })));

  // Route circulaire et avenues
  const road = roadTexture();
  scene.add(new THREE.Mesh(revolve(flat(plazaOut + 2, plazaOut + 14, 0.02), M, 1, { uRepeat: 200 }), new THREE.MeshStandardMaterial({ map: road, roughness: 0.9 })));
  const avenueTex = road.clone();
  avenueTex.repeat.set(60, 1);
  avenueTex.needsUpdate = true;
  const avenueMat = new THREE.MeshStandardMaterial({ map: avenueTex, roughness: 0.9 });
  for (const angle of [Math.PI / 2, -Math.PI / 2, Math.PI]) {
    const start = (Math.abs(Math.cos(angle)) > 0.5 ? 63 : 45) + plazaOut + 14;
    const len = 1400;
    const av = new THREE.Mesh(new THREE.PlaneGeometry(len, 14), avenueMat);
    av.rotation.x = -Math.PI / 2;
    av.rotation.z = -angle;
    av.position.set(Math.cos(angle) * (start + len / 2), 0.02, Math.sin(angle) * (start + len / 2));
    scene.add(av);
  }

  // Autoroute avec traînées de phares
  const HW_Z = 45 + plazaOut + 70;
  const hw = new THREE.Mesh(new THREE.PlaneGeometry(3000, 26), new THREE.MeshStandardMaterial({ map: (() => { const t = road.clone(); t.repeat.set(120, 1); t.needsUpdate = true; return t; })(), roughness: 0.9 }));
  hw.rotation.x = -Math.PI / 2;
  hw.position.set(0, 0.03, HW_Z);
  scene.add(hw);
  const carCount = o.mobile ? 40 : 80;
  const carGeo = new THREE.BoxGeometry(7, 0.35, 0.5);
  const heads = new THREE.InstancedMesh(carGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4dc').multiplyScalar(2.5), fog: false }), carCount);
  const tails = new THREE.InstancedMesh(carGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a1f').multiplyScalar(2.5), fog: false }), carCount);
  const carSeed = Array.from({ length: carCount }, (_, i) => ({ off: Math.random() * 3000, speed: 40 + Math.random() * 30, lane: (i % 2) * 4 }));
  scene.add(heads, tails);

  // Bâtiments bas au loin
  const winTex = windowsTexture();
  const bldMat = new THREE.MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: '#ffffff', emissiveIntensity: 0.8, roughness: 0.9 });
  for (let i = 0; i < 12; i++) {
    const w = 30 + Math.random() * 50;
    const h = 8 + Math.random() * 18;
    const dd = 20 + Math.random() * 30;
    const g = new THREE.BoxGeometry(w, h, dd);
    const b = new THREE.Mesh(g, bldMat);
    const side = i < 6 ? -1 : 1;
    b.position.set(-520 + (i % 6) * 200 + Math.random() * 40, h / 2, side * (560 + Math.random() * 140));
    scene.add(b);
  }

  // Parkings : grande nappe d'ombrières solaires (est) et petite (ouest)
  const lot = new THREE.MeshStandardMaterial({ color: '#15181e', roughness: 0.95 });
  const panelMat = new THREE.MeshStandardMaterial({ color: '#22355c', roughness: 0.3, metalness: 0.6, emissive: '#0b1530', emissiveIntensity: 0.5 });
  const canopyGeo = new THREE.BoxGeometry(8, 0.25, 30);
  const mats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const addLot = (x0: number, side: number, rows: number, cols: number) => {
    const w = rows * 14 + 20;
    const lotMesh = new THREE.Mesh(new THREE.PlaneGeometry(w, cols * 34 + 20), lot);
    lotMesh.rotation.x = -Math.PI / 2;
    lotMesh.position.set(x0 + (side * w) / 2, 0.015, 0);
    scene.add(lotMesh);
    for (let r = 0; r < rows; r++) {
      for (let s = 0; s < cols; s++) {
        dummy.position.set(x0 + side * (12 + r * 14), 3.8, (s - (cols - 1) / 2) * 34);
        dummy.rotation.set(0, 0, side * 0.15);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
      }
    }
  };
  addLot(63 + plazaOut + 18, 1, o.mobile ? 10 : 16, 7);
  addLot(-(63 + plazaOut + 18), -1, 6, 5);
  const canopyMesh = new THREE.InstancedMesh(canopyGeo, panelMat, mats.length);
  mats.forEach((m, i) => canopyMesh.setMatrixAt(i, m));
  scene.add(canopyMesh);

  // ---------- Rez-de-chaussée vitré ----------
  const glazing = glazingTexture();
  scene.add(
    new THREE.Mesh(
      revolve((v) => new THREE.Vector2(F - 1.5, 0.8 + v * (baseY - 0.8)), M, 1, { uRepeat: 220 }),
      new THREE.MeshStandardMaterial({ map: glazing, emissiveMap: glazing, emissive: '#ffffff', emissiveIntensity: 0.85, roughness: 0.3, metalness: 0.2, side: THREE.DoubleSide }),
    ),
  );
  // Sous-face du débord au-dessus du vitrage
  scene.add(new THREE.Mesh(revolve(flat(F - 1.5, F + 0.6, baseY), M, 1), new THREE.MeshStandardMaterial({ color: '#2a2d34', side: THREE.DoubleSide })));

  // ---------- Façade en coussin ----------
  const curve = new THREE.SplineCurve([
    new THREE.Vector2(F + 0.6, baseY),
    new THREE.Vector2(F + 4.2, baseY + 7),
    new THREE.Vector2(F + 6.2, baseY + 15),
    new THREE.Vector2(F + 5.6, o.topY - 8),
    new THREE.Vector2(F + 2.6, o.topY - 0.5),
    new THREE.Vector2(F - 0.8, rollY - 0.4),
    new THREE.Vector2(rollD, rollY),
  ]);
  const profile = (v: number) => curve.getPoint(v);
  const facadeMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uWhite: { value: 0 } },
    vertexShader: FACADE_VERT,
    fragmentShader: FACADE_FRAG,
    side: THREE.DoubleSide,
  });
  scene.add(new THREE.Mesh(revolve(profile, M, 32), facadeMat));

  // Lettrage sur les deux grandes façades
  const signMat = new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true, depthWrite: false, color: new THREE.Color('#ffffff').multiplyScalar(1.6), side: THREE.DoubleSide });
  const signProfile = (v: number) => curve.getPoint(0.16 + v * 0.34);
  for (const tc of [Math.PI / 2, -Math.PI / 2]) {
    scene.add(new THREE.Mesh(revolve(signProfile, 40, 8, { ta: tc + 0.03, tb: tc + 0.33, flipU: true, offset: 0.25 }), signMat));
  }

  // Halo au pied de la façade
  const glowMat = new THREE.MeshBasicMaterial({ map: fadeTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: '#ffffff', opacity: 0.35 });
  scene.add(new THREE.Mesh(revolve(flat(F + 2, F + 18, 0.86), M, 1), glowMat));

  // ---------- Toit : panneaux bronze, sous-face acier clair, fermes radiales ----------
  const roofTex = roofTexture();
  roofTex.anisotropy = o.maxAniso;
  const roofProfile = slope(o.roofInD, o.roofInY, rollD, rollY);
  scene.add(new THREE.Mesh(revolve(roofProfile, M, 4, { uRepeat: 220 }), new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide, emissive: '#3a2618', emissiveIntensity: 0.5 })));
  scene.add(
    new THREE.Mesh(
      revolve(slope(o.roofInD + 0.3, o.roofInY - 0.5, rollD, rollY - 0.5), M, 4),
      new THREE.MeshStandardMaterial({ color: '#b9c1cc', roughness: 0.55, metalness: 0.5, side: THREE.DoubleSide, emissive: '#2a3140', emissiveIntensity: 0.6 }),
    ),
  );
  const trussCount = 120;
  const trusses = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 1.6, 1), new THREE.MeshStandardMaterial({ color: '#d5dbe3', metalness: 0.6, roughness: 0.35 }), trussCount);
  for (let k = 0; k < trussCount; k++) {
    const t = (k / trussCount) * TAU;
    const a = contour(t, o.roofInD + 0.5);
    const b = contour(t, rollD);
    dummy.position.set((a.x + b.x) / 2, (o.roofInY + rollY) / 2 - 1.4, (a.z + b.z) / 2);
    dummy.lookAt(b.x, rollY - 1.4, b.z);
    dummy.scale.set(1, 1, Math.hypot(b.x - a.x, b.z - a.z, rollY - o.roofInY));
    dummy.updateMatrix();
    trusses.setMatrixAt(k, dummy.matrix);
  }
  scene.add(trusses);

  // ---------- Lumières de l'esplanade ----------
  const pool = radialTexture();
  const poolGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const doorPools = new THREE.InstancedMesh(
    poolGeo,
    new THREE.MeshBasicMaterial({ map: pool, color: '#ffbf73', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }),
    PORTALS,
  );
  for (let k = 0; k < PORTALS; k++) {
    const p = contour(((k + 0.5) / PORTALS) * TAU, F + 3);
    dummy.position.set(p.x, 0.87, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(12, 1, 12);
    dummy.updateMatrix();
    doorPools.setMatrixAt(k, dummy.matrix);
  }
  scene.add(doorPools);

  const lampSpots: { x: number; z: number }[] = [];
  for (const [dd, n] of [
    [F + 26, 60],
    [F + 50, 76],
  ] as const) {
    for (let k = 0; k < n; k++) lampSpots.push(contour((k / n) * TAU, dd));
  }
  const pole = new THREE.CylinderGeometry(0.12, 0.16, 10, 6).translate(0, 5, 0);
  const head = new THREE.BoxGeometry(1.4, 0.35, 0.6).translate(0, 10.1, 0);
  const poles = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: '#2b313c', metalness: 0.6, roughness: 0.4 }), lampSpots.length);
  const lampHeads = new THREE.InstancedMesh(head, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0d2').multiplyScalar(2.4) }), lampSpots.length);
  const lampPools = new THREE.InstancedMesh(
    poolGeo,
    new THREE.MeshBasicMaterial({ map: pool, color: '#ffe0b0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4 }),
    lampSpots.length,
  );
  lampSpots.forEach((p, k) => {
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, Math.atan2(p.x, p.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(k, dummy.matrix);
    lampHeads.setMatrixAt(k, dummy.matrix);
    dummy.position.y = 0.05;
    dummy.scale.set(20, 1, 20);
    dummy.updateMatrix();
    lampPools.setMatrixAt(k, dummy.matrix);
  });
  scene.add(poles, lampHeads, lampPools);

  // Quelques palmiers sur l'esplanade
  const { trunk, crown } = palmGeometries();
  const palmSpots: { x: number; z: number }[] = [];
  const ringCount = o.mobile ? 30 : 48;
  for (let k = 0; k < ringCount; k++) palmSpots.push(contour(((k + 0.5) / ringCount) * TAU, F + 38));
  const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 1 }), palmSpots.length);
  const crowns = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: '#2d6a3a', roughness: 0.8, side: THREE.DoubleSide }), palmSpots.length);
  palmSpots.forEach((p, i) => {
    const s = 0.8 + ((i * 37) % 10) / 20;
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(((i % 5) - 2) * 0.03, i * 1.7, ((i % 3) - 1) * 0.04);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crowns.setMatrixAt(i, dummy.matrix);
  });
  scene.add(trunks, crowns);

  // ---------- Animation ----------
  let whiteTarget = 0;
  const glowTri = new THREE.Color('#ffd27a');
  const glowWhite = new THREE.Color('#cfdcff');
  return {
    setWhite(white) {
      whiteTarget = white ? 1 : 0;
    },
    update(time) {
      const u = facadeMat.uniforms;
      u.uTime.value = time;
      u.uWhite.value += (whiteTarget - u.uWhite.value) * 0.05;
      glowMat.color.copy(glowTri).lerp(glowWhite, u.uWhite.value);
      for (let i = 0; i < carCount; i++) {
        const c = carSeed[i];
        const x = ((c.off + time * c.speed) % 3000) - 1500;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(x, 0.6, HW_Z - 3 - c.lane);
        dummy.updateMatrix();
        heads.setMatrixAt(i, dummy.matrix);
        dummy.position.set(-x, 0.6, HW_Z + 3 + c.lane);
        dummy.updateMatrix();
        tails.setMatrixAt(i, dummy.matrix);
      }
      heads.instanceMatrix.needsUpdate = true;
      tails.instanceMatrix.needsUpdate = true;
    },
  };
}

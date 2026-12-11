// Données du match, catégories de places et génération procédurale des sièges.

export type CategoryId = 'vip' | 'tribune' | 'populaire';

export interface Category {
  id: CategoryId;
  label: string;
  price: number;
  color: string;
  desc: string;
}

export const CATEGORIES: Record<CategoryId, Category> = {
  vip: { id: 'vip', label: 'VIP', price: 50000, color: '#e8394a', desc: 'Tribune d’honneur au centre : sièges rembourrés, accès au salon VIP et aux loges' },
  tribune: { id: 'tribune', label: 'Tribune', price: 10000, color: '#1fae5b', desc: 'Latérales, vue dégagée' },
  populaire: { id: 'populaire', label: 'Populaire', price: 2000, color: '#3d8bd9', desc: 'Virages et anneau supérieur' },
};

// Match de démonstration (billetterie fictive).
export const EVENT = {
  competition: 'Match de qualification',
  home: 'Sénégal',
  away: 'Côte d’Ivoire',
  homeCode: 'SEN',
  awayCode: 'CIV',
  date: 'Samedi 27 mars 2027',
  time: '20:00',
  stadium: 'Stade Abdoulaye Wade',
  city: 'Diamniadio',
};

export const PITCH = { length: 105, width: 68 };

// Le contour du stade est une « super-ellipse » (rectangle aux coins arrondis).
// d = distance vers l’extérieur depuis le bord intérieur des tribunes.
const A0 = 63;
const B0 = 45;
const EXP = 2 / 4;

export function contour(theta: number, d: number): { x: number; z: number } {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return {
    x: (A0 + d) * Math.sign(c) * Math.pow(Math.abs(c), EXP),
    z: (B0 + d) * Math.sign(s) * Math.pow(Math.abs(s), EXP),
  };
}

export interface Tier {
  id: 1 | 2;
  label: string;
  d0: number; // début (côté terrain)
  y0: number; // hauteur du premier rang
  base: number; // pied du mur avant
  rows: number;
  rowDepth: number;
  rowRise: number;
}

const LOWER: Tier = { id: 1, label: 'Anneau inférieur', d0: 2, y0: 1.2, base: 0, rows: 26, rowDepth: 0.8, rowRise: 0.4 };
export const tierTop = (t: Tier) => t.y0 + (t.rows - 1) * t.rowRise;
export const tierBack = (t: Tier) => t.d0 + t.rows * t.rowDepth;
export const BACKWALL = 1.4;
const UPPER: Tier = {
  id: 2,
  label: 'Anneau supérieur',
  d0: tierBack(LOWER) + 3,
  y0: tierTop(LOWER) + BACKWALL + 4,
  base: tierTop(LOWER) + BACKWALL,
  rows: 24,
  rowDepth: 0.85,
  rowRise: 0.6,
};
export const TIERS: Tier[] = [LOWER, UPPER];

export const SECTIONS_PER_TIER = 40;
export const SEAT_SPACING = 0.5;
const AISLE = 0.6; // demi-largeur d’allée (m)

export type SeatStatus = 'free' | 'sold' | 'cart';

export interface Seat {
  i: number; // index global (instance)
  section: Section;
  row: number; // 1 = près du terrain
  num: number;
  theta: number; // angle sur le contour
  x: number;
  y: number;
  z: number;
  status: SeatStatus;
}

export interface Section {
  id: number;
  tier: Tier;
  category: CategoryId;
  thetaA: number;
  thetaB: number;
  rows: Seat[][];
  seats: Seat[];
}

export const freeCount = (s: Section) => s.seats.reduce((n, x) => n + (x.status === 'free' ? 1 : 0), 0);

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const angleDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function categoryFor(tier: Tier, theta: number): CategoryId {
  const nearMain = angleDiff(theta, Math.PI / 2) < 0.5;
  const honour = angleDiff(theta, Math.PI / 2) < 0.2; // tribune d’honneur, face à la ligne médiane
  const nearOpposite = angleDiff(theta, -Math.PI / 2) < 0.5;
  const behindGoal = Math.abs(Math.cos(theta)) > 0.9;
  if (tier.id === 1) {
    if (honour) return 'vip';
    if (nearMain) return 'tribune';
    return behindGoal ? 'populaire' : 'tribune';
  }
  return nearMain || nearOpposite ? 'tribune' : 'populaire';
}

// Table de longueur d’arc pour répartir les sièges régulièrement.
function arcTable(ta: number, tb: number, d: number, M = 48) {
  const pts = [{ ...contour(ta, d), t: ta }];
  const cum = [0];
  for (let k = 1; k <= M; k++) {
    const t = ta + ((tb - ta) * k) / M;
    const p = { ...contour(t, d), t };
    cum.push(cum[k - 1] + Math.hypot(p.x - pts[k - 1].x, p.z - pts[k - 1].z));
    pts.push(p);
  }
  return { pts, cum, L: cum[M] };
}

function pointAt(tab: ReturnType<typeof arcTable>, s: number) {
  let k = 1;
  while (k < tab.cum.length - 1 && tab.cum[k] < s) k++;
  const s0 = tab.cum[k - 1];
  const f = (s - s0) / (tab.cum[k] - s0 || 1);
  const a = tab.pts[k - 1];
  const b = tab.pts[k];
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, t: a.t + (b.t - a.t) * f };
}

export function generateSections(): { sections: Section[]; seats: Seat[] } {
  const rand = mulberry32(2027);
  const sections: Section[] = [];
  const seats: Seat[] = [];
  for (const tier of TIERS) {
    // Sections de même longueur d’arc (mesurée au milieu de l’anneau), la n°1 centrée sur la tribune principale.
    const mid = tier.d0 + (tier.rows * tier.rowDepth) / 2;
    const full = arcTable(Math.PI / 2, Math.PI / 2 + Math.PI * 2, mid, 2000);
    const thetaAt = (s: number) => {
      const k = Math.floor(s / full.L);
      const r = s - k * full.L;
      let j = 1;
      while (j < full.cum.length - 1 && full.cum[j] < r) j++;
      const f = (r - full.cum[j - 1]) / (full.cum[j] - full.cum[j - 1] || 1);
      return Math.PI / 2 + ((j - 1 + f) / 2000) * Math.PI * 2 + k * Math.PI * 2;
    };
    const len = full.L / SECTIONS_PER_TIER;
    for (let i = 0; i < SECTIONS_PER_TIER; i++) {
      const center = thetaAt(i * len);
      const section: Section = {
        id: tier.id * 100 + i + 1,
        tier,
        category: categoryFor(tier, center),
        thetaA: thetaAt((i - 0.5) * len + AISLE),
        thetaB: thetaAt((i + 0.5) * len - AISLE),
        rows: [],
        seats: [],
      };
      const soldRate = section.category === 'vip' ? 0.15 + rand() * 0.3 : 0.2 + rand() * 0.55;

      for (let r = 0; r < tier.rows; r++) {
        const d = tier.d0 + r * tier.rowDepth + tier.rowDepth * 0.55;
        const y = tier.y0 + r * tier.rowRise;
        const tab = arcTable(section.thetaA, section.thetaB, d);
        const n = Math.max(4, Math.floor((tab.L - 0.5) / SEAT_SPACING) + 1);
        const offset = (tab.L - (n - 1) * SEAT_SPACING) / 2;
        const row: Seat[] = [];
        for (let k = 0; k < n; k++) {
          const p = pointAt(tab, offset + k * SEAT_SPACING);
          const seat: Seat = {
            i: seats.length,
            section,
            row: r + 1,
            num: k + 1,
            theta: p.t,
            x: p.x,
            y,
            z: p.z,
            status: rand() < soldRate ? 'sold' : 'free',
          };
          row.push(seat);
          seats.push(seat);
          section.seats.push(seat);
        }
        section.rows.push(row);
      }
      sections.push(section);
    }
  }
  return { sections, seats };
}

// ---------- Loges VIP ----------
// 12 loges vitrées entre les deux anneaux, au-dessus de la tribune d’honneur,
// de part et d’autre de la loge présidentielle (non réservable).
export interface Loge {
  id: number; // 1 à 12
  thetaA: number;
  thetaB: number;
  status: SeatStatus;
}

export const LOGE = {
  count: 12,
  capacity: 12,
  price: 1500000,
  services: [
    '12 places rembourrées avec balcon privé face au terrain',
    'Salon climatisé avec écran',
    'Buffet et boissons pendant tout le match',
    'Accès au salon VIP et entrée dédiée',
    '2 places de parking réservées',
  ],
};

/** Angle sur le contour (côté tribune principale, z > 0) pour une abscisse x donnée. */
export function thetaForX(x: number, d: number) {
  const a = A0 + d;
  const c = Math.sign(x) * Math.pow(x / a, 2);
  return Math.acos(Math.max(-1, Math.min(1, c)));
}

export function generateLoges(): Loge[] {
  const d = tierBack(LOWER);
  const X_IN = 8; // la loge présidentielle occupe le centre (-7 m à 7 m)
  const X_OUT = 38;
  const half = LOGE.count / 2;
  const w = (X_OUT - X_IN) / half;
  const rand = mulberry32(77);
  const loges: Loge[] = [];
  // numérotées de gauche à droite vues depuis le terrain (x décroissant)
  const spans: [number, number][] = [];
  for (let i = 0; i < half; i++) spans.push([X_OUT - i * w, X_OUT - (i + 1) * w + 0.4]);
  for (let i = 0; i < half; i++) spans.push([-X_IN - i * w - 0.4, -X_IN - (i + 1) * w]);
  spans.forEach(([x0, x1], i) => {
    loges.push({
      id: i + 1,
      thetaA: thetaForX(x0, d),
      thetaB: thetaForX(x1, d),
      status: rand() < 0.3 ? 'sold' : 'free',
    });
  });
  return loges;
}

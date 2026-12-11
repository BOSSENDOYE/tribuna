// Billets électroniques (démo) : création après paiement, QR code, affichage, impression,
// et sauvegarde dans le navigateur pour les retrouver à la prochaine visite.
import QRCode from 'qrcode';
import { CATEGORIES, EVENT, LOGE, type Loge, type Seat } from './data';
import { PORTALS } from './exterior';

export interface Ticket {
  id: string;
  order: string;
  kind: 'seat' | 'loge';
  holder: string;
  label: string; // « Tribune », « VIP », « Loge VIP »
  color: string;
  zone: string; // « Section 105 » ou « Loge VIP 3 »
  tier: string;
  row?: number;
  seat?: number;
  gate: string;
  admits: number;
  price: number;
  seatIndex?: number;
  logeId?: number;
  issuedAt: string;
}

const KEY = 'tribuna.tickets.v1';
const TAU = Math.PI * 2;

export function loadTickets(): Ticket[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveTickets(list: Ticket[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* stockage indisponible : les billets restent en mémoire */
  }
}

export const newOrderRef = () => 'TRB-' + Math.random().toString(36).slice(2, 8).toUpperCase();

/** Porte d’accès la plus proche du siège (le stade a 40 portes). */
export function gateFor(seat: Seat) {
  const f = (((seat.theta % TAU) + TAU) % TAU) / TAU;
  return `Porte ${Math.floor(f * PORTALS) + 1}`;
}

export function seatTicket(order: string, n: number, seat: Seat, holder: string): Ticket {
  const c = CATEGORIES[seat.section.category];
  return {
    id: `${order}-${String(n).padStart(2, '0')}`,
    order,
    kind: 'seat',
    holder,
    label: c.label,
    color: c.color,
    zone: `Section ${seat.section.id}`,
    tier: seat.section.tier.label,
    row: seat.row,
    seat: seat.num,
    gate: seat.section.category === 'vip' ? 'Entrée VIP' : gateFor(seat),
    admits: 1,
    price: c.price,
    seatIndex: seat.i,
    issuedAt: new Date().toISOString(),
  };
}

export function logeTicket(order: string, n: number, loge: Loge, holder: string): Ticket {
  return {
    id: `${order}-${String(n).padStart(2, '0')}`,
    order,
    kind: 'loge',
    holder,
    label: 'Loge VIP',
    color: '#ffd36b',
    zone: `Loge VIP ${loge.id}`,
    tier: 'Tribune d’honneur',
    gate: 'Entrée VIP',
    admits: LOGE.capacity,
    price: LOGE.price,
    logeId: loge.id,
    issuedAt: new Date().toISOString(),
  };
}

const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

function ticketHtml(t: Ticket) {
  const cells =
    t.kind === 'seat'
      ? `<div><span>Porte</span><b>${t.gate.replace('Porte ', '')}</b></div>
         <div><span>Section</span><b>${t.zone.replace('Section ', '')}</b></div>
         <div><span>Rang</span><b>${t.row}</b></div>
         <div><span>Siège</span><b>${t.seat}</b></div>`
      : `<div><span>Accès</span><b>VIP</b></div>
         <div><span>Loge</span><b>${t.logeId}</b></div>
         <div><span>Personnes</span><b>${t.admits}</b></div>
         <div><span>Services</span><b>Inclus</b></div>`;
  return `
  <article class="ticket" style="--tc:${t.color}">
    <div class="t-main">
      <div class="t-top">
        <span class="t-brand">TRIBUNA<span>.</span></span>
        <span class="t-cat">${esc(t.label)}</span>
      </div>
      <div class="t-comp">${esc(EVENT.competition)}</div>
      <div class="t-match">${esc(EVENT.home)} <i>vs</i> ${esc(EVENT.away)}</div>
      <div class="t-when">${esc(EVENT.date)} · ${esc(EVENT.time)} · ${esc(EVENT.stadium)}, ${esc(EVENT.city)}</div>
      <div class="t-grid">${cells}</div>
      <div class="t-foot">
        <div><span>Titulaire</span><b>${esc(t.holder)}</b></div>
        <div><span>${esc(t.tier)}</span><b>${fmt(t.price)}</b></div>
      </div>
    </div>
    <div class="t-stub">
      <canvas class="t-qr" data-id="${esc(t.id)}" width="132" height="132"></canvas>
      <div class="t-id">${esc(t.id)}</div>
      <div class="t-gate">${esc(t.gate)}</div>
    </div>
    <div class="t-void">BILLET DE DÉMONSTRATION — NON VALABLE</div>
  </article>`;
}

const payload = (t: Ticket) =>
  ['TRIBUNA-DEMO', t.id, t.zone, t.row ? `R${t.row}` : '', t.seat ? `S${t.seat}` : '', `x${t.admits}`, 'NON-VALABLE'].filter(Boolean).join('|');

export async function renderTickets(container: HTMLElement, list: Ticket[]) {
  container.innerHTML = list.length
    ? list.map(ticketHtml).join('')
    : '<p class="empty">Aucun billet pour l’instant.<br/>Choisissez une place, puis payez votre panier.</p>';
  const byId = new Map(list.map((t) => [t.id, t]));
  await Promise.all(
    [...container.querySelectorAll<HTMLCanvasElement>('canvas.t-qr')].map((cv) => {
      const t = byId.get(cv.dataset.id || '');
      return t ? QRCode.toCanvas(cv, payload(t), { width: 132, margin: 1, color: { dark: '#0b0e15', light: '#ffffff' } }) : null;
    }),
  );
}

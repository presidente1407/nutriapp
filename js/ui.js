// Piccole utilità di interfaccia condivise tra i moduli.
import { PASTI } from './nutrienti.js';

export const $ = (s, el = document) => el.querySelector(s);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const nomePasto = (k) => PASTI.find((p) => p.k === k)?.label ?? k;

export const nuovoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function pastoDefault() {
  const h = new Date().getHours();
  if (h < 11) return 'colazione';
  if (h < 15) return 'pranzo';
  if (h < 18) return 'spuntini';
  return 'cena';
}

export function dataBreve(iso) {
  const [y, m, g] = iso.split('-').map(Number);
  return new Date(y, m - 1, g).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('vis');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('vis'), 2500);
}

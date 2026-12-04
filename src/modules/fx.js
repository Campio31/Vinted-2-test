import { app } from '../state.js';
import { esc } from './core.js';

/* ---------- v94 : effets de fête (confettis, nouveau palier de trophée) ----------
   Purement visuels, jamais bloquants. Désactivés si le système demande moins d'animations. */
const calm = () => { try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const COLS = ['#E07B12', '#2F6FDE', '#1B7A46', '#D4A017', '#C2417A', '#7B5BD6'];

/** Pluie de confettis pendant ~2,5 s. */
export function confetti(n = 70) {
  if (calm() || typeof document === 'undefined' || !document.body) return null;
  const box = document.createElement('div'); box.className = 'cfx'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: n }, (_, i) => {
    const x = Math.random() * 100, dx = (Math.random() - 0.5) * 30, d = 1.6 + Math.random() * 1.2, w = 0.15 + Math.random() * 0.6, r = Math.round(Math.random() * 720 - 360);
    return `<i style="left:${x.toFixed(1)}vw;--dx:${dx.toFixed(1)}vw;--r:${r}deg;animation-duration:${d.toFixed(2)}s;animation-delay:${w.toFixed(2)}s;background:${COLS[i % COLS.length]}${i % 3 ? '' : ';border-radius:50%'}"></i>`;
  }).join('');
  document.body.appendChild(box); setTimeout(() => box.remove(), 3200);
  return box;
}
app.confetti = confetti;

/** Plein écran « Nouveau palier » : grande médaille, nom du palier et de la catégorie. Un tap ferme. */
export function tierFx(o) {
  if (typeof document === 'undefined' || !document.body) return null;
  const old = document.querySelector('.tfx'); if (old) old.remove();
  const box = document.createElement('div'); box.className = 'tfx' + (calm() ? ' calm' : ''); box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', o.title || '');
  box.innerHTML = `<div class="tfr"></div><div class="tfc"><div class="tvm big m${o.tier || 1}">${o.icon || ''}</div><small>${esc(t('Nouveau palier'))}</small><b>${esc(o.title || '')}</b><span>${esc(o.sub || '')}</span><button type="button" class="btn mint">${esc(t('Super !'))}</button></div>`;
  const close = () => { box.classList.add('out'); setTimeout(() => box.remove(), 250); };
  box.addEventListener('click', close);
  document.body.appendChild(box); confetti(90);
  setTimeout(close, 6000);
  return box;
}
app.tierFx = tierFx;

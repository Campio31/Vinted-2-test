import { app } from '../state.js';
import { esc, eur, fd, today } from './core.js';

/* ---------- v87 : mise en page commune des rapports PDF (Ventes du mois, Rapport fiscal) ----------
   En-tête Syno, grands chiffres, petits graphiques en SVG, tableaux à lignes alternées dont l'en-tête se répète
   sur chaque page, numéros de page (navigateurs qui gèrent les marges de page, comme Chrome). */
export const MARK = '<svg viewBox="0 0 104 104" width="34" height="34"><rect width="104" height="104" rx="22" fill="#111"/><rect x="12" y="68" width="80" height="18" rx="3" fill="#F1F2F4"/><rect x="18" y="46" width="68" height="18" rx="3" fill="#C9CBD0"/><rect x="32" y="14" width="58" height="18" rx="3" fill="#FF4A1C" transform="rotate(-12 62 24)"/></svg>';

/** Styles d'impression : format A4 et numéro de page en bas à droite. */
export const pageCSS = land => `<style>@page{size:A4${land ? ' landscape' : ''};margin:14mm 12mm 16mm;@bottom-right{content:"${t('Page')} " counter(page) " / " counter(pages);font-size:9px;color:#888}@bottom-left{content:"Syno";font-size:9px;color:#888}}</style>`;

/** En-tête : logo, nom du rapport, période et date d'édition. */
export const headHTML = (kind, label) => `<div class="rph">${MARK}<div><b>syno</b><span>${esc(kind)}</span></div><div class="rpm"><b>${esc(label)}</b><span>${t('édité le {d}', { d: fd(today()) })}</span></div></div>`;

/** Évolution face à la période d'avant : en %, ou en points pour un taux. */
export function delta(cur, prev, pts, lbl) {
  if (prev == null) return '';
  let v, txt;
  if (pts) { v = Math.round((cur - prev) * 100); txt = Math.abs(v) + ' ' + t('pts'); } else { if (!prev) return ''; v = Math.round((cur - prev) / Math.abs(prev) * 100); txt = Math.abs(v) + ' %'; }
  return `<i class="${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${v > 0 ? '↑' : v < 0 ? '↓' : '='} ${txt}</i><small>${esc(t('face à {m}', { m: lbl }))}</small>`;
}
/** Bandeau de grands chiffres : [{ l, v, d }]. */
export const kpis = L => `<div class="rk">${L.map(k => `<div><span>${esc(k.l)}</span><b>${k.v}</b>${k.d || ''}</div>`).join('')}</div>`;

/** Petit t-shirt « d'où vient chaque euro » : parts = [[libellé, montant, couleur]], rest = ce qui reste. */
let n0 = 0;
export function shirtSVG(ca, parts, rest) {
  const P = parts.filter(p => p[1] > 0.004), tot = Math.max(ca, P.reduce((s, p) => s + p[1], 0), 1), stack = (rest > 0 ? [[t('Il te reste'), rest, '#2E9E6B']] : []).concat(P.slice().reverse());
  const SH = 'M38 8 L48 4 Q60 16 72 4 L82 8 L112 26 L100 48 L88 41 L88 114 L32 114 L32 41 L20 48 L8 26 Z', id = 'rpsh' + (++n0);
  let y = 114; const bands = stack.map(([, v, c]) => { const h = v / tot * 110; y -= h; return `<rect x="0" y="${y.toFixed(2)}" width="120" height="${(h + .3).toFixed(2)}" fill="${c}"/>${h >= 14 ? `<text x="60" y="${(y + h / 2 + 4).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">${Math.round(v / (ca || 1) * 100)} %</text>` : ''}`; }).join('');
  const rows = [[t('Encaissé'), ca, ''], ...P.map(p => ['− ' + p[0], p[1], p[2]]), [rest >= 0 ? '= ' + t('Il te reste') : '= ' + t('Perte'), Math.abs(rest), rest >= 0 ? '#2E9E6B' : '#D64545']];
  return `<div class="rsh"><svg viewBox="0 0 120 120" width="96" height="96"><defs><clipPath id="${id}"><path d="${SH}"/></clipPath></defs><g clip-path="url(#${id})"><rect width="120" height="120" fill="#EEF0F2"/>${bands}</g><path d="${SH}" fill="none" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>
   <table class="rt rsl">${rows.map(([l, v, c], i) => `<tr${i === rows.length - 1 ? ' class="tt"' : ''}><td><i style="${c ? 'background:' + c : 'border:1.5px solid #111'}"></i>${esc(l)}</td><td>${eur(v)}</td></tr>`).join('')}</table></div>`;
}

/** Colonnes simples : cols = [{ l, v, tag }]. */
export function colsSVG(cols) {
  const W = 300, H = 120, mx = Math.max(1, ...cols.map(c => c.v)), w = W / cols.length;
  return `<svg class="rcol" viewBox="0 0 ${W} ${H}" width="100%" height="${H}">${cols.map((c, i) => { const h = c.v / mx * 78, x = i * w + w * .2, y = 96 - h; return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(w * .6).toFixed(1)}" height="${Math.max(h, c.v ? 2 : 0).toFixed(1)}" rx="3" fill="#111"/><text x="${(i * w + w / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#111">${esc(c.tag)}</text><text x="${(i * w + w / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#666">${esc(c.l)}</text>`; }).join('')}<line x1="0" x2="${W}" y1="96" y2="96" stroke="#ccc"/></svg>`;
}
/** Jauge (plafond) : pct de 0 à 1. */
export const gauge = pct => `<div class="rga"><i style="width:${Math.min(100, pct * 100).toFixed(1)}%;background:${pct >= .9 ? '#D64545' : pct >= .75 ? '#E0A23A' : '#2E9E6B'}"></i></div>`;
/** Tableau : en-tête répété sur chaque page, lignes alternées. */
export const table = (cls, head, body, foot) => `<table class="rl2 ${cls || ''}"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}${foot || ''}</tbody></table>`;   /* pas de tfoot : Chrome le répète sur chaque page */
export const DS = () => app.DS || ',';

import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const visibles = () => [...document.getElementById('dsh').children].filter(el => el.style.display !== 'none');
const cfg = p => { app.cfg = Object.assign({}, app.cfg, p); };
const strip = v => [...document.querySelectorAll(`#v-${v} > .tstrip [data-tool]`)].map(b => b.dataset.tool);

/* v72 : plus d'onglet Outils. Les outils sont en haut de Stock, Vente et Bilan, le 5e onglet est « Extension » ; le mode simple ou avancé se choisit dans les Réglages. */
describe('mode simple et avancé', () => {
  beforeAll(async () => { await demarrer(120); });

  it('chaque onglet a ses outils, dans les deux modes', async () => {
    const nav = await import('../src/modules/nav.js');
    for (const mode of ['avance', 'simple']) {
      cfg({ mode, onb: { statut: 'micro', canal: 'both', obj: 'vivre' } });
      nav.go('list'); expect(strip('list')).toEqual(['qr', 'vintage', 'fiches']);
      nav.go('sales'); expect(strip('sales')).toEqual(['live', 'colis', 'buyers']);
      nav.go('dash'); expect(strip('dash')).toEqual(['rapport', 'fisc', 'wrapped', 'trophees', 'lives']);
    }
    expect(app.toolsView().list.map(x => x.k)).toEqual(['qr', 'vintage', 'fiches', 'live', 'colis', 'buyers', 'rapport', 'fisc', 'wrapped', 'trophees', 'lives', 'vinted', 'tiktok']);
  });

  it('l\'onglet Extension : les deux extensions seulement', async () => {
    const { openTools } = await import('../src/modules/tools-index.js');
    openTools();
    expect(app.view).toBe('tools');
    expect([...document.querySelectorAll('#tv .tool')].map(b => b.dataset.tool)).toEqual(['vinted', 'tiktok']);
  });

  it('le mode simple ou avancé se choisit dans les Réglages', async () => {
    const nav = await import('../src/modules/nav.js');
    nav.go('set'); app.renderHelp();
    document.querySelector('#otc [data-omode="simple"]').click();
    expect(app.cfg.mode).toBe('simple');
    document.querySelector('#otc [data-omode="avance"]').click();
    expect(app.cfg.mode).toBe('avance');
  });
});
describe('écran « Aujourd\'hui »', () => {
  it('montre 4 cases, cohérentes avec le stock', async () => {
    const { todayData, todayHTML } = await import('../src/modules/simple-mode.js');
    const d = todayData();
    const h = document.createElement('div'); h.innerHTML = todayHTML();
    expect(h.querySelectorAll('.tdt')).toHaveLength(4);
    expect(d.toPub).toBe(app.P.filter(p => p.statut === 'Disponible' && !p.pub).length);
    expect(d.stale).toBeLessThanOrEqual(app.P.filter(p => p.statut === 'Disponible').length);
  });

  it('mode simple : seul « Aujourd\'hui » est visible, le bilan complet au clic', () => {
    cfg({ mode: 'simple' });
    app.renderDash();
    let v = visibles();
    expect(v.filter(el => el.classList.contains('tdy'))).toHaveLength(1);
    expect(v.filter(el => !el.classList.contains('tdy') && el.tagName !== 'BUTTON')).toHaveLength(0);
    document.querySelector('#dsh [data-td="full"]').click();
    v = visibles();
    expect(v.length).toBeGreaterThan(5);
    document.querySelector('#dsh [data-td="compact"]').click();
    expect(visibles().filter(el => !el.classList.contains('tdy') && el.tagName !== 'BUTTON')).toHaveLength(0);
  });

  /* v73 : en mode avancé, les tâches sont dans les cartes « À faire » sous les outils ; plus de carte du jour en haut du Bilan */
  it('mode avancé : pas de carte du jour en haut du Bilan, « À faire » sous les outils, le reste du bilan reste là', () => {
    cfg({ mode: 'avance' });
    app.renderDash(); app.renderAll();
    expect(document.querySelector('#dsh > .ap, #dsh > .tdy .tdg')).toBeNull();
    expect(document.querySelector('#v-dash > .tstrip + .todoh')).not.toBeNull();
    expect(visibles().length).toBeGreaterThan(5);
  });

  it('un compte avec du stock ne reçoit pas l\'accueil', async () => {
    await new Promise(r => setTimeout(r, 1500));
    expect(document.getElementById('welcome').hidden).toBe(true);
  });
});

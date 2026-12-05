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
      nav.go('dash'); expect(strip('dash')).toEqual(['rapport', 'wrapped', 'trophees', 'lives', 'setup']);
    }
    expect(app.toolsView().list.map(x => x.k)).toEqual(['qr', 'vintage', 'fiches', 'live', 'colis', 'buyers', 'rapport', 'wrapped', 'trophees', 'lives', 'setup', 'vinted', 'tiktok']);
  });

  it('l\'onglet Extension : les deux extensions seulement', async () => {
    const { openTools } = await import('../src/modules/tools-index.js');
    openTools();
    expect(app.view).toBe('tools');
    expect([...document.querySelectorAll('#tv .tool')].map(b => b.dataset.tool)).toEqual(['vinted', 'tiktok']);
  });

  /* v74 : plus de choix mode simple ou avancé dans les Réglages : le Bilan complet s'affiche toujours */
  it('les Réglages n\'ont plus le choix mode simple ou avancé', async () => {
    const nav = await import('../src/modules/nav.js');
    nav.go('set'); app.renderHelp();
    expect(document.querySelector('#v-set [data-omode]')).toBeNull();
    expect(document.querySelector('#tutc [data-owel]')).not.toBeNull();
  });
});
describe('Bilan complet, sans « Aujourd\'hui » (v74)', () => {
  it('dans les deux modes, le Bilan complet s\'affiche directement, avec les onglets', async () => {
    const nav = await import('../src/modules/nav.js');
    for (const mode of ['simple', 'avance']) {
      cfg({ mode }); nav.go('dash'); app.renderDash();
      expect(document.querySelector('#dsh .tdt, #dsh [data-td="full"], #dsh [data-td="compact"]'), mode).toBeNull();
      expect(document.querySelector('#dsh > .ap'), mode).toBeNull();
      expect(document.getElementById('per').style.display, mode).toBe('');
      expect(document.querySelectorAll('#per .btabs [data-bt]').length, mode).toBe(8);   /* v76 : + « En cours » ; v82 : + Vinted et TikTok ; v86 : + Fiscal */
      expect(visibles().length, mode).toBeGreaterThan(5);
    }
    expect(document.querySelector('#v-dash > .tstrip .tdo')).not.toBeNull();
  });

  it('un compte avec du stock ne reçoit pas l\'accueil', async () => {
    await new Promise(r => setTimeout(r, 1500));
    expect(document.getElementById('welcome').hidden).toBe(true);
  });
});

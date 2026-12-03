import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const card = k => document.querySelector(`#dsh .card.bgr[data-bk="${k}"]`);
beforeAll(async () => {
  await demarrer(120);
  const nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
  app.period = 0; nav.go('dash'); app.renderDash();
});

describe('v84 : pastilles, qualité des achats, Finance', () => {
  it('« Délai avant la vente par catégorie » et « Valeur du stock » se classent par catégorie, marque ou taille', () => {
    for (const [k, ls, sel] of [['Délai avant la vente par catégorie', 'dlyBy', '.hb[data-dg^="marque|"]'], ['Valeur du stock par catégorie', 'valBy', '.tm > div[data-ds^="marque|"]']]) {
      card(k).querySelector(`[data-csb="${ls}|marque"]`).click();
      expect(card(k).querySelector(`[data-csb="${ls}|marque"]`).classList.contains('on'), k).toBe(true);
      expect(card(k).querySelectorAll(sel).length, k).toBeGreaterThan(0);
      localStorage.removeItem(ls);
    }
    app.renderDash();
  });
  it('qualité des achats : une barre par mois d\'achat, avec une légende claire', () => {
    const c = card('cohorte'); expect(c.closest('.bgrid.bt-s')).toBeTruthy();
    expect(c.querySelectorAll('.qrow .qb').length).toBeGreaterThan(0);
    expect(c.querySelectorAll('.qlg span')).toHaveLength(5);
  });
  it('Finance : « Par plateforme » avant « Bénéfice cumulé du mois » ; 4 barres par mois dans « Ce qu\'il te reste vraiment »', () => {
    const ks = [...document.querySelectorAll('#dsh .bgrid.bt-m > .card.bgr')].map(c => c.dataset.bk);
    expect(ks.indexOf('Par plateforme')).toBeLessThan(ks.indexOf('Bénéfice cumulé du mois'));
    const c = card('Ce qu\'il te reste vraiment');
    expect(c.querySelectorAll('.mo > div')).toHaveLength(12);
    expect(c.querySelectorAll('.mo > div:first-child .pair.q4 i')).toHaveLength(4);
    expect(c.querySelectorAll('.lgd.mql span')).toHaveLength(4);
  });
});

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

describe('v83 : nouveaux graphiques', () => {
  it('Finance : « Ce qu\'il te reste vraiment », 12 mois avec chiffre clé et phrase', () => {
    const c = card('Ce qu\'il te reste vraiment'); expect(c.closest('.bgrid.bt-m')).toBeTruthy();
    expect(c.querySelectorAll('.mo > div')).toHaveLength(12); expect(c.querySelector('.ckey')).not.toBeNull(); expect(c.querySelector('.csay')).not.toBeNull();
  });
  it('Activité : mises en ligne face aux ventes, délai par catégorie', () => {
    expect(card('Mises en ligne face aux ventes').closest('.bgrid.bt-a')).toBeTruthy();
    expect(card('Mises en ligne face aux ventes').querySelectorAll('.mo > div .pair i.p').length).toBe(12);
    const d = card('Délai avant la vente par catégorie'); expect(d.closest('.bgrid.bt-a')).toBeTruthy();
    expect(d.querySelectorAll('.hb[data-dg^="cat|"]').length).toBeGreaterThan(0);
  });
  it('les autres propositions sont dans « En cours »', () => {
    ['Frais par mois', 'Panier moyen et bénéfice par vente', 'Prix d\'achat face au prix de vente', 'Taux d\'écoulement par mois', 'Prix visé face au prix vendu']
      .forEach(k => { const c = card(k); expect(c, k).toBeTruthy(); expect(c.closest('.bgrid.bt-c'), k).toBeTruthy(); });
    expect(card('Prix d\'achat face au prix de vente').querySelectorAll('svg.scat circle').length).toBeGreaterThan(1);
  });
});

import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const $ = id => document.getElementById(id);
const card = k => document.querySelector(`#dsh .card.bgr[data-bk="${k}"]`);
let nav;
beforeAll(async () => {
  await demarrer(120);
  nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
  app.period = 0; nav.go('dash'); app.renderDash();
});

describe('v80 : graphiques de Finance, Activité et Stock', () => {
  it('chaque carte refaite a son chiffre clé en haut et sa phrase à retenir', () => {
    ['D\'où vient chaque euro', 'Par plateforme', 'Ce qui se vend', 'Ventes par jour de semaine', 'Ancienneté du stock', 'Valeur du stock par catégorie', 'Entrées et sorties par mois'].forEach(k => {
      const c = card(k); expect(c, k).toBeTruthy();
      expect(c.querySelector('.ckey'), k).not.toBeNull(); expect(c.querySelector('.csay'), k).not.toBeNull();
    });
  });
  it('Finance : cascade et plateformes avec marge et frais par vente', () => {
    const w = [...card('D\'où vient chaque euro').querySelectorAll('.wf')];
    expect(w.length).toBeGreaterThanOrEqual(3); expect(w[w.length - 1].classList.contains('tot')).toBe(true);
    expect(card('Par plateforme').classList.contains('bt-m') || card('Par plateforme').closest('.bgrid.bt-m')).toBeTruthy();
    expect(card('Par plateforme').querySelectorAll('.pgr .pgm').length).toBeGreaterThan(0);
  });
  it('Activité : « Ce qui se vend » se classe par catégorie, marque ou taille', () => {
    expect(card('Ce qui se vend').closest('.bgrid.bt-a')).toBeTruthy();
    card('Ce qui se vend').querySelector('[data-csv="taille"]').click();
    expect(card('Ce qui se vend').querySelector('[data-csv="taille"]').classList.contains('on')).toBe(true);
    const r = card('Ce qui se vend').querySelector('.svr[data-dg^="taille|"]'); expect(r).not.toBeNull();
    localStorage.removeItem('csvBy'); app.renderDash();
    const wd = card('Ventes par jour de semaine').querySelectorAll('.mo > div[data-dg^="wd|"]'); expect(wd).toHaveLength(7);
    expect(wd[0].querySelector('.pair i.p')).not.toBeNull();   /* mises en ligne */
  });
  it('Stock : pavés, courbe du stock en fin de mois, ancienneté en couleurs', () => {
    expect(card('Valeur du stock par catégorie').querySelectorAll('.tm > div[data-ds^="cat|"]').length).toBeGreaterThan(0);
    const f = card('Entrées et sorties par mois'); expect(f.querySelector('.stw svg.stl polyline')).not.toBeNull(); expect(f.querySelector('.lgd span.s')).not.toBeNull();
    expect(card('Ancienneté du stock').querySelectorAll('.hb[data-ds^="age|"] .tr i[style*="background"]')).toHaveLength(4);
    /* v82 : « À relancer » est retiré ; « Qualité de tes achats » ouvre l'onglet Stock */
    expect(card('À relancer')).toBeNull();
    expect(document.querySelector('#dsh .bgrid.bt-s > .card.bgr').dataset.bk).toBe('cohorte');
  });
  it('les anciennes cartes ont disparu', () => {
    ['Par catégorie', 'Meilleures marques', 'Stock actuel', 'Chiffre d\'affaires par plateforme'].forEach(k => expect(card(k), k).toBeNull());
  });
});

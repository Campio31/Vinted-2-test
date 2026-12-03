import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';
import { bilCtx } from '../src/modules/dashboard.js';

const $ = id => document.getElementById(id);
const card = k => document.querySelector(`#dsh .card.bgr[data-bk="${k}"]`);
beforeAll(async () => {
  await demarrer(120);
  const nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
  app.period = 0; nav.go('dash'); app.renderDash();
});

describe('v82 : onglets Vinted et TikTok, Stock, Activité, carte de l\'année', () => {
  it('deux onglets de plus, chacun avec 6 chiffres clés de sa plateforme', () => {
    const ids = [...$('per').querySelectorAll('.btabs [data-bt]')].map(b => b.dataset.bt);
    expect(ids).toEqual(['g', 'm', 'a', 's', 'v', 't', 'f', 'c']);
    ['v', 't'].forEach(k => expect(document.querySelectorAll(`#dsh > .btiles.bt-${k} .bkt`), k).toHaveLength(6));
    const nV = bilCtx.inP.filter(x => (x.canal || 'Vinted') === 'Vinted').length;
    expect(document.querySelector('#dsh [data-tile="v-n"] b').textContent).toBe(String(nV));
  });
  it('les graphiques de chaque plateforme sont dans leur onglet ; les lives passent dans TikTok', () => {
    ['mois', 'sell', 'prix', 'nego'].forEach(c => expect(card('pf-v-' + c).closest('.bgrid.bt-v'), c).toBeTruthy());
    ['mois', 'sell', 'wd', 'heures'].forEach(c => expect(card('pf-t-' + c).closest('.bgrid.bt-t'), c).toBeTruthy());
    expect(card('pf-v-mois').querySelectorAll('.mo > div')).toHaveLength(12);
    const live = card('live'); if (live) expect(live.closest('.bgrid.bt-t')).toBeTruthy();
    expect(document.querySelector('#dsh .bgrid.bt-a > .card.bgr[data-bk="live"]')).toBeNull();
  });
  it('la fiche d\'un indicateur de plateforme s\'ouvre', () => {
    document.querySelector('#dsh [data-tile="t-ca"]').click();
    expect($('sheet').hidden).toBe(false);
  });
  it('carte de l\'année : une ligne par mois, le total du mois au bout', () => {
    const c = card('Carte de l\'année');
    expect(c.querySelectorAll('svg.ymg text.ymn')).toHaveLength(12);
    expect(c.querySelectorAll('svg.ymg text.ymt')).toHaveLength(12);
  });
  it('plus de bouton rapport à côté des Réglages', () => { expect($('rptb')).toBeNull(); expect($('tl')).not.toBeNull(); });
});

import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';
import { today, sold, ok } from '../src/modules/core.js';
import { bilOk } from '../src/modules/dashboard.js';

const card = k => document.querySelector(`#dsh .card.bgr[data-bk="${k}"]`);
beforeAll(async () => {
  await demarrer(120);
  const nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
  app.period = 0; nav.go('dash'); app.renderDash();
});

describe('v81 : carte de l\'année à côté du calendrier', () => {
  it('est dans la Vue d\'ensemble, dans la même grille que le calendrier, juste après lui', () => {
    const c = card('Carte de l\'année'); expect(c).toBeTruthy();
    const g = c.closest('.bgrid.bt-g'); expect(g).toBeTruthy();
    const ks = [...g.querySelectorAll(':scope > .card.bgr')].map(x => x.dataset.bk);
    expect(ks.indexOf('Carte de l\'année')).toBe(ks.indexOf('Ventes') + 1);
  });
  it('une case par jour de l\'année, et le nombre de jours avec vente en chiffre clé', () => {
    const y = +today().slice(0, 4), nd = (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 366 : 365;
    const c = card('Carte de l\'année');
    expect(c.querySelectorAll('svg.ymg rect')).toHaveLength(nd);
    const jours = new Set(app.P.filter(p => sold(p) && bilOk(p) && ok(p.dv) && p.dv.startsWith(String(y))).map(p => p.dv)).size;
    expect(c.querySelector('.ckey b').textContent).toBe(String(jours));
    expect(c.querySelectorAll('svg.ymg rect[data-dr]')).toHaveLength(jours);
    expect(c.querySelector('.csay')).not.toBeNull();
  });
});

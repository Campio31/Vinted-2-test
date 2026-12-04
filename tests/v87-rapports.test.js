import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

let rap;
const box = h => { const d = document.createElement('div'); d.innerHTML = h; return d; };
beforeAll(async () => {
  await demarrer(120);
  app.setCfg({ fiscQ: { statut: 'micro', activite: 'march', creation: '2020-01-01', vl: 'bareme', tva: 'franchise', periode: 'M' } }, true);
  rap = await import('../src/modules/rapports.js');
  await import('../src/modules/report.js');
});

describe('v87 : rapports PDF', () => {
  it('Ventes du mois : une page de synthèse, puis le détail en page 2', () => {
    const m = app.P.filter(p => p.statut === 'Vendu' && p.dv).map(p => p.dv.slice(0, 7)).sort().pop();
    const d = box(app.reportHTML(m));
    expect(d.querySelectorAll('.rk > div')).toHaveLength(4);
    expect(d.querySelector('.rsh svg clipPath')).toBeTruthy();
    expect(d.querySelector('svg.rcol')).toBeTruthy();
    const p2 = d.querySelector('.rpb'); expect(p2).toBeTruthy();
    expect(p2.querySelector('table.rl2 thead')).toBeTruthy();
    expect(p2.querySelector('tr.tt')).toBeTruthy();
  });
  it('Rapport fiscal : le chiffre à déclarer en grand, la date limite et l\'état de la déclaration', () => {
    const p = rap.fiscPeriods('M')[1], d = box(app.fiscalReportHTML(p));
    expect(d.querySelector('.rbig b.v')).toBeTruthy();
    expect(d.querySelector('.rbig .rst')).toBeTruthy();
    expect(d.querySelectorAll('.rbig .rk > div')).toHaveLength(3);
  });
  it('Rapport fiscal de l\'année : la période couvre l\'année et un tableau mois par mois', () => {
    const p = rap.fiscPeriods('Y')[0], y = new Date().getFullYear();
    expect(p.start).toBe(y + '-01-01'); expect(p.end).toBe(y + '-12-31');
    const d = box(app.fiscalReportHTML(p));
    expect(d.querySelectorAll('table.rmm tbody tr').length).toBe(new Date().getMonth() + 2);   /* les mois écoulés + le total */
  });
});

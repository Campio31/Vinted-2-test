import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

beforeAll(async () => {
  await demarrer(120);
  app.setCfg({ fiscQ: { statut: 'micro', activite: 'march', creation: '2020-01-01', vl: 'bareme', tva: 'franchise', periode: 'M' } }, true);
  const nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
  app.period = 0; nav.go('dash'); app.renderDash();
});

describe('v89 : onglet Fiscal, deux graphiques', () => {
  it('F1 : chiffre d\'affaires à déclarer et cotisations, une colonne par mois écoulé', () => {
    const c = document.querySelector('#dsh > .bfisc > .fzm');
    expect(c).toBeTruthy();
    expect(c.querySelectorAll('.mo > div')).toHaveLength(new Date().getMonth() + 1);
    expect(c.querySelector('.ckey b')).toBeTruthy();
  });
  it('F3 : bénéfice et ce qu\'il en reste après cotisations', () => {
    const c = document.querySelector('#dsh > .bfisc > .fzk');
    expect(c).toBeTruthy();
    expect(c.querySelectorAll('.mo > div')).toHaveLength(new Date().getMonth() + 1);
    expect(c.querySelector('.csay').textContent.length).toBeGreaterThan(10);
  });
  it('un mois déclaré porte une coche', () => {
    const y = new Date().getFullYear(), m = new Date().getMonth() + 1, k = y + '-' + String(m).padStart(2, '0');
    app.setCfg({ fiscDeclared: Object.assign({}, app.cfg.fiscDeclared, { [k]: '2026-01-01' }) }, true); app.renderDash();
    const cols = document.querySelectorAll('#dsh > .bfisc > .fzm .mo > div');
    expect(cols[cols.length - 1].querySelector('b').textContent).toBe('✓');
    const d = Object.assign({}, app.cfg.fiscDeclared); delete d[k]; app.setCfg({ fiscDeclared: d }, true); app.renderDash();
  });
});

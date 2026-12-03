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

describe('v85 : onglet Vinted', () => {
  it('« Tranches de prix » et « Négociation sur Vinted » remplacent les jours de semaine et le délai', () => {
    expect(card('pf-v-wd')).toBeNull(); expect(card('pf-v-delai')).toBeNull();
    const p = card('pf-v-prix'); expect(p.closest('.bgrid.bt-v')).toBeTruthy();
    expect(p.querySelectorAll('.mo > div')).toHaveLength(4);
    expect(card('pf-v-nego').closest('.bgrid.bt-v')).toBeTruthy();
    expect(card('pf-t-wd')).not.toBeNull();   /* TikTok garde les jours de semaine */
  });
  it('négociation : écart par catégorie quand un prix visé existe', () => {
    const v = app.P.find(x => x.statut === 'Vendu' && (x.canal || 'Vinted') === 'Vinted' && x.pv > 0);
    const keep = v.pvise; v.pvise = v.pv * 2; app.renderDash();
    const c = card('pf-v-nego'); expect(c.querySelector('.ckey b').textContent).toMatch(/^[−+]\d+ %$/);
    expect(c.querySelectorAll('.hb').length).toBeGreaterThan(0);
    if (keep == null) delete v.pvise; else v.pvise = keep; app.renderDash();
  });
});

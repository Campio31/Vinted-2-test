import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const $ = id => document.getElementById(id);
let nav;
beforeAll(async () => {
  await demarrer(120);
  nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
});

describe('v76 : onglet « En cours »', () => {
  it('cinquième onglet avec les graphiques pas encore rangés', () => {
    app.setCfg({ dash: null }); nav.go('dash'); app.renderDash();
    expect([...$('per').querySelectorAll('.btabs [data-bt]')].map(b => b.dataset.bt)).toEqual(['g', 'm', 'a', 's', 'c']);
    const cles = [...document.querySelectorAll('#dsh .bgrid.bt-c > .card.bgr')].map(c => c.dataset.bk);
    ['Dépenses', 'Six derniers mois', 'Comparer deux périodes', 'Saisonnalité', 'seuil', 'fourn'].forEach(k => expect(cles, k).toContain(k));
    expect(document.querySelector('#dsh > .bcin.bt-c')).not.toBeNull();
  });
});

describe('v76 : graphiques interactifs', () => {
  it('une barre du grand graphique affiche son détail ; un nouveau toucher le cache', () => {
    nav.go('dash'); app.renderDash();
    const cols = [...document.querySelectorAll('#dsh .bmain .mo > div')];
    expect(cols).toHaveLength(12);
    cols.forEach(c => expect(c.dataset.tip).toMatch(/·/));
    const c = cols[11]; c.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const tip = $('btip'); expect(tip.hidden).toBe(false); expect(tip.textContent).toBe(c.dataset.tip); expect(c.classList.contains('tipon')).toBe(true);
    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(tip.hidden).toBe(true);
  });
  it('la légende masque puis réaffiche une série', () => {
    nav.go('dash'); app.renderDash();
    const card = document.querySelector('#dsh .bmain'), p = card.querySelector('.lgd span.p');
    p.click(); expect(card.classList.contains('hide-p')).toBe(true); expect(p.classList.contains('off')).toBe(true);
    p.click(); expect(card.classList.contains('hide-p')).toBe(false);
  });
  it('les courbes ont des points survolables avec leur valeur', () => {
    nav.go('dash'); app.renderDash();
    const hits = document.querySelectorAll('#dsh svg .hit[data-tip]');
    expect(hits.length).toBeGreaterThan(0);
  });
});

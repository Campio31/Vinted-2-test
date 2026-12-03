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
  it('v77 : un mois du grand graphique filtre tout le Bilan ; un nouveau clic retire le filtre', () => {
    app.period = 90; nav.go('dash'); app.renderDash();
    const cols = [...document.querySelectorAll('#dsh .bmain .mo > div')];
    expect(cols).toHaveLength(12);
    cols.forEach(c => expect(c.dataset.tip).toMatch(/·/));
    const m = cols[11].dataset.fm; expect(m).toMatch(/^\d{4}-\d{2}$/);
    cols[11].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(app.period).toBe('m:' + m);
    expect(document.querySelector('#dsh .bmain .mo > div.sel').dataset.fm).toBe(m);
    expect($('per').querySelector('[data-fclr="per"]')).not.toBeNull();
    document.querySelector('#dsh .bmain .mo > div.sel').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(app.period).toBe(90);
  });
  it('v77 : un clic sur un graphique ouvre le détail (mois, plateforme)', () => {
    app.period = 0; nav.go('dash'); app.renderDash();
    const six = [...document.querySelectorAll('#dsh .card.bgr')].find(c => c.dataset.bk === 'Six derniers mois');
    const col = [...six.querySelectorAll('.mo > div[data-dr]')].pop();
    col.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect($('sheet').hidden).toBe(false); expect($('shc').querySelector('.dkp')).not.toBeNull(); expect($('shc').querySelector('#dt_flt')).not.toBeNull();
    $('sheet').hidden = true;
    const pf = document.querySelector('#dsh .hb[data-dg^="canal|"]'); expect(pf).not.toBeNull();
    pf.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect($('sheet').hidden).toBe(false); expect($('shc').querySelectorAll('.li[data-id]').length).toBeGreaterThan(0);
    $('sheet').hidden = true;
  });
  it('v77 : objectif sur un indicateur de la Vue d\'ensemble', () => {
    app.setCfg({ tileGoals: {} }, true); nav.go('dash'); app.renderDash();
    const tile = () => document.querySelector('#dsh .btiles.bt-g [data-tile="g-n"]');
    expect(tile().querySelector('.bkgl.add')).not.toBeNull();
    tile().click(); $('tl_goal').value = '4'; $('tl_gs').click();
    expect(app.cfg.tileGoals).toEqual({ 'g-n': 4 });
    expect(tile().querySelector('.bkg i')).not.toBeNull(); expect(tile().querySelector('.bkgl').textContent).toMatch(/%/);
    tile().click(); $('tl_gr').click(); expect(app.cfg.tileGoals).toEqual({});
    $('sheet').hidden = true;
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

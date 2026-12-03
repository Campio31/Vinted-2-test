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
    expect([...$('per').querySelectorAll('.btabs [data-bt]')].map(b => b.dataset.bt)).toEqual(['g', 'm', 'a', 's', 'v', 't', 'f', 'c']);   /* v82 : + Vinted et TikTok */
    const cles = [...document.querySelectorAll('#dsh .bgrid.bt-c > .card.bgr')].map(c => c.dataset.bk);
    ['Dépenses', 'Mois par mois', 'Comparer deux périodes', 'Saisonnalité', 'seuil', 'fourn', 'Marge par mois', 'Ventes semaine par semaine', 'Évolution du score', 'Objectifs mois par mois'].forEach(k => expect(cles, k).toContain(k));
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
    const six = [...document.querySelectorAll('#dsh .card.bgr')].find(c => c.dataset.bk === 'Mois par mois');
    const col = [...six.querySelectorAll('.mo > div[data-dr]')].pop();
    col.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect($('sheet').hidden).toBe(false); expect($('shc').querySelector('.dkp')).not.toBeNull(); expect($('shc').querySelector('#dt_flt')).not.toBeNull();
    $('sheet').hidden = true;
    const pf = document.querySelector('#dsh .pgr[data-dg^="canal|"]'); expect(pf).not.toBeNull();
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
  it('v78 : bénéfice et chiffre d\'affaires reprennent l\'objectif du mois des Réglages', () => {
    app.setCfg({ goal: 300, goalCA: 0, goalMode: 'net' }, true); app.period = 'mo'; nav.go('dash'); app.renderDash();
    const tile = id => document.querySelector(`#dsh .btiles.bt-g [data-tile="${id}"]`);
    expect(tile('g-ben').querySelector('.bkg i')).not.toBeNull(); expect(tile('g-ben').querySelector('.bkgl').textContent).toMatch(/300/);
    expect(tile('g-ca').querySelector('.bkgl.add')).not.toBeNull();
    tile('g-ca').click(); expect($('tl_goal').value).toBe(''); $('tl_goal').value = '900'; $('tl_gs').click();
    expect(app.cfg.goalCA).toBe(900); expect(app.cfg.goalMode).toBe('both'); expect(app.cfg.tileGoals || {}).not.toHaveProperty('g-ca');
    app.period = 90; app.renderDash(); expect(tile('g-ca').querySelector('.bkgl').textContent).toMatch(/2[\s,.\u202f]?700/);
    tile('g-ca').click(); $('tl_gr').click(); expect(app.cfg.goalCA).toBe(0); expect(app.cfg.goalMode).toBe('net');
    app.setCfg({ goal: 0, goalCA: 0, goalMode: 'net' }, true); $('sheet').hidden = true;
  });
  it('v79 : l\'objectif des ventes se fixe sur 30 jours et suit la durée de la période ; celui de la marge reste fixe', () => {
    app.setCfg({ tileGoals: { 'g-n': 10, 'g-marge': 40 } }, true); app.period = 90; nav.go('dash'); app.renderDash();
    const tile = id => document.querySelector(`#dsh .btiles.bt-g [data-tile="${id}"]`);
    expect(tile('g-n').querySelector('.bkgl').textContent).toMatch(/\(30\)/);
    expect(tile('g-marge').querySelector('.bkgl').textContent).toMatch(/\(40 %\)/);
    app.period = 30; app.renderDash(); expect(tile('g-n').querySelector('.bkgl').textContent).toMatch(/\(10\)/);
    tile('g-n').click(); expect($('shc').textContent).toContain(t('Objectif sur 30 jours')); expect($('tl_goal').value).toBe('10');
    app.setCfg({ tileGoals: {} }, true); $('sheet').hidden = true;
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

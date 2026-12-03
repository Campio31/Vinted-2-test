import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const tick = ms => new Promise(r => setTimeout(r, ms));
const $ = id => document.getElementById(id);
const card = k => document.querySelector(`#dsh .card.bgr[data-bk="${k}"]`);
beforeAll(async () => {
  await demarrer(120);
  app.setCfg({ fiscQ: { statut: 'micro', activite: 'march', creation: '2020-01-01', vl: 'bareme', tva: 'franchise', periode: 'M' } }, true);
  const nav = await import('../src/modules/nav.js');
  await import('../src/modules/bilan-tabs.js');
  await import('../src/modules/fiscal.js');
  app.period = 0; nav.go('dash'); app.renderDash();
});

describe('v86 : Bilan', () => {
  it('« D\'où vient chaque euro » : un t-shirt qui se remplit, avec le détail à côté', () => {
    const c = card('D\'où vient chaque euro');
    expect(c.querySelector('svg.esh clipPath')).toBeTruthy();
    const bands = c.querySelectorAll('svg.esh rect.eb'); expect(bands.length).toBeGreaterThan(0);
    const h = [...bands].reduce((s, r) => s + parseFloat(r.getAttribute('height')), 0);
    expect(h).toBeGreaterThan(100); expect(h).toBeLessThan(112);   /* le t-shirt est rempli en entier : ce qu'il te reste + ce qui part */
    expect(c.querySelector('.wf.eu.tot')).toBeTruthy();
  });
  it('« Qualité des achats » : un toucher sur une barre ouvre les pièces du mois d\'achat', () => {
    const q = document.querySelector('#dsh [data-coh]'); expect(q).toBeTruthy();
    q.click();
    expect($('sheet').hidden).toBe(false);
    const n = app.P.filter(p => (p.entree || '').slice(0, 7) === q.dataset.coh).length;
    expect($('shc').querySelectorAll('.li[data-id]').length).toBe(n);
    expect($('shc').querySelector('.cohh')).toBeTruthy();
    $('sheet').hidden = true;
  });
  it('les pastilles Catégorie, Marque, Taille ne font plus remonter la page', () => {
    const src = [...document.querySelectorAll('#dsh .btabs, #per .btabs')]; expect(src.length).toBeGreaterThan(0);
    let called = false; const keep = Element.prototype.scrollIntoView; Element.prototype.scrollIntoView = () => { called = true; };
    card('Valeur du stock par catégorie').querySelector('[data-csb="valBy|marque"]').click();
    Element.prototype.scrollIntoView = keep; localStorage.removeItem('valBy'); app.renderDash();
    expect(called).toBe(false);
  });
  it('la ligne fiscale est un onglet du Bilan, plus un outil', async () => {
    const ids = [...$('per').querySelectorAll('.btabs [data-bt]')].map(b => b.dataset.bt);
    expect(ids).toEqual(['g', 'm', 'a', 's', 'v', 't', 'f', 'c']);
    const f = document.querySelector('#dsh > .bfisc.bt-f'); expect(f).toBeTruthy();
    expect(f.querySelector('svg.fcg')).toBeTruthy(); expect(f.querySelector('#fs_p .chip')).toBeTruthy();
    expect(document.querySelector('#dsh [data-tool="fisc"]')).toBeNull();
    await app.openTool('fisc'); await tick(20);
    expect($('dsh').dataset.bt).toBe('f');
    /* changer de période redessine la déclaration sans redessiner le Bilan */
    const chips = document.querySelector('#dsh > .bfisc').querySelectorAll('#fs_p .chip'); if (chips.length > 1) { chips[0].click(); expect(chips[0].classList.contains('on')).toBe(true); }
    localStorage.removeItem('fsPk');
  });
});

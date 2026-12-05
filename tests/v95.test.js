import { describe, it, expect, beforeAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';

const $ = id => document.getElementById(id);
let P;
beforeAll(async () => {
  await demarrer(12);
  P = await import('../src/modules/progress.js');
});

describe('v95 : retouches', () => {
  it('Défis : un seul bloc en haut avec le niveau, 3 chiffres et la semaine', async () => {
    const D = await import('../src/modules/challenges.js');
    app.setCfg({ defis: [] }); D.ensureDefis();
    P.openProgress('now');
    const h = $('shc').querySelector('.dhero');
    expect(h).not.toBeNull();
    expect(h.querySelector('.lvr .fg')).not.toBeNull();
    expect(h.querySelectorAll('.dst')).toHaveLength(3);
    expect(h.querySelectorAll('.wkc span')).toHaveLength(7);
    expect(h.querySelector('.wkc .off, .wkc .on')).toBeNull();
    expect(h.querySelector('details.dhr summary').textContent).toBe(t('Comment gagner des points ?'));
  });
  it('le style injecté par le Bilan ne vise plus les lignes du stock (.qrow)', async () => {
    await import('../src/modules/bilan-tabs.js');
    const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('');
    expect(css).not.toMatch(/\.qrow\{display:grid/);
    expect(css).not.toMatch(/\.qhd/);
  });
});

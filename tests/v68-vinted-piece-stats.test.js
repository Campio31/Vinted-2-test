// Compteurs Vinted (vues, favoris, offres) affichés sur la fiche et les cartes du stock d'une pièce liée.
import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { statsByPiece } from '../src/modules/vinted-core.js';

test('compteurs par pièce liée : annonces non liées ignorées, valeurs manquantes à 0 (vues inconnues = null)', () => {
  const s = statsByPiece([
    { vinted_id: '1', piece_id: 'a', views: 42, favourites: 5, offers_count: 2, last_offer: '12.50', messages_count: 1, sale_status: null },
    { vinted_id: '2', piece_id: null, views: 99, favourites: 9 },
    { vinted_id: '3', piece_id: 'b', views: null },
  ]);
  expect(s).toEqual({
    a: { views: 42, favourites: 5, offers: 2, messages: 1, saleStatus: null, lastOffer: 12.5 },
    b: { views: null, favourites: 0, offers: 0, messages: 0, saleStatus: null, lastOffer: null },
  });
  expect(statsByPiece(null)).toEqual({});
});

test('plusieurs annonces sur une pièce : celle encore en ligne l\'emporte, puis la plus vue', () => {
  const s = statsByPiece([
    { vinted_id: '1', piece_id: 'a', views: 500, favourites: 30, missing: true },
    { vinted_id: '2', piece_id: 'a', views: 12, favourites: 2, offers_count: 1 },
    { vinted_id: '3', piece_id: 'a', views: 40, favourites: 4 },
  ]);
  expect(s.a.views).toBe(40); expect(s.a.favourites).toBe(4);
});

test('la vue lit les compteurs sans ouvrir l\'outil Vinted et ne les écrit jamais', () => {
  const src = readFileSync('src/modules/vinted-view.js', 'utf8');
  const fn = src.slice(src.indexOf('async function loadPieceStats'), src.indexOf('const ICO'));
  expect(fn).toMatch(/\.select\(/); expect(fn).not.toMatch(/\.(update|insert|upsert|delete)\(/);
  expect(src).toMatch(/loadPieceStats\(\)/);
  expect(src).toMatch(/app\.renderList = function/);
});

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import * as L from '../supabase/functions/_shared/vintedLogic.ts';
import * as V from '../src/modules/vinted-core.js';
import * as P from '../src/modules/photo-hash.js';

/* Image de test 72 × 64 : dégradé + motif, assez varié pour une empreinte utilisable. */
const img = (shift = 0, noise = 0) => {
  const d = new Uint8ClampedArray(72 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 72; x++) {
    const i = (y * 72 + x) * 4, v = (Math.sin((x + shift) / 5) * 90 + Math.cos(y / 7) * 60 + 128 + (noise ? ((x * 31 + y * 17) % 7) - 3 : 0)) | 0;
    d[i] = v; d[i + 1] = 255 - v; d[i + 2] = (x * 3) & 255; d[i + 3] = 255;
  }
  return d;
};

describe('empreinte de photo', () => {
  /* le dossier de l'extension n'est pas dans le dépôt du site : test sauté là-bas, fait sur l'ordinateur de travail */
  it.skipIf(!existsSync('extension-vinted/photo-hash.js'))('même calcul dans l\'extension et dans l\'appli', () => {
    const self = {};
    new Function('self', readFileSync('extension-vinted/photo-hash.js', 'utf8'))(self);
    for (const s of [0, 3, 11]) expect(self.MaxDhash.dhashFromRGBA(img(s))).toBe(P.dhashFromRGBA(img(s)));
  });
  it('une photo recompressée reste reconnue, une autre photo non', () => {
    const a = P.dhashFromRGBA(img(0)), b = P.dhashFromRGBA(img(0, 1)), c = P.dhashFromRGBA(img(17));
    expect(a).toMatch(/^[0-9a-f]{16}$/); expect(P.usableHash(a)).toBe(true);
    expect(P.hamming(a, b)).toBeLessThanOrEqual(P.SAME_PHOTO);
    expect(P.hamming(a, c)).toBeGreaterThan(P.SAME_PHOTO);
  });
  it('hamming et empreintes inutilisables', () => {
    expect(P.hamming('0000000000000000', 'ffffffffffffffff')).toBe(64);
    expect(P.hamming('00000000000000ff', '0000000000000000')).toBe(8);
    expect(P.hamming('xyz', '0000000000000000')).toBe(64);
    expect(P.usableHash('0000000000000000')).toBe(false);   // image unie
    expect(P.usableHash('ffffffffffffffff')).toBe(false);
    expect(P.usableHash(null)).toBe(false);
  });
});

describe('association automatique', () => {
  const H1 = '0f0f0f0f0f0f0f0f', H2 = 'f0f0f0f0f0f0f0f0';
  const pieces = [
    { id: 'p1', statut: 'Disponible', marque: 'Nike', taille: 'M', pvise: 20, sub: 'Pull' },
    { id: 'p2', statut: 'Disponible', marque: 'Levi\'s', taille: '32', pvise: 40, sub: 'Jean' },
    { id: 'p3', statut: 'Disponible', marque: 'Levi\'s', taille: '32', pvise: 40, sub: 'Jean' },
    { id: 'p4', statut: 'Pas Disponible', marque: 'Zara', taille: 'S', pvise: 10 },
    { id: 'p5', statut: 'Vendu', marque: 'Zara', taille: 'S', pvise: 10 },
  ];
  const ann = o => Object.assign({ vinted_id: 'v' + Math.random(), title: 'Article', brand: null, size: null, price: null, piece_id: null, ignoree: false, photo_hash: null }, o);

  it('même photo, une seule pièce : liée, même si la pièce est « Pas Disponible »', () => {
    const r = V.autoLinks([ann({ vinted_id: 'a', photo_hash: H1 })], pieces, new Set(), { p4: '0f0f0f0f0f0f0f0e' });
    expect(r).toEqual([{ vintedId: 'a', pieceId: 'p4', how: 'photo' }]);
  });
  it('même photo sur deux pièces : rien d\'automatique', () => {
    expect(V.autoLinks([ann({ photo_hash: H1, brand: 'Nike', size: 'M', price: 20, title: 'Pull Nike' })], pieces, new Set(), { p1: H1, p4: H1 })).toEqual([]);
  });
  it('pièce vendue ou déjà liée : jamais choisie', () => {
    expect(V.autoLinks([ann({ photo_hash: H1 })], pieces, new Set(), { p5: H1 })).toEqual([]);
    expect(V.autoLinks([ann({ photo_hash: H1 })], pieces, new Set(['p4']), { p4: H1 })).toEqual([]);
  });
  it('texte : marque + taille + prix proche → liée ; marque + taille seules → proposée seulement', () => {
    expect(V.autoLinks([ann({ vinted_id: 'b', title: 'Pull Nike', brand: 'Nike', size: 'M', price: 21 })], pieces, new Set(), {}))
      .toEqual([{ vintedId: 'b', pieceId: 'p1', how: 'texte' }]);
    expect(V.autoLinks([ann({ title: 'Haut Nike', brand: 'Nike', size: 'M', price: 90 })], pieces, new Set(), {})).toEqual([]);
  });
  it('ex aequo entre deux pièces : rien', () => {
    expect(V.autoLinks([ann({ title: 'Jean Levi\'s', brand: 'Levi\'s', size: '32', price: 40 })], pieces, new Set(), {})).toEqual([]);
  });
  it('association défaite par l\'utilisateur : plus jamais refaite', () => {
    const a = ann({ vinted_id: 'c', photo_hash: H1 });
    expect(V.autoLinks([a], pieces, new Set(), { p4: H1 }, new Set(['c|p4']))).toEqual([]);
  });
  it('une pièce visée par deux annonces : aucune des deux', () => {
    expect(V.autoLinks([ann({ photo_hash: H1 }), ann({ photo_hash: H1 })], pieces, new Set(), { p4: H1 })).toEqual([]);
  });
  it('empreinte de photo différente : on retombe sur le texte', () => {
    expect(V.autoLinks([ann({ vinted_id: 'd', photo_hash: H2, title: 'Pull Nike', brand: 'Nike', size: 'M', price: 20 })], pieces, new Set(), { p1: H1 }))
      .toEqual([{ vintedId: 'd', pieceId: 'p1', how: 'texte' }]);
  });
  it('photos de pièces à calculer seulement si une annonce libre a une empreinte', () => {
    const ps = [{ id: 'p1', statut: 'Disponible', photo: 'a.jpg' }, { id: 'p2', statut: 'Vendu', photo: 'b.jpg' }, { id: 'p3', statut: 'Disponible', photo: 'c.jpg' }];
    expect(V.piecesToHash([ann({})], ps, new Set(), {})).toEqual([]);
    expect(V.piecesToHash([ann({ photo_hash: H1 })], ps, new Set(), { 'c.jpg': H1 }).map(p => p.id)).toEqual(['p1']);
  });
});

describe('filtre Gmail', () => {
  it('fichier importable : expéditeurs Vinted → adresse Max', () => {
    const x = V.gmailFilterXml('abc123@synoshops.com');
    expect(x).toContain("<apps:property name='forwardTo' value='abc123@synoshops.com'/>");
    expect(x).toContain('vinted.fr vinted.com');
    expect(new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror')).toBeNull();
  });
  it('adresse invalide refusée (pas d\'injection dans le fichier)', () => {
    expect(() => V.gmailFilterXml("a'/><x@y.fr")).toThrow();
    expect(() => V.gmailFilterXml('')).toThrow();
  });
});

describe('statistiques des annonces dans le temps', () => {
  const NOW = Date.parse('2026-12-03T12:00:00Z'), ago = d => new Date(NOW - d * 864e5).toISOString();
  const a = o => Object.assign({ vinted_id: '1', price: 30, views: 0, favourites: 0, published_at: ago(20) }, o);
  it('nouvelle annonce : pas de conseil la première semaine', () => {
    expect(V.listingAdvice(a({ published_at: ago(3), views: 500 }), null, NOW).verdict).toBe('nouveau');
    expect(V.listingAdvice(a({ published_at: null, first_seen_at: null }), null, NOW).verdict).toBe('nouveau');
  });
  it('beaucoup de favoris : offre aux favoris', () => {
    expect(V.listingAdvice(a({ favourites: 6, views: 80 }), null, NOW).verdict).toBe('offre');
  });
  it('vue sans être mise en favori : prix à revoir, −10 %', () => {
    const r = V.listingAdvice(a({ views: 120, favourites: 1 }), null, NOW); expect(r.verdict).toBe('prix'); expect(r.newPrice).toBe(27);
  });
  it('ne bouge plus : sur 7 jours si on a la mesure, sinon moyenne depuis la mise en ligne', () => {
    const s = { day_7: '2026-11-26', views_7: 38, favourites_7: 2, first_day: '2026-11-20' };
    const r = V.listingAdvice(a({ published_at: ago(45), views: 40, favourites: 2 }), s, NOW);
    expect(r.verdict).toBe('stagne'); expect(r.week).toEqual({ dv: 2, df: 0, since: '2026-11-26' }); expect(r.newPrice).toBe(26);
    expect(V.listingAdvice(a({ published_at: ago(45), views: 40, favourites: 2 }), { ...s, views_7: 10 }, NOW).verdict).toBe('ok');   // +30 vues : elle vit encore
    expect(V.listingAdvice(a({ published_at: ago(45), views: 20, favourites: 0 }), null, NOW).verdict).toBe('stagne');               // 20 vues en 45 j
  });
  it('rapport : seulement les annonces en ligne, les urgentes d\'abord', () => {
    const R = V.listingReport([a({ vinted_id: '1' }), a({ vinted_id: '2', favourites: 7 }), a({ vinted_id: '3', is_sold: true, favourites: 9 }), a({ vinted_id: '4', missing: true }), a({ vinted_id: 'tx5' })], [], NOW);
    expect(R.map(x => x.a.vinted_id)).toEqual(['2', '1']);
  });
  it('serveur : une mesure par annonce en ligne et par jour (heure de Paris)', () => {
    const items = [{ vintedId: '1', views: 10, favourites: 2, price: 15, isSold: false }, { vintedId: '2', views: 5, favourites: 0, price: 9, isSold: true }, { vintedId: '3', views: null, favourites: null, price: 9, isSold: false }];
    expect(L.statsRows(items, '2026-12-02T23:30:00Z')).toEqual([{ vinted_id: '1', jour: '2026-12-03', views: 10, favourites: 2, price: 15 }]);
  });
});

describe('porte-monnaie', () => {
  const ln = o => Object.assign({ line_id: String(Math.random()).slice(2, 12), date: '2026-11-20T10:00:00Z', amount: 20, title: 'Vente', subtitle: 'Article', tx_id: null }, o);
  it('nature des opérations : libellé et signe (pas le « type » de Vinted)', () => {
    expect(V.walletCategory({ title: 'Vente', amount: 20, type: 'debit' })).toBe('vente');
    expect(V.walletCategory({ title: 'Virement vers ton compte bancaire', amount: -420.9 })).toBe('virement');
    expect(V.walletCategory({ title: 'Étiquette d\'envoi', amount: -4.5 })).toBe('frais');
    expect(V.walletCategory({ title: 'Remboursement', amount: 12 })).toBe('remboursement');
    expect(V.walletCategory({ title: 'Achat', amount: -15 })).toBe('achat');
    expect(V.walletCategory({ title: 'Truc inconnu', amount: -1 })).toBe('sortie');
  });
  it('totaux par mois ; le virement vers la banque n\'est pas une dépense', () => {
    const M = V.walletMonths([ln({ amount: 20 }), ln({ amount: 27 }), ln({ title: 'Boost', amount: -2.5 }), ln({ date: '2026-12-01T23:47:14Z', title: 'Virement', amount: -420.9 })], [{ annee: 2026, mois: 11, solde_debut: 58, solde_fin: 420.9 }]);
    expect(M.map(m => m.key)).toEqual(['2026-12', '2026-11']);
    expect(M[1]).toMatchObject({ ventes: 47, nbVentes: 2, frais: -2.5, net: 44.5, soldeFin: 420.9 }); expect(M[0]).toMatchObject({ virements: -420.9, net: 0 });
  });
  it('rapprochement : numéro de transaction, sinon titre unique à 3 semaines près ; écart avec le prix noté dans Max', () => {
    const ann = [{ vinted_id: '1', title: 'Caroll – Blazer femme', transaction_id: '9123', is_sold: true, piece_id: 'p1', completed_at: '2026-11-28T10:00:00Z' },
      { vinted_id: '2', title: 'Jean Levi\'s 501 bleu brut taille 32', is_sold: true, piece_id: 'p2', completed_at: '2026-11-10T10:00:00Z' },
      { vinted_id: '3', title: 'Pull', is_sold: true, piece_id: null }, { vinted_id: '4', title: 'Pull', is_sold: true, piece_id: null }];
    const P = [{ id: 'p1', pv: 25 }, { id: 'p2', pv: 30 }];
    const W = V.walletMatches([ln({ tx_id: '9123', amount: 20, subtitle: 'autre titre' }), ln({ subtitle: 'Jean Levi\'s 501 bleu brut taille 32', amount: 30, date: '2026-11-12T10:00:00Z' }), ln({ subtitle: 'Pull' }), ln({ title: 'Boost', amount: -1 })], ann, P);
    expect(W.length).toBe(3);
    expect(W[0]).toMatchObject({ ecart: -5 }); expect(W[0].piece.id).toBe('p1');
    expect(W[1]).toMatchObject({ ecart: 0 }); expect(W[2].annonce).toBe(null);   // deux « Pull » : ambigu, pas de rapprochement
  });
  it('serveur : envoi validé strictement, jamais autre chose que montants, dates et libellés', () => {
    const l = { id: '31998210273', date: '2026-11-29T01:20:18.484Z', amount: 20, currency: 'EUR', title: 'Vente', subtitle: 'Blazer', kind: 'debit', entityType: 'user_msg_thread', entityId: '01a1fd11-ca11-7b1d-8154-b302639c028e', txId: '9123' };
    const body = (lines, months = []) => ({ kind: 'wallet', syncedAt: '2026-12-03T10:00:00Z', lines, months });
    expect(L.validateWalletPayload(body([l], [{ year: 2026, month: 11, start: 58, end: 420.9 }])).ok).toBe(true);
    expect(L.validateWalletPayload(body([{ ...l, id: 'abc' }])).ok).toBe(false);
    expect(L.validateWalletPayload(body([{ ...l, amount: '20' }])).ok).toBe(false);
    expect(L.validateWalletPayload(body([l], [{ year: 2026, month: 13, start: 0, end: 0 }])).ok).toBe(false);
    expect(L.walletRows([l])[0]).toEqual({ line_id: '31998210273', date: l.date, amount: 20, currency: 'EUR', title: 'Vente', subtitle: 'Blazer', kind: 'debit', entity_type: 'user_msg_thread', entity_id: l.entityId, tx_id: '9123' });
  });
});

describe('serveur : empreinte de photo', () => {
  const item = { vintedId: '123', title: 'T', price: 10, currency: 'EUR', brand: null, size: null, status: null, url: 'https://www.vinted.fr/items/123', photo: null, favourites: 0, views: 1, isSold: false, isReserved: false, isHidden: false };
  const body = it => ({ vintedUserId: '42', country: 'www.vinted.fr', syncedAt: '2026-12-01T10:00:00Z', items: [it] });
  it('empreinte de 16 caractères hexadécimaux acceptée, le reste refusé', () => {
    expect(L.validateSyncPayload(body({ ...item, photoHash: '0f0f0f0f0f0f0f0f' })).ok).toBe(true);
    expect(L.validateSyncPayload(body({ ...item, photoHash: null })).ok).toBe(true);
    expect(L.validateSyncPayload(body({ ...item, photoHash: 'zz' })).ok).toBe(false);
    expect(L.validateSyncPayload(body({ ...item, photoHash: "0f0f'; drop" })).ok).toBe(false);
  });
  it('vente sans annonce connue : l\'empreinte est gardée', () => {
    const s = { transactionId: '900', itemId: '10', title: 'Pull', price: 15, currency: 'EUR', date: '2026-06-02T10:00:00Z', status: 'Commande terminée', photo: null, buyer: 'b', photoHash: '0f0f0f0f0f0f0f0f' };
    expect(L.validateSalesPayload({ kind: 'sales', syncedAt: '2026-12-02T00:00:00Z', sales: [s] }).ok).toBe(true);
    const r = L.mergeSales([], [s], '2026-12-02T00:00:00Z');
    expect(r.inserts[0].photoHash).toBe('0f0f0f0f0f0f0f0f');
  });
});

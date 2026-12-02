import { describe, it, expect } from 'vitest';
import { parseVintedEmail } from '../supabase/functions/_shared/vintedEmailParser.ts';
import * as L from '../supabase/functions/_shared/vintedLogic.ts';
import * as V from '../src/modules/vinted-core.js';

const FROM = "L'équipe Vinted <no-reply@vinted.fr>";
const run = (items, ev, now = '2026-11-28T10:00:00.000Z') => { const r = L.applyEvent(ev, items, now); r.updates.forEach(u => Object.assign(items.find(i => i.vintedId === u.vintedId), u.patch)); return r; };

describe('cycle complet d\'un lot de 2 articles', () => {
  it('bordereau → dépôt → transaction finalisée : 2 annonces terminées, montant réparti, pièces liées vendues', () => {
    const items = [
      { vintedId: '10', title: 'Tommy Hilfiger – Gilet zippé – Bleu marine – 100 % coton – Taille M', price: 30, pieceId: 'p1' },
      { vintedId: '11', title: 'Gilet zippé Tommy Hilfiger gris anthracite – Taille M – Premium Cotton', price: 10, pieceId: 'p2' },
      { vintedId: '12', title: 'Autre chose', price: 5 }];
    run(items, parseVintedEmail({ from: FROM, subject: "Bordereau d'envoi Vinted - à utiliser avant le 02/12/2026 21 h 30 pour Tommy Hilfiger – Gilet zippé – Bleu marine – 100 % coton – Taille M, Gilet zippé Tommy Hilfiger gris anthracite – Taille M – Premium Cotton",
      text: 'N° de suivi : 8B00000000001 N° de transaction : 24600000001' }));
    expect(items[0].saleStatus).toBe('label_created'); expect(items[1].transactionId).toBe('24600000001'); expect(items[2].saleStatus).toBeUndefined();
    run(items, parseVintedEmail({ from: FROM, subject: 'Nous allons nous occuper de ton colis ! #8B00000000001', text: 'Numéro de suivi : 8B00000000001' }));
    expect(items[0].saleStatus).toBe('shipped'); expect(items[1].saleStatus).toBe('shipped');
    const r = run(items, parseVintedEmail({ from: FROM, subject: 'La transaction est finalisée', text: 'La vente de Tommy Hilfiger – Gilet zippé – Bleu marine – 100 % coton – Taille M a été réalisée avec succès. N° de Transaction : #24600000001 Date : 27/11/2026 16 h 12 Montant de la commande : 40,00 € Viré sur ton compte Vinted : 36,00 €' }));
    expect(r.matched.sort()).toEqual(['10', '11']); expect(items[0].saleStatus).toBe('completed'); expect(items[1].saleStatus).toBe('completed');
    expect(items[0].soldPrice).toBe(30); expect(items[1].soldPrice).toBe(10); expect(items[0].payout).toBe(27); expect(items[1].payout).toBe(9); expect(items[0].lotSize).toBe(2);
    const piece = { id: 'p1', statut: 'Disponible', marque: 'Tommy Hilfiger', h: [{ t: 1, e: 'Ajoutée au stock' }] }, s = L.applySaleToPiece(piece, items[0], 1000);
    expect(s.warn).toBe(null); expect(s.data.statut).toBe('Vendu'); expect(s.data.pv).toBe(30); expect(s.data.dv).toBe('2026-11-27'); expect(s.data.canal).toBe('Vinted'); expect(s.data.marque).toBe('Tommy Hilfiger'); expect(s.data.h.length).toBe(2);
    expect(L.applySaleToPiece({ statut: 'Vendu', pv: 12 }, items[1], 1).warn).toBe('deja_vendue');
  });
  it('offres, favoris et messages incrémentent les compteurs de la bonne annonce', () => {
    const items = [{ vintedId: '1', title: 'Pull Tommy Hilfiger Colorblock – Taille S', price: 15.9 }];
    run(items, parseVintedEmail({ from: FROM, subject: 'Nouveau message à propos de Pull Tommy Hilfiger Colorblock – Taille S', text: 'x vient de t\'envoyer un message' }));
    run(items, parseVintedEmail({ from: FROM, subject: 'Nouvelle offre pour Pull Tommy Hilfiger Colorblock – Taille S', text: 'Nouvelle offre : 10,00 € au lieu de 15,90 €' }));
    expect(items[0].messagesCount).toBe(1); expect(items[0].offersCount).toBe(1); expect(items[0].lastOffer).toBe(10);
  });
  it('vente sur un article jamais synchronisé : aucune mise à jour, événement simplement journalisé', () => {
    expect(L.applyEvent({ type: 'sale_completed', title: 'Inconnu', transactionId: '9' }, [], '2026-11-28T10:00:00Z').updates).toEqual([]);
  });
  it('correspondance des colonnes et dates au format de Max', () => {
    expect(L.toDb({ saleStatus: 'completed', soldPrice: 3, inconnu: 1 })).toEqual({ sale_status: 'completed', sold_price: 3 }); expect(L.fromDb({ vinted_id: '1', price: '19.90' })).toEqual({ vintedId: '1', price: 19.9 });
    expect(L.parisDate('2026-11-30T23:30:00.000Z')).toBe('2026-12-01');
  });
});

describe('historique des ventes', () => {
  const sale = o => Object.assign({ transactionId: '900', itemId: '10', title: 'Pull Nike', price: 15, currency: 'EUR', date: '2026-06-02T10:00:00Z', status: 'Commande terminée', photo: null, buyer: 'acheteur1' }, o);
  it('complète une annonce connue sans écraser ce que les e-mails ont déjà donné ; l\'étape ne recule jamais', () => {
    const items = [{ vintedId: '10', isSold: true, saleStatus: null, transactionId: null, soldPrice: null }, { vintedId: '11', isSold: true, saleStatus: 'completed', transactionId: '901', soldPrice: 12.5, soldAt: '2026-04-28T10:00:00Z', completedAt: '2026-05-01T10:00:00Z', buyer: 'x' }];
    const r = L.mergeSales(items, [sale(), sale({ transactionId: '901', itemId: '11', price: 99, status: 'Envoyé' })], '2026-12-02T00:00:00Z');
    expect(r.inserts).toEqual([]); expect(r.updates).toEqual([{ vintedId: '10', patch: { transactionId: '900', soldPrice: 15, soldAt: '2026-06-02T10:00:00Z', completedAt: '2026-06-02T10:00:00Z', buyer: 'acheteur1', saleStatus: 'completed' } }]);
  });
  it('une vente dont l\'annonce n\'est plus dans le dressing devient une annonce vendue ; pas de doublon dans un même envoi', () => {
    const r = L.mergeSales([], [sale({ itemId: '20' }), sale({ itemId: '20' }), sale({ itemId: null, transactionId: '777', status: 'Expédié' })], '2026-12-02T00:00:00Z');
    expect(r.inserts.map(x => [x.vintedId, x.saleStatus, x.soldPrice, x.completedAt])).toEqual([['20', 'completed', 15, '2026-06-02T10:00:00Z'], ['tx777', 'shipped', 15, null]]);
    expect(L.toDb(r.inserts[0]).first_seen_at).toBe('2026-06-02T10:00:00Z');
  });
  it('sans identifiant d\'article : rattachée par titre identique (une seule annonce), l\'ancien doublon « tx » est retiré ; titre ambigu = pas de rattachement', () => {
    const items = [{ vintedId: '30', title: 'Pull Nike – Taille M', isSold: true }, { vintedId: 'tx900', title: 'Pull Nike – Taille M', isSold: true, transactionId: '900' },
      { vintedId: '31', title: 'Jean Levi\'s', isSold: true }, { vintedId: '32', title: 'Jean Levi\'s', isSold: true }];
    const r = L.mergeSales(items, [sale({ itemId: null, title: 'Pull Nike - taille m' }), sale({ itemId: null, transactionId: '901', title: 'Jean Levi\'s' })], '2026-12-02T00:00:00Z');
    expect(r.updates.map(u => u.vintedId)).toEqual(['30']); expect(r.removes).toEqual(['tx900']); expect(r.inserts.map(x => x.vintedId)).toEqual(['tx901']);
  });
  it('même vente reçue sous un autre numéro (lue depuis le profil) : même titre et même instant = pas de doublon, le vrai numéro est gardé', () => {
    const items = [{ vintedId: '40', title: 'Dickies – Sweat', isSold: true, transactionId: '24440521766', soldAt: '2026-11-19T20:56:09Z', saleStatus: 'shipped' },
      { vintedId: '41', title: 'Short Hommes', isSold: true, transactionId: '555', soldAt: '2026-01-01T10:00:00Z' }];
    const r = L.mergeSales(items, [sale({ itemId: null, transactionId: '91234567890123456', title: 'Dickies – Sweat', date: '2026-11-19T20:56:09Z', status: 'Commande finalisée' }),
      sale({ itemId: null, transactionId: '91234567890123457', title: 'Short Hommes', date: '2026-06-01T10:00:00Z' })], '2026-12-02T00:00:00Z');
    expect(r.updates).toEqual([{ vintedId: '40', patch: { soldPrice: 15, completedAt: '2026-11-19T20:56:09Z', buyer: 'acheteur1', saleStatus: 'completed' } }]);
    expect(r.inserts.map(x => x.vintedId)).toEqual(['tx91234567890123457']);   // autre date : c'est une autre vente (article remis en vente)
  });
  it('validation stricte de l\'envoi', () => {
    expect(L.validateSalesPayload({ kind: 'sales', syncedAt: '2026-12-02T00:00:00Z', sales: [sale()] }).ok).toBe(true);
    expect(L.validateSalesPayload({ kind: 'sales', syncedAt: '2026-12-02T00:00:00Z', sales: [sale({ transactionId: 'abc' })] }).ok).toBe(false);
    expect(L.validateSalesPayload({ kind: 'sales', syncedAt: '2026-12-02T00:00:00Z', sales: [sale({ photo: 'javascript:x' })] }).ok).toBe(false);
    expect(L.saleStatusFrom('Transaction réussie')).toBe('completed'); expect(L.saleStatusFrom('Colis expédié')).toBe('shipped'); expect(L.saleStatusFrom('En attente')).toBe('sold');
  });
});

describe('sécurité des entrées', () => {
  const item = { vintedId: '123', title: 'T', price: 10, currency: 'EUR', brand: null, size: null, status: null, url: 'https://www.vinted.fr/items/123', photo: null, favourites: 0, views: 1, isSold: false, isReserved: false, isHidden: false };
  it('payload de l\'extension : types stricts, 10 000 annonces au plus, URL Vinted seulement', () => {
    expect(L.validateSyncPayload({ vintedUserId: '42', country: 'www.vinted.fr', syncedAt: '2026-12-01T10:00:00Z', items: [item] }).ok).toBe(true);
    expect(L.validateSyncPayload({ vintedUserId: '42', country: 'x', syncedAt: '2026-12-01T10:00:00Z', items: [{ ...item, price: '10' }] }).ok).toBe(false);
    expect(L.validateSyncPayload({ vintedUserId: '42', country: 'x', syncedAt: '2026-12-01T10:00:00Z', items: [{ ...item, url: 'javascript:alert(1)' }] }).ok).toBe(false);
    expect(L.validateSyncPayload({ vintedUserId: '42', country: 'x', syncedAt: '2026-12-01T10:00:00Z', items: Array(10001).fill(item) }).ok).toBe(false);
    expect(L.validateSyncPayload({ vintedUserId: '42', country: 'x', syncedAt: '2026-12-01T10:00:00Z', items: [item, item] }).ok).toBe(false);
  });
  it('webhook : authentification Basic à temps constant', () => {
    expect(L.basicAuthOk('Basic ' + btoa('max:s3cret'), 's3cret')).toBe(true); expect(L.basicAuthOk('Basic ' + btoa('max:mauvais'), 's3cret')).toBe(false); expect(L.basicAuthOk(null, 's3cret')).toBe(false); expect(L.basicAuthOk('Basic ' + btoa('max:'), undefined)).toBe(false);
  });
  it('DKIM Vinted attesté par le serveur de réception, sinon pas d\'effet', () => {
    const h = v => [{ name: 'ARC-Authentication-Results', value: v }];
    expect(L.vintedDkimPass(h('i=1; mx.google.com; dkim=pass header.i=@vinted.fr header.s=s1; spf=pass'), 'no-reply@vinted.fr')).toBe(true);
    expect(L.vintedDkimPass(h('i=1; mx.google.com; dkim=fail header.i=@vinted.fr'), 'no-reply@vinted.fr')).toBe(false);
    expect(L.vintedDkimPass(h('i=1; mx.google.com; dkim=pass header.i=@pirate.com'), 'no-reply@vinted.fr')).toBe(false);
    expect(L.vintedDkimPass([], 'no-reply@vinted.fr')).toBe(false);
  });
  it('Postmark : lecture du payload, boîte par MailboxHash, Message-ID', () => {
    const m = L.readInbound({ FromFull: { Email: 'no-reply@vinted.fr', Name: 'Vinted' }, Subject: 'S', TextBody: 'B', MailboxHash: 'ab'.repeat(16), Headers: [{ Name: 'Message-ID', Value: '<x@vinted.fr>' }] }, null);
    expect(m.inboxId).toBe('ab'.repeat(16)); expect(m.from).toBe('Vinted <no-reply@vinted.fr>'); expect(m.messageId).toBe('<x@vinted.fr>');
  });
  it('confirmation Gmail : code lu seulement depuis l\'adresse de Google', () => {
    expect(L.gmailConfirmationCode('Équipe Gmail <forwarding-noreply@google.com>', '(#123456789) Confirmation de transfert Gmail - Recevoir des e-mails de x@gmail.com')).toBe('123456789');
    expect(L.gmailConfirmationCode('pirate@exemple.com', '(#123456789) Confirmation')).toBe(null);
  });
  it('confirmation Gmail par lien (format actuel, sans code dans le sujet) ; jamais un lien hors google.com', () => {
    const subj = '(Gmail) Confirmation de transfert – Recevez les messages de moi@gmail.com', from = 'Gmail <noreply@google.com>';
    const html = '<p>Pour confirmer : <a href="https://mail-settings.google.com/mail/vf-%5BANGjdJ%5D-abc?x=1&amp;y=2">ce lien</a></p>';
    expect(L.gmailConfirmationLink(from, subj, '', html)).toBe('https://mail-settings.google.com/mail/vf-%5BANGjdJ%5D-abc?x=1&y=2');
    expect(L.gmailConfirmationCode(from, subj, 'Code de confirmation : 987654321')).toBe('987654321');
    expect(L.gmailConfirmationLink(from, subj, 'https://pirate.example/vf-confirm')).toBe(null);
    expect(L.gmailConfirmationLink('pirate@exemple.com', subj, 'https://mail-settings.google.com/mail/vf-x')).toBe(null);
    expect(L.gmailConfirmationLink('noreply@google.com', 'Alerte de sécurité', 'https://accounts.google.com/vf-x')).toBe(null);
  });
  it('le journal ne garde ni coordonnées acheteur ni code de retrait', () => {
    expect(L.eventPayload({ type: 'x', buyerContact: { email: 'a@b' }, pickupCode: '123456', title: 'T' })).toEqual({ type: 'x', title: 'T' });
  });
});

describe('appli : suggestions, garde, vente appliquée', () => {
  const P = [{ id: 'a', statut: 'Disponible', marque: 'Tommy Hilfiger', taille: 'M', pvise: 30 }, { id: 'b', statut: 'Vendu', marque: 'Tommy Hilfiger', taille: 'M' }, { id: 'c', statut: 'Disponible', marque: 'Levi\'s', taille: 'M' }, { id: 'd', statut: 'Disponible', marque: 'Tommy Hilfiger', taille: 'L' }];
  it('suggestions : même marque (accents, casse), puis taille et prix ; jamais une pièce vendue ou déjà liée', () => {
    const s = V.suggestPieces({ title: 'TOMMY HILFIGER – Gilet zippé', brand: null, size: 'M', price: 29 }, P, new Set(), 5);
    expect(s.map(x => x.id)).toEqual(['a', 'd']); expect(s[0].why).toEqual(['marque', 'taille', 'prix']);
    expect(V.suggestPieces({ title: 'Tommy Hilfiger', size: 'M', price: 29 }, P, new Set(['a']), 5).map(x => x.id)).toEqual(['d']);
  });
  it('association en masse : seulement marque + taille, sans ex aequo, une pièce pour une seule annonce ; ventes terminées signalées', () => {
    const pieces = [
      { id: 'p1', statut: 'Disponible', marque: 'Levi\'s', taille: 'M', sub: 'Jean' },
      { id: 'p2', statut: 'Disponible', marque: 'Nike', taille: 'L' }, { id: 'p3', statut: 'Disponible', marque: 'Nike', taille: 'L' },
      { id: 'p4', statut: 'Disponible', marque: 'Zara', taille: 'S' },
      { id: 'p5', statut: 'Disponible', marque: 'Adidas', taille: 'XL' }];
    const ann = [
      { vinted_id: '1', title: 'Jean Levi\'s 501', brand: 'Levi\'s', size: 'M', price: 20 },                 /* sûre */
      { vinted_id: '2', title: 'Sweat Nike', brand: 'Nike', size: 'L', price: 15 },                         /* deux pièces Nike L : ex aequo */
      { vinted_id: '3', title: 'Robe Zara', brand: 'Zara', size: 'S', price: 10 }, { vinted_id: '4', title: 'Top Zara', brand: 'Zara', size: 'S', price: 8 },   /* deux annonces pour p4 */
      { vinted_id: '5', title: 'Veste Adidas', brand: 'Adidas', size: 'M', price: 30 },                     /* taille différente */
      { vinted_id: '6', title: 'Jean Levi\'s', brand: 'Levi\'s', size: 'M', piece_id: 'p9' }];              /* déjà liée */
    const r = V.bulkProposals(ann, pieces, new Set());
    expect(r.map(x => [x.vintedId, x.pieceId])).toEqual([['1', 'p1']]); expect(r[0].why).toContain('type');
    const s = V.bulkProposals([{ vinted_id: '7', title: 'Jean Levi\'s', brand: 'Levi\'s', size: 'M', sale_status: 'completed' }], pieces, new Set()); expect(s[0].sells).toBe(true);
    expect(V.bulkProposals(ann, pieces, new Set(['p1'])).length).toBe(0);
  });
  it('import du dressing : annonces en ligne seulement, masquées et ressemblantes décochées', () => {
    const pieces = [{ id: 'p1', statut: 'Disponible', marque: 'Nike', taille: 'L' }];
    const ann = [{ vinted_id: '1', title: 'Jean Levi\'s', brand: 'Levi\'s', size: 'M' }, { vinted_id: '2', title: 'Sweat Nike', brand: 'Nike', size: 'L' }, { vinted_id: '3', title: 'Top', brand: 'Zara', is_hidden: true },
      { vinted_id: '4', title: 'Vendu', brand: 'X', is_sold: true }, { vinted_id: '5', title: 'Lié', brand: 'X', piece_id: 'p9' }, { vinted_id: '6', title: 'Disparu', brand: 'X', missing: true }];
    const r = V.importCandidates(ann, pieces, new Set());
    expect(r.map(x => [x.vintedId, x.checked, x.reason])).toEqual([['1', true, ''], ['2', false, 'ressemble'], ['3', false, 'masquee']]); expect(r[1].similarId).toBe('p1');
  });
  it('fiche créée depuis une annonce : identifiant stable, prix visé, catégorie devinée, prix d\'achat non renseigné', () => {
    const p = V.pieceFromAnnonce({ vinted_id: '42', title: 'Pull col roulé Ralph Lauren', brand: 'Ralph Lauren', size: 'M', price: '24.90', url: 'https://www.vinted.fr/items/42', photo: 'https://img/1.jpg', first_seen_at: '2026-12-01T22:06:08Z' }, { now: 5, code: 'A12' });
    expect(p).toEqual({ id: 'vt-42', statut: 'Disponible', marque: 'Ralph Lauren', taille: 'M', pvise: 24.9, entree: '2026-12-01', pub: '2026-12-01', note: 'Pull col roulé Ralph Lauren', cree: 5, code: 'A12', cat: 'Sweat', sub: 'Pull Col Roulé', vinted: { id: '42', url: 'https://www.vinted.fr/items/42', photo: 'https://img/1.jpg' } });
    expect('achat' in p).toBe(false);
    expect(V.guessCategory('Jeans Levi\'s 501 W32')).toEqual({ cat: 'Pantalon' }); expect(V.guessCategory('Doudoune The North Face')).toEqual({ cat: 'Veste', sub: 'Doudoune' }); expect(V.guessCategory('Lot de 3 articles')).toBe(null);
    expect(V.pieceFromAnnonce({ vinted_id: '7', title: 'x', is_hidden: true }).statut).toBe('Pas Disponible');
  });
  it('dates de publication : vraie date Vinted à l\'import, correction des fiches déjà importées sans toucher une date modifiée à la main', () => {
    expect(V.pieceFromAnnonce({ vinted_id: '1', title: 'x', published_at: '2026-03-14T23:30:00Z', first_seen_at: '2026-12-01T22:00:00Z' }).pub).toBe('2026-03-15');
    const ann = [{ vinted_id: '1', piece_id: 'vt-1', published_at: '2026-03-14T10:00:00Z', first_seen_at: '2026-12-01T22:00:00Z' }, { vinted_id: '2', piece_id: 'vt-2', published_at: '2026-05-01T10:00:00Z', first_seen_at: '2026-12-01T22:00:00Z' },
      { vinted_id: '3', piece_id: 'autre', published_at: '2026-05-01T10:00:00Z', first_seen_at: '2026-12-01T22:00:00Z' }, { vinted_id: '4', piece_id: 'vt-4', published_at: null, first_seen_at: '2026-12-01T22:00:00Z' }];
    const P = [{ id: 'vt-1', pub: '2026-12-01', entree: '2026-12-01' }, { id: 'vt-2', pub: '2026-11-20', entree: '2026-12-01' }, { id: 'autre', pub: '2026-12-01' }, { id: 'vt-4', pub: '2026-12-01' }];
    expect(V.dateFixes(ann, P)).toEqual([{ id: 'vt-1', pub: '2026-03-14', entree: '2026-03-14' }]);
    // date de vente arrivée après l'import : remplie seulement si vide
    const sa = [{ vinted_id: '7', piece_id: 'vt-7', sold_at: '2026-11-12T23:30:00Z' }, { vinted_id: '8', piece_id: 'vt-8', sold_at: '2026-11-12T10:00:00Z' }, { vinted_id: '9', piece_id: 'vt-9', sold_at: null }];
    expect(V.soldDateFixes(sa, [{ id: 'vt-7', statut: 'Vendu' }, { id: 'vt-8', statut: 'Vendu', dv: '2026-11-10' }, { id: 'vt-9', statut: 'Vendu' }])).toEqual([{ id: 'vt-7', dv: '2026-11-13' }]);
    expect(L.validateSyncPayload({ vintedUserId: '42', country: 'x', syncedAt: '2026-12-01T10:00:00Z', items: [{ vintedId: '1', title: 'T', price: 1, currency: 'EUR', brand: null, size: null, status: null, url: null, photo: null, favourites: null, views: null, isSold: false, isReserved: false, isHidden: false, publishedAt: 'pas une date' }] }).ok).toBe(false);
    expect(L.toDb({ publishedAt: '2026-03-14T10:00:00Z' })).toEqual({ published_at: '2026-03-14T10:00:00Z' });
  });
  it('ventes passées : déjà notée, encore en stock et sans date sont décochées ; la fiche vendue a prix, date, canal, acheteur', () => {
    const P = [{ id: 'm1', statut: 'Vendu', marque: 'Nike', pv: 15, dv: '2026-06-05' }, { id: 'm2', statut: 'Disponible', marque: 'Zara', taille: 'S' }];
    const ann = [
      { vinted_id: '1', title: 'Sweat Nike', brand: 'Nike', is_sold: true, sale_status: 'completed', sold_price: 15, completed_at: '2026-06-02T10:00:00Z' },
      { vinted_id: '2', title: 'Robe Zara', brand: 'Zara', size: 'S', is_sold: true, sale_status: 'completed', sold_price: 9, completed_at: '2026-06-02T10:00:00Z' },
      { vinted_id: '3', title: 'Jean Levi\'s', brand: 'Levi\'s', is_sold: true, sale_status: 'sold' },
      { vinted_id: '4', title: 'Veste Carhartt', brand: 'Carhartt', is_sold: true, sale_status: 'completed', sold_price: 40, completed_at: '2026-07-10T22:30:00Z', buyer: 'ach', published_at: '2026-05-01T10:00:00Z' },
      { vinted_id: '5', title: 'En ligne', brand: 'X', is_sold: false }];
    expect(V.salesImportCandidates(ann, P, new Set()).map(x => [x.vintedId, x.checked, x.reason])).toEqual([['1', false, 'deja_notee'], ['2', false, 'en_stock'], ['3', false, 'sans_date'], ['4', true, '']]);
    const p = V.salePieceFromAnnonce(ann[3], { now: 1, code: 'V1' });
    expect([p.id, p.statut, p.pv, p.dv, p.canal, p.acheteur, p.pub, p.cat]).toEqual(['vt-4', 'Vendu', 40, '2026-07-11', 'Vinted', 'ach', '2026-05-01', 'Veste']); expect('pvise' in p).toBe(false);
    expect('pub' in V.salePieceFromAnnonce(ann[0], {})).toBe(false);
  });
  it('garde : réapplique une vente écrasée, accuse réception sinon', () => {
    const row = { piece_id: 'a', piece_patch: { statut: 'Vendu' }, app_ack: false };
    expect(V.guardDecision(row, { statut: 'Disponible' })).toBe('apply'); expect(V.guardDecision(row, { statut: 'Vendu' })).toBe('ack'); expect(V.guardDecision(row, null)).toBe('wait'); expect(V.guardDecision({ ...row, app_ack: true }, {})).toBe('none');
  });
  it('association d\'une vente terminée : statut, prix, date, canal, acheteur ; jamais d\'écrasement', () => {
    const patch = V.salePatch({ sold_price: '12.50', completed_at: '2026-11-27T15:12:00Z', buyer: 'acheteuse42' });
    expect(patch).toEqual({ statut: 'Vendu', pv: 12.5, dv: '2026-11-27', canal: 'Vinted', acheteur: 'acheteuse42' });
    expect(V.sellPiece(P[0], patch).piece.statut).toBe('Vendu'); expect(V.sellPiece(P[1], patch).warn).toBe('deja_vendue');
    expect(V.inboxAddress('abc@inbound.postmarkapp.com', 'ff')).toBe('abc+ff@inbound.postmarkapp.com'); expect(V.inboxAddress('', 'ff')).toBe('');
  });
});

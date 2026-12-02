// Rapprochement sûr mail → annonce : photo de l'article et conversation de la vente (copie anonymisée d'un vrai mail « Ton article s'est vendu ! »).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseRawMail } from '../supabase/functions/_shared/mime.ts';
import { parseVintedEmail, photoKey, photoKeys, conversationId, findStockMatch } from '../supabase/functions/_shared/vintedEmailParser.ts';
import { applyEvent, mergeSales, validateSalesPayload } from '../supabase/functions/_shared/vintedLogic.ts';
import { walletMatches } from '../src/modules/vinted-core.js';

const CONV = '0aaa1111-bbbb-4ccc-8ddd-eeeeffff0001';
const KEY = '06_00c9e_71RNNehMebb8sUt7HaywafG2/5432c0b2';
const TITLE = 'Caroll – Blazer femme Made in France – Noir/Bleu marine – Coton et viscose – Taille 38';
const mail = () => parseRawMail(readFileSync('tests/fixtures/vinted-article-vendu.eml', 'latin1'));
const ann = (o) => ({ vintedId: '1', title: 'Autre', price: 20, saleStatus: null, photo: null, ...o });

describe('indices sûrs dans les e-mails Vinted', () => {
  it('lit le vrai mail : titre, prix, photo et conversation', () => {
    const e = parseVintedEmail(mail());
    expect(e.type).toBe('item_sold');
    expect(e.title).toBe(TITLE);
    expect(e.price).toBe(20);
    expect(e.buyer).toBe('acheteur_test');
    expect(e.shipWithinDays).toBe(5);
    expect(e.photoKeys).toEqual([KEY]);
    expect(e.conversationId).toBe(CONV);
  });

  it("la miniature du mail et la photo de l'annonce ont le même identifiant", () => {
    expect(photoKey('https://images1.vinted.net/t/06_00c9e_71RNNehMebb8sUt7HaywafG2/150x210/5432c0b2.jpeg?s=1')).toBe(KEY);
    expect(photoKey('https://images1.vinted.net/t/06_00c9e_71RNNehMebb8sUt7HaywafG2/f800/5432c0b2.jpeg?s=2')).toBe(KEY);
    expect(photoKey('https://static-assets.vinted.com/vcrm/vinted_logo.png')).toBe(null);
    expect(photoKeys('<img src="https://static-assets.vinted.com/logo.png">')).toEqual([]);
  });

  it('conversation : lien en clair, lien encodé, rien ou ambigu', () => {
    expect(conversationId(`<a href="https://www.vinted.fr/inbox/${CONV}?x=1">`)).toBe(CONV);
    const b64 = btoa(`https://www.vinted.fr/inbox/${CONV}?l=a|corr|sig`);
    expect(conversationId(`<a href="https://links.vinted.com/t/${b64}">`)).toBe(CONV);
    expect(conversationId('<a href="https://links.vinted.com/t/aHR0cHM6Ly93d3cudmludGVkLmZy">')).toBe(null);
    expect(conversationId(`/inbox/${CONV} /inbox/0aaa1111-bbbb-4ccc-8ddd-eeeeffff0002`)).toBe(null);
  });

  it('la photo retrouve l\'annonce même si le titre a changé, et la conversation est retenue', () => {
    const items = [ann({ vintedId: 'A', title: 'Blazer Caroll noir T38 (nouveau titre)', photo: 'https://images1.vinted.net/t/06_00c9e_71RNNehMebb8sUt7HaywafG2/f800/5432c0b2.jpeg' }),
      ann({ vintedId: 'B', title: TITLE, photo: 'https://images1.vinted.net/t/02_x_autrephoto123/f800/aaaaaaaa.jpeg' })];
    const e = parseVintedEmail(mail());
    expect(findStockMatch(e, items).vintedId).toBe('A');
    const { updates } = applyEvent(e, items, '2026-11-21T07:55:41Z');
    expect(updates).toHaveLength(1);
    expect(updates[0].vintedId).toBe('A');
    expect(updates[0].patch).toMatchObject({ isSold: true, saleStatus: 'sold', soldPrice: 20, conversationId: CONV });
  });

  it('deux annonces avec la même photo : on retombe sur le titre', () => {
    const p = 'https://images1.vinted.net/t/06_00c9e_71RNNehMebb8sUt7HaywafG2/f800/5432c0b2.jpeg';
    const e = parseVintedEmail(mail());
    expect(findStockMatch(e, [ann({ vintedId: 'A', photo: p, title: 'X' }), ann({ vintedId: 'B', photo: p, title: TITLE })]).vintedId).toBe('B');
  });

  it('mails suivants : la conversation connue suffit, sans titre', () => {
    const items = [ann({ vintedId: 'A', title: 'Titre modifié', conversationId: CONV })];
    expect(findStockMatch({ type: 'order_update', title: 'rien à voir', conversationId: CONV }, items).vintedId).toBe('A');
  });

  it('bordereau d\'un lot : une annonce par photo', () => {
    const P = (k, f) => `https://images1.vinted.net/t/${k}/f800/${f}.jpeg`;
    const items = [ann({ vintedId: 'A', title: 'Pull', photo: P('01_aaaaaa', 'aaaaaa01') }), ann({ vintedId: 'B', title: 'Jean', photo: P('01_bbbbbb', 'bbbbbb01') }), ann({ vintedId: 'C', title: 'Pull', photo: P('01_cccccc', 'cccccc01') })];
    const ev = { type: 'shipping_label', titles: ['Pull', 'Jean'], photoKeys: ['01_aaaaaa/aaaaaa01', '01_bbbbbb/bbbbbb01'], trackingNumber: 'TRK12345678' };
    expect(applyEvent(ev, items, '2026-11-21T10:00:00Z').matched.sort()).toEqual(['A', 'B']);
  });

  it('ventes de l\'extension : conversation et photo reconnues et enregistrées', () => {
    const items = [{ vintedId: '10851134996', title: 'Ancien titre', isSold: true, photo: 'https://images1.vinted.net/t/06_00c9e_71RNNehMebb8sUt7HaywafG2/f800/5432c0b2.jpeg' }];
    const sale = { transactionId: '24481388130', itemId: null, title: 'Titre différent', price: 20, currency: 'EUR', date: '2026-11-21T07:55:00Z', status: 'Commande finalisée', photo: 'https://images1.vinted.net/t/06_00c9e_71RNNehMebb8sUt7HaywafG2/310x430/5432c0b2.jpeg', buyer: null, conversationId: CONV };
    expect(validateSalesPayload({ kind: 'sales', syncedAt: '2026-12-03T10:00:00Z', sales: [sale] }).ok).toBe(true);
    expect(validateSalesPayload({ kind: 'sales', syncedAt: '2026-12-03T10:00:00Z', sales: [{ ...sale, conversationId: 'pas-un-uuid' }] }).ok).toBe(false);
    const r = mergeSales(items, [sale], '2026-12-03T10:00:00Z');
    expect(r.inserts).toHaveLength(0);
    expect(r.updates[0]).toMatchObject({ vintedId: '10851134996', patch: { transactionId: '24481388130', conversationId: CONV } });
  });

  it('porte-monnaie : la conversation relie l\'opération à l\'annonce, même titre différent', () => {
    const line = { id: 1, date: '2026-11-25T10:00:00Z', amount: 20, title: 'Vente', subtitle: 'Titre totalement différent', entity_id: CONV, tx_id: '999' };
    const annonces = [{ vinted_id: 'A', title: 'Blazer', is_sold: true, conversation_id: CONV, piece_id: 'p1', transaction_id: '24481388130' }];
    const [m] = walletMatches([line], annonces, [{ id: 'p1', pv: 18 }]);
    expect(m.annonce.vinted_id).toBe('A');
    expect(m.ecart).toBe(2);
  });
});

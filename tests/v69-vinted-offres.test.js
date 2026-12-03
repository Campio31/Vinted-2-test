// Offres reçues lues par l'extension dans les conversations : validation, historique sans doublon, compteur par annonce.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { offerRows, offerTotals, validateOffersPayload } from '../supabase/functions/_shared/vintedLogic.ts';

const ok = { kind: 'offers', syncedAt: '2026-12-04T10:00:00.000Z', offers: [
  { key: 'o123', itemId: '555', conversationId: null, amount: 12, listPrice: 18, currency: 'EUR', at: '2026-12-01T09:00:00.000Z', status: null },
  { key: 'o124', itemId: '555', conversationId: '0b5a2f3e-1111-4222-8333-944445555666', amount: 14.5, listPrice: null, currency: 'EUR', at: null, status: 'Acceptée' },
] };

describe('offres : envoi de l\'extension', () => {
  it('accepte un envoi correct, refuse le reste', () => {
    expect(validateOffersPayload(ok).ok).toBe(true);
    const bad = (o) => validateOffersPayload({ ...ok, offers: [{ ...ok.offers[0], ...o }] }).ok;
    expect(bad({ itemId: 'abc' })).toBe(false);
    expect(bad({ amount: -1 })).toBe(false);
    expect(bad({ amount: '12' })).toBe(false);
    expect(bad({ key: 'o 1;drop' })).toBe(false);
    expect(bad({ conversationId: 'pas-un-uuid' })).toBe(false);
    expect(bad({ buyer: 'x' })).toBe(true);                         // champ en trop ignoré : il n'est jamais enregistré (offerRows)
    expect(Object.keys(offerRows([{ ...ok.offers[0], buyer: 'x' }])[0])).not.toContain('buyer');
    expect(validateOffersPayload({ ...ok, kind: 'sales' }).ok).toBe(false);
  });
  it('compteur par annonce et montant de la plus récente', () => {
    const t = offerTotals([
      { vinted_id: '555', montant: '12.00', offert_le: '2026-12-01T09:00:00Z' },
      { vinted_id: '555', montant: '15.00', offert_le: '2026-12-03T09:00:00Z' },
      { vinted_id: '555', montant: '10.00', offert_le: '2026-11-20T09:00:00Z' },
      { vinted_id: '777', montant: 20, offert_le: null, created_at: '2026-12-02T00:00:00Z' },
    ]);
    expect(t.get('555')).toEqual({ count: 3, last: 15 }); expect(t.get('777')).toEqual({ count: 1, last: 20 });
  });
  it('le serveur ne rattache une offre que par le numéro exact de l\'annonce et ne fait jamais descendre le compteur', () => {
    const src = readFileSync('supabase/functions/vinted-sync/index.ts', 'utf8'), part = src.slice(src.indexOf('kind === "offers"'), src.indexOf('validateSyncPayload(body)'));
    expect(part).toMatch(/\.in\("vinted_id"/); expect(part).not.toMatch(/title/);
    expect(part).toMatch(/s\.count > \(mine\.get\(vid\) \|\| 0\)/);
    expect(part).not.toMatch(/\.delete\(/);
  });
  it('table des offres : RLS et aucune colonne sur l\'acheteur', () => {
    const sql = readFileSync('supabase/migrations/20261205090000_vinted_offres.sql', 'utf8');
    expect(sql).toMatch(/enable row level security/); expect(sql).toMatch(/user_id = \(select auth\.uid\(\)\)/);
    expect(sql).not.toMatch(/buyer|acheteur_|login/i); expect(sql).not.toMatch(/\bpieces\b\s*\(/);
  });
});

// Le dépôt contient une ancienne copie de l'extension (sans clé) : on prend celle qui a une clé, sinon le test est sauté.
const MANIFEST = ['../extensions/extension-vinted/manifest.json', 'extension-vinted/manifest.json'].find((p) => existsSync(p) && /"key"\s*:/.test(readFileSync(p, 'utf8')));
it.skipIf(!MANIFEST)('identifiant fixe de l\'extension : le même côté extension (clé du manifest) et côté serveur', async () => {
  const { createHash } = await import('node:crypto');
  const key = JSON.parse(readFileSync(MANIFEST, 'utf8')).key;
  const id = [...createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32)].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join('');
  expect(readFileSync('supabase/functions/vinted-sync/index.ts', 'utf8')).toContain('"chrome-extension://' + id + '"');
});

const PARSE = ['extension-vinted/offers-parse.js', '../extensions/extension-vinted/offers-parse.js'].find(existsSync);
describe.skipIf(!PARSE)('offres : lecture d\'une conversation par l\'extension', () => {
  const M = (() => { const self = {}; if (PARSE) new Function('self', readFileSync(PARSE, 'utf8'))(self); return self.MaxOffers; })();
  const conv = (extra = {}, msgs) => ({ conversation: { id: '0b5a2f3e-1111-4222-8333-944445555666', transaction: { id: 9, item_id: 555, seller_id: 42, ...extra }, messages: msgs || [
    { id: 1, entity_type: 'message', entity: { body: 'Bonjour, c\'est dispo ?' }, created_at_ts: 1764580000 },
    { id: 2, entity_type: 'offer_request_message', entity: { id: 70, user_id: 7, price: { amount: '12.0', currency_code: 'EUR' }, original_price: { amount: '18.0' }, status_title: 'Refusée' }, created_at_ts: 1764590000 },
    { id: 3, entity_type: 'offer_request_message', entity: { id: 71, user_id: 42, price: '15.0', original_price: '18.0' }, created_at_ts: 1764600000 },
  ] } });
  it('offre reçue : article, montant, prix de l\'annonce, date, statut ; contre-offre du vendeur écartée ; rien sur l\'acheteur', () => {
    const r = M.offersFromConversation(conv(), '42');
    expect(r).toHaveLength(1);
    expect(r[0]).toEqual({ key: 'o70', itemId: '555', conversationId: '0b5a2f3e-1111-4222-8333-944445555666', amount: 12, listPrice: 18, currency: 'EUR', at: new Date(1764590000 * 1000).toISOString(), status: 'Refusée' });
    expect(JSON.stringify(r)).not.toMatch(/Bonjour|user_id|"7"/);
  });
  it('conversation où tu es l\'acheteur, ou sur un lot : ignorée', () => {
    expect(M.offersFromConversation(conv({ seller_id: 99 }), '42')).toEqual([]);
    expect(M.offersFromConversation(conv({ item_id: null, item_ids: [1, 2] }), '42')).toEqual([]);
  });
  it('sans identifiant Vinted connu : toutes les offres de la conversation sont gardées', () => {
    expect(M.offersFromConversation(conv(), null)).toHaveLength(2);
  });
  it('diagnostic : noms des champs seulement, jamais les valeurs', () => {
    const d = JSON.stringify(M.shapeOf(conv()));
    expect(d).toMatch(/offer_request_message/); expect(d).not.toMatch(/Bonjour|12\.0|555/);
  });
});

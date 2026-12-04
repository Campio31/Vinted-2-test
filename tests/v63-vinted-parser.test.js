// Port des 11 tests de référence (vinted-integration/reference/server/test/parser.test.js), données fictives, + expéditeurs usurpés.
import { test, expect } from 'vitest';
import { parseVintedEmail, findStockMatch } from '../supabase/functions/_shared/vintedEmailParser.ts';

const FROM = "L'équipe Vinted <no-reply@vinted.fr>";
const mail = (subject, text) => ({ from: FROM, subject, text });

test('article vendu (vendeur Pro, avec coordonnées acheteur)', () => {
  const e = parseVintedEmail(mail("Ton article s'est vendu !", `Bonjour vendeur_test,
acheteuse42 a acheté
Pull Tommy Hilfiger Colorblock – Blanc Rouge – Taille S
15,90 €
Nous transférerons le paiement sur ton porte-monnaie Vinted une fois la commande terminée.
Expédie cette commande au cours des 5 prochains jours.
Coordonnées de l'acheteur
Adresse : Marie Exemple, 1 rue Fictive, Bruxelles, 1000, Belgique
Adresse
e-mail : marie@exemple.com
N'hésite pas à contacter acheteuse42`));
  expect(e.type).toBe('item_sold'); expect(e.buyer).toBe('acheteuse42'); expect(e.title).toBe('Pull Tommy Hilfiger Colorblock – Blanc Rouge – Taille S'); expect(e.price).toBe(15.9); expect(e.shipWithinDays).toBe(5);
  expect(e.buyerContact.name).toBe('Marie Exemple'); expect(e.buyerContact.address).toBe('1 rue Fictive, Bruxelles, 1000, Belgique'); expect(e.buyerContact.email).toBe('marie@exemple.com');
});

test('article vendu, vendeur Pro : mise en page réelle (lignes vides, double espace avant « : »)', () => {
  /* structure relevée sur un vrai e-mail Vinted Pro de décembre 2026, données remplacées par des valeurs fictives */
  const e = parseVintedEmail(mail("Ton article s'est vendu !", `Bonjour vendeur_test,\n\r\n pseudo_fictif a acheté\n\r\n Pull Fictif – M\n\r\n 20,00 €\n\r\n Expédie cette commande au cours des 5 prochains jours.\n\r\n  Coordonnées de l'acheteur \n\r\n \r\n \r\n Adresse :\n\r\n Jeanne Fictive, 12 avenue de Exemple, Villeneuve-sur-Fiction, 99999, France\n\r\n\n\r\n \r\n  Adresse e-mail  :\n\r\n jeanne.fictive@exemple.com\n\r\n\n\r\n N'hésite pas à contacter pseudo_fictif`));
  expect(e.buyer).toBe('pseudo_fictif'); expect(e.price).toBe(20);
  expect(e.buyerContact).toEqual({ name: 'Jeanne Fictive', address: '12 avenue de Exemple, Villeneuve-sur-Fiction, 99999, France', email: 'jeanne.fictive@exemple.com' });
});

test("bordereau d'envoi pour un lot de 2 articles", () => {
  const e = parseVintedEmail(mail(
    "Bordereau d'envoi Vinted - à utiliser avant le 02/12/2026 21 h 30 pour Tommy Hilfiger – Gilet zippé – Bleu marine – 100 % coton – Taille M, Gilet zippé Tommy Hilfiger gris anthracite – Taille M – Premium Cotton",
    `Bonjour vendeur_test, Informations d'envoi : Article : Tommy Hilfiger – Gilet zippé …
Format du colis : 2000.0 g
N° de suivi : 8B00000000001
À envoyer avant le : 02/12/2026 21 h 30
N° de transaction : 24600000001`));
  expect(e.type).toBe('shipping_label');
  expect(e.titles).toEqual(['Tommy Hilfiger – Gilet zippé – Bleu marine – 100 % coton – Taille M', 'Gilet zippé Tommy Hilfiger gris anthracite – Taille M – Premium Cotton']);
  expect(e.trackingNumber).toBe('8B00000000001'); expect(e.transactionId).toBe('24600000001'); expect(e.weightGrams).toBe(2000); expect(e.shipBefore).toBe('2026-12-02T20:30:00.000Z');
});

test('colis déposé (HTML)', () => {
  const e = parseVintedEmail({ from: 'Vinted Go <no-reply@vinted.fr>', subject: 'Nous allons nous occuper de ton colis ! #1234567890123456',
    html: `<p>Le colis que tu as déposé dans un <b>relais Vinted Go</b> est prêt à être expédié.</p>
      <div>Numéro de suivi :</div><div>1234567890123456</div>
      <div>Détails de la commande</div><div><b>Pull Tommy Hilfiger à ...</b></div><div>19.90&nbsp;€</div>` });
  expect(e.type).toBe('parcel_dropped'); expect(e.trackingNumber).toBe('1234567890123456'); expect(e.titleTruncated).toBe(true); expect(e.price).toBe(19.9);
});

test("commande mise à jour : attente du retrait par l'acheteur", () => {
  const e = parseVintedEmail(mail('Commande mise à jour pour Tommy Jeans – Pull col rond – Bleu marine – Taille S', 'Bonjour, Nous attendons que acheteur99 récupère sa commande. Aller sur la conversation'));
  expect(e.type).toBe('order_update'); expect(e.status).toBe('awaiting_buyer_pickup'); expect(e.buyer).toBe('acheteur99'); expect(e.title).toBe('Tommy Jeans – Pull col rond – Bleu marine – Taille S');
});

test('transaction finalisée', () => {
  const e = parseVintedEmail(mail('La transaction est finalisée', `Jean,
Cette transaction est finalisée.
La vente de Pull Tommy Hilfiger à rayures – Taille XL a été réalisée avec succès.
N° de Transaction : #11122233344
Date : 27/11/2026 16 h 12
Montant de la commande : 19,90 €
Viré sur ton compte Vinted : 19,90 €`));
  expect(e.type).toBe('sale_completed'); expect(e.title).toBe('Pull Tommy Hilfiger à rayures – Taille XL'); expect(e.transactionId).toBe('11122233344'); expect(e.date).toBe('2026-11-27T15:12:00.000Z'); expect(e.payout).toBe(19.9);
});

test('nouvelle offre (format €10.00)', () => {
  const e = parseVintedEmail(mail('Nouvelle offre pour Tommy Hilfiger – Pull col V – Bordeaux – 100 % coton – Taille M',
    `Thomas, acheteur7 te propose d'acheter Tommy Hilfiger – Pull col V – Bordeaux – 100 % coton – Taille M à un prix plus bas.
€10.00 Nouvelle offre : €10.00 au lieu de €14.90 Répondre à l'offre`));
  expect(e.type).toBe('offer_received'); expect(e.buyer).toBe('acheteur7'); expect(e.offer).toBe(10); expect(e.price).toBe(14.9);
});

test('favori', () => {
  const e = parseVintedEmail(mail('Ton article Chemise Brooks Brothers blanche Traditional Fit | Taille 17-34 | 100% coton a été marqué comme favori',
    '20,00 € fan_du_style a ajouté ton article “Chemise Brooks Brothers blanche Traditional Fit | Taille 17-34 | 100% coton” dans ses favoris !'));
  expect(e.type).toBe('favourited'); expect(e.title).toBe('Chemise Brooks Brothers blanche Traditional Fit | Taille 17-34 | 100% coton'); expect(e.user).toBe('fan_du_style'); expect(e.price).toBe(20);
});

test('virement du porte-monnaie vers la banque : journalisé avec le montant, sans effet sur les annonces', () => {
  const e = parseVintedEmail(mail('Le transfert bancaire est en cours', 'Bonjour, ton transfert de 48,50 € vers ton compte bancaire est en cours. Il peut prendre jusqu\'à 5 jours ouvrés.'));
  expect(e.type).toBe('payout'); expect(e.amount).toBe(48.5);
  expect(parseVintedEmail(mail('Le transfert bancaire est en cours', 'Ton transfert est en cours.')).amount).toBeNull();
});

test('favori, autre formulation : « a été mis en favori »', () => {
  const e = parseVintedEmail(mail('Ton article Short NFL Tennessee Titans bleu marine taille L | Sport / Training / Football US a été mis en favori',
    '12,00 € membre_test a ajouté ton article “Short NFL Tennessee Titans bleu marine taille L | Sport / Training / Football US” dans ses favoris !'));
  expect(e.type).toBe('favourited'); expect(e.title).toBe('Short NFL Tennessee Titans bleu marine taille L | Sport / Training / Football US'); expect(e.user).toBe('membre_test'); expect(e.price).toBe(12);
});

test('nouveau message', () => {
  const e = parseVintedEmail(mail('Nouveau message à propos de Pull Tommy Hilfiger Colorblock – Taille S', "vendeur_test, acheteuse42 vient de t'envoyer un message à propos de l'article Pull Tommy Hilfiger Colorblock – Taille S. Voir le message"));
  expect(e.type).toBe('new_message'); expect(e.from).toBe('acheteuse42'); expect(e.title).toBe('Pull Tommy Hilfiger Colorblock – Taille S');
});

test('achat : colis à retirer en relais', () => {
  const e = parseVintedEmail({ from: 'Vinted Go <no-reply@vinted.fr>', subject: 'Aide-nous à faire de la place : récupère ton colis sans attendre ! #9999888877776666',
    text: `Bonjour Jean, Ton colis Vinted Go est arrivé. Tu peux dès à présent le récupérer.
Code de retrait Scanne ce QR code pour récupérer ton colis ou saisis le code suivant : 123456
À retirer avant le 01/12/2026 Nous le retournerons à l'expéditeur si tu ne le récupères pas à temps.
Adresse Relais Vinted Go Tabac Exemple 1 place Fictive Paris
Détails de la commande Tommy Hilfiger – Gilet... 24.90 €
Numéro de suivi : 9999888877776666` });
  expect(e.type).toBe('purchase_ready_for_pickup'); expect(e.trackingNumber).toBe('9999888877776666'); expect(e.pickupCode).toBe('123456'); expect(e.pickupBefore).toBe('2026-12-01T22:59:00.000Z');
  expect(e.pickupPoint).toBe('Relais Vinted Go Tabac Exemple 1 place Fictive Paris'); expect(e.title).toBe('Tommy Hilfiger – Gilet...'); expect(e.price).toBe(24.9);
});

test('expéditeur non Vinted ignoré, gabarit inconnu signalé', () => {
  expect(parseVintedEmail({ from: 'pirate@exemple.com', subject: 'La transaction est finalisée' }).type).toBe('ignored');
  expect(parseVintedEmail({ from: FROM, subject: 'Ton avis compte' }).type).toBe('unknown');
});

test('rapprochement : titre tronqué + prix, puis n° de transaction', () => {
  const stock = [{ vintedId: '1', title: 'Pull Tommy Hilfiger à rayures – Taille XL', price: 19.9 }, { vintedId: '2', title: 'Pull Tommy Hilfiger à col roulé', price: 35 }, { vintedId: '3', title: "Jean Levi's 501", price: 20, transactionId: '555' }];
  expect(findStockMatch({ type: 'parcel_dropped', title: 'Pull Tommy Hilfiger à ...', price: 19.9 }, stock).vintedId).toBe('1');
  expect(findStockMatch({ type: 'sale_completed', transactionId: '555', title: 'autre' }, stock).vintedId).toBe('3');
  expect(findStockMatch({ type: 'sale_completed', title: "Jean Levi's 501" }, [{ ...stock[2], saleStatus: 'completed' }])).toBe(null);
});

test('correctif : un nom « Vinted » ou un domaine qui imite Vinted ne suffit pas', () => {
  ['Vinted <pirate@exemple.com>', 'no-reply@vinted-promo.com', 'x@vinted.fr.exemple.com', 'Vinted'].forEach(from => expect(parseVintedEmail({ from, subject: 'La transaction est finalisée' }).type).toBe('ignored'));
  ['no-reply@vinted.fr', 'Vinted <noreply@mail.vinted.com>', 'no-reply@vinted.co.uk'].forEach(from => expect(parseVintedEmail({ from, subject: 'La transaction est finalisée' }).type).toBe('sale_completed'));
});

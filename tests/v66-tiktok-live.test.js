import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';
import * as L from '../supabase/functions/_shared/tiktokLogic.ts';
import * as K from '../src/modules/tiktok-core.js';

let T, TV;
const $ = id => document.getElementById(id);
beforeAll(async () => { await demarrer(60); localStorage.setItem('vtAutoOff', 'true'); T = await import('../src/modules/tools-index.js'); await import('../src/modules/vinted-view.js'); TV = await import('../src/modules/tiktok-view.js'); });

/* Produit au format réel de page_list (Console LIVE), anonymisé. */
const RAW = { product_id: '1730000000000000001', title: 'Pull col roulé laine', format_origin_price: '20 €', format_available_price: '15 €', stock_num: 3, stock_status: 1,
  cover: { uri: 'tos-useast2a-i-0000/abcdef0123456789', url_list: ['https://p16-oec-eu-common-no.tiktokcdn-eu.com/tos-useast2a-i-0000/abcdef0123456789~tplv-resize:200:200.jpeg'], thumb_url_list: [] },
  category_info: { id: '1', name: 'Pulls' }, seller_info: { seller_id: '999' }, streamer_selling_view: { steamer_selling_items: [{ show_text: '5.0', steamer_selling_item_type: 7 }] } };

describe('TikTok Live : logique serveur (étiquettes)', () => {
  it('montants TikTok lus en euros', () => {
    expect(L.parseEuro('20 €')).toBe(20); expect(L.parseEuro('1 234,50 €')).toBe(1234.5); expect(L.parseEuro('€20.00')).toBe(20); expect(L.parseEuro('1.234,5')).toBe(1234.5); expect(L.parseEuro('gratuit')).toBe(null); expect(L.parseEuro('')).toBe(null);
  });
  it('validation : identifiant numérique, doublons retirés, photo https seulement, aucun lien accepté depuis l\'extension', () => {
    expect(L.validateProductsPayload({ kind: 'x' }).ok).toBe(false);
    expect(L.validateProductsPayload({ kind: 'products', products: [{ productId: 'abc' }] }).ok).toBe(false);
    const v = L.validateProductsPayload({ kind: 'products', allIds: ['1730000000000000001', 'x'], products: [
      { productId: '1730000000000000001', title: 'A', price: '20 €', photo: 'http://non-securise/x.jpg', photoHash: 'zz', stock: 2, piece_id: 'pirate' },
      { productId: '1730000000000000001', title: 'doublon' }] });
    expect(v.ok).toBe(true); expect(v.data.products).toHaveLength(1); expect(v.data.products[0]).toMatchObject({ price: 20, photo: null, photoHash: null, stock: 2 }); expect(v.data.allIds).toEqual(['1730000000000000001']);
    const row = L.productRow(v.data.products[0]); expect(row).not.toHaveProperty('piece_id'); expect(row).not.toHaveProperty('ballot_ref'); expect(row.missing).toBe(false);
  });
  it('étiquettes : pièce (prix d\'achat + marge), ballot du Live connecté (coût moyen), ballot des fiches (reste à récupérer), introuvable', () => {
    const ctx = { pieces: new Map([['p1', { code: 'A12', achat: '4', statut: 'Disponible' }]]), lc: [{ id: 'b1', label: 'Ballot pulls', landedCost: 12000, knownUnits: 40 }],
      pc: new Map([['Lot mars', [{ achat: 5, statut: 'Vendu', pv: 20, frais: 2 }, { achat: 5, statut: 'Disponible' }, { achat: 5 }]]]) };
    let l = L.labelFor({ productId: '1', pieceId: 'p1', price: 20 }, ctx); expect(l.text).toBe('A12 · Achat 4,00 €'); expect(l.cost).toBe(4); expect(l.margin).toBe(16);
    l = L.labelFor({ productId: '1', ballotRef: 'lc:b1', price: 15 }, ctx); expect(l.text).toBe('Ballot « Ballot pulls » · 3,00 € / pièce'); expect(l.margin).toBe(12);
    l = L.labelFor({ productId: '1', ballotRef: 'pc:Lot mars', price: 10 }, ctx); expect(l.cost).toBe(5); expect(l.text).toContain('rentabilisé');
    ctx.pc.get('Lot mars')[0].pv = 8; l = L.labelFor({ productId: '1', ballotRef: 'pc:Lot mars', price: 10 }, ctx); expect(l.text).toContain('reste 9,00 € à récupérer');
    expect(L.labelFor({ productId: '1', pieceId: 'zz' }, ctx).warn).toBe('piece_introuvable'); expect(L.labelFor({ productId: '1', ballotRef: 'lc:nope' }, ctx).warn).toBe('ballot_introuvable');
    expect(L.labelFor({ productId: '1' }, ctx).kind).toBe('none');
    expect(L.labelFor({ productId: '1', ballotRef: 'lc:b2' }, { ...ctx, lc: [{ id: 'b2', label: 'Sans nombre', landedCost: 5000, knownUnits: null }] }).text).toContain('nombre de pièces à indiquer');
  });
  it('origine : une extension Chrome, jamais une page web', () => {
    expect(L.originOk(null, '')).toBe(true); expect(L.originOk('chrome-extension://' + 'a'.repeat(32), '')).toBe(true); expect(L.originOk('https://pirate.example', '')).toBe(false);
    expect(L.originOk('chrome-extension://' + 'b'.repeat(32), 'chrome-extension://' + 'a'.repeat(32))).toBe(false);
  });
});

/* le dossier de l'extension n'est pas dans le dépôt du site : tests sautés là-bas, faits sur l'ordinateur de travail */
describe.skipIf(!existsSync('extension-tiktok/manifest.json'))('TikTok Live : extension', () => {
  const load = (file, g) => new Function(...Object.keys(g), readFileSync('extension-tiktok/' + file, 'utf8'))(...Object.values(g));
  it('produit de la Console LIVE normalisé (prix, photo, stock) ; liste fusionnée sans doublon', () => {
    const root = {}; load('content.js', { globalThis: root, chrome: undefined });
    const n = root.MaxTT.normalizeProduct(RAW);
    expect(n).toEqual({ productId: '1730000000000000001', title: 'Pull col roulé laine', price: 20, availablePrice: 15, photo: RAW.cover.url_list[0], photoUri: RAW.cover.uri, stock: 3 });
    expect(root.MaxTT.normalizeProduct({ product_id: 'x' })).toBe(null);
    const m = new Map(); expect(root.MaxTT.mergeProducts(m, [RAW, RAW])).toBe(true); expect(m.size).toBe(1); expect(root.MaxTT.mergeProducts(m, [RAW])).toBe(false);
    /* produit d'enchère (champs dans product_info, prix de départ) ; vu ensuite dans une liste plus pauvre : rien de connu n'est effacé */
    const AUC = { auction_id: '55', product_info: { product_id: '1730000000000000007', product_name: 'Lot 3 pulls', format_start_price: '1 €', main_image: { url_list: ['https://p16-oec-eu-common-no.tiktokcdn-eu.com/a/b.jpeg'], uri: 'a/b' }, stock: 1 } };
    expect(root.MaxTT.normalizeProduct(AUC)).toMatchObject({ productId: '1730000000000000007', title: 'Lot 3 pulls', price: 1, stock: 1, photoUri: 'a/b' });
    /* enchère : prix de départ sous un autre nom ; clé d'image identique quelle que soit la taille affichée */
    expect(root.MaxTT.normalizeProduct({ product_id: '1730000000000000009', title: 'T shirt', auction_start_price: { format_price: '1 €' } }).price).toBe(1);
    expect(root.MaxTT.anyPrice({ start_price: { amount: '2.5', currency: 'EUR' } })).toBe(2.5); expect(root.MaxTT.anyPrice({ start_price: 150 })).toBe(null);
    expect(root.MaxTT.imgKey('https://p16-oec-eu-common-no.tiktokcdn-eu.com/tos-x/abcdef0123456789~tplv-resize:200:200.jpeg')).toBe('abcdef0123456789');
    expect(root.MaxTT.imgKey('https://p19-oec-eu.tiktokcdn-eu.com/tos-x/abcdef0123456789~tplv-aphluv4xwc-crop-webp:300:300.webp?from=1')).toBe('abcdef0123456789');
    expect(root.MaxTT.imgKey('tos-x/abcdef0123456789')).toBe('abcdef0123456789');
    root.MaxTT.mergeProducts(m, [AUC]); root.MaxTT.mergeProducts(m, [{ product_id: '1730000000000000007' }]); expect(m.get('1730000000000000007')).toMatchObject({ title: 'Lot 3 pulls', price: 1 });
  });
  it('mode « Enregistrer le live » : rien avant activation, puis copie sans paramètres d\'adresse ni jetons', async () => {
    const sent = [], ls = [], ORDER = { code: 0, data: { orders: [{ order_id: '5770000000000000001', buyer_nickname: 'acheteur_test', x_token: 'SECRET' }] } };
    const win = { fetch: async () => new Response(JSON.stringify(ORDER)), postMessage: m => sent.push(m), addEventListener: (_, f) => ls.push(f), XMLHttpRequest: null };
    load('page-hook.js', { window: win, location: { origin: 'https://shop.tiktok.com', href: 'https://shop.tiktok.com/streamer/live/product/dashboard' } });
    expect(sent.map(m => m.type)).toEqual(['TT_HELLO']);
    const url = 'https://shop.tiktok.com/api/v1/live/orders?msToken=SECRET';
    await win.fetch(url); await new Promise(x => setTimeout(x, 20)); expect(sent).toHaveLength(1);
    ls.forEach(f => f({ source: { not: 'window' }, origin: 'https://shop.tiktok.com', data: { source: 'max-tt-ext', type: 'TT_REC', on: true } }));
    await win.fetch(url); await new Promise(x => setTimeout(x, 20)); expect(sent).toHaveLength(1);
    ls.forEach(f => f({ source: win, origin: 'https://shop.tiktok.com', data: { source: 'max-tt-ext', type: 'TT_REC', on: true } }));
    const r = await win.fetch(url); expect((await r.json()).code).toBe(0);
    for (let i = 0; i < 20 && sent.length < 2; i++) await new Promise(x => setTimeout(x, 5));
    expect(sent[1]).toMatchObject({ type: 'TT_RAW', payload: { kind: 'http', path: 'shop.tiktok.com/api/v1/live/orders' } });
    expect(sent[1].payload.body.data.orders[0]).toMatchObject({ order_id: '5770000000000000001', x_token: '[masqué]' });
    expect(JSON.stringify(sent)).not.toContain('SECRET');
  });
  it('la page reçoit sa réponse intacte ; seule une copie des produits est transmise (toutes les listes, enchères comprises), sans l\'adresse', async () => {
    const sent = [], bodies = {
      page_list: { code: 0, data: { products: [RAW], full_list_data: { full_product_ids: [RAW.product_id] }, page_info: {} } },
      auction_list: { code: 0, data: { auction_info_list: [{ auction_id: '9', product_info: { product_id: '1730000000000000008', product_name: 'Enchère' } }] } },
      get: { code: 0, data: { unread_count: 3 } } };
    const resps = []; const win = { fetch: async (u) => { const r = new Response(JSON.stringify(bodies[u.split('?')[0].split('/').pop()])); resps.push(r); return r; }, postMessage: m => sent.push(m), XMLHttpRequest: null };
    load('page-hook.js', { window: win, location: { origin: 'https://shop.tiktok.com', href: 'https://shop.tiktok.com/streamer/live/product/dashboard' } });
    const url = 'https://shop.tiktok.com/api/v1/streamer_desktop/live_product/page_list?page_scene=3&msToken=SECRET&X-Bogus=SECRET';
    const r = await win.fetch(url); expect(r).toBe(resps[0]); expect((await r.json()).code).toBe(0);
    for (let i = 0; i < 20 && !sent.length; i++) await new Promise(x => setTimeout(x, 5));
    expect(sent).toHaveLength(1); expect(sent[0].payload).toMatchObject({ list: 'page_list' }); expect(sent[0].payload.products[0].product_id).toBe(RAW.product_id);
    expect(JSON.stringify(sent)).not.toContain('SECRET');
    await win.fetch('https://shop.tiktok.com/api/v1/streamer_desktop/live_auction/auction_list?x=1'); for (let i = 0; i < 20 && sent.length < 2; i++) await new Promise(x => setTimeout(x, 5));
    expect(sent[1].payload.list).toBe('auction_list'); expect(sent[1].payload.products[0].product_info.product_id).toBe('1730000000000000008');
    await win.fetch('https://shop.tiktok.com/api/v1/streamer_desktop/notification/unread_count/get'); await new Promise(x => setTimeout(x, 20)); expect(sent).toHaveLength(2);
  });
  it('pont : seulement les pages de Max ; l\'adresse du serveur devient tiktok-sync', async () => {
    const src = readFileSync('extension-tiktok/max-bridge.js', 'utf8');
    const run = (host, path, msg) => { const store = {}, sent = [], ls = []; const root = { dataset: {} };
      const win = { addEventListener: (_, f) => ls.push(f), postMessage: m => sent.push(m) };
      const chrome = { runtime: { getManifest: () => ({ version: '0.1.3' }) }, storage: { local: { set: async o => Object.assign(store, o) } } };
      new Function('window', 'document', 'location', 'chrome', src)(win, { documentElement: root }, { hostname: host, pathname: path, origin: 'https://' + host }, chrome);
      return (async () => { for (const f of ls) await f({ source: win, origin: 'https://' + host, data: msg }); return { root, store, sent }; })(); };
    const good = { source: 'max-app', type: 'MAX_VINTED_PAIR', token: 'max_' + 'b'.repeat(48), apiUrl: 'https://amuszvkfmvumsopylyyh.supabase.co/functions/v1/vinted-sync' };
    let r = await run('campio31.github.io', '/Vinted-2-test/', good); expect(r.root.dataset.maxTiktokExt).toBe('0.1.3'); expect(r.store.ttApiUrl).toBe('https://amuszvkfmvumsopylyyh.supabase.co/functions/v1/tiktok-sync'); expect(r.sent[0]).toMatchObject({ type: 'MAX_TIKTOK_PAIRED', ok: true });
    r = await run('evil.example', '/Vinted-2/', good); expect(r.store.apiToken).toBeUndefined();
    r = await run('campio31.github.io', '/Vinted-2/', { ...good, apiUrl: 'https://pirate.example/functions/v1/tiktok-sync' }); expect(r.store.apiToken).toBeUndefined(); expect(r.sent[0].ok).toBe(false);
  });
  it('manifeste : lecture seule, aucune permission superflue', () => {
    const m = JSON.parse(readFileSync('extension-tiktok/manifest.json', 'utf8'));
    expect(m.permissions).toEqual(['storage']); expect(m.host_permissions.every(h => /^https:\/\/(shop\.tiktok\.com|\*\.tiktokcdn(-eu|-us)?\.com|(akbwyxbllrfeibmtwdbh|amuszvkfmvumsopylyyh)\.supabase\.co)\/\*$/.test(h))).toBe(true);
    const all = ['content.js', 'page-hook.js', 'background.js', 'recorder.js', 'popup.js'].map(f => readFileSync('extension-tiktok/' + f, 'utf8')).join('\n');
    expect(all).not.toMatch(/\.click\(|scrollTo|scrollBy|dispatchEvent|X-Bogus|msToken/);
  });
});

describe('TikTok Live : liens dans Max', () => {
  it('ballots proposés, coût d\'un produit relié, suggestion par photo (une seule pièce), saisie d\'un nouveau ballot', () => {
    const P = [{ id: 'a', code: 'A1', achat: 6, statut: 'Disponible', ballot: 'Lot 1' }, { id: 'b', achat: 4, statut: 'Vendu', pv: 12, frais: 1, ballot: 'Lot 1' }, { id: 'c', statut: 'Disponible' }];
    const lc = { ballots: [{ id: 'b7', label: 'Ballot jeans', landedCost: 9000, knownUnits: 30 }] };
    const B = K.ballotOptions(P, lc); expect(B.map(b => b.ref)).toEqual(['lc:b7', 'pc:Lot 1']); expect(B[0].unit).toBe(3); expect(B[1]).toMatchObject({ cost: 10, n: 2, unit: 5, rec: 11, reste: 0 });
    expect(K.productCost({ price: '20', piece_id: 'a' }, P, lc)).toMatchObject({ cost: 6, margin: 14 }); expect(K.productCost({ price: 10, ballot_ref: 'lc:b7' }, P, lc)).toMatchObject({ cost: 3, margin: 7 });
    expect(K.productCost({ ballot_ref: 'pc:Inconnu' }, P, lc).missing).toBe(true);
    const h = 'f0f0f0f00f0f0f0f';
    expect(K.photoSuggestions([{ product_id: '1', photo_hash: h }], P, { a: h }, new Set())).toEqual({ 1: 'a' });
    expect(K.photoSuggestions([{ product_id: '1', photo_hash: h }], P, { a: h, c: h }, new Set())).toEqual({});           // deux pièces : choix manuel
    expect(K.photoSuggestions([{ product_id: '1', photo_hash: h }], P, { a: h }, new Set(['a']))).toEqual({});           // déjà reliée
    /* cas réel : deux T-shirts différents photographiés sur le même fond orange (9 bits d'écart) → aucune proposition */
    expect(K.photoSuggestions([{ product_id: '1', photo_hash: '10e094d4c4c0c084' }], P, { a: '10e88eccccc4c484' }, new Set())).toEqual({});
    /* photo identique, mais un autre produit TikTok lui ressemble trop (6 bits) : ce style de photo ne permet pas de trancher */
    expect(K.photoSuggestions([{ product_id: '1', photo_hash: '10e88cccccc4c060' }, { product_id: '2', photo_hash: '10e88eccccc4c484' }], P, { a: '10e88cccccc4c060' }, new Set())).toEqual({});
    expect(K.photoSuggestions([{ product_id: '1', photo_hash: 'caa2a8a8f0e8e0e8' }, { product_id: '2', photo_hash: '10e88eccccc4c484' }], P, { a: 'caa2a8a8f0e8e0ea' }, new Set())).toEqual({ 1: 'a' });
    expect(K.checkNewBallot('Lot', '120,50', '40')).toBe(null); expect(K.checkNewBallot('', '1', '1')).toBe('nom'); expect(K.checkNewBallot('L', 'abc', '1')).toBe('prix'); expect(K.checkNewBallot('L', '1', '0')).toBe('nombre');
  });
  function fakeSb(uid, db, writes) {
    const q = (table) => { let rows = db[table].filter(r => r.user_id === uid), patch = null; const api = {
      select() { return api; }, order() { return api; }, limit() { return api; }, eq(k, v) { rows = rows.filter(r => String(r[k]) === String(v)); return api; },
      update(p) { patch = p; return api; },
      then(res) { if (patch) { writes.push({ table, patch, n: rows.length }); rows.forEach(r => Object.assign(r, patch)); } return Promise.resolve({ data: rows, error: null }).then(res); } }; return api; };
    return { from: q, rpc: () => Promise.resolve({ data: [{ jeton: 'max_' + 'c'.repeat(48) }], error: null }), storage: { from: () => ({ download: async () => ({ data: null }) }) } };
  }
  it('écran : produits du compte seulement ; relier par code, à un ballot créé (prix + nombre de pièces), délier ; seul le lien est écrit', async () => {
    expect(T.TOOLS.some(x => x.k === 'tiktok')).toBe(true);
    const c = app.cloud, s = app.sb, u = app.user, cfg0 = app.cfg.liveco, writes = [];
    app.save({ id: 'tt-p1', code: 'TT1', statut: 'Disponible', achat: 7, marque: 'Levi\'s' });
    const db = { tiktok_produits: [
      { user_id: 'u1', product_id: '1730000000000000001', title: 'Jean Levi\'s 501', price: 25, stock: 1, piece_id: null, ballot_ref: null, missing: false, last_seen_at: '2026-12-02T10:00:00Z' },
      { user_id: 'u1', product_id: '1730000000000000002', title: 'Pull générique', price: 10, stock: 30, piece_id: null, ballot_ref: null, missing: false, last_seen_at: '2026-12-02T10:00:00Z' },
      { user_id: 'u2', product_id: '1730000000000000009', title: 'Produit d\'un autre compte', price: 5, missing: false }] };
    try {
      app.cloud = true; app.sb = fakeSb('u1', db, writes); app.user = { id: 'u1' };
      await TV.openTiktok('relier'); const txt = $('shc').textContent; expect(txt).toContain('Jean Levi\'s 501'); expect(txt).not.toContain('Produit d\'un autre compte');
      document.querySelector('[data-code="1730000000000000001"]').value = 'TT1'; document.querySelector('[data-tt="piece"][data-v="1730000000000000001"]').click();
      for (let i = 0; i < 50 && !db.tiktok_produits[0].piece_id; i++) await new Promise(r => setTimeout(r, 10));
      expect(db.tiktok_produits[0].piece_id).toBe('tt-p1'); expect(app.P.find(p => p.id === 'tt-p1').achat).toBe(7);
      await TV.openTiktok('ballots'); $('tt_bl').value = 'Ballot pulls'; $('tt_bp').value = '150'; $('tt_bn').value = '50'; document.querySelector('[data-tt="newb"]').click();
      const b = app.cfg.liveco.ballots.find(x => x.label === 'Ballot pulls'); expect(b).toMatchObject({ landedCost: 15000, knownUnits: 50 });
      await TV.openTiktok('relier'); const sel = document.querySelector('[data-bsel="1730000000000000002"]'); sel.value = 'lc:' + b.id; document.querySelector('[data-tt="ballot"][data-v="1730000000000000002"]').click();
      for (let i = 0; i < 50 && !db.tiktok_produits[1].ballot_ref; i++) await new Promise(r => setTimeout(r, 10));
      expect(db.tiktok_produits[1].ballot_ref).toBe('lc:' + b.id);
      await TV.openTiktok('relies'); expect($('shc').textContent).toMatch(/3[.,]00/); expect($('shc').textContent).toMatch(/7[.,]00/);
      document.querySelector('[data-tt="unlink"][data-v="1730000000000000001"]').click(); for (let i = 0; i < 50 && db.tiktok_produits[0].piece_id; i++) await new Promise(r => setTimeout(r, 10));
      expect(db.tiktok_produits[0].piece_id).toBe(null);
      expect(writes.every(w => w.table === 'tiktok_produits' && Object.keys(w.patch).every(k => ['piece_id', 'ballot_ref', 'lien_at'].includes(k)) && w.n === 1)).toBe(true);
      expect(db.tiktok_produits[2]).not.toHaveProperty('piece_id');
    } finally { app.remove('tt-p1'); app.setCfg({ liveco: cfg0 }); app.cloud = c; app.sb = s; app.user = u; $('sheet').hidden = true; }
  });
  it('écran ouvert avant l\'arrivée des produits : il se met à jour sans être rouvert, sans effacer une saisie', async () => {
    const c = app.cloud, s = app.sb, u = app.user, db = { tiktok_produits: [] };
    try {
      app.cloud = true; app.sb = fakeSb('u1', db, []); app.user = { id: 'u1' };
      await TV.openTiktok('relier'); expect($('shc').textContent).toContain(t('Aucun produit reçu pour l\'instant. Installe l\'extension « Max – Synchro TikTok Live », connecte-la (onglet Réglages), puis ouvre ta Console LIVE de TikTok Shop.'));
      db.tiktok_produits.push({ user_id: 'u1', product_id: '1730000000000000003', title: 'Occasion Haut de sport', price: 20, stock: 41, piece_id: null, ballot_ref: null, missing: false, last_seen_at: '2026-12-02T20:38:19Z' });
      expect(await TV.refreshTiktok()).toBe(true); expect($('shc').textContent).toContain('Occasion Haut de sport');
      document.querySelector('[data-code="1730000000000000003"]').value = 'X1'; db.tiktok_produits[0].last_seen_at = '2026-12-02T20:39:00Z';
      expect(await TV.refreshTiktok()).toBe(false); expect(document.querySelector('[data-code="1730000000000000003"]').value).toBe('X1');
    } finally { app.cloud = c; app.sb = s; app.user = u; $('sheet').hidden = true; }
  });
  it('connexion en un clic : même message que Vinted, réponse de l\'extension TikTok attendue', async () => {
    expect(await TV.pairTiktok('max_' + 'a'.repeat(48), 'x', window, 30)).toBe(false);
    const got = [], bridge = e => { const d = e.data; if (d && d.source === 'max-app') { got.push(d); window.postMessage({ source: 'max-tiktok-ext', type: 'MAX_TIKTOK_PAIRED', ok: true }, '*'); } };
    window.addEventListener('message', bridge);
    try { expect(await TV.pairTiktok('max_' + 'a'.repeat(48), 'https://amuszvkfmvumsopylyyh.supabase.co/functions/v1/vinted-sync', window, 500)).toBe(true); expect(got[0].type).toBe('MAX_VINTED_PAIR'); }
    finally { window.removeEventListener('message', bridge); }
  });
});

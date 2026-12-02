import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { demarrer } from './helpers.js';
import { app } from '../src/state.js';
import { existsSync } from 'node:fs';

let T, VV;
const $ = id => document.getElementById(id);
beforeAll(async () => { await demarrer(60); localStorage.setItem('vtAutoOff', 'true'); T = await import('../src/modules/tools-index.js'); VV = await import('../src/modules/vinted-view.js'); });
afterAll(() => { VV.stopGuard(); $('sheet').hidden = true; });

/* Faux client Supabase : RLS simulé par user_id, pour vérifier ce que l'appli lit et écrit. */
function fakeSb(uid, db) {
  const q = (table) => { let rows = db[table].filter(r => r.user_id === uid), patch = null; const api = {
    select() { return api; }, order() { return api; }, limit() { return api; }, range(a, b) { rows = rows.slice(a, b + 1); return api; }, is(k, v) { rows = rows.filter(r => (r[k] ?? null) === v); return api; }, eq(k, v) { rows = rows.filter(r => String(r[k]) === String(v)); return api; },
    update(p) { patch = p; return api; }, maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    then(res) { if (patch) rows.forEach(r => Object.assign(r, patch)); return Promise.resolve({ data: rows, error: null }).then(res); } }; return api; };
  const rpc = (n) => { const res = n === 'vinted_generer_jeton' ? { data: [{ jeton: 'max_' + 'a'.repeat(48), inbox_id: 'f'.repeat(32) }], error: null } : n === 'vinted_stats_resume' ? { data: db.resume || [], error: null } : { data: null, error: null };
    const p = Promise.resolve(res); p.range = (a, b) => Promise.resolve({ ...res, data: res.data && res.data.slice(a, b + 1) }); return p; };
  return { from: q, rpc };
}

describe('Vinted (écrans)', () => {
  it('outil au menu ; sans compte connecté, explique qu\'il faut se connecter', async () => {
    expect(T.TOOLS.some(x => x.k === 'vinted')).toBe(true); const c = app.cloud, s = app.sb, u = app.user; app.cloud = false;
    await VV.openVinted(); expect($('shc').textContent).toContain(t('Connecte-toi à ton compte Max (Réglages) pour utiliser la synchro Vinted : elle passe par le serveur.')); app.cloud = c; app.sb = s; app.user = u;
  });
  it('association confirmée d\'une vente terminée : la pièce passe en Vendu, les lignes d\'un autre compte restent invisibles', async () => {
    const c = app.cloud, s = app.sb, u = app.user; const piece = { id: 'vt-p1', statut: 'Disponible', marque: 'Tommy Hilfiger', taille: 'M', code: 'VT1' }; app.save(piece);
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32), retention_mois: 36 }], vinted_annonces: [
      { user_id: 'u1', vinted_id: '10', title: 'Tommy Hilfiger – Gilet', brand: 'Tommy Hilfiger', size: 'M', price: 30, sale_status: 'completed', sold_price: 30, completed_at: '2026-11-27T15:12:00Z', buyer: 'acheteuse42', piece_id: null, ignoree: false, last_seen_at: '2026-11-28' },
      { user_id: 'u2', vinted_id: '99', title: 'Annonce d\'un autre compte', price: 5, piece_id: null, ignoree: false, last_seen_at: '2026-11-28' }],
      vinted_evenements: [], vinted_achats: [] };
    app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
    await VV.openVinted('associer'); expect($('shc').textContent).toContain('Tommy Hilfiger – Gilet'); expect($('shc').textContent).not.toContain('Annonce d\'un autre compte');
    document.querySelector('[data-vt="link"][data-v="10"]').click(); for (let i = 0; i < 50 && !db.vinted_annonces[0].piece_id; i++) await new Promise(r => setTimeout(r, 10));
    const p = app.P.find(x => x.id === 'vt-p1'); expect(p.statut).toBe('Vendu'); expect(p.pv).toBe(30); expect(p.dv).toBe('2026-11-27'); expect(p.canal).toBe('Vinted'); expect(p.acheteur).toBe('acheteuse42');
    expect(db.vinted_annonces[0].piece_id).toBe('vt-p1'); expect(db.vinted_annonces[1].piece_id).toBe(null);
    await VV.openVinted('reglages'); document.querySelector('[data-vt="gen"]').click(); for (let i = 0; i < 50 && !$('vt_tok'); i++) await new Promise(r => setTimeout(r, 10)); expect($('vt_tok').value).toMatch(/^max_[0-9a-f]{48}$/);
    app.remove('vt-p1'); app.cloud = c; app.sb = s; app.user = u;
  });
  it('connexion de l\'extension en un clic : jeton et adresse du serveur transmis, rien à copier ; sans réponse, le jeton s\'affiche', async () => {
    expect(VV.syncUrl({ supabaseUrl: 'https://amuszvkfmvumsopylyyh.supabase.co/' })).toBe('https://amuszvkfmvumsopylyyh.supabase.co/functions/v1/vinted-sync'); expect(VV.syncUrl({})).toBe('');
    expect(await VV.pairExtension('max_' + 'a'.repeat(48), 'x', window, 30)).toBe(false);                     // extension absente : pas de réponse
    const c = app.cloud, s = app.sb, u = app.user, got = [];
    const bridge = e => { const d = e.data; if (d && d.source === 'max-app') { got.push(d); window.postMessage({ source: 'max-vinted-ext', type: 'MAX_VINTED_PAIRED', ok: true }, '*'); } };
    const C = window.STOCK_CONFIG = window.STOCK_CONFIG || {}, url0 = C.supabaseUrl; C.supabaseUrl = 'https://amuszvkfmvumsopylyyh.supabase.co';
    window.addEventListener('message', bridge); document.documentElement.dataset.maxVintedExt = '0.4.0';
    try {
      app.cloud = true; app.sb = fakeSb('u1', { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32) }], vinted_annonces: [], vinted_evenements: [], vinted_achats: [] }); app.user = { id: 'u1' };
      await VV.openVinted('reglages'); expect($('shc').textContent).toContain(t('Connecter l\'extension'));
      document.querySelector('[data-vt="pair"]').click(); for (let i = 0; i < 100 && !got.length; i++) await new Promise(r => setTimeout(r, 10));
      for (let i = 0; i < 100 && $('vt_tok'); i++) await new Promise(r => setTimeout(r, 10));
      expect(got[0].token).toMatch(/^max_[0-9a-f]{48}$/); expect(got[0].apiUrl).toBe('https://amuszvkfmvumsopylyyh.supabase.co/functions/v1/vinted-sync'); expect($('vt_tok')).toBe(null);
    } finally { C.supabaseUrl = url0; window.removeEventListener('message', bridge); delete document.documentElement.dataset.maxVintedExt; app.cloud = c; app.sb = s; app.user = u; }
  });
  /* le dossier de l'extension n'est pas dans le dépôt du site : test sauté là-bas, fait sur l'ordinateur de travail */
  it.skipIf(!existsSync('extension-vinted/max-bridge.js'))('extension : le pont n\'accepte que les pages de Max et un serveur Max', async () => {
    const src = (await import('node:fs')).readFileSync('extension-vinted/max-bridge.js', 'utf8');
    const run = (host, path, msg) => { const store = {}, sent = [], ls = []; const root = { dataset: {} };
      const win = { addEventListener: (_, f) => ls.push(f), postMessage: m => sent.push(m) };
      const chrome = { runtime: { getManifest: () => ({ version: '0.4.0' }) }, storage: { local: { set: async o => Object.assign(store, o) } } };
      new Function('window', 'document', 'location', 'chrome', src)(win, { documentElement: root }, { hostname: host, pathname: path, origin: 'https://' + host }, chrome);
      return (async () => { for (const f of ls) await f({ source: win, origin: 'https://' + host, data: msg }); return { root, store, sent }; })(); };
    const good = { source: 'max-app', type: 'MAX_VINTED_PAIR', token: 'max_' + 'b'.repeat(48), apiUrl: 'https://amuszvkfmvumsopylyyh.supabase.co/functions/v1/vinted-sync' };
    let r = await run('campio31.github.io', '/Vinted-2-test/index.html', good); expect(r.root.dataset.maxVintedExt).toBe('0.4.0'); expect(r.store.apiToken).toBe(good.token); expect(r.sent[0].ok).toBe(true);
    r = await run('campio31.github.io', '/autre-site/', good); expect(r.root.dataset.maxVintedExt).toBeUndefined(); expect(r.store.apiToken).toBeUndefined();
    r = await run('campio31.github.io', '/Vinted-2/', { ...good, apiUrl: 'https://pirate.example/functions/v1/vinted-sync' }); expect(r.store.apiToken).toBeUndefined(); expect(r.sent[0].ok).toBe(false);
  });
  it('association en masse : relecture, vente terminée décochée par défaut, validation en une fois', async () => {
    const c = app.cloud, s = app.sb, u = app.user;
    app.save({ id: 'vb-1', statut: 'Disponible', marque: 'Carhartt', taille: 'M' }); app.save({ id: 'vb-2', statut: 'Disponible', marque: 'Patagonia', taille: 'L' });
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32) }], vinted_evenements: [], vinted_achats: [], vinted_annonces: [
      { user_id: 'u1', vinted_id: '31', title: 'Veste Carhartt', brand: 'Carhartt', size: 'M', price: 40, piece_id: null, ignoree: false, last_seen_at: '2026-12-01' },
      { user_id: 'u1', vinted_id: '32', title: 'Polaire Patagonia', brand: 'Patagonia', size: 'L', price: 35, sale_status: 'completed', sold_price: 35, completed_at: '2026-11-30T10:00:00Z', piece_id: null, ignoree: false, last_seen_at: '2026-12-01' }] };
    app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
    await VV.openVinted('associer'); expect($('shc').textContent).toContain(t('{n} association(s) sûre(s) proposée(s)', { n: 2 }));
    document.querySelector('[data-vt="bulk"]').click();
    expect(document.querySelector('[data-bk="31"]').checked).toBe(true); expect(document.querySelector('[data-bk="32"]').checked).toBe(false);
    document.querySelector('[data-vt="bkgo"]').click(); for (let i = 0; i < 50 && !db.vinted_annonces[0].piece_id; i++) await new Promise(r => setTimeout(r, 10));
    expect(db.vinted_annonces[0].piece_id).toBe('vb-1'); expect(db.vinted_annonces[1].piece_id).toBe(null); expect(app.P.find(x => x.id === 'vb-2').statut).toBe('Disponible');
    app.remove('vb-1'); app.remove('vb-2'); app.cloud = c; app.sb = s; app.user = u;
  });
  it('import du dressing : fiches créées dans le stock et reliées ; relancer ne crée pas de doublon', async () => {
    const c = app.cloud, s = app.sb, u = app.user, avant = app.P.length;
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32) }], vinted_evenements: [], vinted_achats: [], vinted_annonces: [
      { user_id: 'u1', vinted_id: '51', title: 'Doudoune Moncler', brand: 'MonclerTest', size: 'L', price: 120, photo: null, piece_id: null, ignoree: false, last_seen_at: '2026-12-01', first_seen_at: '2026-12-01T10:00:00Z' },
      { user_id: 'u1', vinted_id: '52', title: 'Jean Diesel', brand: 'DieselTest', size: '32', price: 25, photo: null, piece_id: null, ignoree: false, last_seen_at: '2026-12-01', first_seen_at: '2026-12-01T10:00:00Z' }] };
    app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
    await VV.openVinted('associer'); document.querySelector('[data-vt="imp"]').click();
    expect(document.querySelectorAll('[data-ik]').length).toBe(2); $('vt_iph').checked = false; $('vt_iph').dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-vt="ikgo"]').click(); for (let i = 0; i < 80 && !db.vinted_annonces[1].piece_id; i++) await new Promise(r => setTimeout(r, 10));
    expect(app.P.length).toBe(avant + 2); const p = app.P.find(x => x.id === 'vt-51'); expect(p.statut).toBe('Disponible'); expect(p.marque).toBe('MonclerTest'); expect(p.pvise).toBe(120); expect(p.cat).toBe('Veste'); expect(p.code).toBeTruthy();
    expect(db.vinted_annonces[0].piece_id).toBe('vt-51'); expect(db.vinted_annonces[1].piece_id).toBe('vt-52');
    await VV.openVinted('associer'); expect(document.querySelector('[data-vt="imp"]')).toBe(null); expect(app.P.length).toBe(avant + 2);
    app.remove('vt-51'); app.remove('vt-52'); app.cloud = c; app.sb = s; app.user = u;
  });
  it('ventes passées : fiches vendues créées et reliées, la vente déjà notée reste décochée', async () => {
    const c = app.cloud, s = app.sb, u = app.user, avant = app.P.length;
    app.save({ id: 'mx-1', statut: 'Vendu', marque: 'StoneTest', pv: 50, dv: '2026-08-01' });
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32) }], vinted_evenements: [], vinted_achats: [], vinted_annonces: [
      { user_id: 'u1', vinted_id: '61', title: 'Veste StoneTest', brand: 'StoneTest', price: 50, is_sold: true, sale_status: 'completed', sold_price: 50, completed_at: '2026-08-02T10:00:00Z', piece_id: null, ignoree: false, last_seen_at: '2026-12-01' },
      { user_id: 'u1', vinted_id: '62', title: 'Pull ArmorTest', brand: 'ArmorTest', price: 30, is_sold: true, sale_status: 'completed', sold_price: 28, completed_at: '2026-09-15T10:00:00Z', buyer: 'ach2', piece_id: null, ignoree: false, last_seen_at: '2026-12-01' }] };
    app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
    await VV.openVinted('associer'); document.querySelector('[data-vt="impv"]').click();
    expect(document.querySelector('[data-ik="61"]').checked).toBe(false); expect(document.querySelector('[data-ik="62"]').checked).toBe(true);
    $('vt_iph').checked = false; $('vt_iph').dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-vt="ikgo"]').click(); for (let i = 0; i < 80 && !db.vinted_annonces[1].piece_id; i++) await new Promise(r => setTimeout(r, 10));
    const p = app.P.find(x => x.id === 'vt-62'); expect(p.statut).toBe('Vendu'); expect(p.pv).toBe(28); expect(p.dv).toBe('2026-09-15'); expect(p.canal).toBe('Vinted'); expect(p.acheteur).toBe('ach2');
    expect(db.vinted_annonces[1].piece_id).toBe('vt-62'); expect(db.vinted_annonces[0].piece_id).toBe(null); expect(app.P.length).toBe(avant + 2);
    app.remove('vt-62'); app.remove('mx-1'); app.cloud = c; app.sb = s; app.user = u;
  });
  it('assistant e-mails : 4 étapes, filtre Gmail téléchargeable, lien de confirmation Gmail affiché, vert dès le premier e-mail', async () => {
    const c = app.cloud, s = app.sb, u = app.user, cou = URL.createObjectURL, files = [];
    URL.createObjectURL = b => { files.push(b); return 'blob:x'; };
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32), retention_mois: 36 }], vinted_annonces: [], vinted_evenements: [], vinted_achats: [] };
    try {
      app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
      await VV.openVinted('reglages'); const txt = $('shc').textContent;
      expect($('vt_addr').value).toBe('f'.repeat(32) + '@synoshops.com'); expect(txt).toContain(t('Importe le filtre Vinted')); expect(document.querySelector('[data-vt="refresh"]')).not.toBe(null);
      document.querySelector('[data-vt="filtre"]').click(); expect(files.length).toBe(1);
      const xml = await files[0].text(); expect(xml).toContain("name='forwardTo' value='" + 'f'.repeat(32) + "@synoshops.com'");
      db.vinted_connexions[0].gmail_link = 'https://mail.google.com/mail/vf-abc'; db.vinted_evenements.push({ user_id: 'u1', auth_ok: true, created_at: '2026-12-02T10:00:00Z' });
      await VV.openVinted('reglages'); expect(document.querySelector('a[href="https://mail.google.com/mail/vf-abc"]')).not.toBe(null);
      expect($('shc').textContent).toContain(t('C\'est en place : dernier e-mail Vinted reçu le {d}.', { d: new Date('2026-12-02T10:00:00Z').toLocaleString(app.LOC) }));
    } finally { URL.createObjectURL = cou; app.cloud = c; app.sb = s; app.user = u; }
  });
  it('association automatique : la pièce sûre est reliée et passe en Vendu ; « Défaire » remet tout comme avant et ne recommence pas', async () => {
    const c = app.cloud, s = app.sb, u = app.user; localStorage.removeItem('vtAutoOff'); localStorage.removeItem('vtAutoLog'); localStorage.removeItem('vtAutoNo');
    app.save({ id: 'au-1', statut: 'Disponible', marque: 'AutoTestBrand', taille: 'L', pvise: 45, code: 'AU1' });
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32) }], vinted_evenements: [], vinted_achats: [], vinted_annonces: [
      { user_id: 'u1', vinted_id: '71', title: 'Veste AutoTestBrand', brand: 'AutoTestBrand', size: 'L', price: 44, sale_status: 'completed', sold_price: 44, completed_at: '2026-11-30T10:00:00Z', piece_id: null, ignoree: false, last_seen_at: '2026-12-01' }] };
    try {
      app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
      await VV.openVinted('associer');
      expect(db.vinted_annonces[0].piece_id).toBe('au-1'); expect(app.P.find(x => x.id === 'au-1').statut).toBe('Vendu');
      expect($('shc').textContent).toContain(t('Associées automatiquement'));
      document.querySelector('[data-vt="undo"][data-v="71"]').click(); for (let i = 0; i < 50 && db.vinted_annonces[0].piece_id; i++) await new Promise(r => setTimeout(r, 10));
      expect(db.vinted_annonces[0].piece_id).toBe(null); expect(db.vinted_annonces[0].app_ack).toBe(true);
      const p = app.P.find(x => x.id === 'au-1'); expect(p.statut).toBe('Disponible'); expect(p.pv == null || p.pv === '').toBe(true);
      expect(await VV.autoAssociate(db.vinted_annonces)).toBe(0); expect(db.vinted_annonces[0].piece_id).toBe(null);   // refusée une fois : plus jamais automatique
    } finally { localStorage.setItem('vtAutoOff', 'true'); app.remove('au-1'); app.cloud = c; app.sb = s; app.user = u; }
  });
  it('onglet Annonces : vues et favoris dans le temps, annonces à revoir d\'abord, conseil chiffré', async () => {
    const c = app.cloud, s = app.sb, u = app.user, old = new Date(Date.now() - 40 * 864e5).toISOString(), d7 = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32) }], vinted_evenements: [], vinted_achats: [], vinted_annonces: [
      { user_id: 'u1', vinted_id: '81', title: 'Manteau qui stagne', price: 40, views: 300, favourites: 2, published_at: old, url: 'https://www.vinted.fr/items/81', piece_id: null, ignoree: false, last_seen_at: '2026-12-01' },
      { user_id: 'u1', vinted_id: '82', title: 'Pull tout neuf', price: 20, views: 10, favourites: 1, published_at: new Date().toISOString(), piece_id: null, ignoree: false, last_seen_at: '2026-12-01' },
      { user_id: 'u1', vinted_id: '83', title: 'Vendu déjà', price: 20, views: 90, favourites: 9, is_sold: true, published_at: old, piece_id: null, ignoree: false, last_seen_at: '2026-12-01' }],
      resume: [{ vinted_id: '81', first_day: d7, day_7: d7, views: 300, views_7: 298, favourites: 2, favourites_7: 2 }] };
    try {
      app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
      await VV.openVinted('stats'); for (let i = 0; i < 50 && !$('shc').textContent.includes('Manteau'); i++) await new Promise(r => setTimeout(r, 10));
      const txt = $('shc').textContent;
      expect(txt).toContain(t('{n} annonce(s) en ligne', { n: 2 })); expect(txt).not.toContain('Vendu déjà');
      expect(txt).toContain(t('Ne bouge plus')); expect(txt).toContain(t('+{n} en 7 j', { n: 2 }));
      expect(txt.indexOf('Manteau qui stagne')).toBeLessThan(txt.indexOf('Pull tout neuf'));
      expect(document.querySelector('#shc a[href="https://www.vinted.fr/items/81"]')).not.toBe(null);
    } finally { app.cloud = c; app.sb = s; app.user = u; }
  });
  it('onglet Porte-monnaie : totaux, écart avec le prix noté dans Max, correction au clic', async () => {
    const c = app.cloud, s = app.sb, u = app.user; app.save({ id: 'pm-1', statut: 'Vendu', marque: 'PmTest', pv: 25, dv: '2026-11-28' });
    const db = { vinted_connexions: [{ user_id: 'u1', inbox_id: 'f'.repeat(32) }], vinted_evenements: [], vinted_achats: [], vinted_annonces: [
      { user_id: 'u1', vinted_id: '91', title: 'Blazer PmTest', is_sold: true, transaction_id: '9555', piece_id: 'pm-1', ignoree: false, last_seen_at: '2026-12-01' }],
      vinted_porte_monnaie: [{ user_id: 'u1', line_id: '1', date: '2026-11-29T01:20:18Z', amount: 20, title: 'Vente', subtitle: 'Blazer PmTest', tx_id: '9555' },
        { user_id: 'u1', line_id: '2', date: '2026-12-01T23:47:14Z', amount: -420.9, title: 'Virement', subtitle: '', tx_id: null }],
      vinted_porte_monnaie_mois: [{ user_id: 'u1', annee: 2026, mois: 11, solde_debut: 58, solde_fin: 420.9 }] };
    try {
      app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
      await VV.openVinted('porte'); for (let i = 0; i < 50 && !document.querySelector('[data-vt="pmfix"]'); i++) await new Promise(r => setTimeout(r, 10));
      expect($('shc').textContent).toContain(t('Prix de vente à vérifier')); expect($('shc').textContent).toContain(t('Mois par mois'));
      document.querySelector('[data-vt="pmfix"][data-v="1"]').click();
      expect(app.P.find(x => x.id === 'pm-1').pv).toBe(20);
    } finally { app.remove('pm-1'); app.cloud = c; app.sb = s; app.user = u; }
  });
  it('garde : une vente écrasée par une modification locale est réappliquée, puis accusée', async () => {
    const c = app.cloud, s = app.sb, u = app.user; app.save({ id: 'vt-p2', statut: 'Disponible', marque: 'X' });
    const db = { vinted_annonces: [{ user_id: 'u1', vinted_id: '20', piece_id: 'vt-p2', app_ack: false, piece_patch: { statut: 'Vendu', pv: 12, dv: '2026-11-27', canal: 'Vinted' } }] };
    app.cloud = true; app.sb = fakeSb('u1', db); app.user = { id: 'u1' };
    expect(await VV.guard()).toBe(1); expect(app.P.find(x => x.id === 'vt-p2').statut).toBe('Vendu'); expect(db.vinted_annonces[0].app_ack).toBe(true); expect(await VV.guard()).toBe(0);
    app.remove('vt-p2'); app.cloud = c; app.sb = s; app.user = u;
  });
});

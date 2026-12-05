// Logique pure de la synchro Vinted (sans base, sans réseau) : testable avec vitest, utilisée par les Edge Functions.
// deno-lint-ignore-file no-explicit-any
import { findStockMatch, isFromVinted, fromAddress, photoKey, isConversationId } from "./vintedEmailParser.ts";
import { parseRawMail } from "./mime.ts";

export type Item = Record<string, any>;            // annonce en camelCase (vintedId, title, price, saleStatus…)
export type Update = { vintedId: string; patch: Record<string, any> };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Applique un événement e-mail aux annonces (spécification : prototype server.js). Renvoie les modifications, sans rien écrire.
 *  Cycle d'une vente : sold → label_created → shipped → awaiting_buyer_pickup → completed. */
export function applyEvent(event: Record<string, any>, items: Item[], nowIso: string, nowMs = Date.parse(nowIso)): { updates: Update[]; matched: string[] } {
  const list = items.map((i) => ({ ...i }));      // copie : les mises à jour successives se voient (ex. lot)
  const updates: Update[] = [];
  const up = (it: Item | null, patch: Record<string, any>) => { if (!it) return; Object.assign(it, patch); const u = updates.find((x) => x.vintedId === it.vintedId); if (u) Object.assign(u.patch, patch); else updates.push({ vintedId: it.vintedId, patch: { ...patch } }); };
  switch (event.type) {
    case "item_sold": {
      const it = findStockMatch(event, list);
      up(it, { isSold: true, saleStatus: "sold", soldAt: nowIso, soldPrice: event.price ?? null, buyer: event.buyer ?? null,
        shipBefore: event.shipWithinDays ? new Date(nowMs + event.shipWithinDays * 864e5).toISOString() : null,
        ...(event.conversationId && it && !it.conversationId ? { conversationId: event.conversationId } : {}) });
      break;
    }
    case "shipping_label": {
      // Lot : chaque photo du mail désigne une annonce ; sinon (photos absentes ou introuvables), les titres de l'objet du mail.
      const titles: string[] = event.titles || [];
      const byPhoto = (event.photoKeys || []).map((k: string) => { const m = list.filter((i) => i.saleStatus !== "completed" && photoKey(i.photo) === k); return m.length === 1 ? m[0] : null; }).filter(Boolean);
      const targets = byPhoto.length && byPhoto.length >= titles.length ? byPhoto : titles.map((t) => findStockMatch(event, list, t));
      for (const it of targets) up(it, { saleStatus: "label_created", trackingNumber: event.trackingNumber ?? null, transactionId: event.transactionId ?? null, shipBefore: event.shipBefore ?? null });
      break;
    }
    case "parcel_dropped": {
      const byTrack = list.filter((i) => i.trackingNumber && i.trackingNumber === event.trackingNumber);
      byTrack.forEach((it) => up(it, { saleStatus: "shipped", shippedAt: nowIso }));
      if (!byTrack.length) up(findStockMatch(event, list), { saleStatus: "shipped", shippedAt: nowIso, trackingNumber: event.trackingNumber ?? null });
      break;
    }
    case "order_update":
      if (event.status === "awaiting_buyer_pickup") up(findStockMatch(event, list), { saleStatus: "awaiting_buyer_pickup" });
      break;
    case "sale_completed": {
      // Un lot partage le même n° de transaction : tous ses articles sont clôturés, le montant est réparti au prorata des prix.
      const first = findStockMatch(event, list);
      const lot = event.transactionId ? list.filter((i) => i.transactionId === event.transactionId && i.saleStatus !== "completed") : [];
      const group = lot.length ? lot : first ? [first] : [];
      const total = group.reduce((s, i) => s + (i.price ?? 0), 0);
      for (const it of group) {
        const share = group.length === 1 || !total ? 1 : (it.price ?? 0) / total;
        up(it, { isSold: true, saleStatus: "completed", completedAt: event.date ?? nowIso, transactionId: event.transactionId ?? it.transactionId ?? null,
          soldPrice: event.price != null ? r2(event.price * share) : null, payout: event.payout != null ? r2(event.payout * share) : null, lotSize: group.length });
      }
      break;
    }
    case "offer_received": { const it = findStockMatch(event, list); up(it, { offersCount: (it?.offersCount ?? 0) + 1, lastOffer: event.offer ?? null }); break; }
    case "favourited": { const it = findStockMatch(event, list); up(it, { favourites: (it?.favourites ?? 0) + 1 }); break; }
    case "new_message": { const it = findStockMatch(event, list); up(it, { messagesCount: (it?.messagesCount ?? 0) + 1 }); break; }
  }
  return { updates, matched: updates.map((u) => u.vintedId) };
}

/* ---------- correspondance camelCase ↔ colonnes ---------- */
const COLS: Record<string, string> = { vintedId: "vinted_id", title: "title", price: "price", currency: "currency", brand: "brand", size: "size", status: "status", url: "url", photo: "photo", favourites: "favourites", views: "views",
  isSold: "is_sold", isReserved: "is_reserved", isHidden: "is_hidden", pieceId: "piece_id", saleStatus: "sale_status", transactionId: "transaction_id", trackingNumber: "tracking_number", buyer: "buyer", soldPrice: "sold_price",
  payout: "payout", lotSize: "lot_size", shipBefore: "ship_before", soldAt: "sold_at", shippedAt: "shipped_at", completedAt: "completed_at", offersCount: "offers_count", messagesCount: "messages_count", lastOffer: "last_offer", missing: "missing", publishedAt: "published_at", firstSeenAt: "first_seen_at", photoHash: "photo_hash", conversationId: "conversation_id" };
/* Empreinte de photo facultative (extension 0.5+) : 16 caractères hexadécimaux. */
const HASH = (v: any) => v === undefined || v === null || (typeof v === "string" && /^[0-9a-f]{16}$/.test(v));
const REV: Record<string, string> = Object.fromEntries(Object.entries(COLS).map(([k, v]) => [v, k]));
export const toDb = (p: Record<string, any>) => Object.fromEntries(Object.entries(p).filter(([k]) => COLS[k]).map(([k, v]) => [COLS[k], v]));
export const fromDb = (row: Record<string, any>): Item => { const o: Item = {}; for (const [k, v] of Object.entries(row)) o[REV[k] || k] = typeof v === "string" && ["price", "sold_price", "payout", "last_offer"].includes(k) ? Number(v) : v; return o; };

/* ---------- vente → fiche Max (pieces.data) ---------- */
/** Date de la transaction au format de Max (AAAA-MM-JJ, heure de Paris). */
export const parisDate = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
/** Champs écrits dans la fiche pour une vente Vinted terminée. */
export const salePatch = (a: Item) => ({ statut: "Vendu", pv: a.soldPrice ?? a.price ?? null, dv: parisDate(a.completedAt || new Date().toISOString()), canal: "Vinted", acheteur: a.buyer || undefined });
/** Fusionne la vente dans `data` d'une pièce, comme le fait l'appli (historique `h` : { t, e }, 40 entrées au plus). Une pièce déjà vendue n'est jamais écrasée. */
export function applySaleToPiece(data: Record<string, any>, a: Item, nowMs: number): { data: Record<string, any> | null; patch: Record<string, any>; warn: string | null } {
  const patch: Record<string, any> = salePatch(a); Object.keys(patch).forEach((k) => patch[k] === undefined && delete patch[k]);
  if (data && data.statut === "Vendu") return { data: null, patch, warn: "deja_vendue" };
  const pv = typeof patch.pv === "number" ? patch.pv.toFixed(2).replace(".", ",") + " €" : "";
  const h = [...(Array.isArray(data?.h) ? data.h : []), { t: nowMs, e: ("Vendue " + pv + " sur Vinted (synchro e-mail)").replace("  ", " ") }].slice(-40);
  return { data: { ...data, ...patch, h }, patch, warn: null };
}

/* ---------- payload de l'extension ---------- */
const S = (v: any, max = 2000) => typeof v === "string" && v.length <= max;
const SN = (v: any, max = 2000) => v === null || S(v, max);
const NN = (v: any) => v === null || (typeof v === "number" && Number.isFinite(v));
const B = (v: any) => typeof v === "boolean";
/** Validation stricte (types, tailles, 10 000 annonces au plus). */
export function validateSyncPayload(b: any): { ok: true; data: any } | { ok: false; error: string } {
  if (!b || typeof b !== "object") return { ok: false, error: "corps manquant" };
  if (!S(b.vintedUserId, 40) || !/^\d+$/.test(b.vintedUserId)) return { ok: false, error: "vintedUserId invalide" };
  if (!S(b.country, 60) || !S(b.syncedAt, 40) || isNaN(Date.parse(b.syncedAt))) return { ok: false, error: "country ou syncedAt invalide" };
  if (!Array.isArray(b.items) || b.items.length > 10000) return { ok: false, error: "items invalide (10 000 au plus)" };
  for (let i = 0; i < b.items.length; i++) {
    const it = b.items[i];
    const ok = it && typeof it === "object" && S(it.vintedId, 40) && /^\d+$/.test(it.vintedId) && S(it.title, 500) && NN(it.price) && S(it.currency, 8) && SN(it.brand, 200) && SN(it.size, 100) && SN(it.status, 100)
      && SN(it.url, 2000) && SN(it.photo, 2000) && NN(it.favourites) && NN(it.views) && B(it.isSold) && B(it.isReserved) && B(it.isHidden)
      && (it.url === null || /^https:\/\/([a-z0-9-]+\.)*vinted\.[a-z.]+\//i.test(it.url)) && (it.photo === null || /^https:\/\//i.test(it.photo))
      && (it.publishedAt === undefined || it.publishedAt === null || (S(it.publishedAt, 40) && !isNaN(Date.parse(it.publishedAt)))) && HASH(it.photoHash);   /* facultatif : ancienne extension sans date */
    if (!ok) return { ok: false, error: "annonce " + i + " invalide" };
  }
  const ids = new Set(b.items.map((x: any) => x.vintedId)); if (ids.size !== b.items.length) return { ok: false, error: "annonces en double" };
  return { ok: true, data: b };
}

/* ---------- statistiques dans le temps ---------- */
/** Mesure du jour (heure de Paris) pour chaque annonce en ligne : vues, favoris, prix. Une ligne par annonce et par jour (la dernière synchro du jour l'emporte). */
export function statsRows(items: Item[], syncedAt: string): { vinted_id: string; jour: string; views: number | null; favourites: number | null; price: number | null }[] {
  const jour = parisDate(syncedAt);
  return items.filter((i) => !i.isSold && (i.views != null || i.favourites != null))
    .map((i) => ({ vinted_id: i.vintedId, jour, views: i.views ?? null, favourites: i.favourites ?? null, price: i.price ?? null }));
}
/** Historique gardé 400 jours (au-delà, effacé à la synchro suivante). */
export const STATS_KEEP_DAYS = 400;

/* ---------- porte-monnaie (bouton « Synchroniser mon porte-monnaie ») ---------- */
/** Validation stricte de { kind: "wallet", syncedAt, lines[], months[] } : montants, dates et libellés seulement. */
export function validateWalletPayload(b: any): { ok: true; data: any } | { ok: false; error: string } {
  if (!b || typeof b !== "object" || b.kind !== "wallet") return { ok: false, error: "envoi du porte-monnaie attendu" };
  if (!S(b.syncedAt, 40) || isNaN(Date.parse(b.syncedAt))) return { ok: false, error: "syncedAt invalide" };
  if (!Array.isArray(b.lines) || b.lines.length > 20000) return { ok: false, error: "lines invalide (20 000 au plus)" };
  if (!Array.isArray(b.months) || b.months.length > 120) return { ok: false, error: "months invalide" };
  for (let i = 0; i < b.lines.length; i++) {
    const l = b.lines[i];
    const ok = l && typeof l === "object" && S(l.id, 20) && /^\d+$/.test(l.id) && S(l.date, 40) && !isNaN(Date.parse(l.date)) && typeof l.amount === "number" && Number.isFinite(l.amount) && Math.abs(l.amount) < 1e7
      && S(l.currency, 8) && S(l.title, 200) && S(l.subtitle, 500) && S(l.kind, 40) && S(l.entityType, 60) && SN(l.entityId, 80) && (l.txId === null || (S(l.txId, 20) && /^\d+$/.test(l.txId)));
    if (!ok) return { ok: false, error: "opération " + i + " invalide" };
  }
  for (const m of b.months) if (!m || !Number.isInteger(m.year) || m.year < 2000 || m.year > 2100 || !Number.isInteger(m.month) || m.month < 1 || m.month > 12 || !NN(m.start) || !NN(m.end)) return { ok: false, error: "mois invalide" };
  return { ok: true, data: b };
}
export const walletRows = (lines: any[]) => lines.map((l) => ({ line_id: l.id, date: l.date, amount: l.amount, currency: l.currency, title: l.title, subtitle: l.subtitle, kind: l.kind, entity_type: l.entityType, entity_id: l.entityId, tx_id: l.txId }));

/* ---------- offres reçues (extension, bouton « Synchroniser mes offres ») ---------- */
/** Validation stricte de { kind: "offers", syncedAt, offers[] } : numéro d'article, montant, date et statut seulement (jamais l'acheteur). */
export function validateOffersPayload(b: any): { ok: true; data: any } | { ok: false; error: string } {
  if (!b || typeof b !== "object" || b.kind !== "offers") return { ok: false, error: "envoi d'offres attendu" };
  if (!S(b.syncedAt, 40) || isNaN(Date.parse(b.syncedAt))) return { ok: false, error: "syncedAt invalide" };
  if (!Array.isArray(b.offers) || b.offers.length > 20000) return { ok: false, error: "offers invalide (20 000 au plus)" };
  for (let i = 0; i < b.offers.length; i++) {
    const o = b.offers[i];
    const ok = o && typeof o === "object" && S(o.key, 120) && /^[A-Za-z0-9:_-]{1,120}$/.test(o.key) && S(o.itemId, 30) && /^\d+$/.test(o.itemId)
      && typeof o.amount === "number" && Number.isFinite(o.amount) && o.amount >= 0 && o.amount < 1e6 && (o.listPrice === null || (typeof o.listPrice === "number" && Number.isFinite(o.listPrice) && o.listPrice >= 0 && o.listPrice < 1e6))
      && S(o.currency, 8) && (o.at === null || (S(o.at, 40) && !isNaN(Date.parse(o.at)))) && SN(o.status, 60) && (o.conversationId === null || isConversationId(o.conversationId));
    if (!ok) return { ok: false, error: "offre " + i + " invalide" };
  }
  return { ok: true, data: b };
}
export const offerRows = (offers: any[]) => offers.map((o) => ({ offre_key: o.key, vinted_id: o.itemId, conversation_id: o.conversationId, montant: o.amount, prix_annonce: o.listPrice, devise: o.currency, statut: o.status, offert_le: o.at }));
/** Par annonce : nombre d'offres connues et montant de la plus récente (lignes de vinted_offres). */
export function offerTotals(rows: { vinted_id: string; montant: number | string; offert_le: string | null; created_at?: string }[]): Map<string, { count: number; last: number | null }> {
  const out = new Map<string, { count: number; last: number | null; t: number }>();
  for (const r of rows) {
    const t = Date.parse(r.offert_le || r.created_at || "") || 0, cur = out.get(r.vinted_id) || { count: 0, last: null, t: -1 };
    cur.count++; if (t >= cur.t) { cur.t = t; cur.last = Number(r.montant); } out.set(r.vinted_id, cur);
  }
  return new Map([...out].map(([k, v]) => [k, { count: v.count, last: v.last }]));
}

/* ---------- historique des ventes (extension, bouton « Synchroniser mes ventes passées ») ---------- */
/** Validation stricte de l'envoi { kind: "sales", syncedAt, sales[] }. */
export function validateSalesPayload(b: any): { ok: true; data: any } | { ok: false; error: string } {
  if (!b || typeof b !== "object" || b.kind !== "sales") return { ok: false, error: "envoi de ventes attendu" };
  if (!S(b.syncedAt, 40) || isNaN(Date.parse(b.syncedAt))) return { ok: false, error: "syncedAt invalide" };
  if (!Array.isArray(b.sales) || b.sales.length > 10000) return { ok: false, error: "sales invalide (10 000 au plus)" };
  for (let i = 0; i < b.sales.length; i++) {
    const s = b.sales[i];
    const ok = s && typeof s === "object" && S(s.transactionId, 30) && /^\d+$/.test(s.transactionId) && (s.itemId === null || (S(s.itemId, 30) && /^\d+$/.test(s.itemId))) && S(s.title, 500) && NN(s.price) && S(s.currency, 8)
      && (s.date === null || (S(s.date, 40) && !isNaN(Date.parse(s.date)))) && S(s.status, 100) && (s.photo === null || (S(s.photo, 2000) && /^https:\/\//i.test(s.photo))) && SN(s.buyer, 100) && HASH(s.photoHash)
      && (s.conversationId === undefined || s.conversationId === null || isConversationId(s.conversationId));
    if (!ok) return { ok: false, error: "vente " + i + " invalide" };
  }
  return { ok: true, data: b };
}
const RANK: Record<string, number> = { sold: 1, label_created: 2, shipped: 3, awaiting_buyer_pickup: 4, completed: 5 };
/** Statut affiché par Vinted → étape de vente de Max. Inconnu = « vendue ». */
export const saleStatusFrom = (s: string) => /termin|finalis|complet|cl[oô]tur|done|success|succ[eè]s|r[ée]ussi/i.test(s) ? "completed" : /exp[ée]di|envoy|shipped|transit|livr|deliver/i.test(s) ? "shipped" : "sold";
/** Fusionne l'historique des ventes dans les annonces connues. Les informations déjà présentes (souvent plus précises, venues des e-mails) ne sont jamais écrasées ;
 *  l'étape de vente ne recule jamais. Une vente dont l'annonce n'est plus dans le dressing devient une annonce « vendue ». */
const normT = (s = "") => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/(\.\.\.|…)$/, "").replace(/[^a-z0-9]+/g, " ").trim();
// Même titre ; un titre coupé par Vinted (« … ») suffit s'il est assez long et que le titre complet commence pareil.
const sameTitle = (full = "", s = "") => { const a = normT(full), b = normT(s); return !!b && (a === b || (/(\.\.\.|…)\s*$/.test(String(s)) && b.length >= 12 && a.startsWith(b))); };
export function mergeSales(items: Item[], sales: any[], nowIso: string): { updates: Update[]; inserts: Item[]; removes: string[] } {
  const updates: Update[] = [], inserts: Item[] = [], removes: string[] = [], seen = new Set<string>();
  for (const s of sales) {
    const st = saleStatusFrom(s.status || ""), when = s.date || null;
    /* 1) identifiant d'article ; 2) titre identique, une seule annonce vendue du dressing sans transaction ; 3) numéro de transaction */
    // Même vente reçue sous un autre numéro (liste lue ailleurs que sur « Mes commandes ») : même titre et même instant de vente, à 2 min près.
    const sameMoment = (i: Item) => !!(i.soldAt && when && Math.abs(Date.parse(i.soldAt) - Date.parse(when)) < 120000);
    let t = items.find((i) => s.itemId && i.vintedId === s.itemId);
    if (!t && s.conversationId) t = items.find((i) => !seen.has(i.vintedId) && i.conversationId === s.conversationId);
    // Même photo (identifiant d'image identique) : une seule annonce du dressing, sinon on passe aux autres indices.
    const pk = photoKey(s.photo);
    if (!t && pk) { const same = items.filter((i) => !seen.has(i.vintedId) && !String(i.vintedId).startsWith("tx") && photoKey(i.photo) === pk); if (same.length === 1) t = same[0]; }
    if (!t && s.title) {
      const same = items.filter((i) => !String(i.vintedId).startsWith("tx") && i.isSold && !seen.has(i.vintedId) && (!i.transactionId || i.transactionId === s.transactionId || sameMoment(i)) && sameTitle(i.title, s.title));
      if (same.length === 1) { t = same[0]; const orphan = items.find((i) => String(i.vintedId).startsWith("tx") && i.transactionId === s.transactionId); if (orphan) removes.push(orphan.vintedId); }
    }
    if (!t) t = items.find((i) => i.transactionId && i.transactionId === s.transactionId);
    if (!t && s.title) t = items.find((i) => !seen.has(i.vintedId) && sameMoment(i) && sameTitle(i.title, s.title));
    if (t) {
      if (seen.has(t.vintedId)) continue; seen.add(t.vintedId);
      const p: Record<string, any> = {};
      if (!t.isSold) p.isSold = true;
      if (!t.transactionId) p.transactionId = s.transactionId;
      if (t.soldPrice == null && s.price != null) p.soldPrice = s.price;
      if (!t.soldAt && when) p.soldAt = when;
      if (!t.completedAt && when && st === "completed") p.completedAt = when;
      if (!t.buyer && s.buyer) p.buyer = s.buyer;
      if (!t.photoHash && s.photoHash) p.photoHash = s.photoHash;
      if (!t.conversationId && s.conversationId) p.conversationId = s.conversationId;
      if ((RANK[st] || 0) > (RANK[t.saleStatus] || 0)) p.saleStatus = st;
      if (Object.keys(p).length) updates.push({ vintedId: t.vintedId, patch: p });
    } else {
      const id = s.itemId || "tx" + s.transactionId; if (seen.has(id)) continue; seen.add(id);
      inserts.push({ vintedId: id, title: s.title || "", price: s.price, currency: s.currency || "EUR", photo: s.photo, isSold: true, saleStatus: st, transactionId: s.transactionId,
        soldPrice: s.price, soldAt: when, completedAt: st === "completed" ? when : null, buyer: s.buyer, firstSeenAt: when || nowIso, ...(s.photoHash ? { photoHash: s.photoHash } : {}), ...(s.conversationId ? { conversationId: s.conversationId } : {}) });
    }
  }
  return { updates, inserts, removes };
}

/* ---------- e-mails entrants : Cloudflare Email Routing (par défaut) ---------- */
/** Identifiant de boîte (32 caractères hexadécimaux) lu dans l'adresse de destination : « <inbox_id>@domaine » ou « nom+<inbox_id>@domaine ». */
export const inboxFromAddress = (addr: string): string | null => String(addr || "").toLowerCase().match(/(?:^|[<\s+.\-_])([0-9a-f]{32})@/)?.[1] ?? null;
/** Payload envoyé par le Worker Cloudflare : { to, raw } où raw est l'e-mail brut en base64. */
export function readCloudflare(p: any) {
  const b = typeof p?.raw === "string" ? p.raw : ""; let bin = ""; try { bin = atob(b); } catch { bin = ""; }
  const m = parseRawMail(bin);
  return { inboxId: inboxFromAddress(String(p?.to || "")), from: m.from, subject: m.subject, text: m.text, html: m.html, messageId: m.messageId, headers: m.headers };
}
/** Choisit l'adaptateur selon le payload reçu (Cloudflare, sinon Postmark). */
export const readAnyInbound = (p: any, pathInbox: string | null) => (typeof p?.raw === "string" ? readCloudflare(p) : readInbound(p, pathInbox));

/* ---------- e-mails entrants (Postmark Inbound, conservé si tu changes de fournisseur) ---------- */
/** Adaptation du payload du fournisseur. Postmark : From, FromFull, Subject, TextBody, HtmlBody, Headers[{Name,Value}], MessageID, MailboxHash. */
export function readInbound(p: any, pathInbox: string | null) {
  const headers: { name: string; value: string }[] = Array.isArray(p?.Headers) ? p.Headers.map((h: any) => ({ name: String(h.Name || ""), value: String(h.Value || "") })) : [];
  const hdr = (n: string) => headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value ?? null;
  return {
    inboxId: (pathInbox || String(p?.MailboxHash || "")).trim() || null,
    from: String(p?.FromFull?.Email ? `${p.FromFull.Name || ""} <${p.FromFull.Email}>` : p?.From || ""),
    subject: String(p?.Subject || ""),
    text: typeof p?.TextBody === "string" ? p.TextBody : undefined,
    html: typeof p?.HtmlBody === "string" ? p.HtmlBody : undefined,
    messageId: hdr("Message-ID") || (p?.MessageID ? String(p.MessageID) : null),
    headers,
  };
}
/** Vrai si un serveur de réception (Gmail lors du transfert) atteste une signature DKIM valide d'un domaine Vinted.
 *  Lit Authentication-Results et ARC-Authentication-Results. Ces en-têtes ne sont pas vérifiés cryptographiquement ici : ils réduisent le risque, sans l'annuler. */
export function vintedDkimPass(headers: { name: string; value: string }[], from: string): boolean {
  if (!isFromVinted(from)) return false;
  return headers.some((h) => /^(arc-)?authentication-results$/i.test(h.name) && /dkim=pass/i.test(h.value) &&
    /header\.(d=|i=@)([a-z0-9.-]+\.)?vinted\.(fr|com|be|de|es|it|nl|co\.uk|lu|at|pl|cz|lt|pt|se|fi|dk|sk|hu|ro|hr|gr|ie)\b/i.test(h.value));
}
/** E-mail de confirmation du transfert Gmail : renvoie le code (affiché dans Réglages › Vinted). */
/** E-mail de Google qui demande de confirmer un transfert Gmail (adresse google.com et sujet « Confirmation de transfert » / « Forwarding Confirmation »). */
export const isGoogleForwarding = (from: string, subject = ""): boolean => {
  const a = fromAddress(from), google = /@([a-z0-9-]+\.)*google\.com$/.test(a);
  return a === "forwarding-noreply@google.com" || (google && (/forward/.test(a) || /(confirmation de transfert|forwarding confirmation)/i.test(subject)));
};
export function gmailConfirmationCode(from: string, subject: string, text?: string): string | null {
  if (!isGoogleForwarding(from, subject)) return null;
  return subject.match(/#\s*(\d{6,12})/)?.[1]
    ?? String(text || "").match(/(?:code de confirmation|confirmation code|code)\s*:?\s*(\d{6,12})/i)?.[1] ?? null;
}
/** Lien de confirmation du transfert (Google l'envoie à la place du code, ou en plus). Uniquement un lien https vers un domaine google.com. */
export function gmailConfirmationLink(from: string, subject: string, text?: string, html?: string): string | null {
  if (!isGoogleForwarding(from, subject)) return null;
  const src = String(text || "") + " " + String(html || "").replace(/&amp;/g, "&");
  const links = src.match(/https:\/\/(?:[a-z0-9-]+\.)*google\.com\/[^\s"'<>)\]]+/gi) || [];
  const l = links.find((u) => /\/vf-|forward|confirm/i.test(u)) || null;
  return l && l.length <= 2000 ? l : null;
}
/** Événement à journaliser : jamais de coordonnées acheteur ni de code de retrait. */
export function eventPayload(e: Record<string, any>) { const { buyerContact: _b, pickupCode: _p, ...rest } = e; return rest; }

/** Vérifie l'authentification HTTP Basic du webhook (le fournisseur l'envoie depuis l'URL https://user:secret@…). Comparaison à temps constant. */
export function basicAuthOk(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header || !/^Basic /i.test(header)) return false;
  let dec = ""; try { dec = atob(header.slice(6).trim()); } catch { return false; }
  const pass = dec.slice(dec.indexOf(":") + 1); if (pass.length !== secret.length) return false;
  let d = 0; for (let i = 0; i < pass.length; i++) d |= pass.charCodeAt(i) ^ secret.charCodeAt(i); return d === 0;
}
export async function sha256Hex(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/* ---------- sans extension : le code de la pièce en fin de titre Vinted (« … · A123 ») ---------- */
const normCode = (s: string) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[\s\u00a0\u202f]+/g, " ").trim();
/** Pièce désignée par le code écrit à la fin du titre de l'annonce. Code d'au moins 4 caractères, précédé d'un séparateur ; le code le plus long l'emporte.
 *  { id } : une seule pièce non vendue porte ce code ; { id, warn: "deja_vendue" } : seule une pièce déjà vendue le porte ; { warn: "code_ambigu" } : plusieurs ; null : aucun code reconnu. */
export function pieceByTitleCode(title: string | null | undefined, pieces: { id: string; code?: string | null; statut?: string | null }[]): { id?: string; code: string; warn?: string } | null {
  const T = normCode(title || "").replace(/[\s.,;:!?)\]»"'…]+$/, "");
  if (!T) return null;
  let best = "", hits: { id: string; statut?: string | null }[] = [];
  for (const p of pieces || []) {
    const c = normCode(p.code || "");
    if (c.length < 4 || c.length < best.length || !T.endsWith(c)) continue;
    const before = T.charAt(T.length - c.length - 1);
    if (before && /[A-Z0-9]/.test(before)) continue;
    if (c.length > best.length) { best = c; hits = []; }
    hits.push(p);
  }
  if (!hits.length) return null;
  const open = hits.filter((p) => p.statut !== "Vendu");
  if (open.length === 1) return { id: open[0].id, code: best };
  if (!open.length && hits.length === 1) return { id: hits[0].id, code: best, warn: "deja_vendue" };
  return { code: best, warn: "code_ambigu" };
}
/** Photos de l'article dans un e-mail Vinted (images hébergées par Vinted uniquement), 3 au plus. */
export function mailPhotoUrls(html = ""): string[] {
  const out: string[] = [];
  for (const m of String(html).replace(/&amp;/g, "&").matchAll(/https:\/\/images\d*\.vinted\.net\/t\/[^\s"'<>()]+/gi)) if (!out.includes(m[0]) && m[0].length <= 1000) out.push(m[0]);
  return out.slice(0, 3);
}

// Edge Function « vinted-sync » : reçoit le dressing lu par l'extension Max (lecture seule, au clic).
// Pas de JWT utilisateur : déployer avec --no-verify-jwt. Accès par « Authorization: Bearer <jeton Max> » dont le SHA-256 est comparé à vinted_connexions.token_hash.
// Secrets : VINTED_EXTENSION_ORIGIN (ex. chrome-extension://abcdef…), SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (fournis par Supabase).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { fromDb, mergeSales, offerRows, offerTotals, sha256Hex, STATS_KEEP_DAYS, statsRows, toDb, validateOffersPayload, validateSalesPayload, validateSyncPayload, validateWalletPayload, walletRows } from "../_shared/vintedLogic.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGIN = Deno.env.get("VINTED_EXTENSION_ORIGIN") || "";
// Identifiant fixe de l'extension (clé publique « key » de son manifest, depuis la 0.8.2) : le même à chaque installation, quel que soit le dossier.
// Ce n'est pas un secret ; l'accès reste protégé par le jeton Max.
const PINNED = "chrome-extension://djghoefkaogdfejphlfnbgjfblhhmnge";
const allowed = (o: string) => !!o && (o === ORIGIN || o === PINNED);
const MAX_BYTES = 8 * 1024 * 1024;

const cors = (req: Request): Record<string, string> => {
  const o = req.headers.get("origin") || "";
  return allowed(o) ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" } : { Vary: "Origin" };
};
const json = (req: Request, o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...cors(req) } });

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (origin && !allowed(origin)) return json(req, { error: "origine refusée : réinstalle l'extension Max Vinted (0.8.2 ou plus récente)" }, 403);     // seule l'extension Max est acceptée
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "méthode non autorisée" }, 405);

  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!/^max_[0-9a-f]{48}$/.test(tok)) return json(req, { error: "Jeton Max invalide." }, 401);
  const { data: con } = await db.from("vinted_connexions").select("user_id").eq("token_hash", await sha256Hex(tok)).maybeSingle();
  if (!con) return json(req, { error: "Jeton Max invalide ou renouvelé : colle le nouveau jeton." }, 401);
  const uid: string = con.user_id;

  const len = Number(req.headers.get("content-length") || 0); if (len > MAX_BYTES) return json(req, { error: "envoi trop volumineux" }, 413);
  const raw = await req.text(); if (raw.length > MAX_BYTES) return json(req, { error: "envoi trop volumineux" }, 413);
  let body: unknown; try { body = JSON.parse(raw); } catch { return json(req, { error: "JSON invalide" }, 400); }
  // Historique des ventes : complète les annonces connues, ajoute les ventes d'annonces retirées du dressing. Le dressing n'est pas touché.
  if ((body as { kind?: string })?.kind === "sales") {
    const vs = validateSalesPayload(body); if (!vs.ok) return json(req, { error: "Données invalides : " + vs.error }, 400);
    const { data: rows, error: e1 } = await db.from("vinted_annonces").select("vinted_id,title,transaction_id,is_sold,sold_price,sold_at,completed_at,buyer,sale_status,piece_id,photo_hash,photo,conversation_id").eq("user_id", uid).limit(20000);
    if (e1) return json(req, { error: "base indisponible" }, 500);
    const m = mergeSales((rows || []).map(fromDb), vs.data.sales, new Date().toISOString());
    for (const u of m.updates) { const { error } = await db.from("vinted_annonces").update(toDb(u.patch)).eq("user_id", uid).eq("vinted_id", u.vintedId); if (error) return json(req, { error: "enregistrement impossible" }, 500); }
    // Doublons « tx… » créés lors d'un envoi précédent, maintenant rattachés à leur annonce : retirés (jamais une ligne liée à une fiche).
    const rm = m.removes.filter((id) => !(rows || []).find((r) => r.vinted_id === id && r.piece_id));
    if (rm.length) await db.from("vinted_annonces").delete().eq("user_id", uid).in("vinted_id", rm);
    for (let i = 0; i < m.inserts.length; i += 500) { const { error } = await db.from("vinted_annonces").insert(m.inserts.slice(i, i + 500).map((x) => ({ user_id: uid, ...toDb(x) }))); if (error) return json(req, { error: "enregistrement impossible" }, 500); }
    return json(req, { total: vs.data.sales.length, created: m.inserts.length, updated: m.updates.length });
  }
  // Porte-monnaie : opérations (une ligne par identifiant Vinted, renvoyée = mise à jour) et soldes de chaque mois.
  if ((body as { kind?: string })?.kind === "wallet") {
    const vw = validateWalletPayload(body); if (!vw.ok) return json(req, { error: "Données invalides : " + vw.error }, 400);
    const rows = walletRows(vw.data.lines), ids = rows.map((r) => r.line_id), known = new Set<string>();
    for (let i = 0; i < ids.length; i += 500) { const { data } = await db.from("vinted_porte_monnaie").select("line_id").eq("user_id", uid).in("line_id", ids.slice(i, i + 500)); (data || []).forEach((r) => known.add(r.line_id)); }
    for (let i = 0; i < rows.length; i += 500) { const { error } = await db.from("vinted_porte_monnaie").upsert(rows.slice(i, i + 500).map((r) => ({ user_id: uid, ...r })), { onConflict: "user_id,line_id" }); if (error) return json(req, { error: "enregistrement impossible" }, 500); }
    const ms = vw.data.months.map((m: any) => ({ user_id: uid, annee: m.year, mois: m.month, solde_debut: m.start, solde_fin: m.end }));
    if (ms.length) await db.from("vinted_porte_monnaie_mois").upsert(ms, { onConflict: "user_id,annee,mois" });
    return json(req, { total: rows.length, created: rows.filter((r) => !known.has(r.line_id)).length });
  }
  // Offres reçues : historique sans doublon (une ligne par offre), rattaché seulement par le numéro exact de l'annonce (jamais par le titre).
  // Le compteur de l'annonce ne descend jamais (les e-mails ont pu en compter une que la conversation ne montre plus).
  if ((body as { kind?: string })?.kind === "offers") {
    const vo = validateOffersPayload(body); if (!vo.ok) return json(req, { error: "Données invalides : " + vo.error }, 400);
    const ids = [...new Set<string>(vo.data.offers.map((o: any) => o.itemId))], mine = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 500) { const { data, error } = await db.from("vinted_annonces").select("vinted_id, offers_count").eq("user_id", uid).in("vinted_id", ids.slice(i, i + 500)); if (error) return json(req, { error: "base indisponible" }, 500); (data || []).forEach((r) => mine.set(r.vinted_id, r.offers_count || 0)); }
    const rows = offerRows(vo.data.offers.filter((o: any) => mine.has(o.itemId))), keys = rows.map((r) => r.offre_key), known = new Set<string>();
    for (let i = 0; i < keys.length; i += 500) { const { data } = await db.from("vinted_offres").select("offre_key").eq("user_id", uid).in("offre_key", keys.slice(i, i + 500)); (data || []).forEach((r) => known.add(r.offre_key)); }
    for (let i = 0; i < rows.length; i += 500) { const { error } = await db.from("vinted_offres").upsert(rows.slice(i, i + 500).map((r) => ({ user_id: uid, ...r })), { onConflict: "user_id,offre_key" }); if (error) return json(req, { error: "enregistrement impossible" }, 500); }
    const touched = [...new Set(rows.map((r) => r.vinted_id))], all: any[] = [];
    for (let i = 0; i < touched.length; i += 200) { const { data } = await db.from("vinted_offres").select("vinted_id, montant, offert_le, created_at").eq("user_id", uid).in("vinted_id", touched.slice(i, i + 200)).limit(20000); all.push(...(data || [])); }
    let updated = 0;
    for (const [vid, s] of offerTotals(all)) {
      const patch: Record<string, unknown> = { last_offer: s.last }; if (s.count > (mine.get(vid) || 0)) patch.offers_count = s.count;
      const { error } = await db.from("vinted_annonces").update(patch).eq("user_id", uid).eq("vinted_id", vid); if (!error) updated++;
    }
    return json(req, { total: vo.data.offers.length, created: rows.filter((r) => !known.has(r.offre_key)).length, items: updated, ignored: vo.data.offers.length - rows.length });
  }
  const v = validateSyncPayload(body); if (!v.ok) return json(req, { error: "Données invalides : " + v.error }, 400);
  const { vintedUserId, syncedAt, items } = v.data;
  const now = new Date().toISOString();

  // Annonces déjà connues (pour compter créées / mises à jour / disparues), avec le dressing qui les a envoyées (v94)
  const known = new Map<string, boolean>(), dressOf = new Map<string, string | null>(); for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("vinted_annonces").select("vinted_id, missing, vinted_user_id").eq("user_id", uid).range(from, from + 999);
    if (error) return json(req, { error: "base indisponible" }, 500); (data || []).forEach((r) => { known.set(r.vinted_id, r.missing); dressOf.set(r.vinted_id, r.vinted_user_id ?? null); }); if (!data || data.length < 1000) break;
  }
  const seen = new Set<string>(); let created = 0, updated = 0;
  const rows = items.map((it: Record<string, unknown>) => { const id = it.vintedId as string; seen.add(id); if (known.has(id)) updated++; else created++;
    return { user_id: uid, ...toDb(it), vinted_user_id: vintedUserId, missing: false, last_seen_at: syncedAt || now, ...(known.has(id) ? {} : { first_seen_at: syncedAt || now }) }; });
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("vinted_annonces").upsert(rows.slice(i, i + 500), { onConflict: "user_id,vinted_id" });   // les colonnes de vente (e-mails) ne sont pas dans le payload : conservées
    if (error) return json(req, { error: "enregistrement impossible" }, 500);
  }
  // Annonces connues absentes du dressing : vendues ou supprimées (les e-mails trancheront).
  // Seulement celles de ce dressing (ou d'avant v94, sans dressing) : la synchro d'un 2e dressing ne fait pas disparaître celles du 1er.
  const gone = [...known.entries()].filter(([id, miss]) => !seen.has(id) && !miss && (dressOf.get(id) == null || dressOf.get(id) === vintedUserId)).map(([id]) => id);
  for (let i = 0; i < gone.length; i += 500) { const { error } = await db.from("vinted_annonces").update({ missing: true }).eq("user_id", uid).in("vinted_id", gone.slice(i, i + 500)); if (error) return json(req, { error: "enregistrement impossible" }, 500); }
  // Statistiques dans le temps : une mesure par annonce et par jour. Un échec ici n'empêche pas la synchro.
  const st = statsRows(items, syncedAt || now).map((r) => ({ user_id: uid, ...r }));
  for (let i = 0; i < st.length; i += 500) { const { error } = await db.from("vinted_stats").upsert(st.slice(i, i + 500), { onConflict: "user_id,vinted_id,jour" }); if (error) break; }
  await db.from("vinted_stats").delete().eq("user_id", uid).lt("jour", new Date(Date.now() - STATS_KEEP_DAYS * 864e5).toISOString().slice(0, 10));
  await db.from("vinted_connexions").update({ last_sync_at: now, vinted_user_id: vintedUserId }).eq("user_id", uid);
  return json(req, { total: items.length, created, updated, missing: gone.length });
});

// Edge Function « tiktok-sync » : reçoit les produits que l'extension « Max – Synchro TikTok Live » a lus dans la Console LIVE
// (réponses que la page TikTok reçoit déjà ; l'extension n'envoie aucune requête à TikTok) et renvoie, pour chaque produit, l'étiquette
// à afficher à côté : prix d'achat de la pièce liée, ou coût moyen du ballot lié.
// Pas de JWT utilisateur : déployer avec --no-verify-jwt. Accès par « Authorization: Bearer <jeton Max> » (même jeton que la synchro Vinted,
// SHA-256 comparé à vinted_connexions.token_hash). Lecture seule sur `pieces` ; seule table écrite : tiktok_produits.
// Secrets : TIKTOK_EXTENSION_ORIGIN (facultatif, ex. chrome-extension://abcdef…), SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (fournis par Supabase).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { labelFor, originOk, productRow, sha256Hex, validateProductsPayload } from "../_shared/tiktokLogic.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ORIGIN = Deno.env.get("TIKTOK_EXTENSION_ORIGIN") || "";
const MAX_BYTES = 4 * 1024 * 1024;

const cors = (req: Request): Record<string, string> => {
  const o = req.headers.get("origin") || "";
  return o && originOk(o, ORIGIN) ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" } : { Vary: "Origin" };
};
const json = (req: Request, o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...cors(req) } });

// deno-lint-ignore no-explicit-any
async function labels(uid: string): Promise<any[]> {
  const { data: rows } = await db.from("tiktok_produits").select("product_id, price, piece_id, ballot_ref").eq("user_id", uid).eq("missing", false).limit(5000);
  const L = rows || [], pieceIds = [...new Set(L.map((r) => r.piece_id).filter(Boolean))] as string[];
  const pcNames = [...new Set(L.map((r) => r.ballot_ref).filter((x) => x && x.startsWith("pc:")).map((x: string) => x.slice(3)))] as string[];
  const needLc = L.some((r) => r.ballot_ref && r.ballot_ref.startsWith("lc:"));
  const pieces = new Map<string, Record<string, unknown>>(), pc = new Map<string, Record<string, unknown>[]>();
  for (let i = 0; i < pieceIds.length; i += 300) {
    const { data } = await db.from("pieces").select("id, data").eq("user_id", uid).eq("deleted", false).in("id", pieceIds.slice(i, i + 300));
    (data || []).forEach((p) => pieces.set(p.id, p.data || {}));
  }
  for (let i = 0; i < pcNames.length; i += 50) {
    const { data } = await db.from("pieces").select("data").eq("user_id", uid).eq("deleted", false).in("data->>ballot", pcNames.slice(i, i + 50)).limit(20000);
    (data || []).forEach((p) => { const n = String((p.data || {}).ballot || ""); if (!pc.has(n)) pc.set(n, []); pc.get(n)!.push(p.data || {}); });
  }
  let lc: { id: string }[] = [];
  if (needLc) { const { data } = await db.from("pieces").select("data").eq("user_id", uid).eq("id", "__settings").maybeSingle(); lc = (data?.data?.liveco?.ballots || []) as { id: string }[]; }
  return L.map((r) => labelFor({ productId: r.product_id, pieceId: r.piece_id, ballotRef: r.ballot_ref, price: r.price == null ? null : Number(r.price) }, { pieces, lc, pc })).filter((x) => x.kind !== "none");
}

Deno.serve(async (req) => {
  if (!originOk(req.headers.get("origin"), ORIGIN)) return json(req, { error: "origine refusée" }, 403);   // seule une extension est acceptée, jamais une page web
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "méthode non autorisée" }, 405);

  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!/^max_[0-9a-f]{48}$/.test(tok)) return json(req, { error: "Jeton Max invalide." }, 401);
  const { data: con } = await db.from("vinted_connexions").select("user_id").eq("token_hash", await sha256Hex(tok)).maybeSingle();
  if (!con) return json(req, { error: "Jeton Max invalide ou renouvelé : reconnecte l'extension depuis Max › Outils › TikTok Live." }, 401);
  const uid: string = con.user_id;

  const len = Number(req.headers.get("content-length") || 0); if (len > MAX_BYTES) return json(req, { error: "envoi trop volumineux" }, 413);
  const raw = await req.text(); if (raw.length > MAX_BYTES) return json(req, { error: "envoi trop volumineux" }, 413);
  let body: unknown; try { body = JSON.parse(raw); } catch { return json(req, { error: "JSON invalide" }, 400); }

  // Étiquettes seules (l'extension les redemande quand un lien change dans Max) : aucune écriture.
  if ((body as { kind?: string })?.kind === "labels") return json(req, { labels: await labels(uid) });

  const v = validateProductsPayload(body); if (!v.ok) return json(req, { error: "Données invalides : " + v.error }, 400);
  const now = new Date().toISOString(), { products, allIds } = v.data;
  const known = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("tiktok_produits").select("product_id").eq("user_id", uid).range(from, from + 999);
    if (error) return json(req, { error: "base indisponible" }, 500); (data || []).forEach((r) => known.add(r.product_id)); if (!data || data.length < 1000) break;
  }
  // Nouveaux et déjà connus envoyés à part : chaque lot a les mêmes colonnes (first_seen_at n'est jamais réécrit ; piece_id / ballot_ref absents : le lien est conservé).
  for (const old of [false, true]) {
    const rows = products.filter((p) => known.has(p.productId) === old).map((p) => ({ user_id: uid, ...productRow(p), photo_hash: p.photoHash, last_seen_at: now, ...(old ? {} : { first_seen_at: now }) }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from("tiktok_produits").upsert(rows.slice(i, i + 500), { onConflict: "user_id,product_id" });
      if (error) return json(req, { error: "enregistrement impossible" }, 500);
    }
  }
  // Liste complète fournie par TikTok : les produits connus qui n'y sont plus sont marqués « absents » (jamais supprimés).
  let missing = 0;
  if (allIds && allIds.length) {
    const all = new Set(allIds), gone = [...known].filter((id) => !all.has(id));
    for (let i = 0; i < gone.length; i += 500) { const { error } = await db.from("tiktok_produits").update({ missing: true }).eq("user_id", uid).in("product_id", gone.slice(i, i + 500)); if (error) return json(req, { error: "enregistrement impossible" }, 500); }
    missing = gone.length;
  }
  return json(req, { total: products.length, created: products.filter((p) => !known.has(p.productId)).length, missing, labels: await labels(uid) });
});

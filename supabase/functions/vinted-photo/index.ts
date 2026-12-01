// Edge Function « vinted-photo » : copie la photo d'annonces Vinted dans le stockage « photos » de l'utilisateur, pour les fiches importées du dressing.
// Le navigateur ne peut pas télécharger les images de Vinted (pas d'autorisation CORS) : le serveur le fait à sa place.
// Appelée par l'appli avec la session de l'utilisateur (JWT vérifié : déployer SANS --no-verify-jwt).
// Sécurité : seules les annonces de l'utilisateur sont lues, seules les images hébergées par Vinted sont téléchargées, 25 par appel, 5 Mo par image.
import { createClient } from "jsr:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!, SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...CORS } });
const VINTED_IMG = /^https:\/\/images\d*\.vinted\.net\//i;
const MAX = 5 * 1024 * 1024;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "méthode non autorisée" }, 405);
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await admin.auth.getUser(jwt);
  if (!u?.user) return json({ error: "non connecté" }, 401);
  const uid = u.user.id;
  let body: { ids?: unknown }; try { body = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
  const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string" && /^\d{1,20}$/.test(x)).slice(0, 25) as string[] : [];
  if (!ids.length) return json({ photos: {} });
  const { data: rows } = await admin.from("vinted_annonces").select("vinted_id, photo").eq("user_id", uid).in("vinted_id", ids);
  const photos: Record<string, string> = {};
  for (const r of rows || []) {
    if (!r.photo || !VINTED_IMG.test(r.photo)) continue;
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 10000);
      const res = await fetch(r.photo, { signal: ctl.signal }); clearTimeout(timer);
      const type = res.headers.get("content-type") || "";
      if (!res.ok || !/^image\/(jpeg|png|webp)$/i.test(type)) continue;
      const bytes = new Uint8Array(await res.arrayBuffer()); if (bytes.length > MAX) continue;
      const phid = "phvt" + r.vinted_id;                                   // identifiant stable : relancer ne duplique rien
      const up = await admin.storage.from("photos").upload(`${uid}/${phid}.jpg`, bytes, { contentType: type, upsert: true });
      if (!up.error) photos[r.vinted_id] = phid;
    } catch (_e) { /* photo ignorée : la fiche reste sans photo */ }
  }
  return json({ photos });
});

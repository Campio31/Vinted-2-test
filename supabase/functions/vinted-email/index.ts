// Edge Function « vinted-email » : reçoit les e-mails entrants.
// Par défaut : Cloudflare Email Routing. Chaque utilisateur transfère ses e-mails Vinted vers <inbox_id>@<ton domaine> ; le Worker
// cloudflare-email/worker.js envoie l'e-mail brut ici avec « Authorization: Basic max:<VINTED_EMAIL_SECRET> ». Le format Postmark reste accepté.
// Pas de JWT utilisateur : déployer avec --no-verify-jwt. Toujours 200 rapidement (sauf authentification refusée) pour éviter les renvois en boucle.
// Secrets : VINTED_EMAIL_SECRET, SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (fournis par Supabase).
// deno-lint-ignore-file no-explicit-any
import { createClient } from "jsr:@supabase/supabase-js@2";
import { fromAddress, parseVintedEmail } from "../_shared/vintedEmailParser.ts";
import { applyEvent, applySaleToPiece, basicAuthOk, eventPayload, fromDb, gmailConfirmationCode, gmailConfirmationLink, readAnyInbound, toDb, vintedDkimPass } from "../_shared/vintedLogic.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SECRET = Deno.env.get("VINTED_EMAIL_SECRET");
const ok = (o: unknown = { ok: true }) => new Response(JSON.stringify(o), { status: 200, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("méthode non autorisée", { status: 405 });
  if (!basicAuthOk(req.headers.get("authorization"), SECRET)) return new Response("non autorisé", { status: 401 });
  const pathInbox = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  let p: any; try { p = await req.json(); } catch { return ok({ ok: true, ignored: "json" }); }
  const mail = readAnyInbound(p, pathInbox && pathInbox !== "vinted-email" ? pathInbox : null);
  if (!mail.inboxId || !/^[0-9a-f]{32}$/.test(mail.inboxId)) return ok({ ok: true, ignored: "boite" });
  const { data: con } = await db.from("vinted_connexions").select("user_id, retention_mois").eq("inbox_id", mail.inboxId).maybeSingle();
  if (!con) return ok({ ok: true, ignored: "boite" });
  const uid: string = con.user_id, now = new Date(), nowIso = now.toISOString();
  try {
    await db.rpc("vinted_purger");
    await db.from("vinted_connexions").update({ last_email_at: nowIso }).eq("user_id", uid);

    // Confirmation du transfert Gmail : seul e-mail non Vinted accepté, pour afficher le code dans Réglages › Vinted.
    // Confirmation du transfert Gmail : seul e-mail non Vinted accepté. Google envoie un lien (et parfois un code) : les deux sont affichés dans Réglages › Vinted.
    const code = gmailConfirmationCode(mail.from, mail.subject, mail.text || mail.html), link = gmailConfirmationLink(mail.from, mail.subject, mail.text, mail.html);
    if (code || link) { await db.from("vinted_connexions").update({ gmail_code: code, gmail_link: link, gmail_code_at: nowIso }).eq("user_id", uid); return ok({ ok: true, type: "gmail_confirmation" }); }

    const event = parseVintedEmail(mail);
    if (event.type === "ignored") {
      // Diagnostic : on garde seulement le domaine de l'expéditeur et le sujet (pas le contenu) d'un e-mail non Vinted, pour repérer un format inattendu.
      const dom = (fromAddress(mail.from).split("@")[1] || "?").slice(0, 80);
      await db.from("vinted_emails_inconnus").insert({ user_id: uid, subject: ("[non Vinted : " + dom + "] " + String(mail.subject || "")).slice(0, 300) });
      return ok({ ok: true, type: "ignored" });
    }
    if (event.type === "unknown") { await db.from("vinted_emails_inconnus").insert({ user_id: uid, subject: String(event.subject || "").slice(0, 300) }); return ok({ ok: true, type: "unknown" }); }

    const authOk = vintedDkimPass(mail.headers, mail.from);
    const msgId = mail.messageId ? String(mail.messageId).slice(0, 300) : null;
    // Renvoi du même e-mail : déjà traité, rien ne compte deux fois.
    if (msgId) { const { data: dup } = await db.from("vinted_evenements").select("id").eq("user_id", uid).eq("message_id", msgId).limit(1); if (dup && dup.length) return ok({ ok: true, type: event.type, doublon: true }); }

    if (!authOk) {
      // Signature Vinted non attestée : journalisé, sans effet sur les annonces ni les fiches.
      await db.from("vinted_evenements").insert({ user_id: uid, type: event.type, message_id: msgId, auth_ok: false, payload: eventPayload(event) });
      return ok({ ok: true, type: event.type, applique: false });
    }

    if (event.type === "purchase_ready_for_pickup") {
      const row = { user_id: uid, title: event.title, price: event.price, tracking_number: event.trackingNumber, pickup_point: event.pickupPoint, pickup_before: event.pickupBefore };
      if (event.trackingNumber) await db.from("vinted_achats").upsert(row, { onConflict: "user_id,tracking_number" }); else await db.from("vinted_achats").insert(row);
      await db.from("vinted_evenements").insert({ user_id: uid, type: event.type, message_id: msgId, payload: eventPayload(event) });
      return ok({ ok: true, type: event.type });
    }

    // Coordonnées acheteur (vendeurs Pro) : facturation uniquement, effacées après la durée choisie.
    if (event.type === "item_sold" && event.buyerContact && event.buyer) {
      const exp = new Date(now); exp.setMonth(exp.getMonth() + (con.retention_mois || 36));
      await db.from("vinted_acheteurs").upsert({ user_id: uid, pseudo: event.buyer, nom: event.buyerContact.name, adresse: event.buyerContact.address, email: event.buyerContact.email, expire_at: exp.toISOString() }, { onConflict: "user_id,pseudo" });
    }

    const { data: rows } = await db.from("vinted_annonces").select("vinted_id,title,price,sale_status,transaction_id,tracking_number,offers_count,favourites,messages_count,piece_id,buyer,sold_price,completed_at,photo,conversation_id").eq("user_id", uid).limit(20000);
    const items = (rows || []).map(fromDb);
    const { updates, matched } = applyEvent(event, items, nowIso);
    for (const u of updates) await db.from("vinted_annonces").update(toDb(u.patch)).eq("user_id", uid).eq("vinted_id", u.vintedId);
    if (!matched.length) await db.from("vinted_evenements").insert({ user_id: uid, type: event.type, message_id: msgId, payload: eventPayload(event) });
    else for (const id of matched) await db.from("vinted_evenements").insert({ user_id: uid, type: event.type, vinted_id: id, message_id: msgId, payload: eventPayload(event) });

    // Étape 5 : transaction finalisée sur une annonce liée → la fiche Max passe en « Vendu » (jamais écrasée si elle l'est déjà).
    if (event.type === "sale_completed") {
      for (const u of updates) {
        const a = { ...items.find((i) => i.vintedId === u.vintedId), ...u.patch };
        if (!a.pieceId) continue;
        const { data: pc } = await db.from("pieces").select("data, deleted").eq("user_id", uid).eq("id", a.pieceId).maybeSingle();
        if (!pc || pc.deleted) { await db.from("vinted_evenements").insert({ user_id: uid, type: "avertissement", vinted_id: u.vintedId, payload: { motif: "piece_introuvable", piece_id: a.pieceId } }); continue; }
        const r = applySaleToPiece(pc.data || {}, a, now.getTime());
        if (r.warn) { await db.from("vinted_evenements").insert({ user_id: uid, type: "avertissement", vinted_id: u.vintedId, payload: { motif: r.warn, piece_id: a.pieceId } }); continue; }
        // Seule écriture dans `pieces` : le JSON data de la pièce liée (updated_at est mis à jour par le déclencheur existant).
        const { error } = await db.from("pieces").update({ data: r.data }).eq("user_id", uid).eq("id", a.pieceId).eq("deleted", false);
        if (!error) await db.from("vinted_annonces").update({ piece_patch: r.patch, app_ack: false }).eq("user_id", uid).eq("vinted_id", u.vintedId);
      }
    }
    return ok({ ok: true, type: event.type, matched });
  } catch (_e) {
    return ok({ ok: true, erreur: true });          // jamais d'erreur renvoyée au fournisseur (pas de renvoi en boucle)
  }
});

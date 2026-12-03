// Transforme un e-mail Vinted en événement structuré (port du parseur de référence, même comportement).
// Entrée : { from, subject, text?, html? }. Sortie : un événement, { type: "ignored" } ou { type: "unknown" }.
// Seule différence voulue avec la référence : l'expéditeur doit être une adresse d'un domaine Vinted
// (et non un nom contenant « vinted »), pour qu'un « pirate@vinted-promo.com » ou « Vinted <x@exemple.com> » soit ignoré.

// deno-lint-ignore-file no-explicit-any
export type Email = { from?: string; subject?: string; text?: string; html?: string };

export function htmlToText(html = ""): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|td|h\d|li|table)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&euro;/g, "€")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

// Espaces, retours à la ligne et espaces insécables → un seul espace.
const clean = (s = "") => s.replace(/[\s  ]+/g, " ").trim();

// "19,90 €", "€10.00", "24.90 €" → nombre
export function parseAmount(s?: string | null): number | null {
  if (!s) return null;
  const n = Number(s.replace(/[^\d,.-]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

// "27/11/2026 16 h 12" ou "01/12/2026" → ISO (heure de Paris, approximée en UTC+1)
export function parseFrDate(s?: string | null): string | null {
  const m = s?.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s*(\d{1,2})\s*h\s*(\d{2}))?/);
  if (!m) return null;
  const [, d, mo, y, h = "23", mi = "59"] = m;
  return new Date(`${y}-${mo}-${d}T${h.padStart(2, "0")}:${mi}:00+01:00`).toISOString();
}

/** Adresse e-mail d'un champ From : « Nom <adresse> » ou « adresse ». */
export const fromAddress = (from = ""): string => (from.match(/<([^<>\s]+@[^<>\s]+)>/)?.[1] ?? from.match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? "").toLowerCase();
export const VINTED_DOMAIN = /(^|\.)vinted\.(fr|com|be|de|es|it|nl|co\.uk|lu|at|pl|cz|lt|pt|se|fi|dk|sk|hu|ro|hr|gr|ie)$/i;
export const isFromVinted = (from = ""): boolean => { const a = fromAddress(from); return !!a && VINTED_DOMAIN.test(a.split("@")[1] || ""); };
const AMOUNT = String.raw`(?:€\s*)?\d+[.,]\d{2}(?:\s*€)?`;
const isTruncated = (t: string) => /(\.\.\.|…)$/.test(t);

// Un lot : "Titre A – Taille M, Gilet zippé …" → on coupe sur ", " suivi d'une majuscule.
const splitTitles = (s: string) => s.split(/,\s+(?=[A-ZÀ-ÖØ-Þ0-9])/).map((t) => t.trim()).filter(Boolean);

type Ctx = { subject: string; body: string };
const PARSERS: { type: string; match: (c: Ctx) => boolean; parse: (c: Ctx) => Record<string, any> }[] = [
  // ---------- Ventes (tu es vendeur) ----------
  {
    type: "item_sold",
    match: ({ subject }) => /article s'est vendu/i.test(subject),
    parse: ({ body }) => {
      const sale = body.match(new RegExp(String.raw`(\S+) a achet[ée]\s+(.+?)\s+(${AMOUNT})`, "i"));
      const addr = body.match(/Adresse\s*:\s*(.+?)\s+Adresse e-?mail/i)?.[1] ?? null;
      return {
        buyer: sale?.[1] ?? null,
        title: sale?.[2] ?? null,
        titleTruncated: false,
        price: parseAmount(sale?.[3]),
        shipWithinDays: Number(body.match(/au cours des (\d+) prochains jours/i)?.[1]) || null,
        buyerContact: addr || /Adresse e-?mail/i.test(body)
          ? {
              name: addr ? addr.split(",")[0].trim() : null,
              address: addr ? addr.split(",").slice(1).join(",").trim() : null,
              email: body.match(/Adresse e-?mail\s*:\s*(\S+@\S+?)(?=\s|$)/i)?.[1] ?? null,
            }
          : null,
      };
    },
  },
  {
    type: "shipping_label",
    match: ({ subject }) => /^Bordereau d'envoi/i.test(subject),
    parse: ({ subject, body }) => {
      const s = subject.match(/avant le\s+(.+?\d{2}\s*h\s*\d{2})\s+pour\s+(.+)$/i);
      return {
        titles: s ? splitTitles(s[2]) : [],
        shipBefore: parseFrDate(s?.[1] ?? body.match(/envoyer avant le\s*:?\s*([^A-Za-z]+h\s*\d{2})/i)?.[1]),
        trackingNumber: body.match(/N° de suivi\s*:\s*([A-Z0-9]{8,})/i)?.[1] ?? null,
        transactionId: body.match(/N° de transaction\s*:\s*#?(\d+)/i)?.[1] ?? null,
        weightGrams: parseAmount(body.match(/Format du colis\s*:\s*([\d.,]+)\s*g/i)?.[1]),
      };
    },
  },
  {
    type: "parcel_dropped",
    match: ({ subject }) => /occuper de ton colis/i.test(subject),
    parse: ({ subject, body }) => {
      const order = body.match(new RegExp(String.raw`D[ée]tails de la commande\s*(.+?)\s*(${AMOUNT})`, "i"));
      return {
        trackingNumber:
          body.match(/Num[ée]ro de suivi\s*:?\s*([A-Z0-9]{8,})/i)?.[1] ??
          subject.match(/#\s*([A-Z0-9]{8,})/i)?.[1] ?? null,
        title: order?.[1].trim() ?? null,
        titleTruncated: order ? isTruncated(order[1].trim()) : false,
        price: parseAmount(order?.[2]),
      };
    },
  },
  {
    type: "order_update",
    match: ({ subject }) => /^Commande mise [àa] jour pour/i.test(subject),
    parse: ({ subject, body }) => {
      const waiting = body.match(/attendons que (\S+) r[ée]cup[èe]re sa commande/i);
      return {
        title: subject.match(/pour\s+(.+)$/i)?.[1] ?? null,
        titleTruncated: false,
        status: waiting ? "awaiting_buyer_pickup" : "other",
        buyer: waiting?.[1] ?? null,
        message: body.match(/Bonjour\s*,?\s*(.+?\.)/i)?.[1] ?? null,
      };
    },
  },
  {
    type: "sale_completed",
    match: ({ subject }) => /transaction est finalis/i.test(subject),
    parse: ({ body }) => ({
      title: body.match(/La vente de\s+(.+?)\s+a [ée]t[ée] r[ée]alis[ée]e/i)?.[1] ?? null,
      titleTruncated: false,
      transactionId: body.match(/Transaction\s*:?\s*#?\s*(\d+)/i)?.[1] ?? null,
      date: parseFrDate(body.match(/Date\s*:\s*([^\n]+?h\s*\d{2})/i)?.[1]),
      price: parseAmount(body.match(new RegExp(String.raw`Montant de la commande\s*:?\s*(${AMOUNT})`, "i"))?.[1]),
      payout: parseAmount(body.match(new RegExp(String.raw`Vir[ée] sur ton compte Vinted\s*:?\s*(${AMOUNT})`, "i"))?.[1]),
    }),
  },

  // ---------- Activité sur tes annonces ----------
  {
    type: "offer_received",
    match: ({ subject }) => /^Nouvelle offre pour/i.test(subject),
    parse: ({ subject, body }) => {
      const o = body.match(new RegExp(String.raw`Nouvelle offre\s*:\s*(${AMOUNT})\s*au lieu de\s*(${AMOUNT})`, "i"));
      return {
        title: subject.match(/pour\s+(.+)$/i)?.[1] ?? null,
        titleTruncated: false,
        buyer: body.match(/(\S+) te propose d'acheter/i)?.[1] ?? null,
        offer: parseAmount(o?.[1]),
        price: parseAmount(o?.[2]),
      };
    },
  },
  {
    type: "favourited",
    // Deux formulations de Vinted : « … a été marqué comme favori » et « … a été mis en favori » (vue le 2 décembre 2026).
    match: ({ subject }) => /(marqu[ée] comme favori|mise? en favori)/i.test(subject),
    parse: ({ subject, body }) => ({
      title: subject.match(/^Ton article\s+(.+?)\s+a [ée]t[ée] (?:marqu[ée]|mise? en favori)/i)?.[1] ?? null,
      titleTruncated: false,
      user: body.match(/(\S+) a ajout[ée] ton article/i)?.[1] ?? null,
      price: parseAmount(body.match(new RegExp(`(${AMOUNT})`))?.[1]),
    }),
  },
  {
    type: "new_message",
    match: ({ subject }) => /^Nouveau message [àa] propos de/i.test(subject),
    parse: ({ subject, body }) => ({
      title: subject.match(/propos de\s+(.+)$/i)?.[1] ?? null,
      titleTruncated: false,
      from: body.match(/(\S+) vient de t'envoyer un message/i)?.[1] ?? null,
    }),
  },

  // ---------- Porte-monnaie ----------
  {
    // « Le transfert bancaire est en cours » (vu le 2 décembre 2026) : l'argent du porte-monnaie Vinted part vers ton compte bancaire.
    // Journalisé seulement (aucun effet sur les annonces ni les fiches). Jamais de coordonnées bancaires : seulement le montant.
    type: "payout",
    match: ({ subject }) => /transfert bancaire est en cours|virement (?:bancaire )?(?:est )?en cours/i.test(subject),
    parse: ({ body }) => ({ amount: parseAmount(body.match(new RegExp(`(${AMOUNT})`))?.[1]) }),
  },

  // ---------- Achats (tu es acheteur) ----------
  {
    type: "purchase_ready_for_pickup",
    match: ({ subject, body }) => /r[ée]cup[èe]re ton colis/i.test(subject) || /colis Vinted Go est arriv/i.test(body),
    parse: ({ subject, body }) => {
      const order = body.match(new RegExp(String.raw`D[ée]tails de la commande\s*(.+?)\s*(${AMOUNT})`, "i"));
      return {
        trackingNumber:
          body.match(/Num[ée]ro de suivi\s*:?\s*([A-Z0-9]{8,})/i)?.[1] ??
          subject.match(/#\s*([A-Z0-9]{8,})/i)?.[1] ?? null,
        pickupCode: body.match(/code suivant\s*:\s*(\d{4,})/i)?.[1] ?? null,     // lu pour être retiré, jamais stocké
        pickupBefore: parseFrDate(body.match(/retirer avant le\s*(\d{2}\/\d{2}\/\d{4})/i)?.[1]),
        pickupPoint: body.match(/Adresse\s+(.+?)\s+D[ée]tails de la commande/i)?.[1] ?? null,
        title: order?.[1].trim() ?? null,
        titleTruncated: order ? isTruncated(order[1].trim()) : false,
        price: parseAmount(order?.[2]),
      };
    },
  },
];

/* ---------- Indices sûrs tirés du HTML (plus fiables que le titre) ---------- */
/** Identifiant d'une photo Vinted, sans la taille : …vinted.net/t/<dossier>/<taille>/<fichier>.jpeg → « dossier/fichier ».
 *  La miniature du mail (150x210) et la photo de l'annonce lue par l'extension (f800) ont le même identifiant. */
export const photoKey = (url?: string | null): string | null => {
  const m = String(url || "").match(/vinted\.net\/t\/([A-Za-z0-9_-]{6,})\/[^/\s"']+\/([0-9a-f]{6,})\./i);
  return m ? m[1] + "/" + m[2].toLowerCase() : null;
};
export function photoKeys(html = ""): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/https?:\/\/images\d*\.vinted\.net\/t\/[^\s"'<>]+/gi)) { const k = photoKey(m[0]); if (k && !out.includes(k)) out.push(k); }
  return out.slice(0, 20);
}
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
export const isConversationId = (v: unknown): boolean => typeof v === "string" && new RegExp("^" + UUID.source + "$", "i").test(v);
/** Identifiant de la conversation de la vente : lien « fil de conversation » (/inbox/<uuid>), en clair ou caché dans un lien links.vinted.com/t/<base64>.
 *  C'est le même identifiant que celui des ventes (Mes commandes) et des opérations du porte-monnaie. Plusieurs conversations différentes = rien (ambigu). */
export function conversationId(html = ""): string | null {
  const found = new Set<string>();
  const look = (s: string) => { for (const m of s.matchAll(new RegExp(String.raw`/inbox/(` + UUID.source + ")", "gi"))) found.add(m[1].toLowerCase()); };
  look(html);
  for (const m of html.matchAll(/links\.vinted\.[a-z.]+\/(?:e\/)?t\/([A-Za-z0-9+/_-]{20,}={0,2})/g)) {
    try { const b = m[1].replace(/-/g, "+").replace(/_/g, "/"); look(atob(b + "===".slice((b.length + 3) % 4))); } catch { /* lien illisible : ignoré */ }
  }
  return found.size === 1 ? [...found][0] : null;
}

export function parseVintedEmail({ from = "", subject = "", text, html }: Email): Record<string, any> {
  if (!isFromVinted(from)) return { type: "ignored", reason: "expéditeur non Vinted" };
  const body = clean(text || htmlToText(html));
  const subj = clean(subject);
  const raw = (html || "") + " " + (text || "");
  for (const p of PARSERS) {
    if (p.match({ subject: subj, body })) return { type: p.type, ...p.parse({ subject: subj, body }), photoKeys: photoKeys(raw), conversationId: conversationId(raw) };
  }
  return { type: "unknown", subject: subj };
}

// --- Rapprochement avec le stock ------------------------------------------
const norm = (s = "") =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/(\.\.\.|…)$/, "").replace(/[^a-z0-9]+/g, " ").trim();

// Priorité : n° de transaction / suivi / conversation déjà connu > même photo (une seule annonce) > titre exact > préfixe (titre tronqué).
// Le prix départage les titres. Les ventes terminées sont exclues.
export function findStockMatch(event: Record<string, any>, items: Record<string, any>[], title: string | null = event.title): Record<string, any> | null {
  const open = items.filter((i) => i.saleStatus !== "completed");
  const byId = open.find(
    (i) =>
      (event.transactionId && i.transactionId === event.transactionId) ||
      (event.trackingNumber && i.trackingNumber === event.trackingNumber) ||
      (event.conversationId && i.conversationId === event.conversationId),
  );
  if (byId && event.type !== "shipping_label") return byId;
  const keys: string[] = event.photoKeys || [];
  if (keys.length && event.type !== "shipping_label") {
    const same = open.filter((i) => { const k = photoKey(i.photo); return !!k && keys.includes(k); });
    if (same.length === 1) return same[0];
  }
  if (!title) return null;
  const t = norm(title);
  const truncated = isTruncated(title);
  let best: Record<string, any> | null = null, bestScore = 0;
  for (const item of open) {
    const it = norm(item.title);
    let score = 0;
    if (it === t) score = 3;
    else if (truncated && t.length >= 8 && it.startsWith(t)) score = 2;
    else continue;
    if (event.price != null && item.price != null && Math.abs(item.price - event.price) < 0.01) score += 1;
    if (score > bestScore) { best = item; bestScore = score; }
  }
  return best;
}

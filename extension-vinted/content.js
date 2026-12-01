// Tourne sur les pages Vinted. Les fetch sont "same-origin" : ils utilisent
// la session (cookies) de l'utilisateur, sans jamais voir son mot de passe.

// ⚠️ API interne non documentée : vérifie l'URL et la forme de la réponse
// dans DevTools > Network en ouvrant ton dressing, et ajuste si besoin.
const WARDROBE_URL = (userId, page) =>
  `/api/v2/wardrobe/${userId}/items?page=${page}&per_page=96&order=relevance`;

const DELAY_MS = 1500;   // pause entre deux pages, pour rester discret
const MAX_PAGES = 50;    // garde-fou

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// L'ID se lit dans l'URL du dressing : /member/12345678-pseudo
function getUserIdFromUrl() {
  const m = location.pathname.match(/\/member\/(\d+)/);
  return m ? m[1] : null;
}

// Date de publication : l'interface interne ne la documente pas. On essaie plusieurs champs connus
// (date de création, puis horodatage de la première photo) et on ne garde qu'une date plausible.
function toIso(v) {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : /^\d+$/.test(String(v)) ? Number(v) : NaN;
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(v);
  const t = d.getTime();
  return Number.isFinite(t) && t > Date.UTC(2008, 0, 1) && t <= Date.now() + 864e5 ? d.toISOString() : null;
}
function publishedAt(item) {
  const cands = [item.created_at_ts, item.created_at, item.photo?.high_resolution?.timestamp, item.photos?.[0]?.high_resolution?.timestamp, item.photo?.timestamp];
  for (const c of cands) { const iso = toIso(c); if (iso) return iso; }
  return null;
}

// Ne garde que ce dont Max a besoin, avec des valeurs par défaut
// si un champ change de nom.
function normalize(item) {
  const price = item.price?.amount ?? item.price ?? null;
  return {
    vintedId: String(item.id),
    title: item.title ?? "",
    price: price != null ? Number(price) : null,
    currency: item.price?.currency_code ?? item.currency ?? "EUR",
    brand: item.brand_title ?? item.brand ?? null,
    size: item.size_title ?? item.size ?? null,
    status: item.status ?? null,
    url: item.url ?? (item.path ? location.origin + item.path : null),
    photo: item.photo?.url ?? item.photos?.[0]?.url ?? null,
    favourites: item.favourite_count ?? null,
    views: item.view_count ?? null,
    isSold: Boolean(item.is_closed || item.is_sold),
    isReserved: Boolean(item.is_reserved),
    isHidden: Boolean(item.is_hidden),
    publishedAt: publishedAt(item),
  };
}

async function fetchWardrobe(userId, onProgress) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetch(WARDROBE_URL(userId, page), {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error("Session Vinted expirée : reconnecte-toi sur Vinted.");
    }
    if (res.status === 429) {
      throw new Error("Trop de requêtes : réessaie dans quelques minutes.");
    }
    if (!res.ok) throw new Error(`Erreur Vinted ${res.status}`);

    const data = await res.json();
    const items = data.items ?? [];
    all.push(...items.map(normalize));
    onProgress?.(all.length);

    const totalPages = data.pagination?.total_pages ?? 1;
    if (page >= totalPages || items.length === 0) break;
    await sleep(DELAY_MS);
  }
  return all;
}

// ---------- Historique des ventes (lecture seule, au clic) ----------
// ⚠️ API interne non documentée (page « Mes commandes › Vendues ») : vérifie dans DevTools > Network et ajuste si besoin.
const ORDERS_URL = (page) => `/api/v2/my_orders?type=sold&status=all&per_page=50&page=${page}`;
const num = (v) => { const n = Number(v?.amount ?? v); return Number.isFinite(n) ? n : null; };
const str = (v) => (v == null || v === "" ? null : String(v));

// Une vente : identifiant de transaction, article, prix, date, statut (et le pseudo de l'acheteur, rien d'autre).
function normalizeSale(o) {
  return {
    transactionId: str(o.transaction_id ?? o.id),
    itemId: str(o.item_id ?? o.items?.[0]?.id ?? o.item?.id),
    title: String(o.title ?? o.item_title ?? o.items?.[0]?.title ?? o.item?.title ?? ""),
    price: num(o.price ?? o.total_item_price ?? o.item_price ?? o.items?.[0]?.price),
    currency: String(o.price?.currency_code ?? o.currency ?? "EUR"),
    date: toIso(o.date ?? o.updated_at ?? o.created_at ?? o.status_updated_at_ts ?? o.updated_at_ts ?? o.created_at_ts),
    status: String(o.status ?? o.transaction_user_status ?? o.status_title ?? ""),
    photo: o.photo?.url ?? o.photos?.[0]?.url ?? o.item?.photo?.url ?? null,
    buyer: str(o.opposite_user?.login ?? o.user?.login ?? o.buyer?.login),
  };
}

async function fetchSales(onProgress) {
  const all = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await fetch(ORDERS_URL(page), { credentials: "include", headers: { Accept: "application/json" } });
    if (res.status === 401 || res.status === 403) throw new Error("Session Vinted expirée : reconnecte-toi sur Vinted.");
    if (res.status === 429) throw new Error("Trop de requêtes : réessaie dans quelques minutes.");
    if (res.status === 404) throw new Error("Vinted a changé l'adresse de l'historique des ventes : préviens le développeur de Max.");
    if (!res.ok) throw new Error(`Erreur Vinted ${res.status}`);
    const data = await res.json();
    const orders = data.my_orders ?? data.orders ?? data.transactions ?? [];
    all.push(...orders.map(normalizeSale).filter((s) => s.transactionId));
    onProgress?.(all.length);
    const totalPages = data.pagination?.total_pages ?? 1;
    if (page >= totalPages || orders.length === 0) break;
    await sleep(DELAY_MS);
  }
  return all;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type !== "SCRAPE_SALES") return;
  fetchSales((count) => chrome.runtime.sendMessage({ type: "PROGRESS", count, what: "ventes" }))
    .then((sales) => sendResponse({ ok: true, country: location.hostname, sales }))
    .catch((e) => sendResponse({ ok: false, error: e.message }));
  return true;
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type !== "SCRAPE_WARDROBE") return;

  const userId = getUserIdFromUrl();
  if (!userId) {
    sendResponse({ ok: false, error: "Ouvre la page de ton dressing (vinted.fr/member/…) puis relance." });
    return;
  }

  fetchWardrobe(userId, (count) =>
    chrome.runtime.sendMessage({ type: "PROGRESS", count })
  )
    .then((items) => sendResponse({ ok: true, userId, country: location.hostname, items }))
    .catch((e) => sendResponse({ ok: false, error: e.message }));

  return true; // réponse asynchrone
});

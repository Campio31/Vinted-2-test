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

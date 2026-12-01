// Envoie les annonces à Max (fonction « vinted-sync » du projet Supabase). Le service worker n'est pas soumis
// au CORS de vinted.fr grâce aux host_permissions. Aucune autre action : l'extension ne fait que lire le dressing, au clic.

const DEFAULT_API = "https://akbwyxbllrfeibmtwdbh.supabase.co/functions/v1/vinted-sync";

async function getConfig() {
  const { apiUrl, apiToken } = await chrome.storage.local.get(["apiUrl", "apiToken"]);
  return { apiUrl: apiUrl || DEFAULT_API, apiToken };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type !== "PUSH_TO_MAX") return;

  (async () => {
    const { apiUrl, apiToken } = await getConfig();
    if (!apiToken) throw new Error("Colle d'abord ton jeton Max (Max › Outils › Vinted).");

    const res = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify(msg.payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Erreur serveur ${res.status}`);
    return body;
  })()
    .then((result) => sendResponse({ ok: true, result }))
    .catch((e) => sendResponse({ ok: false, error: e.message }));

  return true;
});

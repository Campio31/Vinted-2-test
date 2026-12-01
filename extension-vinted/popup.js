const $ = (id) => document.getElementById(id);
const status = (text, cls = "") => { $("status").textContent = text; $("status").className = cls; };

chrome.storage.local.get(["apiUrl", "apiToken"]).then(({ apiUrl, apiToken }) => {
  $("api").value = apiUrl || "";
  $("token").value = apiToken || "";
});

$("save").onclick = async () => {
  await chrome.storage.local.set({ apiUrl: $("api").value.trim(), apiToken: $("token").value.trim() });
  status("Réglages enregistrés.", "ok");
};

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "PROGRESS") status(`Lecture… ${msg.count} annonces`);
});

$("sync").onclick = async () => {
  $("sync").disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !/^https:\/\/www\.vinted\./.test(tab.url)) {
      throw new Error("Cet onglet n'est pas Vinted.");
    }

    status("Lecture du dressing…");
    const scraped = await chrome.tabs.sendMessage(tab.id, { type: "SCRAPE_WARDROBE" });
    if (!scraped?.ok) throw new Error(scraped?.error || "Recharge la page Vinted et réessaie.");

    status(`Envoi de ${scraped.items.length} annonces à Max…`);
    const pushed = await chrome.runtime.sendMessage({
      type: "PUSH_TO_MAX",
      payload: {
        vintedUserId: scraped.userId,
        country: scraped.country,
        syncedAt: new Date().toISOString(),
        items: scraped.items,
      },
    });
    if (!pushed?.ok) throw new Error(pushed?.error);

    const r = pushed.result;
    status(`✓ ${r.total} annonces (${r.created} nouvelles, ${r.updated} à jour, ${r.missing} disparues)`, "ok");
  } catch (e) {
    status(e.message, "err");
  } finally {
    $("sync").disabled = false;
  }
};

// Worker Cloudflare « max-vinted-email » : reçoit les e-mails transférés vers <inbox_id>@<ton domaine> (Email Routing, adresse « catch-all »)
// et les envoie tels quels à la fonction Supabase « vinted-email ». Il ne lit pas le contenu : le décodage et les contrôles se font côté Supabase.
// Variables (wrangler secret put …) : MAX_FUNCTION_URL (https://<projet>.supabase.co/functions/v1/vinted-email) et VINTED_EMAIL_SECRET (même valeur que dans Supabase).

const MAX_BYTES = 5 * 1024 * 1024;              // un e-mail Vinted pèse quelques dizaines de Ko
const INBOX = /(?:^|[+.\-_])([0-9a-f]{32})@/i;   // seules les adresses qui contiennent un identifiant de boîte sont acceptées

function toBase64(bytes) {
  let bin = ''; for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin);
}

export default {
  async email(message, env) {
    if (!INBOX.test(message.to || '')) { message.setReject('Adresse inconnue'); return; }
    if (message.rawSize > MAX_BYTES) { message.setReject('E-mail trop volumineux'); return; }
    const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
    const res = await fetch(env.MAX_FUNCTION_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa('max:' + env.VINTED_EMAIL_SECRET) },
      body: JSON.stringify({ to: message.to, raw: toBase64(raw) }),
    });
    // La fonction répond toujours 200 sauf secret refusé : dans ce cas l'e-mail est refusé pour que l'erreur se voie dans Cloudflare.
    if (res.status === 401) message.setReject('Configuration Max incorrecte');
  },
};

import { describe, it, expect } from 'vitest';
import { parseRawMail, decodeWords } from '../supabase/functions/_shared/mime.ts';
import { readCloudflare, readAnyInbound, inboxFromAddress, vintedDkimPass } from '../supabase/functions/_shared/vintedLogic.ts';
import { parseVintedEmail } from '../supabase/functions/_shared/vintedEmailParser.ts';
import worker from '../cloudflare-email/worker.js';
import { inboxAddress } from '../src/modules/vinted-core.js';

const enc = s => new TextEncoder().encode(s), b64 = u => btoa(String.fromCharCode(...u));
const ID = '0123456789abcdef0123456789abcdef';
/* E-mail Vinted transféré par Gmail : en-têtes ARC de Google, sujet encodé, multipart texte (quoted-printable) + HTML (base64). */
const RAW = [
  'ARC-Authentication-Results: i=1; mx.google.com;',
  '       dkim=pass header.i=@vinted.fr header.s=s1 header.b=abc;',
  '       spf=pass smtp.mailfrom=no-reply@vinted.fr',
  'From: =?UTF-8?Q?L=27=C3=A9quipe_Vinted?= <no-reply@vinted.fr>',
  'To: moi@gmail.com',
  'Subject: =?UTF-8?Q?La_transaction_est_finalis=C3=A9e?=',
  'Message-ID: <abc123@vinted.fr>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/alternative; boundary="b1"',
  '',
  'préambule ignoré',
  '--b1',
  'Content-Type: text/plain; charset=UTF-8',
  'Content-Transfer-Encoding: quoted-printable',
  '',
  'La vente de Pull Tommy Hilfiger =C3=A0 rayures =E2=80=93 Taille XL a =C3=A9t=C3=A9 r=C3=A9alis=C3=A9e avec succ=',
  '=C3=A8s. N=C2=B0 de Transaction : #11122233344 Date : 27/11/2026 16 h 12 Montant de la commande : 19,90 =E2=82=AC',
  '--b1',
  'Content-Type: text/html; charset=UTF-8',
  'Content-Transfer-Encoding: base64',
  '',
  b64(enc('<p>La vente de <b>Pull</b></p>')),
  '--b1--',
  'épilogue ignoré',
  ''].join('\r\n');
const bin = String.fromCharCode(...enc(RAW));

describe('lecture d\'un e-mail brut', () => {
  it('en-têtes repliés, sujet et expéditeur encodés, texte quoted-printable, HTML base64', () => {
    const m = parseRawMail(bin);
    expect(m.subject).toBe('La transaction est finalisée'); expect(m.from).toBe("L'équipe Vinted <no-reply@vinted.fr>"); expect(m.messageId).toBe('<abc123@vinted.fr>');
    expect(m.text).toContain('Pull Tommy Hilfiger à rayures – Taille XL a été réalisée avec succès.'); expect(m.text).toContain('19,90 €'); expect(m.html).toBe('<p>La vente de <b>Pull</b></p>');
    expect(m.headers.find(h => h.name === 'ARC-Authentication-Results').value).toContain('dkim=pass header.i=@vinted.fr');
  });
  it('mots encodés en base64 et ISO-8859-1', () => {
    expect(decodeWords('=?UTF-8?B?' + b64(enc('Ton article s\'est vendu !')) + '?=')).toBe("Ton article s'est vendu !");
    expect(decodeWords('=?ISO-8859-1?Q?R=E9glages?=')).toBe('Réglages');
  });
  it('de bout en bout : e-mail brut → événement Vinted authentifié, boîte lue dans l\'adresse', () => {
    const m = readCloudflare({ to: ID + '@exemple.fr', raw: b64(enc(RAW)) });
    expect(m.inboxId).toBe(ID); expect(vintedDkimPass(m.headers, m.from)).toBe(true);
    const e = parseVintedEmail(m); expect(e.type).toBe('sale_completed'); expect(e.transactionId).toBe('11122233344'); expect(e.title).toBe('Pull Tommy Hilfiger à rayures – Taille XL'); expect(e.price).toBe(19.9);
    expect(readAnyInbound({ to: 'vinted+' + ID + '@exemple.fr', raw: b64(enc(RAW)) }, null).inboxId).toBe(ID);
    expect(readAnyInbound({ MailboxHash: ID, Subject: 'x' }, null).inboxId).toBe(ID);           /* le format Postmark reste accepté */
  });
  it('identifiant de boîte : 32 caractères hexadécimaux, sinon rien', () => {
    expect(inboxFromAddress('Moi <' + ID + '@exemple.fr>')).toBe(ID); expect(inboxFromAddress('contact@exemple.fr')).toBe(null); expect(inboxFromAddress('abc@exemple.fr')).toBe(null);
    expect(inboxAddress('@exemple.fr', ID)).toBe(ID + '@exemple.fr'); expect(inboxAddress('boite@inbound.postmarkapp.com', 'ff')).toBe('boite+ff@inbound.postmarkapp.com');
  });
});

describe('Worker Cloudflare', () => {
  const msg = (to, size = RAW.length) => { const m = { to, rawSize: size, raw: new ReadableStream({ start(c) { c.enqueue(enc(RAW)); c.close(); } }), rejected: null, setReject(r) { this.rejected = r; } }; return m; };
  const env = { MAX_FUNCTION_URL: 'https://projet.supabase.co/functions/v1/vinted-email', VINTED_EMAIL_SECRET: 's3cret' };
  it('transmet l\'e-mail brut avec le secret, sans le lire', async () => {
    const calls = []; const f0 = globalThis.fetch; globalThis.fetch = async (u, o) => { calls.push({ u, o }); return new Response('{}', { status: 200 }); };
    try { const m = msg(ID + '@exemple.fr'); await worker.email(m, env); expect(m.rejected).toBe(null); expect(calls.length).toBe(1);
      expect(calls[0].u).toBe(env.MAX_FUNCTION_URL); expect(calls[0].o.headers.Authorization).toBe('Basic ' + btoa('max:s3cret'));
      const body = JSON.parse(calls[0].o.body); expect(body.to).toBe(ID + '@exemple.fr'); expect(readCloudflare(body).subject).toBe('La transaction est finalisée');
    } finally { globalThis.fetch = f0; }
  });
  it('refuse les adresses sans identifiant, les e-mails trop gros et signale un secret refusé', async () => {
    const f0 = globalThis.fetch; let n = 0; globalThis.fetch = async () => { n++; return new Response('non', { status: 401 }); };
    try { const a = msg('contact@exemple.fr'); await worker.email(a, env); expect(a.rejected).toBeTruthy();
      const b = msg(ID + '@exemple.fr', 6 * 1024 * 1024); await worker.email(b, env); expect(b.rejected).toBeTruthy(); expect(n).toBe(0);
      const c = msg(ID + '@exemple.fr'); await worker.email(c, env); expect(c.rejected).toBe('Configuration Max incorrecte'); expect(n).toBe(1);
    } finally { globalThis.fetch = f0; }
  });
});

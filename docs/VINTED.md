# Synchro Vinted : ce qui est livré et comment le déployer

Rien n'est déployé : la migration et les deux fonctions attendent ton accord (règle 2 de la mission).

## Fichiers

| Fichier | Rôle |
|---|---|
| `supabase/migrations/20261201120000_vinted.sql` | 6 tables `vinted_*` (RLS `user_id = auth.uid()`), RPC `vinted_generer_jeton`, `vinted_regler_conservation`, `vinted_purger`. Ne touche pas à `pieces`. |
| `supabase/functions/_shared/vintedEmailParser.ts` | Parseur des e-mails Vinted (port de la référence). |
| `supabase/functions/_shared/vintedLogic.ts` | Logique pure : `applyEvent`, vente → fiche, validation du payload, lecture Postmark, contrôle DKIM, code Gmail. |
| `supabase/functions/vinted-sync/index.ts` | Reçoit le dressing envoyé par l'extension. |
| `supabase/functions/vinted-email/index.ts` | Webhook des e-mails entrants. |
| `extension-vinted/` | Extension Chrome (lecture seule, au clic). |
| `src/modules/vinted-core.js`, `src/modules/vinted-view.js` | Outil « Vinted » dans Max : Réglages, À associer, Activité, Achats, compteurs sur la fiche, garde de synchro. |
| `tests/v63-vinted-*.test.js` | 28 tests (dont les 11 de référence portés). |

## Corrections par rapport au code de référence

1. **Vente écrasée par la synchro** : quand le serveur passe une pièce en « Vendu », l'annonce garde la vente (`piece_patch`) et `app_ack = false`. Max la réapplique en local si une modification d'un appareil l'a écrasée, puis accuse réception.
2. **Faux e-mails** : l'expéditeur doit être une adresse d'un domaine Vinted (pas un nom contenant « vinted »), et Gmail doit attester une signature DKIM Vinted valide (`Authentication-Results` / `ARC-Authentication-Results`). Sinon l'e-mail est journalisé « non authentifié, sans effet ». Limite : ces en-têtes ne sont pas vérifiés cryptographiquement ; le secret du webhook et l'adresse non devinable restent la protection principale.
3. **Confirmation du transfert Gmail** : le code envoyé par `forwarding-noreply@google.com` est affiché dans Réglages › Vinted (effacé après 1 jour).
4. **Webhook protégé** : authentification HTTP Basic (Postmark ne signe pas ses webhooks).
5. **Renvois** : un e-mail déjà traité (même `Message-ID`) ne compte pas deux fois.
6. **Conditions de Vinted** : l'extension lit une interface interne non documentée ; un avertissement est affiché. Le risque pour le compte Vinted n'est pas supprimé.

## Fournisseur d'e-mails : Postmark Inbound (proposition)

- Créer un serveur Postmark, onglet *Inbound* : il donne une adresse du type `abc123@inbound.postmarkapp.com`.
- *Inbound webhook URL* : `https://max:<VINTED_EMAIL_SECRET>@akbwyxbllrfeibmtwdbh.supabase.co/functions/v1/vinted-email`
- Chaque utilisateur transfère vers `abc123+<inbox_id>@inbound.postmarkapp.com` : Postmark transmet `<inbox_id>` dans `MailboxHash`.
- Dans `src/modules/vinted-view.js`, renseigner `VINTED_INBOUND_BASE = 'abc123@inbound.postmarkapp.com'` (ce n'est pas un secret).
- Tarif : la réception d'e-mails est probablement réservée à une offre payante chez Postmark ; à vérifier. Mailgun ou SendGrid Inbound Parse conviennent aussi (adapter `readInbound`).

## Secrets (jamais dans le dépôt)

```bash
supabase secrets set VINTED_EMAIL_SECRET=<longue chaîne aléatoire>
supabase secrets set VINTED_EXTENSION_ORIGIN=chrome-extension://<ID de l'extension>
```

`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis par Supabase aux fonctions.

## Déploiement (après accord)

```bash
supabase link --project-ref akbwyxbllrfeibmtwdbh
supabase db push
supabase functions deploy vinted-sync --no-verify-jwt
supabase functions deploy vinted-email --no-verify-jwt
```

`--no-verify-jwt` : ces deux fonctions n'ont pas de jeton utilisateur ; elles vérifient le jeton Max (SHA-256) ou le secret du webhook.

## Ce qui n'a pas pu être vérifié ici

- Pas de Docker ni de CLI Supabase sur la machine : la migration, les RLS, les advisors et les deux fonctions n'ont pas été exécutés sur une base locale.
- Les fonctions ne sont pas passées par `deno check`.
- Testé : parseur, logique des événements (cycle complet d'un lot de 2 articles), validation, écrans de Max avec un faux client Supabase (cloisonnement simulé).

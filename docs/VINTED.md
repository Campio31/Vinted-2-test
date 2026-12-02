# Synchro Vinted : ce qui est livré et comment le déployer

Rien n'est déployé : la migration et les deux fonctions attendent ton accord (règle 2 de la mission).

## Fichiers

| Fichier | Rôle |
|---|---|
| `supabase/migrations/20261201120000_vinted.sql` | 6 tables `vinted_*` (RLS `user_id = auth.uid()`), RPC `vinted_generer_jeton`, `vinted_regler_conservation`, `vinted_purger`. Ne touche pas à `pieces`. |
| `supabase/functions/_shared/vintedEmailParser.ts` | Parseur des e-mails Vinted (port de la référence). |
| `supabase/functions/_shared/vintedLogic.ts` | Logique pure : `applyEvent`, vente → fiche, validation du payload, lecture Postmark, contrôle DKIM, code Gmail. |
| `supabase/functions/vinted-sync/index.ts` | Reçoit le dressing envoyé par l'extension. |
| `supabase/functions/vinted-email/index.ts` | Reçoit les e-mails entrants (Cloudflare, ou Postmark). |
| `supabase/functions/_shared/mime.ts` | Décodage d'un e-mail brut (en-têtes, sujet encodé, texte, HTML). |
| `cloudflare-email/` | Worker Cloudflare qui transmet les e-mails reçus à `vinted-email`. |
| `extension-vinted/` | Extension Chrome (lecture seule : au clic, ou 1 fois par jour si l'option est cochée). |
| `src/modules/vinted-core.js`, `src/modules/vinted-view.js` | Outil « Vinted » dans Max : Réglages, À associer, Activité, Achats, compteurs sur la fiche, garde de synchro. |
| `tests/v63-vinted-*.test.js` | 28 tests (dont les 11 de référence portés). |

## Corrections par rapport au code de référence

1. **Vente écrasée par la synchro** : quand le serveur passe une pièce en « Vendu », l'annonce garde la vente (`piece_patch`) et `app_ack = false`. Max la réapplique en local si une modification d'un appareil l'a écrasée, puis accuse réception.
2. **Faux e-mails** : l'expéditeur doit être une adresse d'un domaine Vinted (pas un nom contenant « vinted »), et Gmail doit attester une signature DKIM Vinted valide (`Authentication-Results` / `ARC-Authentication-Results`). Sinon l'e-mail est journalisé « non authentifié, sans effet ». Limite : ces en-têtes ne sont pas vérifiés cryptographiquement ; le secret du webhook et l'adresse non devinable restent la protection principale.
3. **Confirmation du transfert Gmail** : le code envoyé par `forwarding-noreply@google.com` est affiché dans Réglages › Vinted (effacé après 1 jour).
4. **Webhook protégé** : authentification HTTP Basic (Postmark ne signe pas ses webhooks).
5. **Renvois** : un e-mail déjà traité (même `Message-ID`) ne compte pas deux fois.
6. **Conditions de Vinted** : l'extension lit une interface interne non documentée ; un avertissement est affiché. Le risque pour le compte Vinted n'est pas supprimé.
7. **Synchro automatique (règle modifiée par le propriétaire, 3 décembre 2026)** : l'extension reste en lecture seule et n'agit jamais sur Vinted. En plus des boutons, une option **désactivée par défaut** permet une lecture automatique **au plus une fois par 24 h** (dressing, ventes, porte-monnaie), **seulement quand l'utilisateur ouvre lui-même une page Vinted**. Même rythme que les boutons, arrêt immédiat si Vinted demande de ralentir ou si la session a expiré. Aucune technique pour masquer l'activité : badge sur l'icône pendant la lecture et compte rendu dans la fenêtre de l'extension. Pas de lecture en arrière-plan ni d'onglet ouvert en cachette.

8. **Reconnaître l'article d'un e-mail sans se fier au titre** : le mail « Ton article s'est vendu ! » contient la miniature de l'article (même identifiant d'image que la photo de l'annonce, seule la taille change) et un lien vers la conversation de la vente (`/inbox/<uuid>`, caché dans un lien `links.vinted.com/t/<base64>`). Ordre de rapprochement : n° de transaction / suivi / conversation déjà connu → même photo (une seule annonce) → titre. La conversation est enregistrée (`vinted_annonces.conversation_id`) : elle relie ensuite les mails suivants, les ventes lues par l'extension et les opérations du porte-monnaie (`entity_id`).

## Réception des e-mails : Cloudflare Email Routing (gratuit)

Il faut un nom de domaine géré par Cloudflare (environ 10 € par an). Chaque utilisateur reçoit l'adresse `<inbox_id>@tondomaine.fr`.

1. **Domaine** : ajoute ton domaine dans Cloudflare (ou achète-le chez Cloudflare Registrar) ; Cloudflare doit gérer ses DNS.
2. **Email Routing** : tableau de bord Cloudflare › ton domaine › *Email* › *Email Routing* › *Activer*. Cloudflare ajoute les enregistrements MX et SPF ; accepte-les. Si le domaine reçoit déjà d'autres e-mails, utilise plutôt un sous-domaine (ex. `vinted.tondomaine.fr`).
3. **Worker** : depuis le dossier `cloudflare-email/` :
   ```bash
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put MAX_FUNCTION_URL
   npx wrangler secret put VINTED_EMAIL_SECRET
   ```
   `MAX_FUNCTION_URL` = `https://akbwyxbllrfeibmtwdbh.supabase.co/functions/v1/vinted-email` ; `VINTED_EMAIL_SECRET` = la même valeur que le secret Supabase.
4. **Adresse catch-all** : *Email Routing* › *Routing rules* › *Catch-all address* › action *Send to a Worker* › `max-vinted-email` › *Activer*. Le Worker refuse toute adresse qui ne contient pas un identifiant de boîte (32 caractères hexadécimaux).
5. **Max** : dans `src/modules/vinted-view.js`, renseigne `VINTED_INBOUND_BASE = '@tondomaine.fr'` (ce n'est pas un secret).
6. **Essai** : génère ton jeton dans Max › Outils › Vinted, copie l'adresse affichée, ajoute-la comme adresse de transfert dans Gmail : le code de confirmation de Google doit apparaître dans Max quelques secondes plus tard.

Le Worker ne lit pas le contenu des e-mails : il les transmet bruts à `vinted-email`, qui les décode (`_shared/mime.ts`) et fait tous les contrôles. Le format Postmark reste accepté si tu changes un jour de fournisseur.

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
- Le Worker n'a pas tourné chez Cloudflare ; je n'ai pas vérifié si Cloudflare conserve tels quels les en-têtes d'authentification ajoutés par Gmail. À contrôler sur un vrai e-mail transféré (onglet Activité : « non authentifié, sans effet » si ce n'est pas le cas).
- Testé : parseur, lecture d'un e-mail brut (MIME), Worker avec un faux e-mail, logique des événements (cycle complet d'un lot de 2 articles), validation, écrans de Max avec un faux client Supabase (cloisonnement simulé).

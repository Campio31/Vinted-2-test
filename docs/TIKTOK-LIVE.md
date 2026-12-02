# Synchro TikTok Live : partie 1 (prix d'achat à côté de chaque produit)

État au 2 décembre 2026 : déployé sur le projet **test** seulement (migration + fonction `tiktok-sync` v1). Production non touchée.

## Ce que ça fait

1. L'extension **Max – Synchro TikTok Live** lit la liste de produits que la Console LIVE de TikTok Shop reçoit déjà (`live_product/page_list`). Elle n'envoie aucune requête à TikTok : elle garde une copie de la réponse que la page a demandée elle-même. Elle ne calcule ni ne transmet aucune signature (X-Bogus, msToken…).
2. Elle envoie ces produits à Max (`tiktok-sync`) : identifiant, titre, prix, stock, photo, empreinte de la photo.
3. Dans Max › Outils › **TikTok Live**, tu relies chaque produit :
   - **cas A** : à une pièce (code de la pièce, ou « même photo » proposée automatiquement) → l'étiquette affiche son prix d'achat ;
   - **cas B** : à un ballot → l'étiquette affiche le coût moyen par pièce. Ballot créé dans l'onglet Ballots (nom, prix total, nombre de pièces ; enregistré dans le Live connecté) ou ballot existant des fiches (champ « Ballot » des pièces : coût moyen + reste à récupérer).
4. Dans la Console LIVE, un panneau (en bas à droite) affiche pour chaque produit le prix d'achat ou le coût moyen et la marge estimée (prix TikTok − coût, avant frais). Une petite étiquette se pose aussi sur la photo du produit quand l'image est reconnue avec certitude. Bouton **Masquer** (mémorisé) pour ne rien montrer en partage d'écran.

## Règles respectées

- Lecture seule : aucun clic, aucune saisie, aucun défilement, aucune requête vers TikTok, aucune technique pour masquer l'activité.
- Table `tiktok_produits` : RLS `user_id = auth.uid()` ; l'appli ne peut modifier que `piece_id`, `ballot_ref`, `lien_at` ; ni insertion ni modification du reste (vérifié sur test). Produits disparus de la liste TikTok : marqués « absents », jamais supprimés.
- `pieces` est seulement lue par la fonction (prix d'achat, ballots, réglages `__settings` pour les ballots du Live connecté). Aucune écriture.
- Même jeton que la synchro Vinted (une seule connexion ; les deux extensions reçoivent le nouveau jeton ensemble).
- Origine : seule une extension Chrome est acceptée (jamais une page web). Secret facultatif `TIKTOK_EXTENSION_ORIGIN` pour n'accepter que l'ID publié.

## Fichiers

| Fichier | Rôle |
|---|---|
| `extension-tiktok/` | Extension (manifest, page-hook.js, content.js, background.js, max-bridge.js, popup, photo-hash.js) |
| `supabase/migrations/20261204090000_tiktok_produits.sql` | Table + RLS |
| `supabase/functions/tiktok-sync/index.ts`, `_shared/tiktokLogic.ts` | Réception des produits, calcul des étiquettes |
| `src/modules/tiktok-core.js`, `src/modules/tiktok-view.js` | Outil « TikTok Live » (chargé depuis `vinted-view.js`, main.js inchangé) |
| `tests/v66-tiktok-live.test.js` | 11 tests |

## Partie 2 (plus tard)

Ventes en temps réel (et enchères) vers le Live connecté : il faut d'abord des captures réseau prises **pendant un vrai live** (messages WebSocket et requêtes répétées de l'onglet réseau) pour savoir où TikTok envoie les ventes.

## Déploiement en production (seulement avec ton accord)

```bash
supabase db push            # migration 20261204090000_tiktok_produits.sql
supabase functions deploy tiktok-sync --no-verify-jwt
```

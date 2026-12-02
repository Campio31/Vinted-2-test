-- Synchro TikTok Live (partie 1) : produits lus par l'extension « Max – Synchro TikTok Live » dans la Console LIVE de TikTok Shop.
-- Chaque produit peut être relié à UNE pièce de Max (cas A : 1 produit = 1 pièce) ou à UN ballot (cas B : produit générique vendu
-- par lot, coût moyen = prix du ballot / nombre de pièces). Ne touche pas à la table `pieces`.
-- Écritures : la fonction tiktok-sync (service role) pour les produits ; l'appli (utilisateur connecté) seulement pour le lien.

create table if not exists public.tiktok_produits (
  user_id          uuid        not null references auth.users (id) on delete cascade,
  product_id       text        not null check (product_id ~ '^[0-9]{6,30}$'),
  title            text        not null default '' check (char_length(title) <= 500),
  price            numeric(10,2),
  available_price  numeric(10,2),
  photo            text        check (photo is null or (char_length(photo) <= 2000 and photo ~ '^https://')),
  photo_hash       text        check (photo_hash is null or photo_hash ~ '^[0-9a-f]{16}$'),
  stock            integer,
  first_seen_at    timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),
  missing          boolean     not null default false,
  -- lien choisi dans Max : une pièce (id de la fiche) OU un ballot (« lc:<id> » ballot du Live connecté, « pc:<nom> » ballot des fiches)
  piece_id         text        check (piece_id is null or char_length(piece_id) <= 100),
  ballot_ref       text        check (ballot_ref is null or (char_length(ballot_ref) <= 200 and ballot_ref ~ '^(lc|pc):.+')),
  lien_at          timestamptz,
  primary key (user_id, product_id),
  constraint tiktok_produits_un_seul_lien check (piece_id is null or ballot_ref is null)
);
create index if not exists tiktok_produits_piece_idx on public.tiktok_produits (user_id, piece_id) where piece_id is not null;

alter table public.tiktok_produits enable row level security;
create policy tiktok_produits_select_own on public.tiktok_produits for select to authenticated using (user_id = (select auth.uid()));
create policy tiktok_produits_update_own on public.tiktok_produits for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy tiktok_produits_delete_own on public.tiktok_produits for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.tiktok_produits from anon;
revoke insert, update on public.tiktok_produits from authenticated;
grant  update (piece_id, ballot_ref, lien_at) on public.tiktok_produits to authenticated;

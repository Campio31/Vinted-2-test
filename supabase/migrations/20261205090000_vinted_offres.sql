-- Offres reçues sur les annonces Vinted, lues par l'extension dans les conversations (lecture seule) : une ligne par offre, sans doublon.
-- Écrit uniquement par la fonction vinted-sync (clé de service). Aucune donnée sur l'acheteur : article, montant, date et statut seulement.
-- Ne touche pas à la table pieces.
create table if not exists public.vinted_offres (
  user_id         uuid not null references auth.users (id) on delete cascade,
  offre_key       text not null check (offre_key ~ '^[A-Za-z0-9:_-]{1,120}$'),
  vinted_id       text not null check (vinted_id ~ '^\d{1,30}$'),
  conversation_id text check (conversation_id is null or conversation_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  montant         numeric(10,2) not null check (montant >= 0),
  prix_annonce    numeric(10,2) check (prix_annonce is null or prix_annonce >= 0),
  devise          text not null default 'EUR' check (char_length(devise) <= 8),
  statut          text check (statut is null or char_length(statut) <= 60),
  offert_le       timestamptz,
  created_at      timestamptz not null default now(),
  primary key (user_id, offre_key)
);
create index if not exists vinted_offres_annonce_idx on public.vinted_offres (user_id, vinted_id);

alter table public.vinted_offres enable row level security;
create policy vinted_offres_select_own on public.vinted_offres for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_offres_delete_own on public.vinted_offres for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.vinted_offres from anon;
revoke insert, update on public.vinted_offres from authenticated;

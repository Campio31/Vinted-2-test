-- Porte-monnaie Vinted : opérations (ventes encaissées, frais, virements vers la banque…) et soldes de chaque mois.
-- Écrit uniquement par la fonction vinted-sync (clé de service). Jamais d'IBAN ni de coordonnées bancaires : seulement montant, date, libellés.
-- Ne touche pas à la table pieces.
create table if not exists public.vinted_porte_monnaie (
  user_id     uuid not null references auth.users (id) on delete cascade,
  line_id     text not null check (line_id ~ '^\d{1,20}$'),
  date        timestamptz not null,
  amount      numeric(10,2) not null,
  currency    text not null default 'EUR',
  title       text,
  subtitle    text,
  kind        text,
  entity_type text,
  entity_id   text,
  tx_id       text,
  created_at  timestamptz not null default now(),
  primary key (user_id, line_id)
);
create index if not exists vinted_pm_date_idx on public.vinted_porte_monnaie (user_id, date desc);

create table if not exists public.vinted_porte_monnaie_mois (
  user_id     uuid not null references auth.users (id) on delete cascade,
  annee       integer not null check (annee between 2000 and 2100),
  mois        integer not null check (mois between 1 and 12),
  solde_debut numeric(10,2),
  solde_fin   numeric(10,2),
  primary key (user_id, annee, mois)
);

alter table public.vinted_porte_monnaie enable row level security;
alter table public.vinted_porte_monnaie_mois enable row level security;
create policy vinted_pm_select_own on public.vinted_porte_monnaie for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_pm_delete_own on public.vinted_porte_monnaie for delete to authenticated using (user_id = (select auth.uid()));
create policy vinted_pmm_select_own on public.vinted_porte_monnaie_mois for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_pmm_delete_own on public.vinted_porte_monnaie_mois for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.vinted_porte_monnaie, public.vinted_porte_monnaie_mois from anon;
revoke insert, update on public.vinted_porte_monnaie, public.vinted_porte_monnaie_mois from authenticated;

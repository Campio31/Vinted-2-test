-- Synchro Vinted : nouvelles tables uniquement. La table `pieces` n'est pas modifiée.
-- Écritures serveur (Edge Functions vinted-sync / vinted-email) : service role, toujours filtrées par le user_id résolu
-- depuis le jeton (extension) ou la boîte de réception (e-mails). L'appli lit ses propres lignes (RLS user_id = auth.uid()).

create extension if not exists pgcrypto with schema extensions;

-- ---------- Connexion : jeton de l'extension, adresse de réception, réglages ----------
create table public.vinted_connexions (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  token_hash     text unique,                          -- SHA-256 (hex) du jeton ; le jeton en clair n'est jamais stocké
  inbox_id       text not null unique,                 -- identifiant aléatoire (128 bits) de l'adresse de réception
  vinted_user_id text,
  retention_mois int  not null default 36 check (retention_mois between 1 and 120),  -- coordonnées acheteurs (factures)
  gmail_code     text,                                 -- code de confirmation du transfert Gmail (affiché une fois, effacé après 1 jour)
  gmail_code_at  timestamptz,
  created_at     timestamptz not null default now(),
  last_sync_at   timestamptz,
  last_email_at  timestamptz
);

-- ---------- Annonces du dressing (extension) + cycle de vente (e-mails) ----------
create table public.vinted_annonces (
  user_id         uuid not null references auth.users (id) on delete cascade,
  vinted_id       text not null,
  title           text not null default '',
  price           numeric(10,2),
  currency        text not null default 'EUR',
  brand           text,
  size            text,
  status          text,
  url             text,
  photo           text,
  favourites      int,
  views           int,
  is_sold         boolean not null default false,
  is_reserved     boolean not null default false,
  is_hidden       boolean not null default false,
  piece_id        text,                                -- lien vers pieces.id, toujours confirmé par l'utilisateur
  ignoree         boolean not null default false,      -- « Ignorer » dans À associer
  sale_status     text check (sale_status in ('sold','label_created','shipped','awaiting_buyer_pickup','completed')),
  transaction_id  text,
  tracking_number text,
  buyer           text,                                -- pseudo Vinted uniquement
  sold_price      numeric(10,2),
  payout          numeric(10,2),
  lot_size        int,
  ship_before     timestamptz,
  sold_at         timestamptz,
  shipped_at      timestamptz,
  completed_at    timestamptz,
  offers_count    int not null default 0,
  messages_count  int not null default 0,
  last_offer      numeric(10,2),
  missing         boolean not null default false,
  piece_patch     jsonb,                               -- vente écrite dans pieces.data (pour que l'appli la réapplique si besoin)
  app_ack         boolean not null default true,       -- false tant que l'appli n'a pas confirmé avoir la vente en local
  first_seen_at   timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  primary key (user_id, vinted_id)
);
create index vinted_annonces_transaction_idx on public.vinted_annonces (user_id, transaction_id) where transaction_id is not null;
create index vinted_annonces_tracking_idx    on public.vinted_annonces (user_id, tracking_number) where tracking_number is not null;
create index vinted_annonces_piece_idx       on public.vinted_annonces (user_id, piece_id) where piece_id is not null;
create unique index vinted_annonces_piece_unique on public.vinted_annonces (user_id, piece_id) where piece_id is not null;
create index vinted_annonces_ack_idx         on public.vinted_annonces (user_id) where app_ack = false;

-- ---------- Journal (sans coordonnées acheteur ni code de retrait) ----------
create table public.vinted_evenements (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  type       text not null,
  vinted_id  text,
  message_id text,                                     -- Message-ID de l'e-mail : un renvoi ne compte pas deux fois
  auth_ok    boolean not null default true,            -- e-mail authentifié (DKIM Vinted) ; sinon journalisé sans effet
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index vinted_evenements_msg_unique on public.vinted_evenements (user_id, message_id, type, coalesce(vinted_id, '')) where message_id is not null;
create index vinted_evenements_user_idx on public.vinted_evenements (user_id, created_at desc);

-- ---------- Achats (tu es acheteur) : jamais de code de retrait ----------
create table public.vinted_achats (
  id              bigserial primary key,
  user_id         uuid not null references auth.users (id) on delete cascade,
  title           text,
  price           numeric(10,2),
  tracking_number text,
  pickup_point    text,
  pickup_before   timestamptz,
  retire          boolean not null default false,
  created_at      timestamptz not null default now()
);
create unique index vinted_achats_tracking_unique on public.vinted_achats (user_id, tracking_number) where tracking_number is not null;
create index vinted_achats_user_idx on public.vinted_achats (user_id, pickup_before);

-- ---------- Coordonnées acheteurs : facturation uniquement, effacées à expire_at ----------
create table public.vinted_acheteurs (
  user_id    uuid not null references auth.users (id) on delete cascade,
  pseudo     text not null,
  nom        text,
  adresse    text,
  email      text,
  created_at timestamptz not null default now(),
  expire_at  timestamptz not null,
  primary key (user_id, pseudo)
);
create index vinted_acheteurs_expire_idx on public.vinted_acheteurs (expire_at);

-- ---------- E-mails non reconnus : sujet + date seulement ----------
create table public.vinted_emails_inconnus (
  id          bigserial primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  subject     text,
  received_at timestamptz not null default now()
);
create index vinted_emails_inconnus_user_idx on public.vinted_emails_inconnus (user_id, received_at desc);

-- ---------- RLS : chacun ne voit et ne modifie que ses lignes ----------
alter table public.vinted_connexions      enable row level security;
alter table public.vinted_annonces        enable row level security;
alter table public.vinted_evenements      enable row level security;
alter table public.vinted_achats          enable row level security;
alter table public.vinted_acheteurs       enable row level security;
alter table public.vinted_emails_inconnus enable row level security;

create policy vinted_connexions_select_own on public.vinted_connexions for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_connexions_delete_own on public.vinted_connexions for delete to authenticated using (user_id = (select auth.uid()));

create policy vinted_annonces_select_own on public.vinted_annonces for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_annonces_update_own on public.vinted_annonces for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy vinted_annonces_delete_own on public.vinted_annonces for delete to authenticated using (user_id = (select auth.uid()));

create policy vinted_evenements_select_own on public.vinted_evenements for select to authenticated using (user_id = (select auth.uid()));

create policy vinted_achats_select_own on public.vinted_achats for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_achats_update_own on public.vinted_achats for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy vinted_achats_delete_own on public.vinted_achats for delete to authenticated using (user_id = (select auth.uid()));

create policy vinted_acheteurs_select_own on public.vinted_acheteurs for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_acheteurs_delete_own on public.vinted_acheteurs for delete to authenticated using (user_id = (select auth.uid()));

create policy vinted_emails_inconnus_select_own on public.vinted_emails_inconnus for select to authenticated using (user_id = (select auth.uid()));

-- L'appli ne peut modifier que ces colonnes d'une annonce (lien, ignorer, accusé de réception).
revoke update on public.vinted_annonces from authenticated;
grant  update (piece_id, ignoree, app_ack, piece_patch) on public.vinted_annonces to authenticated;
revoke update on public.vinted_achats from authenticated;
grant  update (retire) on public.vinted_achats to authenticated;
revoke all on public.vinted_connexions, public.vinted_annonces, public.vinted_evenements, public.vinted_achats, public.vinted_acheteurs, public.vinted_emails_inconnus from anon;

-- ---------- RPC : générer / renouveler le jeton (renvoyé en clair une seule fois) ----------
create or replace function public.vinted_generer_jeton()
returns table (jeton text, inbox_id text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  uid   uuid := auth.uid();
  tok   text := 'max_' || encode(extensions.gen_random_bytes(24), 'hex');
  inbox text;
begin
  if uid is null then raise exception 'non connecté'; end if;
  insert into public.vinted_connexions (user_id, token_hash, inbox_id)
  values (uid, encode(extensions.digest(tok, 'sha256'), 'hex'), encode(extensions.gen_random_bytes(16), 'hex'))
  on conflict (user_id) do update set token_hash = excluded.token_hash      -- l'adresse de réception ne change pas
  returning vinted_connexions.inbox_id into inbox;
  return query select tok, inbox;
end $$;
revoke all on function public.vinted_generer_jeton() from public, anon;
grant execute on function public.vinted_generer_jeton() to authenticated;

-- ---------- RPC : durée de conservation des coordonnées acheteurs ----------
create or replace function public.vinted_regler_conservation(mois int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'non connecté'; end if;
  if mois < 1 or mois > 120 then raise exception 'durée hors limites (1 à 120 mois)'; end if;
  update public.vinted_connexions set retention_mois = mois where user_id = auth.uid();
  update public.vinted_acheteurs set expire_at = created_at + make_interval(months => mois) where user_id = auth.uid();
  delete from public.vinted_acheteurs where user_id = auth.uid() and expire_at <= now();
end $$;
revoke all on function public.vinted_regler_conservation(int) from public, anon;
grant execute on function public.vinted_regler_conservation(int) to authenticated;

-- ---------- Purge des coordonnées expirées et des codes Gmail anciens ----------
-- Appelée par vinted-email à chaque réception ; peut aussi être planifiée (pg_cron) si l'extension est activée.
create or replace function public.vinted_purger()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.vinted_acheteurs where expire_at <= now();
  update public.vinted_connexions set gmail_code = null, gmail_code_at = null where gmail_code_at < now() - interval '1 day';
$$;
revoke all on function public.vinted_purger() from public, anon, authenticated;
grant execute on function public.vinted_purger() to service_role;   -- appelée par la fonction vinted-email

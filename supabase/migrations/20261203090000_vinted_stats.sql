-- Historique des statistiques des annonces Vinted : une ligne par annonce et par jour (dernière synchro du jour).
-- Écrit uniquement par la fonction vinted-sync (clé de service) ; l'utilisateur lit et peut effacer ses propres lignes.
-- Ne touche pas à la table pieces.
create table if not exists public.vinted_stats (
  user_id    uuid not null references auth.users (id) on delete cascade,
  vinted_id  text not null,
  jour       date not null,
  views      integer,
  favourites integer,
  price      numeric(10,2),
  primary key (user_id, vinted_id, jour)
);
create index if not exists vinted_stats_jour_idx on public.vinted_stats (user_id, jour);

alter table public.vinted_stats enable row level security;
create policy vinted_stats_select_own on public.vinted_stats for select to authenticated using (user_id = (select auth.uid()));
create policy vinted_stats_delete_own on public.vinted_stats for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.vinted_stats from anon;
revoke insert, update on public.vinted_stats from authenticated;

-- Résumé par annonce (une ligne chacune) : valeurs les plus récentes, il y a 7 jours et il y a 30 jours.
-- security invoker : la RLS ci-dessus s'applique, chacun ne voit que ses annonces.
create or replace function public.vinted_stats_resume()
returns table (vinted_id text, first_day date, last_day date, views integer, favourites integer,
               day_7 date, views_7 integer, favourites_7 integer, day_30 date, views_30 integer, favourites_30 integer)
language sql stable security invoker set search_path = '' as $$
  select s.vinted_id, min(s.jour), max(s.jour),
    (array_agg(s.views order by s.jour desc))[1], (array_agg(s.favourites order by s.jour desc))[1],
    max(s.jour) filter (where s.jour <= current_date - 7),
    (array_agg(s.views order by s.jour desc) filter (where s.jour <= current_date - 7))[1],
    (array_agg(s.favourites order by s.jour desc) filter (where s.jour <= current_date - 7))[1],
    max(s.jour) filter (where s.jour <= current_date - 30),
    (array_agg(s.views order by s.jour desc) filter (where s.jour <= current_date - 30))[1],
    (array_agg(s.favourites order by s.jour desc) filter (where s.jour <= current_date - 30))[1]
  from public.vinted_stats s
  where s.user_id = (select auth.uid())
  group by s.vinted_id
  order by s.vinted_id
$$;
revoke all on function public.vinted_stats_resume() from public, anon;
grant execute on function public.vinted_stats_resume() to authenticated;

-- Point de départ : les compteurs actuels des annonces en ligne deviennent la première mesure.
insert into public.vinted_stats (user_id, vinted_id, jour, views, favourites, price)
select user_id, vinted_id, (coalesce(last_seen_at, now()) at time zone 'Europe/Paris')::date, views, favourites, price
from public.vinted_annonces
where not coalesce(is_sold, false) and not coalesce(missing, false) and (views is not null or favourites is not null)
on conflict do nothing;

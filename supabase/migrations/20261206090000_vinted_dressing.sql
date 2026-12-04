-- v94 : chaque annonce garde le numéro du dressing Vinted qui l'a envoyée.
-- Sert à ranger le stock dans le bon compte de Syno, et à ne marquer « disparues » que les annonces du dressing synchronisé
-- (avec deux dressings, la synchro de l'un ne doit pas faire disparaître les annonces de l'autre).
-- Pas de donnée personnelle : c'est le numéro public du membre vendeur (celui de l'adresse /member/…).
alter table public.vinted_annonces add column if not exists vinted_user_id text;
create index if not exists vinted_annonces_dressing on public.vinted_annonces (user_id, vinted_user_id);

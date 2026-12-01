-- Google confirme maintenant le transfert Gmail par un lien (et plus seulement par un code) : on garde ce lien un jour, comme le code.
alter table public.vinted_connexions add column if not exists gmail_link text;

create or replace function public.vinted_purger()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.vinted_acheteurs where expire_at <= now();
  update public.vinted_connexions set gmail_code = null, gmail_link = null, gmail_code_at = null where gmail_code_at < now() - interval '1 day';
$$;
revoke all on function public.vinted_purger() from public, anon, authenticated;
grant execute on function public.vinted_purger() to service_role;

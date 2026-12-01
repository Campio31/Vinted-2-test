-- Date de publication de chaque annonce, lue par l'extension (0.2.0) quand Vinted la fournit.
alter table public.vinted_annonces add column if not exists published_at timestamptz;

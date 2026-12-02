-- Identifiant de la conversation Vinted de la vente (uuid), lu dans le lien « fil de conversation » des e-mails
-- ou dans « Mes commandes » par l'extension. C'est le même identifiant que celui des opérations du porte-monnaie :
-- il relie e-mails, ventes et porte-monnaie sans dépendre du titre. Ne touche pas à la table pieces.
alter table public.vinted_annonces add column if not exists conversation_id text
  check (conversation_id is null or conversation_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
create index if not exists vinted_annonces_conversation_idx on public.vinted_annonces (user_id, conversation_id) where conversation_id is not null;

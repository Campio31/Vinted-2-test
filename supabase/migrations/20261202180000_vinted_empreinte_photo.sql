-- Empreinte de la photo principale de l'annonce (64 bits en hexadécimal, « dHash »), calculée par l'extension.
-- Sert à reconnaître la pièce Max qui porte la même photo, même sans association. Ce n'est pas la photo elle-même.
alter table public.vinted_annonces add column if not exists photo_hash text check (photo_hash is null or photo_hash ~ '^[0-9a-f]{16}$');

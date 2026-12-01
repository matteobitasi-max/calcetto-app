-- Archivio di The Cap su Supabase (vedi lib/db/supabase.ts).
-- I documenti sono uguali a quelli di Sanity: una riga per documento, in JSON.

create table if not exists documenti (
  id text primary key,
  tipo text not null,
  doc jsonb not null,
  creato timestamptz not null default now(),
  aggiornato timestamptz not null default now()
);
create index if not exists documenti_tipo on documenti (tipo);

-- Numero di versione dei dati: cresce a ogni scrittura, così il server sa quando rileggere tutto.
create table if not exists versione (
  id int primary key default 1 check (id = 1),
  n bigint not null default 0
);
insert into versione (id, n) values (1, 0) on conflict (id) do nothing;

create or replace function tocca_versione() returns trigger language plpgsql as $$
begin
  update versione set n = n + 1 where id = 1;
  return null;
end $$;

drop trigger if exists documenti_versione on documenti;
create trigger documenti_versione after insert or update or delete or truncate on documenti
  for each statement execute function tocca_versione();

-- Nessun accesso dalle API pubbliche di Supabase: i dati li legge e scrive solo il server dell'app.
alter table documenti enable row level security;
alter table versione enable row level security;
revoke all on documenti, versione from anon, authenticated;

-- ---------- Tesserati dei centri sportivi (gestionale › Tesserati) ----------
-- Le persone iscritte a un centro, spesso minori registrati da un genitore. Stanno in tabelle vere (non nei
-- documenti): sono tante, sono dati di minori e si leggono solo quando servono. I gruppi sono leghe "Squadra"
-- del centro: l'appartenenza a un gruppo è la scheda giocatore della lega con il campo `tesserato`.
create table if not exists tesserati (
  id text primary key,
  centro text not null,
  nome text not null,
  cognome text not null,
  data_nascita date,
  email text,
  telefono text,
  -- l'account (Clerk) del genitore che lo ha registrato e lo gestisce (per i minori)
  tutore text,
  -- l'account della persona stessa (adulti, o figli che hanno collegato il loro)
  account text,
  creato_da text not null,
  creato timestamptz not null default now(),
  aggiornato timestamptz not null default now(),
  eliminato timestamptz
);
create index if not exists tesserati_centro on tesserati (centro) where eliminato is null;
create index if not exists tesserati_tutore on tesserati (tutore) where eliminato is null;
create index if not exists tesserati_account on tesserati (account) where eliminato is null;

-- I consensi dati per un tesserato (es. privacy dei dati di un minore, dato dal genitore), con la data.
create table if not exists consensi_tesserati (
  id bigserial primary key,
  tesserato text not null references tesserati (id) on delete cascade,
  tipo text not null,
  dato_da text not null,
  versione text not null,
  il timestamptz not null default now(),
  revocato timestamptz
);
create index if not exists consensi_tesserati_tesserato on consensi_tesserati (tesserato);

alter table tesserati enable row level security;
alter table consensi_tesserati enable row level security;
revoke all on tesserati, consensi_tesserati from anon, authenticated;

-- ---------- Centro notifiche ----------
-- Ogni notifica mandata dall'app resta qui per l'account che la riceve (anche senza notifiche push attive):
-- la 🔔 in alto mostra le non lette. Si tengono 90 giorni.
create table if not exists notifiche (
  id bigserial primary key,
  account text not null,
  titolo text not null,
  testo text not null,
  url text not null,
  tag text,
  il timestamptz not null default now(),
  letta timestamptz
);
create index if not exists notifiche_account on notifiche (account, il desc);
alter table notifiche enable row level security;
revoke all on notifiche from anon, authenticated;

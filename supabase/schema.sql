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

-- ---------- Certificati medici dei tesserati ----------
-- Il file sta nell'archivio privato (bucket "foto", id "certificato-…"): lo vedono solo il centro e il genitore
-- (o il tesserato), attraverso il server. L'allenatore vede solo se è valido e fino a quando.
create table if not exists certificati (
  id text primary key,
  tesserato text not null references tesserati (id) on delete cascade,
  tipo text not null check (tipo in ('non_agonistico', 'agonistico')),
  scadenza date not null,
  file text not null,
  tipo_file text not null,
  caricato_da text not null,
  il timestamptz not null default now(),
  -- la data dell'ultimo avviso di scadenza mandato (per non ripeterlo)
  avvisato date
);
create index if not exists certificati_tesserato on certificati (tesserato, il desc);
-- lettura automatica del file: 'ok' (tutto torna), 'dubbio' (da controllare, motivo in verifica_note),
-- 'approvato' (controllato dal centro); null = non letto (caricato prima o spuntato a mano)
alter table certificati add column if not exists verifica text check (verifica in ('ok', 'dubbio', 'approvato'));
alter table certificati add column if not exists verifica_note text;

-- ---------- Pagamenti dei tesserati (Stripe Connect) ----------
-- L'account Stripe del centro (i soldi vanno a lui) e la commissione di The Cap in punti base (di base 0).
create table if not exists stripe_centri (
  centro text primary key,
  account text not null,
  pronto boolean not null default false,
  commissione_bps int not null default 0,
  il timestamptz not null default now()
);
-- Le quote: di un gruppo (o di tutto il centro), una volta sola o ogni mese. Importi in centesimi.
create table if not exists quote (
  id text primary key,
  centro text not null,
  gruppo text,
  nome text not null,
  importo int not null check (importo > 0),
  ricorrenza text not null check (ricorrenza in ('unica', 'mensile')),
  scadenza date,
  giorno int check (giorno between 1 and 28),
  dal date,
  al date,
  attiva boolean not null default true,
  creato_da text not null,
  il timestamptz not null default now()
);
create index if not exists quote_centro on quote (centro);
-- Cosa deve pagare ogni tesserato: da una quota (una per mese, se mensile) o una richiesta del centro.
create table if not exists addebiti (
  id text primary key,
  centro text not null,
  tesserato text not null references tesserati (id) on delete cascade,
  quota text references quote (id) on delete set null,
  descrizione text not null,
  periodo text not null default '',
  importo int not null check (importo > 0),
  scadenza date not null,
  stato text not null default 'da_pagare' check (stato in ('da_pagare', 'in_attesa', 'pagato', 'annullato')),
  pagato_il timestamptz,
  sollecitato_il timestamptz,
  solleciti int not null default 0,
  creato_da text not null,
  il timestamptz not null default now(),
  unique (quota, tesserato, periodo)
);
create index if not exists addebiti_centro on addebiti (centro, stato);
create index if not exists addebiti_tesserato on addebiti (tesserato);
-- Ogni pagamento (dall'app con Stripe, o segnato a mano dal centro: contanti, POS).
create table if not exists pagamenti (
  id text primary key,
  addebito text not null references addebiti (id) on delete cascade,
  centro text not null,
  metodo text not null,
  importo int not null,
  commissione int not null default 0,
  stripe_sessione text unique,
  stripe_pagamento text,
  stato text not null check (stato in ('avviato', 'in_attesa', 'riuscito', 'fallito')),
  pagato_da text,
  registrato_da text,
  il timestamptz not null default now()
);
create index if not exists pagamenti_addebito on pagamenti (addebito);
-- il pagamento sul conto Stripe del centro (py_…), per ritrovare le quote dentro ogni versamento in banca
alter table pagamenti add column if not exists stripe_destinazione text;
create index if not exists pagamenti_destinazione on pagamenti (stripe_destinazione) where stripe_destinazione is not null;
-- rimborsi e contestazioni: quanto è stato rimborsato (centesimi), la contestazione con la banca ('aperta', 'vinta', 'persa'),
-- la nota sulla voce ("Rimborsato il …") e la ricevuta annullata
alter table pagamenti add column if not exists rimborsato int not null default 0;
alter table pagamenti add column if not exists contestato text check (contestato in ('aperta', 'vinta', 'persa'));
alter table addebiti add column if not exists nota text;
alter table ricevute add column if not exists annullata_il timestamptz;
-- il costo del servizio pagato in più dalla famiglia (commissioni del pagamento online), in centesimi
alter table pagamenti add column if not exists supplemento int not null default 0;
-- Le ricevute (molti centri sono ASD): numero progressivo per centro e anno.
create table if not exists ricevute (
  id text primary key,
  centro text not null,
  anno int not null,
  numero int not null,
  pagamento text not null unique references pagamenti (id) on delete cascade,
  intestatario text not null,
  tesserato text not null,
  causale text not null,
  importo int not null,
  il timestamptz not null default now(),
  unique (centro, anno, numero)
);
-- Gli eventi di Stripe già elaborati (Stripe può mandare lo stesso evento più volte).
create table if not exists stripe_eventi (
  id text primary key,
  il timestamptz not null default now()
);
-- La bacheca dei solleciti: il centro (a tutti quelli che mancano) o l'allenatore (al suo gruppo).
-- Ogni riga è per un tesserato: la vede solo la sua famiglia.
create table if not exists bacheca (
  id bigserial primary key,
  centro text not null,
  tesserato text not null references tesserati (id) on delete cascade,
  gruppo text,
  addebito text references addebiti (id) on delete set null,
  testo text not null,
  autore text not null,
  il timestamptz not null default now()
);
create index if not exists bacheca_tesserato on bacheca (tesserato, il desc);

-- ---------- Inviti personali dei tesserati ----------
-- Import da Excel: un link per ogni tesserato (il genitore, aprendolo, ne diventa il tutore). Account del figlio:
-- il genitore manda al figlio un link per collegare il suo account (sotto i 14 anni solo con il consenso del genitore).
create table if not exists inviti_tesserati (
  token_hash text primary key,
  tesserato text not null references tesserati (id) on delete cascade,
  tipo text not null check (tipo in ('genitore', 'figlio')),
  creato_da text not null,
  il timestamptz not null default now(),
  accettato_il timestamptz,
  accettato_da text,
  sollecitato_il timestamptz,
  -- il valore casuale da cui il server ricava il link (firmato con il suo segreto): così il centro può
  -- rimandarlo nei solleciti, e nell'archivio non c'è il link in chiaro
  nonce text
);
create index if not exists inviti_tesserati_tesserato on inviti_tesserati (tesserato);
alter table inviti_tesserati add column if not exists nonce text;

-- ---------- Campo pagato dall'app (centri convenzionati, Stripe di The Cap) ----------
-- Ogni giocatore paga la sua quota della prenotazione (o chi organizza il resto): la famiglia/giocatore paga The Cap,
-- Stripe gira l'importo al centro. La prenotazione (Sanity) riceve l'incasso "app" quando il pagamento riesce.
create table if not exists pagamenti_campo (
  id text primary key,
  prenotazione text not null,
  centro text not null,
  partita text,
  giocatore text,
  utente text not null,
  importo int not null check (importo > 0),
  supplemento int not null default 0,
  stripe_sessione text unique,
  stripe_pagamento text,
  stato text not null check (stato in ('avviato', 'in_attesa', 'riuscito', 'fallito', 'rimborsato')),
  il timestamptz not null default now()
);
create index if not exists pagamenti_campo_prenotazione on pagamenti_campo (prenotazione);
alter table pagamenti_campo enable row level security;
revoke all on pagamenti_campo from anon, authenticated;

alter table certificati enable row level security;
alter table stripe_centri enable row level security;
alter table quote enable row level security;
alter table addebiti enable row level security;
alter table pagamenti enable row level security;
alter table ricevute enable row level security;
alter table stripe_eventi enable row level security;
alter table bacheca enable row level security;
alter table inviti_tesserati enable row level security;
revoke all on certificati, stripe_centri, quote, addebiti, pagamenti, ricevute, stripe_eventi, bacheca, inviti_tesserati from anon, authenticated;

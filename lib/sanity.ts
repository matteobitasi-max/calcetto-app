import 'server-only'
import { archivioSupabase } from './db/supabase'

// L'archivio dei dati, privato: tutte le letture/scritture passano dal server. Sta su Supabase
// (lib/db/supabase.ts: documenti JSON su Postgres interrogati con GROQ). Il nome `sanity` è rimasto dai
// tempi in cui l'archivio era su Sanity: l'interfaccia (fetch, patch, transaction…) è la stessa.
export const sanity = archivioSupabase

import { TornaIndietro } from '@/components/torna-indietro'

// Il centro notifiche: a tutta larghezza su computer e tablet (non la colonna stretta delle pagine d'ingresso),
// con il tasto per tornare alla pagina di prima.
export default function NotificheLayout({ children }: LayoutProps<'/'>) {
  return (
    <main className="flex w-full flex-1 flex-col bg-zinc-50 dark:bg-zinc-950">
      <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 pt-[var(--safe-area-inset-top,env(safe-area-inset-top))] backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90">
        <div className="mx-auto flex max-w-4xl items-center gap-2 px-4 py-2.5 lg:px-6">
          <TornaIndietro />
        </div>
      </header>
      <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 pb-[max(1.25rem,var(--safe-area-inset-bottom,env(safe-area-inset-bottom)))] lg:px-6">{children}</div>
    </main>
  )
}

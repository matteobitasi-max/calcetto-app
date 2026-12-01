// Mentre arriva una pagina dell'app (toccando una voce del menu): la pagina cambia subito, con l'intestazione e il
// menu già al loro posto e qualche riquadro provvisorio al posto del contenuto. Prima non succedeva niente
// finché il server non aveva finito, e sembrava che il tocco non fosse arrivato.
export default function Caricamento() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Caricamento…</span>
      {[40, 28, 28].map((altezza, i) => (
        <div
          key={i}
          className="animate-pulse rounded-2xl border border-zinc-200 bg-white/80 p-4 dark:border-zinc-800 dark:bg-zinc-900/80"
          style={{ height: `${altezza * 0.25}rem`, animationDelay: `${i * 120}ms` }}
        >
          <div className="h-4 w-2/5 rounded-full bg-zinc-200 dark:bg-zinc-800" />
          <div className="mt-3 h-3 w-3/5 rounded-full bg-zinc-100 dark:bg-zinc-800/70" />
          <div className="mt-2 h-3 w-1/2 rounded-full bg-zinc-100 dark:bg-zinc-800/70" />
        </div>
      ))}
    </div>
  )
}

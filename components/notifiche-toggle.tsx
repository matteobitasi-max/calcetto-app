'use client'

import { useEffect, useState } from 'react'
import { FirebaseMessaging } from '@capacitor-firebase/messaging'
import { attivaNotifiche, disattivaNotifiche } from '@/app/actions'
import { isAppNativa, registraTelefono } from './notifiche-native'
import { buttonClass } from './ui-classes'
import { useT } from '@/components/lingua'

type Stato = 'caricamento' | 'non_supportate' | 'serve_home' | 'aggiorna_app' | 'bloccate' | 'attive' | 'spente'

function urlBase64ToUint8Array(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches

// "banner": compare solo se le notifiche non sono attive. "impostazione": sempre, con interruttore.
// `invito`: il testo del banner (di base: le convocazioni; nel gestionale del centro: le prenotazioni).
export function NotificheToggle({ variant, invito }: { variant: 'banner' | 'impostazione'; invito?: string }) {
  const t = useT()
  const [stato, setStato] = useState<Stato>('caricamento')
  const [busy, setBusy] = useState(false)
  const [nativa, setNativa] = useState(false)

  useEffect(() => {
    ;(async () => {
      // Nell'app iPhone/Android: notifiche native (Firebase) con il permesso del telefono.
      if (isAppNativa()) {
        setNativa(true)
        // Se il telefono non risponde (es. app vecchia senza il plugin) si propone comunque di attivarle.
        const { receive } = await Promise.race([
          FirebaseMessaging.checkPermissions(),
          new Promise<{ receive: 'prompt' }>((ok) => setTimeout(() => ok({ receive: 'prompt' }), 3000)),
        ])
        return setStato(receive === 'granted' ? 'attive' : receive === 'denied' ? 'bloccate' : 'spente')
      }
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        // Su iPhone le notifiche web esistono solo per l'app aggiunta alla schermata Home.
        return setStato(isIOS() && !isStandalone() ? 'serve_home' : 'non_supportate')
      }
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      if (Notification.permission === 'denied') return setStato('bloccate')
      setStato((await reg.pushManager.getSubscription()) ? 'attive' : 'spente')
    })().catch(() => setStato(isAppNativa() ? 'aggiorna_app' : 'non_supportate'))
  }, [])

  async function attiva() {
    setBusy(true)
    if (isAppNativa()) {
      try {
        const { receive } = await FirebaseMessaging.requestPermissions()
        if (receive === 'granted' && (await registraTelefono())) setStato('attive')
        else setStato(receive === 'denied' ? 'bloccate' : 'spente')
      } catch {
        // Il plugin delle notifiche manca: è installata una versione vecchia dell'app.
        setStato('aggiorna_app')
      } finally {
        setBusy(false)
      }
      return
    }
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
      })
      await attivaNotifiche(JSON.parse(JSON.stringify(sub)), navigator.userAgent)
      setStato('attive')
    } catch {
      setStato(Notification.permission === 'denied' ? 'bloccate' : 'spente')
    } finally {
      setBusy(false)
    }
  }

  async function disattiva() {
    setBusy(true)
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
      if (sub) {
        await disattivaNotifiche(sub.endpoint)
        await sub.unsubscribe()
      }
      setStato('spente')
    } finally {
      setBusy(false)
    }
  }

  if (variant === 'banner' && stato !== 'spente' && stato !== 'serve_home') return null
  if (variant === 'impostazione' && stato === 'caricamento') {
    return <div className="rounded-xl border border-zinc-200 p-4 text-sm text-zinc-500 dark:border-zinc-800">🔔 {t('Notifiche…')}</div>
  }

  const box = 'flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm'
  switch (stato) {
    case 'spente':
      return (
        <div className={`${box} border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950`}>
          <span>🔔 {invito ?? t('Attiva le notifiche per sapere subito quando si aprono le convocazioni.')}</span>
          <button onClick={attiva} disabled={busy} className={buttonClass('primary')}>
            {busy ? '…' : t('Attiva notifiche')}
          </button>
        </div>
      )
    case 'attive':
      return (
        <div className={`${box} border-zinc-200 dark:border-zinc-800`}>
          <span>🔔 {t('Notifiche attive su questo dispositivo')}</span>
          {nativa ? (
            <span className="text-xs text-zinc-500">{t('Per disattivarle: Impostazioni del telefono → TheCap → Notifiche')}</span>
          ) : (
            <button onClick={disattiva} disabled={busy} className={buttonClass('secondary')}>
              {busy ? '…' : t('Disattiva')}
            </button>
          )}
        </div>
      )
    case 'aggiorna_app':
      return (
        <div className={`${box} border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300`}>
          🔔 {t('Per le notifiche aggiorna l’app dallo store.')}
        </div>
      )
    case 'serve_home':
      return (
        <div className={`${box} border-zinc-200 dark:border-zinc-800`}>
          <span>
            🔔 {t('Per ricevere le notifiche su iPhone: tocca Condividi ⎋ e poi “Aggiungi alla schermata Home”, quindi apri The Cap da lì.')}
          </span>
        </div>
      )
    case 'bloccate':
      return (
        <div className={`${box} border-zinc-200 text-zinc-500 dark:border-zinc-800`}>
          🔕 {t('Le notifiche sono bloccate:')}{' '}
          {nativa ? t('riattivale da Impostazioni del telefono → TheCap → Notifiche.') : t('riattivale dalle impostazioni del browser per questo sito.')}
        </div>
      )
    case 'non_supportate':
      return <div className={`${box} border-zinc-200 text-zinc-500 dark:border-zinc-800`}>{t('Questo browser non supporta le notifiche.')}</div>
    default:
      return null
  }
}

'use client'

import { useEffect, useState } from 'react'

// La posizione del telefono, per trovare i centri più vicini (a prescindere dalla città della lega).
// Si chiede toccando "Usa la mia posizione" o aprendo la scelta del campo (`chiediSeServe`); dopo il primo sì
// si riprende da sola. Un "no" si rispetta per qualche giorno, poi la scelta del campo la richiede una volta.
// Arrotondata a circa 100 m e mai salvata sul server: serve solo a ordinare i centri per distanza.
export type Punto = { lat: number; lon: number }
export type StatoPosizione = 'da-chiedere' | 'cerco' | 'ok' | 'negata' | 'non-disponibile'

const CHIAVE = 'posizione-consentita'
const PAUSA_DOPO_NO = 3 * 86_400_000
let ultima: { punto: Punto; il: number } | null = null
let inCorso: Promise<Punto> | null = null
const ascoltatori = new Set<() => void>()
const avvisa = () => ascoltatori.forEach((f) => f())

const leggiFlag = () => {
  try {
    return localStorage.getItem(CHIAVE)
  } catch {
    return null
  }
}
const scriviFlag = (v: string) => {
  try {
    localStorage.setItem(CHIAVE, v)
  } catch {}
}
// "no:<quando>": negata da poco (le vecchie versioni scrivevano solo "no": si richiede)
const negataDaPoco = () => {
  const f = leggiFlag()
  return !!f?.startsWith('no:') && Date.now() - Number(f.slice(3)) < PAUSA_DOPO_NO
}

// Il permesso già deciso dal browser, dove si può sapere senza chiedere (Safari 16+, Chrome, app Android).
async function permesso(): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions?.query({ name: 'geolocation' as PermissionName }))?.state ?? null
  } catch {
    return null
  }
}

function trova(): Promise<Punto> {
  inCorso ??= new Promise<Punto>((ok, ko) => {
    if (!('geolocation' in navigator)) return ko(Object.assign(new Error('non disponibile'), { code: 2 }))
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: Math.round(p.coords.latitude * 1000) / 1000, lon: Math.round(p.coords.longitude * 1000) / 1000 }),
      (e) => ko(e),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 },
    )
  }).finally(() => {
    inCorso = null
  })
  return inCorso
}

export function usePosizione() {
  const [, rinfresca] = useState(0)
  const [stato, setStato] = useState<StatoPosizione>(() => (ultima ? 'ok' : 'da-chiedere'))

  const chiedi = async () => {
    setStato('cerco')
    try {
      ultima = { punto: await trova(), il: Date.now() }
      scriviFlag('si')
      setStato('ok')
      avvisa()
    } catch (e) {
      const negata = (e as GeolocationPositionError)?.code === 1
      if (negata) scriviFlag(`no:${Date.now()}`)
      setStato(negata ? 'negata' : 'non-disponibile')
    }
  }

  // aprendo la scelta del campo: chiede la posizione (il tocco sul campo vale come gesto dell'utente),
  // a meno che sia stata negata da poco; se il telefono l'ha già bloccata lo dice senza chiedere
  const chiediSeServe = async () => {
    if (ultima && Date.now() - ultima.il < 10 * 60_000) return
    if (stato === 'cerco') return
    const p = await permesso()
    if (p === 'denied') return setStato('negata')
    if (p !== 'granted' && negataDaPoco()) return
    void chiedi()
  }

  useEffect(() => {
    const f = () => rinfresca((n) => n + 1)
    ascoltatori.add(f)
    // già consentita: si riprende da sola (senza chiedere di nuovo)
    if (!ultima || Date.now() - ultima.il > 10 * 60_000) {
      void permesso().then((p) => {
        if (p === 'denied') return setStato('negata')
        if (p !== 'granted' && leggiFlag() !== 'si') return
        trova()
          .then((punto) => {
            ultima = { punto, il: Date.now() }
            scriviFlag('si')
            setStato('ok')
            avvisa()
          })
          .catch(() => {})
      })
    }
    return () => {
      ascoltatori.delete(f)
    }
  }, [])

  return { punto: ultima?.punto ?? null, stato: ultima ? 'ok' : stato, chiedi, chiediSeServe }
}

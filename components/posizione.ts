'use client'

import { useEffect, useState } from 'react'

// La posizione del telefono, per trovare i centri più vicini (a prescindere dalla città della lega).
// Si chiede solo toccando "Usa la mia posizione"; dopo il primo sì si riprende da sola (si ricorda sul
// dispositivo). Arrotondata a circa 100 m e mai salvata sul server: serve solo a ordinare i centri per distanza.
export type Punto = { lat: number; lon: number }
export type StatoPosizione = 'da-chiedere' | 'cerco' | 'ok' | 'negata' | 'non-disponibile'

const CHIAVE = 'posizione-consentita'
let ultima: { punto: Punto; il: number } | null = null
const ascoltatori = new Set<() => void>()
const avvisa = () => ascoltatori.forEach((f) => f())

const leggiFlag = () => {
  try {
    return localStorage.getItem(CHIAVE)
  } catch {
    return null
  }
}
const scriviFlag = (v: 'si' | 'no') => {
  try {
    localStorage.setItem(CHIAVE, v)
  } catch {}
}

function trova(): Promise<Punto> {
  return new Promise((ok, ko) => {
    if (!('geolocation' in navigator)) return ko(Object.assign(new Error('non disponibile'), { code: 2 }))
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: Math.round(p.coords.latitude * 1000) / 1000, lon: Math.round(p.coords.longitude * 1000) / 1000 }),
      (e) => ko(e),
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 10 * 60_000 },
    )
  })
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
      if (negata) scriviFlag('no')
      setStato(negata ? 'negata' : 'non-disponibile')
    }
  }

  useEffect(() => {
    const f = () => rinfresca((n) => n + 1)
    ascoltatori.add(f)
    // già consentita su questo dispositivo: si riprende da sola (senza chiedere di nuovo)
    if ((!ultima || Date.now() - ultima.il > 10 * 60_000) && leggiFlag() === 'si') {
      trova()
        .then((punto) => {
          ultima = { punto, il: Date.now() }
          setStato('ok')
          avvisa()
        })
        .catch(() => {})
    }
    return () => {
      ascoltatori.delete(f)
    }
  }, [])

  return { punto: ultima?.punto ?? null, stato: ultima ? 'ok' : stato, chiedi }
}

import { TiraPerAggiornare } from '@/components/tira-per-aggiornare'
import { Conferme } from "@/components/conferma";
import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Geist, Geist_Mono } from "next/font/google";
import { IndietroAndroid } from "@/components/indietro-android";
import { SwipeIndietro } from "@/components/swipe-indietro";
import { RitornoAccesso } from "@/components/accesso-nativo";
import { SenzaConnessione } from "@/components/senza-connessione";
import { LinguaProvider } from "@/components/lingua";
import { getLingua } from "@/lib/lingua";
import { localizzazioneClerk } from "@/lib/i18n/clerk";
import { Suspense } from "react";
import "./globals.css";
import { TemaSera } from "@/components/tema-sera";
import { SCRIPT_TEMA } from "@/lib/tema";
import { IntroLogo, SCRIPT_INTRO } from "@/components/intro-logo";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// viewport-fit=cover: nell'app iPhone il contenuto arriva fino ai bordi (notch, barra in basso),
// e le zone sicure vengono rispettate con env(safe-area-inset-*). Su Android (edge-to-edge) Capacitor
// scrive i valori veri in --safe-area-inset-*: usare sempre var(--safe-area-inset-X, env(safe-area-inset-X)),
// soprattutto per ciò che sta in fondo, altrimenti finisce sotto i tasti del telefono.
export const viewport: Viewport = {
  viewportFit: "cover",
  // Niente zoom automatico quando si tocca un campo (Safari permette comunque lo zoom con due dita).
  maximumScale: 1,
  themeColor: "#ffffff",
};

export const metadata: Metadata = {
  title: "TheCap",
  description: "Convocazioni per le partite di calcetto",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      // L'app Android (Capacitor) aggiunge qui le misure delle zone sicure prima dell'avvio
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* tema scuro di sera (o con il telefono in modalità scura), deciso prima di disegnare la pagina */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA }} />
        {/* animazione del logo all'apertura dell'app (una volta per apertura) */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_INTRO }} />
      </head>
      <body className="min-h-full flex flex-col">
        <IntroLogo />
        <TemaSera />
        {/* la lingua viene dal cookie: tutta l'app è dentro, così ogni testo sa in che lingua mostrarsi */}
        <Suspense>
          <ConLingua>
            <IndietroAndroid />
            <SwipeIndietro />
            <RitornoAccesso />
            <SenzaConnessione />
            <TiraPerAggiornare />
            {children}
          </ConLingua>
        </Suspense>
      </body>
    </html>
  );
}

// Anche Clerk (le schermate di accesso) parla la lingua scelta.
async function ConLingua({ children }: { children: React.ReactNode }) {
  const lingua = await getLingua();
  return (
    <ClerkProvider
      localization={localizzazioneClerk(lingua)}
      // accesso e registrazione separati (con le schede): un'email sconosciuta non diventa una registrazione a sorpresa
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      appearance={{
        options: {
          // Niente scritta "Development mode" nella schermata di accesso (chiavi Clerk di sviluppo).
          unsafe_disableDevelopmentModeWarnings: true,
          privacyPageUrl: "/privacy",
          termsPageUrl: "/termini",
          helpPageUrl: "/supporto",
        },
      }}
    >
      <LinguaProvider lingua={lingua}>
        {children}
        <Conferme />
      </LinguaProvider>
    </ClerkProvider>
  );
}

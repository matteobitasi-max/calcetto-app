// Animazione all'apertura dell'app: un pallone cade sul campo a strisce, rimbalza, si schiaccia come una
// macchia di vernice bianca e la macchia si raccoglie nella C del logo, poi la schermata sfuma.
// Solo CSS: parte appena la pagina si disegna, senza aspettare React. La decide SCRIPT_INTRO (nel <head>):
// una volta per apertura, solo nell'app (nativa o installata) o con ?intro=1, mai con "riduci movimento".
// Un tocco la salta. Nell'app nativa, appena c'è la schermata, si toglie lo splash nativo (stesso verde).

export const SCRIPT_INTRO = `(function(){try{var h=document.documentElement,q=location.search.indexOf('intro=1')>=0,c=window.Capacitor,app=(c&&c.isNativePlatform&&c.isNativePlatform())||matchMedia('(display-mode: standalone)').matches||navigator.standalone;if(matchMedia('(prefers-reduced-motion: reduce)').matches&&!q)return;var v=null;try{v=sessionStorage.getItem('intro')}catch(e){}if(!q&&(!app||v))return;try{sessionStorage.setItem('intro','1')}catch(e){}h.setAttribute('data-intro','');var via=function(){h.removeAttribute('data-intro')};setTimeout(via,4200);addEventListener('pointerdown',function(){setTimeout(via,0)},{once:true})}catch(e){}})()`

// Toglie lo splash nativo quando la pagina c'è (sotto c'è già l'animazione, o l'app).
const SCRIPT_SPLASH = `(function(){try{var s=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.SplashScreen;if(s)requestAnimationFrame(function(){s.hide({fadeOutDuration:150})})}catch(e){}})()`

const MACCHIA =
  'M21.09 12.00 Q18.08 13.21 17.90 14.44 Q19.98 17.33 18.05 18.05 Q15.44 17.16 14.27 17.49 Q13.87 21.42 12.00 21.02 Q10.79 18.08 9.59 17.83 Q6.67 19.98 5.98 18.02 Q6.84 15.44 5.69 14.61 Q2.58 13.87 2.77 12.00 Q5.92 10.79 6.29 9.64 Q4.02 6.67 5.78 5.78 Q8.56 6.84 9.44 5.82 Q10.13 2.58 12.00 2.68 Q13.21 5.92 14.18 6.73 Q17.33 4.02 18.43 5.57 Q17.16 8.56 17.48 9.73 Q21.42 10.13 21.09 12.00Z'
// gocce di vernice: dove finiscono (dal centro) e quanto sono grandi
const GOCCE: [number, number, number][] = [
  [-10.5, -3, 0.9], [9.8, -6.5, 0.7], [11, 4.5, 1], [-8, 8.5, 0.6], [3, 11, 0.75], [-4, -10.5, 0.55],
  [6.5, -10, 0.45], [-11.5, 3.5, 0.5], [12.5, -1, 0.4], [-2, 12, 0.4],
]

export function IntroLogo() {
  return (
    <>
      <div className="intro-logo" aria-hidden>
        <div className="intro-scena">
          {/* ombra del pallone sul campo */}
          <div className="intro-ombra" />
          {/* il pallone: cade e rimbalza (fuori), si schiaccia (dentro) */}
          <div className="intro-pallone">
            <svg viewBox="0 0 24 24" className="intro-pallone-dentro">
              <g className="intro-gira">
              <circle cx="12" cy="12" r="11" fill="#fff" stroke="#14532d" strokeWidth="0.8" />
              <path d="M12 7.6l4.2 3-1.6 4.9H9.4L7.8 10.6z" fill="#14532d" />
              <path d="M12 1v6.6M16.2 10.6l6.3-2M14.6 15.5l3.9 5.3M9.4 15.5l-3.9 5.3M7.8 10.6l-6.3-2" stroke="#14532d" strokeWidth="0.7" />
              <path d="M8.8 1.5 12 1l3.2.5M22 8l.9 3.3-.6 3M19.6 19.2 16.8 21.7l-2.9.9M10 22.6 7.2 21.7 4.4 19.2M1.7 14.3l-.6-3L2 8" fill="none" stroke="#14532d" strokeWidth="1.4" strokeLinecap="round" />
              </g>
            </svg>
          </div>
          {/* la macchia di vernice e il logo che ne viene fuori */}
          <svg viewBox="0 0 24 24" className="intro-logo-svg" overflow="visible">
            <g className="intro-gocce">
              {GOCCE.map(([x, y, r], i) => (
                <circle key={i} cx={12} cy={12} r={r} fill="#fff" style={{ '--gx': `${x}px`, '--gy': `${y}px`, animationDelay: `${1.12 + (i % 4) * 0.03}s` } as React.CSSProperties} />
              ))}
            </g>
            <path d={MACCHIA} fill="#fff" className="intro-macchia" />
            {/* la C del logo con "THE" (public/logo-c.png, ritagliata dall'icona dell'app) */}
            <g className="intro-c">
              <image href="/logo-c.png" x="2.5" y="2.5" width="19" height="19" />
            </g>
          </svg>
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT_SPLASH }} />
    </>
  )
}

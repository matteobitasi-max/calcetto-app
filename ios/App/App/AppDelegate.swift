import UIKit
import Capacitor
import CoreMotion
import HealthKit

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Scuotere il telefono mostra la foto sorpresa (components/scuoti-foto.tsx),
        // non il messaggio di iOS "Annulla digitazione".
        application.applicationSupportsShakeToEdit = false
        return true
    }

    // Notifiche: consegna al plugin Firebase il token APNs del dispositivo e le notifiche ricevute.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any], fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        NotificationCenter.default.post(name: Notification.Name.init("didReceiveRemoteNotification"), object: completionHandler, userInfo: userInfo)
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

// La vista dell'app: come quella di Capacitor. Il gesto dal bordo lo gestisce la pagina
// (components/swipe-indietro.tsx), che passa da una sezione all'altra del menu: il gesto
// nativo del browser va spento, altrimenti salterebbe alla pagina visitata prima.
//
// La scossa del telefono la riconosce qui l'accelerometro e la segnala alla pagina con
// l'evento "scossa" (components/scuoti-foto.tsx mostra una foto sorpresa).
class MainViewController: CAPBridgeViewController {
    private let movimento = CMMotionManager()
    private var strattoni: [Date] = []
    private var ferma = Date.distantPast

    private var navigazione: NavigazioneResistente?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = false
        // davanti a quello di Capacitor: niente "Nessuna connessione" per un intoppo del 4G
        if let webView, let originale = webView.navigationDelegate {
            let filtro = NavigazioneResistente(originale: originale, bridge: bridge)
            navigazione = filtro
            webView.navigationDelegate = filtro
        }
        bridge?.registerPluginInstance(SalutePlugin())
        avviaScossa()
    }

    private func avviaScossa() {
        guard movimento.isAccelerometerAvailable else { return }
        movimento.accelerometerUpdateInterval = 1.0 / 30
        movimento.startAccelerometerUpdates(to: .main) { [weak self] dati, _ in
            guard let self, let a = dati?.acceleration else { return }
            // a riposo vale circa 1 g (la gravità): uno strattone si stacca molto da 1
            let forza = sqrt(a.x * a.x + a.y * a.y + a.z * a.z)
            guard abs(forza - 1) > 1.0 else { return }
            let ora = Date()
            guard ora > self.ferma else { return }
            self.strattoni = self.strattoni.filter { ora.timeIntervalSince($0) < 1.2 } + [ora]
            if self.strattoni.count >= 3 {
                self.strattoni = []
                self.ferma = ora.addingTimeInterval(2)
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                self.webView?.evaluateJavaScript("window.dispatchEvent(new Event('scossa'))")
            }
        }
    }
}

// Capacitor mostra la pagina "Nessuna connessione" (offline.html) appena un caricamento della pagina
// non va a buon fine. Sui dati mobili succede anche con internet funzionante: un caricamento interrotto
// da un altro (rete lenta) o un errore momentaneo ("connessione persa", tempo scaduto) che Safari supera
// riprovando da solo. Qui: i caricamenti interrotti si ignorano, gli errori di rete si riprovano fino
// a 3 volte; solo dopo si mostra la pagina, con il codice dell'errore (offline.html riprova da sola).
class NavigazioneResistente: NSObject, WKNavigationDelegate {
    private weak var originale: WKNavigationDelegate?
    private weak var bridge: CAPBridgeProtocol?
    private var tentativi = 0

    init(originale: WKNavigationDelegate, bridge: CAPBridgeProtocol?) {
        self.originale = originale
        self.bridge = bridge
    }

    // tutto il resto lo fa Capacitor
    override func responds(to aSelector: Selector!) -> Bool {
        super.responds(to: aSelector) || (originale?.responds(to: aSelector) ?? false)
    }

    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        originale?.responds(to: aSelector) == true ? originale : super.forwardingTarget(for: aSelector)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        tentativi = 0
        originale?.webView?(webView, didFinish: navigation)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        gestisci(webView, error) { originale?.webView?(webView, didFailProvisionalNavigation: navigation, withError: error) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        gestisci(webView, error) { originale?.webView?(webView, didFail: navigation, withError: error) }
    }

    private func gestisci(_ webView: WKWebView, _ error: Error, altrimenti: () -> Void) {
        let e = error as NSError
        // interrotto da un altro caricamento (o da un link aperto fuori dall'app): non è un problema di rete
        if e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled { return }
        if e.domain == "WebKitErrorDomain" && e.code == 102 { return }
        let momentanei = [NSURLErrorNetworkConnectionLost, NSURLErrorTimedOut, NSURLErrorCannotConnectToHost,
                          NSURLErrorCannotFindHost, NSURLErrorNotConnectedToInternet, NSURLErrorDNSLookupFailed,
                          NSURLErrorSecureConnectionFailed]
        let indirizzo = (e.userInfo[NSURLErrorFailingURLErrorKey] as? URL) ?? bridge?.config.serverURL
        if e.domain == NSURLErrorDomain && momentanei.contains(e.code) && tentativi < 3, let indirizzo, indirizzo.scheme?.hasPrefix("http") == true {
            tentativi += 1
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { webView.load(URLRequest(url: indirizzo)) }
            return
        }
        tentativi = 0
        // la pagina "Nessuna connessione", con il codice dell'errore (per capire cosa è successo)
        if let pagina = bridge?.config.errorPathURL, var parti = URLComponents(url: pagina, resolvingAgainstBaseURL: false) {
            parti.queryItems = [URLQueryItem(name: "errore", value: "\(e.domain) \(e.code)")]
            if let url = parti.url {
                webView.load(URLRequest(url: url))
                return
            }
        }
        altrimenti()
    }
}

// Apple Salute: i km camminati/corsi registrati (da iPhone, Apple Watch, Garmin...) tra l'inizio
// e la fine della partita. Solo lettura; dalla pagina si usa come plugin "Salute"
// (components/km-partita.tsx).
//
// Non tutte le app scrivono la distanza con l'orario giusto: Garmin, per esempio, la mette in Salute
// come un unico totale del giorno, mentre i passi li scrive ogni 15 minuti. Per questo si leggono tre cose
// nell'orario della partita e si tiene la più alta:
// - la distanza camminata e corsa (iPhone, Apple Watch...);
// - gli allenamenti (un'attività avviata sull'orologio porta i suoi km);
// - i passi della fonte che ne ha contati di più, convertiti in metri con il passo di quella persona:
//   km ÷ passi della stessa fonte negli ultimi giorni (per Garmin è il passo calibrato dall'orologio),
//   o 0,8 m se non si può calcolare.
@objc(SalutePlugin)
public class SalutePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SalutePlugin"
    public let jsName = "Salute"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "distanza", returnType: CAPPluginReturnPromise)]
    private let salute = HKHealthStore()
    // Lunghezza di un passo quando non si può calcolare quella della persona (tra camminata e corsa).
    private let metriPerPasso = 0.8

    // Il totale di un dato nell'orario indicato, fonte per fonte (chiave: l'app che l'ha scritto).
    private func perFonte(_ tipo: HKQuantityType, _ unita: HKUnit, _ filtro: NSPredicate, _ fatto: @escaping ([String: Double]) -> Void) {
        salute.execute(HKStatisticsQuery(quantityType: tipo, quantitySamplePredicate: filtro, options: [.cumulativeSum, .separateBySource]) { _, statistiche, _ in
            var totali: [String: Double] = [:]
            for fonte in statistiche?.sources ?? [] {
                if let valore = statistiche?.sumQuantity(for: fonte)?.doubleValue(for: unita) {
                    totali[fonte.bundleIdentifier, default: 0] += valore
                }
            }
            fatto(totali)
        })
    }

    // Il totale di un dato nell'orario, app per app, contando ogni campione solo per la parte dentro l'orario.
    // (Le statistiche di Salute contano per intero ogni campione che tocca l'orario: Garmin scrive la distanza
    // in pochi blocchi lunghi, per esempio tutto il pomeriggio in un solo dato, e i km uscivano gonfiati.)
    private func proporzionale(_ tipo: HKQuantityType, _ unita: HKUnit, _ inizio: Date, _ fine: Date, _ fatto: @escaping ([String: Double]) -> Void) {
        let filtro = HKQuery.predicateForSamples(withStart: inizio, end: fine, options: [])
        salute.execute(HKSampleQuery(sampleType: tipo, predicate: filtro, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, campioni, _ in
            var totali: [String: Double] = [:]
            for campione in campioni as? [HKQuantitySample] ?? [] {
                let durata = campione.endDate.timeIntervalSince(campione.startDate)
                let dentro = min(campione.endDate, fine).timeIntervalSince(max(campione.startDate, inizio))
                let quota = durata <= 0 ? 1 : max(0, min(1, dentro / durata))
                totali[campione.sourceRevision.source.bundleIdentifier, default: 0] += campione.quantity.doubleValue(for: unita) * quota
            }
            fatto(totali)
        })
    }

    @objc func distanza(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let tipoDistanza = HKQuantityType.quantityType(forIdentifier: .distanceWalkingRunning),
              let tipoPassi = HKQuantityType.quantityType(forIdentifier: .stepCount) else {
            call.reject("Apple Salute non è disponibile su questo dispositivo")
            return
        }
        guard let inizioMs = call.getDouble("inizio"), let fineMs = call.getDouble("fine") else {
            call.reject("Orario della partita mancante")
            return
        }
        let inizio = Date(timeIntervalSince1970: inizioMs / 1000)
        let fine = Date(timeIntervalSince1970: fineMs / 1000)
        let tipoAllenamenti = HKObjectType.workoutType()
        salute.requestAuthorization(toShare: nil, read: [tipoDistanza, tipoPassi, tipoAllenamenti]) { _, errore in
            if let errore {
                call.reject(errore.localizedDescription)
                return
            }
            let gruppo = DispatchGroup()
            let coda = DispatchQueue(label: "salute.km")
            var distanza = 0.0, allenamenti = 0.0
            // gli allenamenti a cavallo della partita, grezzi: le regole per contarli stanno nel sito (lib/salute.ts),
            // così si possono cambiare senza una nuova versione dell'app
            var elenco: [[String: Any]] = []
            var passiPartita: [String: Double] = [:], passiGiorni: [String: Double] = [:], metriGiorni: [String: Double] = [:]
            // per il passo di ogni persona: km e passi di ogni fonte nella settimana prima e nel giorno dopo
            // (Garmin scrive i km del giorno solo quando si sincronizza, anche a notte fonda)
            let giorni = HKQuery.predicateForSamples(withStart: inizio.addingTimeInterval(-7 * 86400), end: fine.addingTimeInterval(86400), options: [])

            // 1. La distanza nell'orario della partita: app per app (telefono e orologio non si sommano, vale quella
            // che ne ha di più) e di ogni dato solo la parte dentro l'orario.
            gruppo.enter()
            self.proporzionale(tipoDistanza, .meter(), inizio, fine) { t in
                coda.sync { distanza = t.values.max() ?? 0 }
                gruppo.leave()
            }

            // 2. Gli allenamenti a cavallo della partita (cercati da mezz'ora prima a un'ora dopo). L'orologio (es. Garmin)
            // si avvia quando si entra in campo e si ferma a fine partita, che spesso comincia o finisce più tardi
            // dell'orario in The Cap: un allenamento che parte al massimo 30 minuti prima e finisce al massimo un'ora dopo
            // conta intero; uno più lungo (es. tutta la giornata) solo per la parte dentro la partita.
            // I metri di un allenamento: la sua distanza totale; se manca (succede con "Calcio" di Garmin e Apple Watch)
            // la distanza o i passi scritti dalla stessa app durante l'allenamento.
            gruppo.enter()
            let finestra = HKQuery.predicateForSamples(withStart: inizio.addingTimeInterval(-30 * 60), end: fine.addingTimeInterval(60 * 60), options: [])
            self.salute.execute(HKSampleQuery(sampleType: tipoAllenamenti, predicate: finestra, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, campioni, _ in
                let trovati = (campioni as? [HKWorkout] ?? []).filter { $0.endDate > $0.startDate }
                let interno = DispatchGroup()
                var metriDi: [Int: Double] = [:]
                for (i, allenamento) in trovati.enumerated() {
                    var km = allenamento.totalDistance?.doubleValue(for: .meter()) ?? 0
                    if km <= 0, #available(iOS 16.0, *) {
                        km = allenamento.statistics(for: tipoDistanza)?.sumQuantity()?.doubleValue(for: .meter()) ?? 0
                    }
                    if km > 0 {
                        coda.sync { metriDi[i] = km }
                        continue
                    }
                    let app = allenamento.sourceRevision.source.bundleIdentifier
                    interno.enter()
                    self.proporzionale(tipoDistanza, .meter(), allenamento.startDate, allenamento.endDate) { dist in
                        self.proporzionale(tipoPassi, .count(), allenamento.startDate, allenamento.endDate) { passi in
                            // la stessa app dell'allenamento; se non ha scritto niente, quella che ne ha di più (l'orologio)
                            let metri = dist[app] ?? 0
                            let stima = (passi[app] ?? passi.values.max() ?? 0) * self.metriPerPasso
                            coda.sync { metriDi[i] = max(metri, stima) }
                            interno.leave()
                        }
                    }
                }
                interno.notify(queue: coda) {
                    var migliore = 0.0
                    var tutti: [[String: Any]] = []
                    for (i, allenamento) in trovati.enumerated() {
                        guard let km = metriDi[i], km > 0 else { continue }
                        tutti.append([
                            "inizio": allenamento.startDate.timeIntervalSince1970 * 1000,
                            "fine": allenamento.endDate.timeIntervalSince1970 * 1000,
                            "metri": km,
                        ])
                        let durata = allenamento.endDate.timeIntervalSince(allenamento.startDate)
                        let dentro = min(allenamento.endDate, fine).timeIntervalSince(max(allenamento.startDate, inizio))
                        guard durata > 0, dentro > 0 else { continue }
                        let intero = allenamento.startDate >= inizio.addingTimeInterval(-30 * 60) && allenamento.endDate <= fine.addingTimeInterval(60 * 60)
                        migliore = max(migliore, intero ? km : km * min(1, dentro / durata))
                    }
                    allenamenti = migliore
                    elenco = tutti
                    gruppo.leave()
                }
            })

            // 3. I passi, fonte per fonte (l'orologio, non il telefono in borsa), e il passo di ognuno.
            gruppo.enter()
            self.proporzionale(tipoPassi, .count(), inizio, fine) { t in coda.sync { passiPartita = t }; gruppo.leave() }
            gruppo.enter()
            self.perFonte(tipoPassi, .count(), giorni) { t in coda.sync { passiGiorni = t }; gruppo.leave() }
            gruppo.enter()
            self.perFonte(tipoDistanza, .meter(), giorni) { t in coda.sync { metriGiorni = t }; gruppo.leave() }

            gruppo.notify(queue: coda) {
                // senza permesso o senza dati Salute restituisce semplicemente 0
                var daiPassi = 0.0
                if let orologio = passiPartita.max(by: { $0.value < $1.value }) {
                    var passo = self.metriPerPasso
                    // il passo di questa persona secondo la stessa app, se ci sono abbastanza dati e il valore è sensato
                    if let metri = metriGiorni[orologio.key], let tutti = passiGiorni[orologio.key], tutti > 2000 {
                        let calcolato = metri / tutti
                        if calcolato >= 0.5 && calcolato <= 1.5 { passo = calcolato }
                    }
                    daiPassi = orologio.value * passo
                }
                let metri = max(distanza, allenamenti, daiPassi)
                let fonte = metri == 0 ? "nessuna" : metri == distanza ? "distanza" : metri == allenamenti ? "allenamento" : "passi"
                call.resolve(["metri": metri, "fonte": fonte, "distanza": distanza, "passi": daiPassi, "allenamenti": elenco, "versione": 2])
            }
        }
    }
}

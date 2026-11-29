package com.matteobitasi.calcetto

import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant

// Health Connect (Android): i km camminati/corsi registrati (Google Fit, Samsung Health, Fitbit...)
// tra l'inizio e la fine della partita. Solo lettura. È il plugin "Salute", come su iPhone,
// usato da components/km-partita.tsx e components/km-automatici.tsx.
//
// Non tutte le app scrivono la distanza con l'orario giusto (Garmin, per esempio, può salvarla come totale
// del giorno), mentre i passi sì. Quindi si tiene il valore più alto tra la distanza nell'orario della partita
// e i passi dell'app che ne ha contati di più, convertiti in metri con il passo di quella persona
// (km ÷ passi della stessa app negli ultimi giorni) o con 0,8 m. Come su iPhone (AppDelegate.swift).
@CapacitorPlugin(name = "Salute")
class SalutePlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val permessi = setOf(
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
    )
    // Gli allenamenti dell'orologio (es. Garmin "Calcio" o "Corsa"): dalla versione 1.18. Si chiede una volta
    // sola anche a chi aveva già dato distanza e passi; senza, si legge come prima.
    private val permessoAllenamenti = HealthPermission.getReadPermission(ExerciseSessionRecord::class)
    private val preferenze by lazy { context.getSharedPreferences("salute", android.content.Context.MODE_PRIVATE) }
    // Lunghezza di un passo quando non si può calcolare quella della persona (tra camminata e corsa).
    private val metriPerPasso = 0.8

    @PluginMethod
    fun distanza(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.reject("Health Connect richiede Android 8 o successivo", "NON_DISPONIBILE")
            return
        }
        when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> Unit
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> {
                apriPlayStore()
                call.reject("Installa o aggiorna Health Connect dal Play Store", "DA_INSTALLARE")
                return
            }
            else -> {
                call.reject("Health Connect non è disponibile su questo telefono", "NON_DISPONIBILE")
                return
            }
        }
        if (millis(call, "inizio") == null || millis(call, "fine") == null) {
            call.reject("Orario della partita mancante")
            return
        }
        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            try {
                val concessi = client.permissionController.getGrantedPermissions()
                val daChiedereAllenamenti = !concessi.contains(permessoAllenamenti) && !preferenze.getBoolean("allenamenti-chiesti", false)
                if (concessi.containsAll(permessi) && !daChiedereAllenamenti) {
                    leggi(call, client)
                } else {
                    preferenze.edit().putBoolean("allenamenti-chiesti", true).apply()
                    val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, permessi + permessoAllenamenti)
                    startActivityForResult(call, intent, "dopoPermesso")
                }
            } catch (e: Exception) {
                call.reject(e.message ?: "Errore di Health Connect")
            }
        }
    }

    @ActivityCallback
    private fun dopoPermesso(call: PluginCall?, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        if (call == null) return
        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            try {
                // senza il permesso della distanza si risponde 0 km, come fa Apple Salute;
                // senza quello dei passi si legge solo la distanza
                val concessi = client.permissionController.getGrantedPermissions()
                if (concessi.contains(HealthPermission.getReadPermission(DistanceRecord::class))) leggi(call, client)
                else call.resolve(JSObject().put("metri", 0))
            } catch (e: Exception) {
                call.reject(e.message ?: "Errore di Health Connect")
            }
        }
    }

    private suspend fun leggi(call: PluginCall, client: HealthConnectClient) {
        val inizio = Instant.ofEpochMilli(millis(call, "inizio")!!)
        val fine = Instant.ofEpochMilli(millis(call, "fine")!!)
        // 1. Il totale di Health Connect nell'orario della partita. Somma tutte le app/dispositivi
        // senza contare due volte gli stessi passi (telefono e orologio), secondo le priorità di Health Connect.
        val distanza = client.aggregate(
            AggregateRequest(setOf(DistanceRecord.DISTANCE_TOTAL), TimeRangeFilter.between(inizio, fine)),
        )[DistanceRecord.DISTANCE_TOTAL]?.inMeters ?: 0.0
        // 2. I passi dell'app che ne ha contati di più (l'orologio, non il telefono in borsa).
        val daiPassi = try {
            stimaDaiPassi(client, inizio, fine)
        } catch (e: SecurityException) {
            0.0 // permesso dei passi non concesso: resta la distanza
        }
        // 3. Gli allenamenti dell'orologio a cavallo della partita (da mezz'ora prima a un'ora dopo), con i loro
        // metri: le regole per contarli (intero o solo la parte dentro l'orario) stanno nel sito (lib/salute.ts)
        val allenamenti = try {
            allenamentiVicini(client, inizio, fine)
        } catch (e: SecurityException) {
            emptyList() // permesso degli allenamenti non concesso
        }
        val lista = JSArray()
        for ((da, a, m) in allenamenti) lista.put(JSObject().put("inizio", da.toEpochMilli()).put("fine", a.toEpochMilli()).put("metri", m))
        // per le versioni del sito che non conoscono i dati grezzi: il più alto, come prima
        val metri = maxOf(distanza, daiPassi)
        val fonte = if (metri == 0.0) "nessuna" else if (metri == distanza) "distanza" else "passi"
        call.resolve(
            JSObject().put("metri", metri).put("fonte", fonte)
                .put("versione", 2).put("distanza", distanza).put("passi", daiPassi).put("allenamenti", lista),
        )
    }

    // Le sessioni di allenamento che toccano la partita (allargata di mezz'ora prima e un'ora dopo) e i metri di
    // ciascuna: la distanza registrata dalla stessa app durante la sessione, o i suoi passi convertiti in metri.
    private suspend fun allenamentiVicini(client: HealthConnectClient, inizio: Instant, fine: Instant): List<Triple<Instant, Instant, Double>> {
        val finestra = TimeRangeFilter.between(inizio.minus(Duration.ofMinutes(30)), fine.plus(Duration.ofMinutes(60)))
        val sessioni = client.readRecords(ReadRecordsRequest(ExerciseSessionRecord::class, finestra)).records
        return sessioni.mapNotNull { s ->
            if (!s.endTime.isAfter(s.startTime)) return@mapNotNull null
            val origine = setOf(s.metadata.dataOrigin)
            val durante = TimeRangeFilter.between(s.startTime, s.endTime)
            val totali = client.aggregate(AggregateRequest(setOf(DistanceRecord.DISTANCE_TOTAL, StepsRecord.COUNT_TOTAL), durante, origine))
            val metri = totali[DistanceRecord.DISTANCE_TOTAL]?.inMeters ?: 0.0
            val passi = totali[StepsRecord.COUNT_TOTAL] ?: 0L
            val m = if (metri > 0) metri else passi * metriPerPasso
            if (m > 0) Triple(s.startTime, s.endTime, m) else null
        }
    }

    private suspend fun stimaDaiPassi(client: HealthConnectClient, inizio: Instant, fine: Instant): Double {
        val partita = TimeRangeFilter.between(inizio, fine)
        val origini = client.readRecords(ReadRecordsRequest(StepsRecord::class, partita)).records
            .map { it.metadata.dataOrigin.packageName }.toSet()
        // passi nell'orario della partita, app per app (aggregate conta solo la parte dentro l'orario)
        val (orologio, passi) = origini
            .map { it to (client.aggregate(AggregateRequest(setOf(StepsRecord.COUNT_TOTAL), partita, setOf(DataOrigin(it))))[StepsRecord.COUNT_TOTAL] ?: 0L) }
            .maxByOrNull { it.second } ?: return 0.0
        // il passo di questa persona secondo la stessa app: la settimana prima e il giorno dopo
        // (alcune app scrivono i km del giorno solo quando si sincronizzano)
        val giorni = TimeRangeFilter.between(inizio.minus(Duration.ofDays(7)), fine.plus(Duration.ofDays(1)))
        val totali = client.aggregate(AggregateRequest(setOf(StepsRecord.COUNT_TOTAL, DistanceRecord.DISTANCE_TOTAL), giorni, setOf(DataOrigin(orologio))))
        val tuttiPassi = totali[StepsRecord.COUNT_TOTAL] ?: 0L
        val tuttiMetri = totali[DistanceRecord.DISTANCE_TOTAL]?.inMeters ?: 0.0
        val calcolato = if (tuttiPassi > 2000) tuttiMetri / tuttiPassi else 0.0
        val passo = if (calcolato in 0.5..1.5) calcolato else metriPerPasso
        return passi * passo
    }

    // Gli orari arrivano in millisecondi: numeri interi grandi (Long), non Double.
    private fun millis(call: PluginCall, chiave: String): Long? =
        call.data.opt(chiave).let { (it as? Number)?.toLong() }

    private fun apriPlayStore() {
        val uri = Uri.parse("market://details?id=com.google.android.apps.healthdata&url=healthconnect%3A%2F%2Fonboarding")
        activity?.startActivity(Intent(Intent.ACTION_VIEW, uri).setPackage("com.android.vending").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}

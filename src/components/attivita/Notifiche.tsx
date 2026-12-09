"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, BellRing } from "lucide-react";

type Stato =
  | "caricamento"
  | "non-configurate" // mancano le chiavi sul server
  | "solo-home" // iPhone/iPad da Safari: le notifiche funzionano solo dall'icona sulla schermata Home
  | "non-supportate"
  | "negate" // permesso negato nelle impostazioni
  | "spente"
  | "attive";

const SCOPE = "/m";

/** Chiave pubblica VAPID (base64url) → byte, come la vuole PushManager. */
function chiaveInByte(b64: string) {
  const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function etichettaDispositivo() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Android/.test(ua)) return "Android";
  return "Computer";
}

async function chiama(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  if (!res?.ok) throw new Error((await res?.json().catch(() => ({})))?.error || "Non riuscito: riprova");
  return res.json();
}

/**
 * Notifiche delle attività su questo dispositivo: ogni mattina quelle scadute o in scadenza oggi.
 * Su iPhone funzionano solo con l'app aperta dall'icona sulla schermata Home (regola di iOS).
 */
export default function NotificheAttivita() {
  const [stato, setStato] = useState<Stato>("caricamento");
  const [chiave, setChiave] = useState<string | null>(null);
  const [registrazione, setRegistrazione] = useState<ServiceWorkerRegistration | null>(null);
  const [occupato, setOccupato] = useState(false);
  const [messaggio, setMessaggio] = useState<{ ok: boolean; testo: string } | null>(null);

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      const daHome = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      const supportate = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supportate) return setStato(ios && !daHome ? "solo-home" : "non-supportate");

      const cfg = await chiama("/api/notifiche", "GET").catch(() => null);
      if (!cfg?.configurate || !cfg.chiave) return setStato("non-configurate");
      setChiave(cfg.chiave);
      // Registrato subito: al tocco su "Attiva" la richiesta del permesso parte senza attese (iOS lo pretende).
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: SCOPE });
      setRegistrazione(reg);
      if (Notification.permission === "denied") return setStato("negate");
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        // Il server potrebbe averla tolta (es. scaduta): la si riconferma in silenzio.
        await chiama("/api/notifiche/iscrizione", "POST", { subscription: sub.toJSON(), etichetta: etichettaDispositivo() }).catch(() => {});
      }
      setStato(sub ? "attive" : "spente");
    })().catch(() => setStato("non-supportate"));
  }, []);

  const esegui = async (azione: () => Promise<void>) => {
    setOccupato(true);
    setMessaggio(null);
    try { await azione(); } catch (e) { setMessaggio({ ok: false, testo: (e as Error).message }); } finally { setOccupato(false); }
  };

  const attiva = () => esegui(async () => {
    // Prima cosa dopo il tocco: la richiesta del permesso.
    const permesso = await Notification.requestPermission();
    if (permesso !== "granted") { setStato(permesso === "denied" ? "negate" : "spente"); return; }
    const reg = registrazione ?? (await navigator.serviceWorker.register("/sw.js", { scope: SCOPE }));
    await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chiaveInByte(chiave!) })
      .catch(() => { throw new Error("Il dispositivo non ha accettato l'iscrizione alle notifiche: riprova dall'app aperta dalla schermata Home."); });
    await chiama("/api/notifiche/iscrizione", "POST", { subscription: sub.toJSON(), etichetta: etichettaDispositivo() });
    setStato("attive");
    setMessaggio({ ok: true, testo: "Attivate. Prova a mandarti una notifica." });
  });

  const disattiva = () => esegui(async () => {
    const sub = await registrazione?.pushManager.getSubscription();
    if (sub) {
      await chiama("/api/notifiche/iscrizione", "DELETE", { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    setStato("spente");
  });

  const prova = () => esegui(async () => {
    const sub = await registrazione?.pushManager.getSubscription();
    if (!sub) { setStato("spente"); throw new Error("Notifiche non attive su questo dispositivo"); }
    await chiama("/api/notifiche/prova", "POST", { endpoint: sub.endpoint });
    setMessaggio({ ok: true, testo: "Inviata: dovrebbe arrivare tra pochi secondi." });
  });

  if (stato === "caricamento") return null;

  const testo: Record<Exclude<Stato, "caricamento">, string> = {
    "attive": "Attive su questo dispositivo: ogni mattina le attività scadute o in scadenza oggi.",
    "spente": "Ogni mattina una notifica per le attività scadute o in scadenza oggi. Tocchi la notifica e si apre la scheda o l'ordine.",
    "solo-home": "Su iPhone arrivano solo usando l'app dall'icona sulla schermata Home: in Safari tocca Condividi → Aggiungi alla schermata Home, poi aprila da lì e torna qui.",
    "negate": "Le notifiche sono bloccate: riattivale in Impostazioni → Notifiche → DU Mobile.",
    "non-supportate": "Questo browser non riceve notifiche.",
    "non-configurate": "Notifiche non ancora configurate sul server.",
  };
  const Icona = stato === "attive" ? BellRing : stato === "spente" ? Bell : BellOff;

  return (
    <section aria-label="Notifiche" className={`bg-white border rounded-2xl p-4 space-y-3 ${stato === "attive" ? "border-[#C6E0D1]" : "border-[#E4E0D6]"}`}>
      <div className="flex items-start gap-3">
        <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${stato === "attive" ? "bg-[#E3EFE8] text-[#1D6B4A]" : "bg-[#E3E9F3] text-[#1F3A68]"}`}><Icona size={20} /></span>
        <div className="min-w-0">
          <h2 className="font-display font-bold text-[16px]">Notifiche</h2>
          <p className="text-[13px] text-[#5F6878] leading-snug">{testo[stato]}</p>
        </div>
      </div>
      {stato === "spente" && (
        <button type="button" onClick={attiva} disabled={occupato}
          className="w-full h-12 rounded-xl bg-[#0E1B2C] text-white text-[15px] font-semibold disabled:opacity-60 active:bg-[#1F3A68]">
          {occupato ? "Attivazione…" : "Attiva notifiche"}
        </button>
      )}
      {stato === "attive" && (
        <div className="flex gap-2">
          <button type="button" onClick={prova} disabled={occupato}
            className="flex-1 h-11 rounded-xl border border-[#D6D1C4] bg-white text-[14px] font-semibold disabled:opacity-60">Manda una prova</button>
          <button type="button" onClick={disattiva} disabled={occupato}
            className="flex-1 h-11 rounded-xl border border-[#D6D1C4] bg-white text-[14px] text-[#A8461F] disabled:opacity-60">Disattiva</button>
        </div>
      )}
      {messaggio && <p role={messaggio.ok ? "status" : "alert"} className={`text-[13px] ${messaggio.ok ? "text-[#1D6B4A]" : "text-red-700"}`}>{messaggio.testo}</p>}
    </section>
  );
}

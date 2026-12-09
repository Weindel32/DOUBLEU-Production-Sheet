// Notifiche Web Push delle attività: il telefono si iscrive dall'app aperta dalla schermata Home,
// ogni mattina un controllo pianificato (Vercel Cron) manda le attività scadute o in scadenza oggi.
//
// Variabili d'ambiente (Vercel):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY — coppia di chiavi: npx web-push generate-vapid-keys
//   VAPID_SUBJECT  — contatto del mittente, "mailto:…" o "https://…" (lo vede solo il servizio push di Apple/Google)
//   CRON_SECRET    — codice che Vercel manda al controllo del mattino; senza, il controllo non parte.
// Senza chiavi le notifiche risultano "non configurate" e il resto dell'app funziona come prima.

import webpush, { type PushSubscription } from "web-push";
import { prisma } from "@/lib/prisma";
import type { Notifica } from "@/lib/attivita";

export function configNotifiche() {
  const pubblica = process.env.VAPID_PUBLIC_KEY?.trim();
  const privata = process.env.VAPID_PRIVATE_KEY?.trim();
  const mittente = process.env.VAPID_SUBJECT?.trim();
  if (!pubblica || !privata || !mittente) return null;
  return { pubblica, privata, mittente };
}

type Iscrizione = { id: string; endpoint: string; p256dh: string; auth: string };

/** Manda una notifica a un dispositivo. Iscrizione scaduta o revocata (404/410): la toglie. */
async function inviaUna(i: Iscrizione, n: Notifica, cfg: NonNullable<ReturnType<typeof configNotifiche>>) {
  const sub: PushSubscription = { endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } };
  try {
    await webpush.sendNotification(sub, JSON.stringify(n), {
      vapidDetails: { subject: cfg.mittente, publicKey: cfg.pubblica, privateKey: cfg.privata },
      TTL: 12 * 60 * 60, // se il telefono è spento, vale fino a sera
      urgency: "normal",
      topic: n.tag.slice(0, 32).replace(/[^A-Za-z0-9_-]/g, ""),
    });
    return "inviata" as const;
  } catch (err) {
    const stato = (err as { statusCode?: number }).statusCode;
    if (stato === 404 || stato === 410) {
      await prisma.iscrizionePush.deleteMany({ where: { id: i.id } });
      return "rimossa" as const;
    }
    console.error("notifiche: invio non riuscito", stato, (err as Error).message);
    return "errore" as const;
  }
}

/** Manda le notifiche a tutti i dispositivi iscritti (o solo a quello indicato). */
export async function inviaNotifiche(notifiche: Notifica[], soloEndpoint?: string) {
  const cfg = configNotifiche();
  if (!cfg) return { configurate: false, dispositivi: 0, inviate: 0, rimosse: 0, errori: 0 };
  const iscrizioni = await prisma.iscrizionePush.findMany({ where: soloEndpoint ? { endpoint: soloEndpoint } : undefined });
  let inviate = 0, rimosse = 0, errori = 0;
  for (const i of iscrizioni) {
    for (const n of notifiche) {
      const esito = await inviaUna(i, n, cfg);
      if (esito === "inviata") inviate++;
      else if (esito === "errore") errori++;
      else { rimosse++; break; }
    }
  }
  return { configurate: true, dispositivi: iscrizioni.length, inviate, rimosse, errori };
}

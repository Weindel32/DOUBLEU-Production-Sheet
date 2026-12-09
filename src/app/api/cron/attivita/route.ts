// Controllo del mattino (Vercel Cron, vedi vercel.json): manda le notifiche delle attività aperte
// scadute o in scadenza oggi. Niente cookie: entra solo con "Authorization: Bearer <CRON_SECRET>",
// che Vercel aggiunge da sé. Senza CRON_SECRET non parte. Legge e basta: non modifica nessun dato
// (a parte togliere i dispositivi che non esistono più).
import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { elencoAttivita } from "@/lib/attivitaServer";
import { notificheDelGiorno, oggiIso } from "@/lib/attivita";
import { inviaNotifiche } from "@/lib/notifiche";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const impronta = (s: string) => createHash("sha256").update(s).digest();

export async function GET(req: NextRequest) {
  const segreto = process.env.CRON_SECRET?.trim();
  const arrivato = req.headers.get("authorization") || "";
  if (!segreto || !timingSafeEqual(impronta(arrivato), impronta(`Bearer ${segreto}`)))
    return NextResponse.json({ error: "Accesso negato" }, { status: 401 });

  const oggi = oggiIso();
  const notifiche = notificheDelGiorno(await elencoAttivita(), oggi);
  if (!notifiche.length) return NextResponse.json({ oggi, notifiche: 0 });
  const esito = await inviaNotifiche(notifiche);
  return NextResponse.json({ oggi, notifiche: notifiche.length, ...esito });
}

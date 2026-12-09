import { NextRequest, NextResponse } from "next/server";
import { inviaNotifiche } from "@/lib/notifiche";

/** Notifica di prova solo a questo dispositivo: { endpoint }. */
export async function POST(req: NextRequest) {
  const endpoint = (await req.json().catch(() => ({})))?.endpoint;
  if (typeof endpoint !== "string" || !endpoint) return NextResponse.json({ error: "Dispositivo non indicato" }, { status: 400 });
  const esito = await inviaNotifiche([{ titolo: "Notifiche attive", testo: "Le attività in scadenza arriveranno qui ogni mattina.", url: "/m/attivita", tag: "prova" }], endpoint);
  if (!esito.configurate) return NextResponse.json({ error: "Notifiche non configurate sul server" }, { status: 503 });
  if (!esito.inviate) return NextResponse.json({ error: esito.rimosse ? "Iscrizione scaduta: riattiva le notifiche" : "Invio non riuscito: riprova" }, { status: 502 });
  return NextResponse.json(esito);
}

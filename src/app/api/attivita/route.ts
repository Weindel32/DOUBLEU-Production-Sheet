import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { leggiAttivita } from "@/lib/attivita";
import { elencoAttivita } from "@/lib/attivitaServer";

/** Attività aperte (?ordine=… o ?scheda=… per restringere; ?tutte=1 anche le completate). */
export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const elenco = await elencoAttivita({
    ordineId: p.get("ordine") || undefined,
    schedaId: p.get("scheda") || undefined,
    soloAperte: p.get("tutte") !== "1",
  });
  return NextResponse.json(elenco);
}

/** Nuova attività su una scheda ({ schedaId }) oppure su un ordine ({ ordineId }). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const letta = leggiAttivita(body);
  if ("errore" in letta) return NextResponse.json({ error: letta.errore }, { status: 400 });

  const schedaId = typeof body.schedaId === "string" && body.schedaId.trim() ? body.schedaId.trim() : null;
  const ordineId = typeof body.ordineId === "string" && body.ordineId.trim() ? body.ordineId.trim() : null;
  if (!schedaId === !ordineId) return NextResponse.json({ error: "Collega l'attività a una scheda oppure a un ordine" }, { status: 400 });
  if (schedaId && !(await prisma.scheda.findUnique({ where: { id: schedaId }, select: { id: true } })))
    return NextResponse.json({ error: "Scheda non trovata" }, { status: 404 });

  const { titolo, ...resto } = letta.dati;
  const attivita = await prisma.attivita.create({ data: { titolo: titolo!, ...resto, schedaId, ordineOrderAppId: ordineId } });
  return NextResponse.json(attivita, { status: 201 });
}

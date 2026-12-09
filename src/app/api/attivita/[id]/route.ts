import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { leggiAttivita } from "@/lib/attivita";

type Ctx = { params: Promise<{ id: string }> };

/** Modifica titolo, nota, scadenza o stato. Tocca solo l'attività: schede e consuntivo restano come sono. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const letta = leggiAttivita(await req.json().catch(() => ({})), true);
  if ("errore" in letta) return NextResponse.json({ error: letta.errore }, { status: 400 });
  const esiste = await prisma.attivita.findUnique({ where: { id }, select: { stato: true, completataIl: true } });
  if (!esiste) return NextResponse.json({ error: "Attività non trovata" }, { status: 404 });
  const dati = { ...letta.dati };
  // Rimessa "completata" senza cambiare stato: resta la data di quando era stata completata.
  if (dati.stato === "completata" && esiste.stato === "completata") dati.completataIl = esiste.completataIl;
  const attivita = await prisma.attivita.update({ where: { id }, data: dati });
  return NextResponse.json(attivita);
}

export async function DELETE(_: NextRequest, { params }: Ctx) {
  const { id } = await params;
  await prisma.attivita.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
}

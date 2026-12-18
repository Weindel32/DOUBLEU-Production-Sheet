import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { leggiAttivita } from "@/lib/attivita";
import { segnaTutto } from "@/lib/attivitaAutomatiche";
import { cambiaFatte } from "@/lib/attivitaAutomaticheServer";

type Ctx = { params: Promise<{ id: string }> };

/** Modifica titolo, nota, scadenza o stato. Tocca solo l'attività: schede e consuntivo restano come sono. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { id } = await params;
  const letta = leggiAttivita(await req.json().catch(() => ({})), true);
  if ("errore" in letta) return NextResponse.json({ error: letta.errore }, { status: 400 });
  const esiste = await prisma.attivita.findUnique({ where: { id }, select: { stato: true, completataIl: true, automatica: true } });
  if (!esiste) return NextResponse.json({ error: "Attività non trovata" }, { status: 404 });
  const dati = { ...letta.dati };
  // Rimessa "completata" senza cambiare stato: resta la data di quando era stata completata.
  if (dati.stato === "completata" && esiste.stato === "completata") dati.completataIl = esiste.completataIl;
  // Etichette / accessori: la spunta segna fatti tutti i blocchi rimasti; toglierla li rimette tutti da fare.
  else if (esiste.automatica && dati.stato && (dati.stato === "completata") !== (esiste.stato === "completata")) {
    const tutti = dati.stato === "completata";
    await cambiaFatte(id, (tipo, fatte, conto, oggi) => (tutti ? segnaTutto(tipo, fatte, conto, oggi) : {}));
    // Stato e data li decide il conto; "In attesa" scelto a mano resta.
    if (dati.stato !== "in_attesa") { delete dati.stato; delete dati.completataIl; }
  }
  const attivita = await prisma.attivita.update({ where: { id }, data: dati });
  return NextResponse.json(attivita);
}

export async function DELETE(_: NextRequest, { params }: Ctx) {
  const { id } = await params;
  // L'app la riaprirebbe al prossimo conto: se non serve, si segna completata.
  if ((await prisma.attivita.findUnique({ where: { id }, select: { automatica: true } }))?.automatica)
    return NextResponse.json({ error: "Attività creata dall'app: se non serve segnala completata" }, { status: 400 });
  await prisma.attivita.deleteMany({ where: { id } });
  return NextResponse.json({ ok: true });
}

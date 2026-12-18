import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { segnaBlocco, tipoAutomatica } from "@/lib/attivitaAutomatiche";
import { cambiaFatte } from "@/lib/attivitaAutomaticheServer";

/**
 * Spunta di un blocco dell'ordine ({ tipo: "etichette" | "accessori", gruppo, fatto }): una composizione
 * stampata o un accessorio comprato, con la data di oggi e le quantità di adesso.
 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ordineId = decodeURIComponent((await params).id);
  const body = await req.json().catch(() => ({}));
  const tipo = tipoAutomatica(body.tipo);
  if (!tipo || typeof body.gruppo !== "string" || typeof body.fatto !== "boolean")
    return NextResponse.json({ error: "Valore non valido" }, { status: 400 });
  const a = await prisma.attivita.findFirst({ where: { ordineOrderAppId: ordineId, automatica: tipo }, select: { id: true } });
  if (!a) return NextResponse.json({ error: "Attività dell'ordine non trovata: ricarica la pagina" }, { status: 404 });
  const r = await cambiaFatte(a.id, (t, fatte, conto, oggi) => segnaBlocco(t, fatte, conto, body.gruppo, body.fatto, oggi));
  return NextResponse.json({ ok: !!r });
}

import { NextResponse } from "next/server";
import { accessoriOrdine } from "@/lib/accessoriServer";
import { blocchiOrdine, sincronizzaAttivitaOrdine } from "@/lib/attivitaAutomaticheServer";
import { contoAccessori } from "@/lib/attivitaAutomatiche";
import { creaPdfAccessori } from "@/lib/pdf/accessoriPdf";

/** PDF degli accessori da comprare di un ordine (file vero: su iPhone si condivide o stampa dal foglio di iOS). */
export async function GET(_req: Request, { params }: { params: Promise<{ ordine: string }> }) {
  const ordineId = decodeURIComponent((await params).ordine);
  const dati = await accessoriOrdine(ordineId);
  if (dati.gruppi.length === 0)
    return NextResponse.json({ error: "Nessun accessorio: aggiungili nei costi delle schede dell'ordine" }, { status: 404 });

  // Stato "Comprati" aggiornato al conto di adesso.
  await sincronizzaAttivitaOrdine(dati.ordine);
  const stato = await blocchiOrdine(ordineId, "accessori", contoAccessori(dati.gruppi));
  const pdf = await creaPdfAccessori({ ...dati, blocchi: stato?.blocchi ?? null });
  const nome = `Accessori ${ordineId}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${nome.replace(/[^\w .-]/g, "")}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
    },
  });
}

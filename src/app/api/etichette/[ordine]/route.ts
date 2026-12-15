import { NextResponse } from "next/server";
import { etichetteOrdine } from "@/lib/etichetteServer";
import { creaPdfEtichette } from "@/lib/pdf/etichettePdf";

/** PDF delle etichette di composizione di un ordine (file vero: su iPhone si condivide o stampa dal foglio di iOS). */
export async function GET(_req: Request, { params }: { params: Promise<{ ordine: string }> }) {
  const ordineId = decodeURIComponent((await params).ordine);
  const dati = await etichetteOrdine(ordineId);
  if (dati.gruppi.length === 0)
    return NextResponse.json({ error: "Nessuna etichetta: mancano tessuti o taglie nelle schede dell'ordine" }, { status: 404 });

  const pdf = await creaPdfEtichette(dati);
  const nome = `Etichette ${ordineId}.pdf`;
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${nome.replace(/[^\w .-]/g, "")}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
    },
  });
}

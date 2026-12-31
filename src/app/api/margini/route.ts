// Margine degli ordini con spese registrate, per il report annuale dell'Order App: SOLO LETTURA.
//   GET /api/margini?ordini=DU-2026-1625,DU-2026-1627   Authorization: Bearer <sessione Order App>
// Stessi numeri della pagina Consuntivo (margine reale operativo, sviluppo escluso). Gli ordini
// senza spese e con consuntivo aperto non escono: il loro sarebbe solo un previsto.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { consuntivoOrdine } from "@/lib/consuntivoServer";
import { utenteOrderApp } from "@/lib/orderAppUtente";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CODICE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const MAX = 300;

export async function GET(req: NextRequest) {
  try {
    if (!(await utenteOrderApp(req.headers.get("authorization"))))
      return NextResponse.json({ error: "Accesso negato" }, { status: 401 });

    const chiesti = [...new Set((req.nextUrl.searchParams.get("ordini") ?? "").split(",").map((x) => x.trim()).filter((x) => CODICE.test(x)))].slice(0, MAX);
    const dove = { ordineOrderAppId: { in: chiesti } };
    const [conSpese, chiusi] = await Promise.all([
      prisma.spesaOrdine.findMany({ where: dove, distinct: ["ordineOrderAppId"], select: { ordineOrderAppId: true } }),
      prisma.consuntivoOrdine.findMany({ where: { ...dove, chiusoIl: { not: null } }, select: { ordineOrderAppId: true } }),
    ]);
    const ids = [...new Set([...conSpese, ...chiusi].map((x) => x.ordineOrderAppId))];

    const ordini = [];
    // Pochi alla volta: ogni consuntivo fa le sue letture sul database.
    for (let i = 0; i < ids.length; i += 4) {
      for (const c of await Promise.all(ids.slice(i, i + 4).map(consuntivoOrdine))) {
        const r = c.riepilogo;
        if (!(r.ricavo > 0 && r.costo > 0)) continue;
        ordini.push({
          id: c.ordineId, ricavo: r.ricavo, costo: r.costo, sviluppo: r.sviluppo, chiuso: !!c.chiusoIl,
          // Fasi previste che contano zero: completa, o consuntivo chiuso, senza nessuna spesa.
          fasiSenzaSpese: r.righe.filter((x) => x.previsto > 0 && x.costo === 0).map((x) => ({ fase: x.fase, previsto: x.previsto })),
        });
      }
    }
    return NextResponse.json({ ordini }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Margini per l'Order App:", err);
    return NextResponse.json({ error: "Margini non disponibili" }, { status: 500 });
  }
}

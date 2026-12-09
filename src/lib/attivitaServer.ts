// Lettura delle attività con il loro collegamento (scheda e/o ordine), per app e connettore MCP.
// Solo letture: le scritture passano dalle API /api/attivita.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ordiniOrderApp } from "@/lib/orderApp";
import { perScadenza, type AttivitaVista, type StatoAttivita } from "@/lib/attivita";

export interface FiltroElenco {
  /** Ordine: le sue attività e quelle delle sue schede. */
  ordineId?: string;
  schedaId?: string;
  /** true (predefinito) = solo da fare e in attesa. */
  soloAperte?: boolean;
}

/** Attività con scheda, ordine e cliente; ordinate per scadenza (senza data in fondo). */
export async function elencoAttivita({ ordineId, schedaId, soloAperte = true }: FiltroElenco = {}): Promise<AttivitaVista[]> {
  const where: Prisma.AttivitaWhereInput = {};
  if (soloAperte) where.stato = { not: "completata" };
  if (schedaId) where.schedaId = schedaId;
  if (ordineId) where.OR = [{ ordineOrderAppId: ordineId }, { scheda: { ordineOrderAppId: ordineId } }];

  const righe = await prisma.attivita.findMany({
    where,
    include: { scheda: { select: { id: true, codice: true, nomeArticolo: true, ordineOrderAppId: true, cliente: { select: { nome: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  if (!righe.length) return [];

  // L'Order App può non rispondere: allora il cliente viene dalla scheda, o da un'altra scheda dello stesso ordine.
  const ordini = await ordiniOrderApp().catch(() => []);
  const ordineDi = new Map(ordini.map((o) => [o.id, o]));
  const senzaNome = [...new Set(righe.filter((r) => r.ordineOrderAppId && !ordineDi.has(r.ordineOrderAppId)).map((r) => r.ordineOrderAppId!))];
  const clienteSchede = new Map(
    senzaNome.length
      ? (await prisma.scheda.findMany({
          where: { ordineOrderAppId: { in: senzaNome }, cliente: { isNot: null } },
          select: { ordineOrderAppId: true, cliente: { select: { nome: true } } },
        })).map((s) => [s.ordineOrderAppId!, s.cliente!.nome])
      : [],
  );

  return righe
    .map((r) => {
      const idOrdine = r.ordineOrderAppId ?? r.scheda?.ordineOrderAppId ?? null;
      const ordine = idOrdine ? ordineDi.get(idOrdine) : undefined;
      return {
        id: r.id,
        titolo: r.titolo,
        nota: r.nota,
        scadenza: r.scadenza,
        stato: r.stato as StatoAttivita,
        completataIl: r.completataIl?.toISOString() ?? null,
        scheda: r.scheda ? { id: r.scheda.id, codice: r.scheda.codice, nomeArticolo: r.scheda.nomeArticolo } : null,
        ordineId: idOrdine,
        cliente: ordine?.cliente ?? r.scheda?.cliente?.nome ?? (idOrdine ? clienteSchede.get(idOrdine) : undefined) ?? null,
        statoOrdine: ordine?.stato ?? null,
      };
    })
    .sort(perScadenza);
}

/** Come elencoAttivita, ma se la tabella non c'è ancora (migrazione non applicata) restituisce null invece di rompere la pagina. */
export async function elencoAttivitaSicuro(filtro: FiltroElenco = {}): Promise<AttivitaVista[] | null> {
  try {
    return await elencoAttivita(filtro);
  } catch (err) {
    console.error("Attività non leggibili", err);
    return null;
  }
}

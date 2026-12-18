// Lettura delle attività con il loro collegamento (scheda e/o ordine), per app e connettore MCP.
// Solo letture: le scritture passano dalle API /api/attivita.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ordiniOrderApp } from "@/lib/orderApp";
import { perScadenza, type AttivitaVista, type StatoAttivita } from "@/lib/attivita";
import { datiCoseDaFare } from "@/lib/dashboard";
import type { AzioneCdf, OrdineCdf } from "@/lib/coseDaFare";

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
        automatica: r.automatica,
        riepilogo: r.riepilogo,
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

/**
 * Tutto quello che serve alla lista Cose da fare: attività aperte, ordini in lavorazione con le
 * consegne, cose calcolate dall'app e ordini a cui collegare una nuova attività. Solo letture.
 * Se l'Order App non risponde restano le attività scritte a mano.
 */
export async function caricaCoseDaFare() {
  // Prima la produzione: allinea le attività automatiche (etichette, accessori) che l'elenco poi legge.
  const prod = await datiCoseDaFare().catch((err) => {
    console.error("Produzione non leggibile per Cose da fare", err);
    return null;
  });
  const attivita = await elencoAttivitaSicuro();
  const ordini: OrdineCdf[] = (prod?.ordiniVista ?? []).map((o) => ({
    id: o.id, cliente: o.cliente, consegna: o.consegna, giorni: o.giorni, capi: o.capi,
    avanzamento: o.avanzamentoFasi.tempo?.chiuso ? "" : o.avanzamentoFasi.riepilogo,
  }));
  const azioni: AzioneCdf[] = (prod?.azioni ?? []).map((a) => ({
    tipo: a.tipo, testo: a.testo, dettaglio: a.dettaglio, href: a.href, urgenza: a.urgenza, ordineId: a.ordineId ?? null, fermo: a.fermo ?? null,
  }));
  // Nuova attività: prima gli ordini in lavorazione, poi gli altri ancora vivi (es. consegna parziale, preventivi).
  const inLavorazione = new Set(ordini.map((o) => o.id));
  const ordiniScelta = [
    ...ordini.map((o) => ({ id: o.id, cliente: o.cliente })),
    ...(prod?.ordini ?? [])
      .filter((o) => !o.perso && o.stato !== "ANNULLATO" && !inLavorazione.has(o.id))
      .map((o) => ({ id: o.id, cliente: o.cliente })),
  ];
  // Order App giù: almeno gli ordini che hanno già attività.
  for (const a of attivita ?? []) {
    if (a.ordineId && !ordiniScelta.some((o) => o.id === a.ordineId)) ordiniScelta.push({ id: a.ordineId, cliente: a.cliente ?? a.ordineId });
  }
  return { attivita, ordini, azioni, ordiniScelta, produzioneOk: !!prod && prod.ordini.length > 0 };
}

import { prisma } from "@/lib/prisma";
import { ordiniOrderApp } from "@/lib/orderApp";
import { capiAcquisto, riepilogoAcquisti, type SchedaAcquisto } from "@/lib/approvvigionamento";
import { schedaAcquisto } from "@/lib/approvvigionamentoServer";
import { riepilogoScheda, vociScheda } from "@/lib/costiScheda";
import { confrontoTessuto, marginiVendita, previstoPerCapo, riepilogoConsuntivo, type FabbisognoTessuto } from "@/lib/consuntivo";
import { chiaveParte, statoReferenza } from "@/lib/referenze";
import { TIPI_COSTO_DB } from "@/lib/utils";

/**
 * Fasi segnate complete. Letta a parte e senza far cadere la pagina: se la migrazione non è
 * ancora stata applicata al database la colonna non c'è, e il consuntivo funziona come prima.
 */
export async function leggiFasiComplete(ordineId: string): Promise<string[] | null> {
  try {
    const r = await prisma.consuntivoOrdine.findUnique({ where: { ordineOrderAppId: ordineId }, select: { fasiComplete: true } });
    const v = r?.fasiComplete ? JSON.parse(r.fasiComplete) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch (err) {
    console.error("Consuntivo: fasi complete non lette", ordineId, err);
    return null;
  }
}

/** Spese, previsto dalle schede e stato di chiusura del consuntivo di un ordine dell'Order App. */
export async function consuntivoOrdine(ordineId: string) {
  const [schedeRows, materiali, spese, chiusura, ordini] = await Promise.all([
    prisma.scheda.findMany({
      where: { ordineOrderAppId: ordineId, tipo: { notIn: TIPI_COSTO_DB } },
      include: { cliente: { select: { nome: true } } },
    }),
    prisma.materiale.findMany(),
    prisma.spesaOrdine.findMany({ where: { ordineOrderAppId: ordineId }, orderBy: [{ data: "desc" }, { createdAt: "desc" }] }),
    prisma.consuntivoOrdine.findUnique({ where: { ordineOrderAppId: ordineId }, select: { chiusoIl: true } }),
    ordiniOrderApp(),
  ]);
  const ordine = ordini.find((o) => o.id === ordineId) ?? null;
  const fasiComplete = await leggiFasiComplete(ordineId);
  // Stessi capi dell'approvvigionamento: taglie della scheda, o capi dell'ordine come stima.
  const acquisti: SchedaAcquisto[] = [];
  // Costo per capo di ogni articolo dell'ordine per parte: serve al margine di ogni kit.
  const costoPerArticolo = new Map<string, number>();
  const schede = schedeRows.flatMap((s) => {
    const acq = schedaAcquisto(s, ordine);
    if (acq.esclusa) return [];
    acquisti.push(acq);
    const { capi, stimati } = capiAcquisto(acq);
    const costi = riepilogoScheda(s, materiali);
    const stato = statoReferenza(s, ordine?.referenze ?? null);
    if (stato.tipo === "collegata" && costi.totale > 0)
      for (const id of stato.referenza.ids) costoPerArticolo.set(chiaveParte(id, stato.parte), costi.totale);
    return [{ ...s, capi, stimati, costi }];
  });
  // Costo previsto di ogni referenza con il dettaglio per voce, come nella scheda: per una lettura rapida.
  const referenze = schede
    .map((s) => {
      const voci = vociScheda(s, materiali, s.capi);
      return {
        id: s.id, codice: s.codice, codiceModello: s.codiceModello, nomeArticolo: s.nomeArticolo, produttore: s.produttore,
        capi: s.capi, stimati: s.stimati, voci, costoCapo: s.costi.totale, totale: s.costi.totale * s.capi,
      };
    })
    .sort((a, b) => b.totale - a.totale);

  // Tessuto che si prevedeva di comprare, per unità: serve solo se le spese hanno la quantità.
  const fabbisogno: FabbisognoTessuto[] = [];
  for (const r of riepilogoAcquisti(acquisti, materiali).fornitori.flatMap((g) => g.righe)) {
    const a = r.acquisto;
    if (!a || a.unita === "pz") continue;
    let f = fabbisogno.find((x) => x.unita === a.unita);
    if (!f) fabbisogno.push(f = { unita: a.unita, netto: 0, daComprare: 0, listino: 0, quantitaListino: 0 });
    f.netto += a.netto;
    f.daComprare += a.daComprare;
    if (a.stima != null) { f.listino += a.stima; f.quantitaListino += a.daComprare; }
  }

  return {
    ordineId,
    ordine,
    cliente: ordine?.cliente ?? schedeRows.find((s) => s.cliente)?.cliente?.nome ?? null,
    nSchede: schede.length,
    capiStimati: schede.some((s) => s.stimati && s.capi > 0),
    spese,
    chiusoIl: chiusura?.chiusoIl ?? null,
    riepilogo: riepilogoConsuntivo(schede, spese, !!chiusura?.chiusoIl, ordine?.vendita.imponibile ?? 0, fasiComplete ?? []),
    /** null = colonna non ancora nel database: la spunta delle fasi non si può usare. */
    fasiAttive: fasiComplete !== null,
    /** Vendita dell'ordine come nell'Order App, null se l'Order App non risponde. */
    vendita: ordine?.vendita ?? null,
    margini: ordine ? marginiVendita(ordine.vendita, (id, parte) => costoPerArticolo.get(chiaveParte(id, parte)) ?? null) : [],
    tessuto: confrontoTessuto(spese, fabbisogno),
    referenze,
  };
}

/**
 * Conto di alcune referenze dell'ordine: per ognuna capi e costo per capo diviso per fase (il previsto
 * del consuntivo). Serve a pagare il fasonista solo per gli articoli consegnati.
 */
export async function contoSelezione(ordineId: string, ids: string[]) {
  const [schedeRows, materiali, ordini] = await Promise.all([
    prisma.scheda.findMany({ where: { id: { in: ids }, ordineOrderAppId: ordineId, tipo: { notIn: TIPI_COSTO_DB } } }),
    prisma.materiale.findMany(),
    ordiniOrderApp(),
  ]);
  const ordine = ordini.find((o) => o.id === ordineId) ?? null;
  const cliente = ordine?.cliente
    ?? (await prisma.scheda.findFirst({ where: { ordineOrderAppId: ordineId, clienteId: { not: null } }, select: { cliente: { select: { nome: true } } } }))?.cliente?.nome
    ?? null;
  // Stesso ordine della selezione, così l'elenco si legge come nella lista.
  const articoli = ids.flatMap((id) => {
    const s = schedeRows.find((x) => x.id === id);
    if (!s) return [];
    const acq = schedaAcquisto(s, ordine);
    const { capi, stimati } = capiAcquisto(acq);
    const costi = riepilogoScheda(s, materiali);
    return [{
      id: s.id, codice: s.codice, codiceModello: s.codiceModello, nomeArticolo: s.nomeArticolo, produttore: s.produttore,
      capi, stimati, esclusa: acq.esclusa ?? null,
      perCapo: previstoPerCapo({ capi, costi, costoTaglio: s.costoTaglio, costoCucitura: s.costoCucitura, costoStampa: s.costoStampa, costoRicamo: s.costoRicamo, costoLavorazione: s.costoLavorazione }),
    }];
  });
  return { ordine, cliente, articoli };
}

export type ArticoloConto = Awaited<ReturnType<typeof contoSelezione>>["articoli"][number];

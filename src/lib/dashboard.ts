// Dashboard operativa: cosa c'è da fare adesso e cosa sta per scadere, ordine per ordine.
// Ordini "in lavorazione" = confermati, in produzione o consegnati in parte nell'Order App; i preventivi stanno a parte
// e non entrano né nei conteggi né nel tessuto da comprare.

import { prisma } from "@/lib/prisma";
import { ordiniOrderApp, type OrdineOrderApp } from "@/lib/orderApp";
import { capiAcquisto, riepilogoAcquisti } from "@/lib/approvvigionamento";
import { schedaAcquisto, etichettatoreColori } from "@/lib/approvvigionamentoServer";
import { salvaRicollegamenti, salvaFasiAcquistati, salvaConsegneSpedite } from "@/lib/clientiOrderApp";
import { statoReferenza, capiScheda, taglieDiverse, chiaveParte, parteCoperta, partiReferenza, quotaReferenza, datiForm } from "@/lib/referenze";
import { inLavorazione, nomeReferenza, referenzaSpedita } from "@/lib/orderApp";
import { riepilogoScheda } from "@/lib/costiScheda";
import { CATEGORIE, MARGINE_MINIMO, TIPI_COSTO_DB } from "@/lib/utils";
import { pianoProduzione } from "@/lib/produzione";
import { statiFornitore } from "@/lib/ordineFornitore";
import { sincronizzaAttivitaAutomatiche } from "@/lib/attivitaAutomaticheServer";
import { GIORNI_SOLLECITO, avanzamento, fasiAcquistato, fasiSpedita, leggiFasi, riepilogoFasi, tempoOrdine } from "@/lib/fasi";

/** Preavviso quando l'ordine non ne indica uno. */
const PREAVVISO_DEFAULT = 7;

function parseJson<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

/** Giorni da oggi alla consegna (gg/mm/aaaa); negativo se passata, null se manca. */
export function giorniAllaConsegna(data: string | null, oggi = new Date()) {
  const m = data?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const consegna = Date.UTC(+m[3], +m[2] - 1, +m[1]);
  const inizio = Date.UTC(oggi.getFullYear(), oggi.getMonth(), oggi.getDate());
  return Math.round((consegna - inizio) / 86_400_000);
}

export type Urgenza = "scaduto" | "preavviso" | "ok" | "senza-data";

export interface AzioneDaFare {
  tipo: "fornitore" | "senza-scheda" | "da-collegare" | "orfana" | "taglie" | "consumi" | "prezzo" | "materiale" | "ritardo" | "fermo";
  testo: string;
  dettaglio: string;
  href: string;
  urgenza: Urgenza;
  /** Ordine a cui si riferisce (assente per i materiali). */
  ordineId?: string;
  /** Solo per i "fermo": articolo, dove è fermo e da quanti giorni (per raggruppare i solleciti). */
  fermo?: { articolo: string; stato: string; giorni: number };
}

const PESO_URGENZA: Record<Urgenza, number> = { scaduto: 0, preavviso: 1, ok: 2, "senza-data": 3 };
const perUrgenza = (a: AzioneDaFare, b: AzioneDaFare) => PESO_URGENZA[a.urgenza] - PESO_URGENZA[b.urgenza];

const capiAcquistatiTesto = (rr: { capi: number | null; linea: string | null; descrizione: string | null; categoria: string | null }[]) => {
  const capi = rr.reduce((t, r) => t + (r.capi ?? 0), 0);
  const linee = [...new Set(rr.map((r) => r.linea ?? "LS24"))].join(", ");
  const nomi = articoliAcquistati(rr).join(", ");
  return `${capi ? `${capi} capi ${linee}` : `i capi ${linee}`}${nomi ? ` (${nomi})` : ""}`;
};

/** Nomi dei capi comprati già fatti, senza ripetizioni: dicono a cosa si riferisce l'ordine al fornitore. */
const articoliAcquistati = (rr: { descrizione: string | null; categoria: string | null }[]) =>
  [...new Set(rr.map((r) => nomeReferenza(r)).filter(Boolean))];

/**
 * Schede esecutive di articoli già spediti dall'Order App (anche in ordini ormai CONSEGNATO): la fase di consegna
 * si chiude il giorno della spedizione, così la scheda risulta "Consegnato" senza segnarlo a mano.
 * Aggiorna le fasi in memoria (la vista è subito giusta) e restituisce le schede da salvare.
 */
function consegneSpedite(ordini: OrdineOrderApp[], schede: { id: string; stato: string; fasi: string | null; ordineOrderAppId: string | null; articoloOrderAppId: string | null; firmaOrderApp?: string | null; genere?: string | null }[]) {
  const perId = new Map(ordini.filter((o) => Object.keys(o.spedizioni).length).map((o) => [o.id, o]));
  const daSalvare: { id: string; fasi: ReturnType<typeof leggiFasi> }[] = [];
  for (const s of schede) {
    const o = s.ordineOrderAppId ? perId.get(s.ordineOrderAppId) : undefined;
    if (!o || s.stato !== "esecutiva") continue;
    const ref = statoReferenza(s, o.referenze);
    if (ref.tipo !== "collegata") continue;
    const spedita = referenzaSpedita(o, ref.referenza);
    if (!spedita) continue;
    const fasi = leggiFasi(s.fasi);
    const base = ref.referenza.acquistato ? fasiAcquistato(fasi) ?? fasi : fasi;
    const nuove = fasiSpedita(base, spedita);
    if (!nuove) continue;
    s.fasi = JSON.stringify(nuove);
    daSalvare.push({ id: s.id, fasi: nuove });
  }
  return daSalvare;
}

/**
 * Ordini in lavorazione con le loro schede: avanzamento, cose da fare, solleciti.
 * È la parte comune a Dashboard e Home del telefono, così i numeri sono gli stessi; non tocca i materiali.
 */
async function ordiniInLavorazione(salva = true, attivita = salva) {
  const [ordini, schedeRows] = await Promise.all([
    ordiniOrderApp(),
    prisma.scheda.findMany({ where: { tipo: { notIn: TIPI_COSTO_DB } }, orderBy: { updatedAt: "desc" } }),
  ]);

  const consegne = consegneSpedite(ordini, schedeRows);

  const attivi = ordini
    // Tutti gli articoli spediti: è consegnato anche se nell'Order App lo stato è rimasto indietro.
    .filter(inLavorazione)
    .map((o) => ({ o, giorni: giorniAllaConsegna(o.consegna) }))
    // Prima chi consegna prima; senza data in fondo.
    .sort((a, b) => (a.giorni ?? Infinity) - (b.giorni ?? Infinity));
  const preventivi = ordini.filter((o) => !o.perso && o.stato === "PREVENTIVO");
  const attiviIds = new Set(attivi.map((a) => a.o.id));
  // Ordini al fornitore dei capi LS24; null = tabella non leggibile: niente spunte né avvisi.
  const fornitori = await statiFornitore(attivi.filter(({ o }) => o.referenze.some((r) => r.acquistato)).map(({ o }) => o.id));

  const azioni: AzioneDaFare[] = [];
  const ricollegamenti: Parameters<typeof salvaFasiAcquistati>[0] = [];
  const schedeAttive: { s: (typeof schedeRows)[number]; ordine: OrdineOrderApp }[] = [];

  const ordiniVista = attivi.map(({ o, giorni }) => {
    const primaAzione = azioni.length;
    const preavviso = o.preavviso ?? PREAVVISO_DEFAULT;
    const urgenza: Urgenza = giorni === null ? "senza-data" : giorni < 0 ? "scaduto" : giorni <= preavviso ? "preavviso" : "ok";
    const mie = schedeRows.filter((s) => s.ordineOrderAppId === o.id);
    const conStato = mie.map((s) => ({ s, ref: statoReferenza(s, o.referenze) }));
    ricollegamenti.push(...conStato.map(({ s, ref }) => ({ id: s.id, fasi: s.fasi, stato: ref })));
    const valide = conStato.filter((x) => x.ref.tipo !== "non-piu-nell-ordine");
    valide.forEach(({ s }) => schedeAttive.push({ s, ordine: o }));

    // Una scheda per parte di referenza: adulto, e bambino quando ci sono taglie bambino.
    const chiavi = conStato.flatMap(({ s, ref }) => ref.tipo === "collegata" ? [chiaveParte(s.articoloOrderAppId!, ref.parte)] : []);
    // Articoli comprati già fatti (LS24): la scheda è facoltativa (serve solo se la stampa la fai tu).
    const prodotte = o.referenze.filter((r) => !r.acquistato);
    const acquistate = o.referenze.filter((r) => r.acquistato);
    const soloAcquistati = prodotte.length === 0 && acquistate.length > 0;
    const necessarie = prodotte.flatMap((r) => partiReferenza(r).map((p) => ({ r, p })));
    const scoperte = necessarie.filter(({ r, p }) => !parteCoperta(r, p, chiavi));
    // Parti di capi acquistati ancora senza scheda stampa (facoltativa: serve se la stampa la fai tu).
    const stampaMancanti = acquistate.flatMap((r) => partiReferenza(r).map((p) => ({ r, p }))).filter(({ r, p }) => !parteCoperta(r, p, chiavi));
    const stampaDaFare = stampaMancanti.length;
    // La prossima scheda stampa già pronta da creare (iPhone: un tocco), come la precompila il form da computer.
    const prossima = stampaMancanti[0];
    const stampa = prossima ? (() => {
      const base = { nomeArticolo: "", categoria: "", genere: "Unisex" };
      const taglie = quotaReferenza(prossima.r, prossima.p).taglie;
      return {
        ...base, ...datiForm(base, prossima.r, prossima.p, CATEGORIE),
        articoloOrderAppId: prossima.r.id, ...(taglie ? { quantitaTaglia: taglie } : {}),
      };
    })() : null;
    const daCollegare = conStato.filter((x) => x.ref.tipo === "da-collegare");
    const orfane = conStato.filter((x) => x.ref.tipo === "non-piu-nell-ordine");
    // Bambino mancante accanto a un adulto già fatto: si crea dalla scheda adulto, che ha il pulsante.
    const bambiniDaFare = scoperte.flatMap(({ r, p }) => {
      const adulto = p === "bambino" ? conStato.find(({ s, ref }) => ref.tipo === "collegata" && ref.parte === "adulto" && r.ids.includes(s.articoloOrderAppId!)) : undefined;
      return adulto ? [{ r, adulto: adulto.s }] : [];
    });
    // Le schede non ancora collegate coprono probabilmente qualcosa: non le conto come mancanti.
    const senzaScheda = Math.max(0, scoperte.length - bambiniDaFare.length - daCollegare.length);
    const conTaglie = necessarie.filter(({ r }) => r.taglie).length;
    const provvisorio = valide.some(({ s, ref }) => capiScheda(parseJson(s.quantitaTaglia, {}), ref.tipo === "collegata" ? ref.referenza : null).stimati);
    const capi = o.referenze.reduce((t, r) => t + (r.capi ?? 0), 0);
    const capiAcquistati = acquistate.reduce((t, r) => t + (r.capi ?? 0), 0);
    const chi = `${o.cliente} · ${o.id}`;
    const fornitore = acquistate.length && fornitori ? fornitori.get(o.id) ?? { ordinatoIl: null, arrivatoIl: null } : null;

    // Capi LS24 ancora da ordinare con la consegna dentro il preavviso (o passata): rischio di sforare.
    if (fornitore && !fornitore.ordinatoIl && (urgenza === "scaduto" || urgenza === "preavviso"))
      azioni.push({ tipo: "fornitore", testo: `Ordina al fornitore ${capiAcquistatiTesto(acquistate)}`, dettaglio: chi, href: "/dashboard#ordini", urgenza });

    if (senzaScheda > 0)
      azioni.push({ tipo: "senza-scheda", testo: `${senzaScheda} ${senzaScheda === 1 ? "referenza" : "referenze"} senza scheda`, dettaglio: chi, href: `/schede/nuova?ordine=${encodeURIComponent(o.id)}`, urgenza });
    for (const { r, adulto } of bambiniDaFare)
      azioni.push({ tipo: "senza-scheda", testo: `Manca la scheda Bambino di ${nomeReferenza(r) || adulto.nomeArticolo}`, dettaglio: chi, href: `/schede/${adulto.id}`, urgenza });
    for (const { s } of daCollegare)
      azioni.push({ tipo: "da-collegare", testo: `Collega ${s.nomeArticolo} alla sua referenza`, dettaglio: chi, href: `/schede/${s.id}`, urgenza });
    for (const { s } of orfane)
      azioni.push({ tipo: "orfana", testo: `${s.nomeArticolo} non è più nell'ordine`, dettaglio: chi, href: `/schede/${s.id}`, urgenza });
    for (const { s, ref } of valide) {
      if (ref.tipo === "collegata" && ref.referenza.taglie && taglieDiverse(parseJson(s.quantitaTaglia, {}), ref.referenza.taglie))
        azioni.push({ tipo: "taglie", testo: `Taglie arrivate per ${s.nomeArticolo}`, dettaglio: chi, href: `/schede/${s.id}`, urgenza });
      // Articolo comprato già fatto: niente tessuto, i consumi non servono.
      const acquistato = ref.tipo === "collegata" && ref.referenza.acquistato;
      if (!acquistato && !parseJson<unknown[]>(s.consumoMateriale, []).length)
        azioni.push({ tipo: "consumi", testo: `${s.nomeArticolo}: mancano i consumi`, dettaglio: `${chi} · tessuto e costo non calcolabili`, href: `/schede/${s.id}#sez-costi`, urgenza });
    }
    // Il prezzo è del kit, nell'Order App: senza, il consuntivo non ha ricavo né margine.
    if (o.vendita.imponibile <= 0)
      azioni.push({ tipo: "prezzo", testo: "Mancano i prezzi nell'Order App", dettaglio: `${chi} · margine non calcolabile`, href: `/schede/ordine/${encodeURIComponent(o.id)}/consuntivo`, urgenza });

    // Tempi di produzione: dalla ricezione delle taglie (o dalla partenza scritta a mano) più i giorni lavorativi.
    // Ordine di soli capi comprati: niente tempi di produzione né ritardi calcolati su quelli.
    const produzione = soloAcquistati ? null : pianoProduzione({
      ricezione: o.ricezioneTaglie, inizioManuale: o.inizioProduzione, giorni: o.giorniProduzione, consegna: o.consegna,
    });
    if (produzione && produzione.ritardo !== null && produzione.ritardo > 0)
      azioni.push({ tipo: "ritardo", testo: `Pronto ${produzione.ritardo} ${produzione.ritardo === 1 ? "giorno" : "giorni"} dopo la consegna promessa`, dettaglio: chi, href: "/dashboard#ordini", urgenza: urgenza === "ok" || urgenza === "senza-data" ? "preavviso" : urgenza });

    // Articoli fermi da più di una settimana nella stessa fase (o tra una fase e l'altra): da sollecitare.
    for (const { s } of valide.filter(({ s }) => s.stato === "esecutiva")) {
      const a = avanzamento(leggiFasi(s.fasi));
      if ((a.situazione !== "corso" && a.situazione !== "attesa") || (a.giorni ?? 0) < GIORNI_SOLLECITO) continue;
      azioni.push({
        tipo: "fermo",
        testo: a.situazione === "corso" && a.inCorso!.id === "consegna"
          ? `Da consegnare: ${s.nomeArticolo} pronto da ${a.giorni} giorni`
          : a.situazione === "corso"
          ? `Sollecita: ${s.nomeArticolo} in ${a.inCorso!.label.toLowerCase()} da ${a.giorni} giorni`
          : `${s.nomeArticolo} ferma da ${a.giorni} giorni tra una fase e l'altra`,
        dettaglio: [chi, s.produttore].filter(Boolean).join(" · "),
        href: `/schede/${s.id}`,
        urgenza: urgenza === "ok" || urgenza === "senza-data" ? "preavviso" : urgenza,
        fermo: { articolo: s.nomeArticolo, stato: a.situazione === "corso" ? a.inCorso!.breve : "Tra due fasi", giorni: a.giorni ?? 0 },
      });
    }

    for (const a of azioni.slice(primaAzione)) a.ordineId = o.id;

    // Avanzamento reale dalle fasi delle schede esecutive: tempo trascorso (o impiegato) e dove sono i capi.
    const fasiEsecutive = valide.filter(({ s }) => s.stato === "esecutiva").map(({ s }) => leggiFasi(s.fasi));
    const bozze = valide.filter(({ s }) => s.stato !== "esecutiva").length;
    const avanzamentoFasi = {
      tempo: tempoOrdine(fasiEsecutive, bozze === 0 && senzaScheda + bambiniDaFare.length === 0),
      riepilogo: riepilogoFasi(fasiEsecutive),
    };

    return {
      id: o.id, cliente: o.cliente, stato: o.stato, consegna: o.consegna, giorni, preavviso, urgenza, produzione, avanzamentoFasi,
      referenze: necessarie.length, coperte: necessarie.length - scoperte.length + Math.min(daCollegare.length, scoperte.length), senzaScheda: senzaScheda + bambiniDaFare.length,
      esecutive: valide.filter(({ s }) => s.stato === "esecutiva").length,
      bozze,
      conTaglie, provvisorio, capi, orfane: orfane.length,
      acquistati: { referenze: acquistate.length, capi: capiAcquistati, linee: [...new Set(acquistate.map((r) => r.linea ?? "LS24"))], articoli: articoliAcquistati(acquistate) },
      soloAcquistati,
      stampaDaFare,
      stampa,
      schede: valide.length,
      fornitore,
    };
  });

  // Il connettore MCP legge e basta (salva = false): i ricollegamenti li fa l'app alla prossima apertura.
  if (salva) await Promise.all([salvaRicollegamenti(ricollegamenti), salvaFasiAcquistati(ricollegamenti), salvaConsegneSpedite(consegne)]);
  // Etichette da stampare e accessori da comprare: attività aperte o aggiornate su ogni ordine in lavorazione.
  if (attivita) await sincronizzaAttivitaAutomatiche(attivi.map(({ o }) => o), schedeRows);
  return { ordini, schedeRows, attiviIds, preventivi, ordiniVista, azioni, schedeAttive };
}

/** Home del telefono: solo ordini e solleciti, senza caricare materiali, colori e margini. */
export async function datiHomeMobile() {
  const { ordiniVista, azioni } = await ordiniInLavorazione();
  return { ordini: ordiniVista, solleciti: azioni.filter((a) => a.tipo === "fermo" || a.tipo === "fornitore").sort(perUrgenza) };
}

/**
 * Cose da fare: ordini in lavorazione e cose calcolate dall'app (solleciti, schede mancanti…), senza
 * materiali e margini. Aprire la lista non cambia nessuna scheda (salva = false).
 */
export async function datiCoseDaFare() {
  // Non tocca le schede, ma allinea le attività automatiche: sono parte della lista.
  const { ordini, ordiniVista, azioni } = await ordiniInLavorazione(false, true);
  return { ordini, ordiniVista, azioni: azioni.sort(perUrgenza) };
}

export async function datiDashboard({ salva = true }: { salva?: boolean } = {}) {
  const [base, materiali, voci] = await Promise.all([
    ordiniInLavorazione(salva),
    prisma.materiale.findMany(),
    prisma.coloreFornitore.findMany(),
  ]);
  const { ordini, schedeRows, attiviIds, preventivi, ordiniVista, azioni, schedeAttive } = base;

  // Tessuto su tutti gli ordini in lavorazione: stesso calcolo della pagina Acquisti, sommato.
  const acquisti = riepilogoAcquisti(schedeAttive.map(({ s, ordine }) => schedaAcquisto(s, ordine)), materiali);
  const etichetta = etichettatoreColori(materiali, voci);
  const tessuto = {
    ...acquisti,
    fornitori: acquisti.fornitori.map((g) => ({ ...g, righe: g.righe.map(etichetta) })),
    provvisorio: acquisti.referenze.some((d) => d.stimati),
  };
  // Materiali che impediscono il conto: dove intervenire nell'anagrafica.
  const visti = new Set<string>();
  for (const r of tessuto.fornitori.flatMap((g) => g.righe)) {
    if (visti.has(r.materiale.id) || (r.acquisto && r.acquisto.stima != null)) continue;
    visti.add(r.materiale.id);
    azioni.push({
      tipo: "materiale",
      testo: `${r.materiale.nome}: ${!r.acquisto ? "mancano peso e altezza" : "manca il prezzo"}`,
      dettaglio: !r.acquisto ? "servono per passare da metri a kg" : "la stima d'acquisto lo esclude",
      href: `/materiali/${r.materiale.id}/modifica`,
      urgenza: "ok",
    });
  }
  azioni.sort(perUrgenza);

  // Ordini in lavorazione con margine previsto sotto il minimo: ricavo dall'Order App (prezzi dei kit)
  // contro il costo previsto delle schede, come nel consuntivo.
  const margini = ordini
    .filter((o) => attiviIds.has(o.id) && o.vendita.imponibile > 0)
    .flatMap((o) => {
      let costo = 0;
      for (const s of schedeRows.filter((x) => x.ordineOrderAppId === o.id)) {
        const acq = schedaAcquisto(s, o);
        if (acq.esclusa) continue;
        costo += capiAcquisto(acq).capi * riepilogoScheda(s, materiali).totale;
      }
      if (costo <= 0) return [];
      const ricavo = o.vendita.imponibile;
      return [{ id: o.id, cliente: o.cliente, ricavo, costo, margine: ((ricavo - costo) / ricavo) * 100 }];
    })
    .filter((m) => m.margine < MARGINE_MINIMO)
    .sort((a, b) => a.margine - b.margine);

  return {
    ordini: ordiniVista,
    // Un preventivo senza schede porta a crearne una (già sull'ordine), non a un elenco vuoto.
    preventivi: preventivi.map((o) => ({
      id: o.id, cliente: o.cliente, data: o.data, referenze: o.referenze.length,
      schede: schedeRows.filter((s) => s.ordineOrderAppId === o.id).length,
    })),
    azioni,
    tessuto,
    margini,
    orderAppOk: ordini.length > 0,
  };
}

export type DatiDashboard = Awaited<ReturnType<typeof datiDashboard>>;

// Tool del connettore MCP (solo lettura). Ogni tool restituisce un testo leggibile per la chat:
// i numeri vengono dalle stesse funzioni di Dashboard, Acquisti e Consuntivo dell'app.

import { prisma } from "@/lib/prisma";
import { datiDashboard } from "@/lib/dashboard";
import { ordiniOrderApp, type OrdineOrderApp } from "@/lib/orderApp";
import { acquistiOrdine } from "@/lib/approvvigionamentoServer";
import { consuntivoOrdine } from "@/lib/consuntivoServer";
import { riepilogoScheda } from "@/lib/costiScheda";
import { prezzoListino } from "@/lib/materiali";
import { FASI_PRODUZIONE, avanzamento, leggiFasi, statoFase } from "@/lib/fasi";
import { TIPI_COSTO_DB, MARGINE_MINIMO } from "@/lib/utils";
import { elencoAttivita } from "@/lib/attivitaServer";
import { coloriSecondariLista, etichetteColori, leggiColoriPersonalizzazione, testoDestinazioni } from "@/lib/colori";
import { etichettaStato, giorniAllaScadenza, nelFiltro, oggiIso, type AttivitaVista } from "@/lib/attivita";

export class ErroreUtente extends Error {}

const SOLA_LETTURA = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const ORDINE = { type: "string", description: "Codice ordine dell'Order App (es. DU-2026-1625), anche solo il numero finale (1625), o il nome del club." };

export const TOOLS = [
  {
    name: "panoramica",
    title: "Panoramica produzione",
    description: "Ordini in lavorazione (confermati, in produzione o consegnati in parte) con consegna, urgenza e avanzamento delle fasi; attività aperte (per oggi, prossime, senza data); cose da fare in ordine di urgenza; ordini con margine previsto sotto il minimo; preventivi; tessuto da comprare per fornitore.",
    inputSchema: { type: "object", properties: {} },
    annotations: SOLA_LETTURA,
  },
  {
    name: "cerca_schede",
    title: "Cerca schede",
    description: "Cerca schede di produzione e articoli di costo per codice scheda, nome articolo, cliente, codice cartamodello, produttore o ordine. Senza filtri restituisce le più recenti.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Testo libero: codice, nome articolo, club, cartamodello, produttore." },
        ordine: ORDINE,
        stato: { type: "string", enum: ["bozza", "esecutiva"] },
        tipo: { type: "string", enum: ["produzione", "costo"], description: "produzione = schede degli ordini; costo = articoli di costo/preventivo." },
      },
    },
    annotations: SOLA_LETTURA,
  },
  {
    name: "leggi_scheda",
    title: "Leggi scheda",
    description: "Scheda completa: articolo, tessuti e colori, materiali con consumi, loghi, taglie, fasi di produzione, fornitori e costo per capo con margine.",
    inputSchema: { type: "object", properties: { scheda: { type: "string", description: "Codice della scheda o id restituito da cerca_schede." } }, required: ["scheda"] },
    annotations: SOLA_LETTURA,
  },
  {
    name: "acquisti_ordine",
    title: "Acquisti di un ordine",
    description: "Tessuti e materiali da comprare per un ordine, raggruppati per fornitore, con quantità (scarto compreso) e spesa stimata. Elenca anche le schede escluse dal calcolo e il motivo.",
    inputSchema: { type: "object", properties: { ordine: ORDINE }, required: ["ordine"] },
    annotations: SOLA_LETTURA,
  },
  {
    name: "consuntivo_ordine",
    title: "Consuntivo di un ordine",
    description: "Previsto dalle schede contro speso registrato, fase per fase, con ricavo dall'Order App, margine previsto e reale, e stato di chiusura del consuntivo.",
    inputSchema: { type: "object", properties: { ordine: ORDINE }, required: ["ordine"] },
    annotations: SOLA_LETTURA,
  },
  {
    name: "cerca_materiali",
    title: "Cerca materiali",
    description: "Anagrafica di tessuti e accessori: fornitore, codice, composizione, peso, altezza e prezzo di listino. Senza query li elenca tutti.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Nome, fornitore, codice o tipo." } } },
    annotations: SOLA_LETTURA,
  },
  {
    name: "cerca_modelli",
    title: "Cerca cartamodelli",
    description: "Archivio dei cartamodelli del modellista (codice, descrizione, categoria, fascia) con quante schede li usano. Senza query li elenca tutti.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Codice (es. DUSP 09), descrizione o categoria." } } },
    annotations: SOLA_LETTURA,
  },
  {
    name: "attivita",
    title: "Attività di produzione",
    description: "Promemoria scritti a mano su schede e ordini (es. portare materiale al fasonista, verificare un rimborso): titolo, nota, stato (Da fare, In attesa, Completata), scadenza e a quale ordine o scheda si riferiscono. Senza filtri: tutte le aperte, comprese quelle senza data. Sola lettura: si creano e si completano dall'app.",
    inputSchema: {
      type: "object",
      properties: {
        ordine: { ...ORDINE, description: `${ORDINE.description} Include le attività delle schede di quell'ordine.` },
        scheda: { type: "string", description: "Codice o id di una scheda." },
        stato: { type: "string", enum: ["aperte", "da_fare", "in_attesa", "completate", "tutte"], description: "Predefinito: aperte (da fare + in attesa)." },
        scadenza: { type: "string", enum: ["tutte", "oggi", "scadute", "prossimi_7_giorni", "future", "senza_data"], description: "oggi = scadute o in scadenza oggi; prossimi_7_giorni = da oggi a 7 giorni (scadute escluse). Predefinito: tutte, comprese quelle senza data." },
      },
    },
    annotations: SOLA_LETTURA,
  },
] as const;

// ─── formattazione ──────────────────────────────────────────────

const euro = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("it-IT", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number | null | undefined, dec = 2) => (n == null ? "—" : n.toLocaleString("it-IT", { maximumFractionDigits: dec }));
const perc = (n: number | null | undefined) => (n == null ? "—" : `${n.toFixed(1).replace(".", ",")}%`);
const dataIt = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split("-").reverse().join("/") : iso || "—");
const pulisci = (s: unknown) => (typeof s === "string" ? s.trim() : "");
const norm = (s: string | null | undefined) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const contiene = (campi: (string | null | undefined)[], q: string) => {
  const parole = norm(q).split(" ").filter(Boolean);
  const testo = norm(campi.filter(Boolean).join(" | "));
  const compatto = testo.replace(/\s+/g, "");
  return parole.every((p) => testo.includes(p) || compatto.includes(p));
};
function json<T>(s: string | null | undefined, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}
const taglieTesto = (t: Record<string, number>) => {
  const voci = Object.entries(t).filter(([, q]) => q > 0);
  return voci.length ? `${voci.map(([k, q]) => `${k} ${q}`).join(", ")} (tot. ${voci.reduce((a, [, q]) => a + q, 0)})` : "—";
};

// ─── ordini ─────────────────────────────────────────────────────

/** Ordine dell'Order App da codice completo, numero finale o nome del club. Più candidati: errore con l'elenco. */
async function trovaOrdine(q: unknown): Promise<{ id: string; ordine: OrdineOrderApp | null }> {
  const testo = pulisci(q);
  if (!testo) throw new ErroreUtente("Indica l'ordine: codice (es. DU-2026-1625), numero finale o nome del club.");
  const ordini = await ordiniOrderApp();
  const t = testo.toUpperCase().replace(/\s+/g, "");
  const esatto = ordini.find((o) => o.id.toUpperCase() === t);
  if (esatto) return { id: esatto.id, ordine: esatto };
  let candidati = /^\d+$/.test(t) ? ordini.filter((o) => o.id.endsWith(`-${t}`)) : ordini.filter((o) => o.id.toUpperCase().includes(t));
  if (!candidati.length) candidati = ordini.filter((o) => contiene([o.cliente], testo) && o.stato !== "ANNULLATO" && !o.perso);
  if (candidati.length === 1) return { id: candidati[0].id, ordine: candidati[0] };
  if (candidati.length > 1)
    throw new ErroreUtente(
      `${candidati.length} ordini corrispondono a "${testo}": chiedi all'utente quale.\n` +
        candidati.slice(0, 15).map((o) => `- ${o.id} · ${o.cliente} · ${o.stato ?? "—"} · del ${o.data ?? "—"}`).join("\n"),
    );
  // L'Order App potrebbe non rispondere: se ci sono schede con quel codice, si va avanti con quelle.
  const conSchede = await prisma.scheda.findFirst({ where: { ordineOrderAppId: { equals: testo, mode: "insensitive" } }, select: { ordineOrderAppId: true } });
  if (conSchede?.ordineOrderAppId) return { id: conSchede.ordineOrderAppId, ordine: null };
  throw new ErroreUtente(`Nessun ordine trovato per "${testo}".`);
}

// ─── tool ───────────────────────────────────────────────────────

async function panoramica() {
  const d = await datiDashboard({ salva: false });
  const righe: string[] = [];
  if (!d.orderAppOk) righe.push("Attenzione: Order App non raggiungibile, ordini e preventivi potrebbero mancare.\n");

  righe.push(`ORDINI IN LAVORAZIONE (${d.ordini.length}), prima chi consegna prima:`);
  for (const o of d.ordini) {
    const consegna = o.consegna ? `consegna ${o.consegna}${o.giorni != null ? ` (${o.giorni < 0 ? `scaduta da ${-o.giorni} gg` : `tra ${o.giorni} gg`})` : ""}` : "senza data di consegna";
    const prod = o.produzione?.pronto ? ` · pronto previsto ${dataIt(o.produzione.pronto)}${o.produzione.ritardo && o.produzione.ritardo > 0 ? ` (${o.produzione.ritardo} gg di ritardo)` : ""}` : "";
    righe.push(`- ${o.id} · ${o.cliente} · ${o.stato} · ${consegna} · urgenza ${o.urgenza}${prod}`);
    righe.push(`  ${o.capi} capi · schede ${o.esecutive} esecutive + ${o.bozze} bozze · referenze coperte ${o.coperte}/${o.referenze}${o.senzaScheda ? ` · ${o.senzaScheda} senza scheda` : ""}${o.acquistati.referenze ? ` · ${o.acquistati.capi} capi acquistati (${o.acquistati.linee.join(", ")})` : ""}`);
    const fasi = [o.avanzamentoFasi.riepilogo, o.avanzamentoFasi.tempo?.testo].filter(Boolean).join(" · ");
    if (fasi) righe.push(`  Avanzamento: ${fasi}`);
    if (o.fornitore) righe.push(`  Ordine al fornitore: ${o.fornitore.ordinatoIl ? `ordinato il ${dataIt(o.fornitore.ordinatoIl)}` : "da ordinare"}${o.fornitore.arrivatoIl ? `, arrivato il ${dataIt(o.fornitore.arrivatoIl)}` : ""}`);
  }

  righe.push(...(await attivitaPanoramica()));

  righe.push(`\nCOSE DA FARE (${d.azioni.length}), per urgenza:`);
  for (const a of d.azioni) righe.push(`- [${a.urgenza}] ${a.testo} — ${a.dettaglio}`);

  righe.push(`\nMARGINE PREVISTO SOTTO IL ${MARGINE_MINIMO}%:`);
  if (!d.margini.length) righe.push("- nessun ordine");
  for (const m of d.margini) righe.push(`- ${m.id} · ${m.cliente} · ricavo ${euro(m.ricavo)} · costo previsto ${euro(m.costo)} · margine ${perc(m.margine)}`);

  righe.push(`\nPREVENTIVI APERTI (${d.preventivi.length}):`);
  for (const p of d.preventivi) righe.push(`- ${p.id} · ${p.cliente} · del ${p.data ?? "—"} · ${p.referenze} referenze · ${p.schede} schede`);

  righe.push(`\nTESSUTO DA COMPRARE (ordini in lavorazione): spesa stimata ${euro(d.tessuto.totale)}${d.tessuto.senzaPrezzo ? `, ${d.tessuto.senzaPrezzo} righe senza prezzo` : ""}${d.tessuto.provvisorio ? " (provvisorio: alcune taglie non ancora arrivate)" : ""}`);
  for (const g of d.tessuto.fornitori) {
    righe.push(`- ${g.fornitore || "Fornitore non indicato"}: ${euro(g.stima)}`);
    for (const r of g.righe)
      righe.push(`  · ${r.materiale.nome}${r.coloreEtichetta ? ` ${r.coloreEtichetta}` : ""}: ${r.acquisto ? `${num(r.acquisto.daComprare)} ${r.acquisto.unita} · ${euro(r.acquisto.stima)}` : "quantità non calcolabile (mancano peso o altezza)"}`);
  }
  return righe.join("\n");
}

async function cercaSchede(args: Record<string, unknown>) {
  const query = pulisci(args.query);
  const stato = pulisci(args.stato);
  const tipo = pulisci(args.tipo);
  const ordine = pulisci(args.ordine) ? await trovaOrdine(args.ordine) : null;

  const [schede, materiali] = await Promise.all([
    prisma.scheda.findMany({
      where: {
        ...(ordine ? { ordineOrderAppId: ordine.id } : {}),
        ...(stato ? { stato } : {}),
        ...(tipo === "costo" ? { tipo: { in: TIPI_COSTO_DB } } : tipo === "produzione" ? { tipo: { notIn: TIPI_COSTO_DB } } : {}),
      },
      orderBy: { updatedAt: "desc" },
      include: { cliente: { select: { nome: true } } },
    }),
    prisma.materiale.findMany(),
  ]);
  const trovate = query
    ? schede.filter((s) => contiene([s.codice, s.nomeArticolo, s.cliente?.nome, s.codiceModello, s.produttore, s.ordineOrderAppId, s.categoria, s.collezione, s.coloreBase], query))
    : schede;
  if (!trovate.length) return `Nessuna scheda trovata${query ? ` per "${query}"` : ""}${ordine ? ` nell'ordine ${ordine.id}` : ""}.`;

  const MAX = 40;
  const righe = trovate.slice(0, MAX).map((s) => {
    const costo = riepilogoScheda(s, materiali).totale;
    const av = s.stato === "esecutiva" && !TIPI_COSTO_DB.includes(s.tipo) ? ` · fase: ${avanzamento(leggiFasi(s.fasi)).etichetta}` : "";
    return `- ${s.codice} · ${s.nomeArticolo} · ${s.cliente?.nome ?? "senza cliente"}${s.ordineOrderAppId ? ` · ${s.ordineOrderAppId}` : ""} · ${s.stato}${TIPI_COSTO_DB.includes(s.tipo) ? " · articolo di costo" : ""}${av} · costo/capo ${euro(costo)}${s.produttore ? ` · ${s.produttore}` : ""} (id ${s.id})`;
  });
  const coda = trovate.length > MAX ? `\n…e altre ${trovate.length - MAX}: restringi la ricerca.` : "";
  return `${trovate.length} schede:\n${righe.join("\n")}${coda}`;
}

async function leggiScheda(args: Record<string, unknown>) {
  const chiave = pulisci(args.scheda);
  if (!chiave) throw new ErroreUtente("Indica il codice della scheda o il suo id.");
  const include = { cliente: true, loghi: { include: { logo: true } }, materiali: { include: { materiale: true } } } as const;
  const s =
    (await prisma.scheda.findUnique({ where: { id: chiave }, include })) ??
    (await prisma.scheda.findFirst({ where: { codice: { equals: chiave, mode: "insensitive" } }, include }));
  if (!s) throw new ErroreUtente(`Scheda "${chiave}" non trovata: usa cerca_schede.`);

  const materiali = await prisma.materiale.findMany();
  const costi = riepilogoScheda(s, materiali);
  const costoTipo = TIPI_COSTO_DB.includes(s.tipo);
  const r: string[] = [];
  const campo = (etichetta: string, v: unknown) => {
    if (v !== null && v !== undefined && v !== "") r.push(`${etichetta}: ${v}`);
  };

  r.push(`SCHEDA ${s.codice} — ${s.nomeArticolo}`);
  campo("Tipo", costoTipo ? "articolo di costo" : "produzione");
  campo("Stato", s.stato);
  campo("Versione", s.versione);
  campo("Cliente", s.cliente?.nome);
  campo("Ordine Order App", s.ordineOrderAppId);
  campo("Cartamodello", s.codiceModello);
  campo("Categoria", s.categoria);
  campo("Genere", s.genere);
  campo("Vestibilità", s.vestibilita);
  campo("Stagione", s.stagione);
  campo("Collezione", s.collezione);
  campo("Collo", s.collo);
  campo("Maniche", s.maniche);

  r.push("\nTESSUTI E COLORI");
  campo("Tessuto principale", [s.tessutoPrincipale, s.pesoTessuto, s.altezzaTessuto].filter(Boolean).join(" · "));
  campo("Tessuto secondario", [s.tessutoSecondario, s.pesoTessutoSecondario].filter(Boolean).join(" · "));
  campo("Colore base", [s.coloreBase, s.coloreBaseCodice && `cod. ${s.coloreBaseCodice}`].filter(Boolean).join(" "));
  campo("Colori secondari", coloriSecondariLista(s.coloriSecondari, s.coloriSecondariCodice).map((c) => [c.nome, c.codice && `cod. ${c.codice}`].filter(Boolean).join(" ")).join(" · "));
  campo("Colore principale personalizzazione", s.colorePrincipale);
  {
    // Colori della personalizzazione: secondario, terziario… con la loro destinazione.
    const voci = leggiColoriPersonalizzazione(s.coloreSecondario);
    const etichette = etichetteColori(s.colorePrincipale, voci.map((v) => v.colore));
    voci.forEach((v, i) => campo(`${etichette[i]} personalizzazione`, [v.colore, testoDestinazioni(v)].filter(Boolean).join(" · ")));
  }
  campo("Note specifiche", s.noteSpecifiche);

  const consumi = json<{ materialeId: string; nomeM?: string; consumoPerCapo: number; unita?: string; colore?: string | null; codiceColore?: string | null }[]>(s.consumoMateriale, []);
  if (consumi.length) {
    r.push("\nCONSUMI PER CAPO");
    for (const c of consumi) {
      const m = materiali.find((x) => x.id === c.materialeId);
      const colore = [c.colore, c.codiceColore && `cod. ${c.codiceColore}`].filter(Boolean).join(" ");
      r.push(`- ${m?.nome ?? c.nomeM ?? "materiale eliminato"}${m?.fornitore ? ` (${m.fornitore})` : ""}${colore ? ` · ${colore}` : ""}: ${num(c.consumoPerCapo, 3)} ${c.unita ?? m?.unitaMisura ?? ""}`.trimEnd());
    }
  }
  const accessori = json<{ nome: string; quantita: number; prezzoUnitario: number }[]>(s.accessori, []);
  if (accessori.length) {
    r.push("\nACCESSORI PER CAPO");
    for (const a of accessori) r.push(`- ${a.nome}: ${num(a.quantita)} × ${euro(a.prezzoUnitario)}`);
  }

  if (s.loghi.length) {
    r.push("\nLOGHI");
    for (const l of s.loghi) r.push(`- ${l.logo.nome}: ${l.posizione} · ${l.tecnica}${l.dimensione ? ` · ${l.dimensione}` : ""}${l.note ? ` · ${l.note}` : ""}`);
  }
  campo("Note personalizzazione", s.notePersonalizzazione);

  const taglie = json<Record<string, number>>(s.quantitaTaglia, {});
  r.push(`\nTAGLIE: ${taglieTesto(taglie)}`);

  r.push("\nFORNITORI");
  campo("Modellista", s.modellista);
  campo("Fornitore tessuto", s.fornitoreTessuto);
  campo("Produttore", s.produttore);

  if (!costoTipo) {
    const fasi = leggiFasi(s.fasi);
    const av = avanzamento(fasi);
    r.push(`\nPRODUZIONE: ${av.etichetta} (${av.fatte}/${av.totali} fasi fatte${av.giorni != null ? `, da ${av.giorni} gg` : ""}${av.impiegati != null ? `, ${av.impiegati} gg in tutto` : ""})`);
    for (const f of FASI_PRODUZIONE) {
      const st = statoFase(fasi[f.id]);
      const t =
        st.stato === "salta" ? "non serve" :
        st.stato === "corso" ? `in corso dal ${dataIt(st.inizio)}` :
        st.stato === "fatta" ? `fatta${st.inizio ? ` dal ${dataIt(st.inizio)}` : ""} al ${dataIt(st.fine)}` : "da fare";
      r.push(`- ${f.label}: ${t}`);
    }
    campo("Note produzione", s.noteProduzione);
    campo("Controllo qualità", s.controlloQualita);
    campo("Packaging", s.packaging);
  }

  r.push("\nCOSTO PER CAPO (prezzi attuali dei materiali)");
  r.push(`- ${costi.acquisto ? `Capo acquistato ${euro(costi.acquisto)} · ` : ""}Materiali ${euro(costi.materiali)} · Accessori ${euro(costi.accessori)} · Lavorazioni ${euro(costi.lavorazioni)} · TOTALE ${euro(costi.totale)}`);
  const lav = [["Taglio", s.costoTaglio], ["Cucitura", s.costoCucitura], ["Stampa", s.costoStampa], ["Ricamo", s.costoRicamo]].filter(([, v]) => v) as [string, number][];
  if (lav.length) r.push(`- Lavorazioni: ${lav.map(([k, v]) => `${k} ${euro(v)}`).join(" · ")}`);
  if (s.prezzoVendita) {
    const m = s.prezzoVendita > 0 && costi.totale > 0 ? ((s.prezzoVendita - costi.totale) / s.prezzoVendita) * 100 : null;
    r.push(`- Prezzo di vendita ${euro(s.prezzoVendita)} · margine ${perc(m)}${m != null && m < MARGINE_MINIMO ? ` (sotto il minimo del ${MARGINE_MINIMO}%)` : ""}`);
  }
  const campioni = json<{ nome: string; data?: string; voci: { descrizione: string; importo: number }[] }[]>(s.campioni, []);
  if (campioni.length) {
    r.push("\nCOSTI DI SVILUPPO (fuori dal costo per capo)");
    for (const c of campioni) r.push(`- ${c.nome}${c.data ? ` (${c.data})` : ""}: ${euro(c.voci.reduce((t, v) => t + (v.importo || 0), 0))}`);
  }
  campo("\nNote rapide", s.noteRapide);
  r.push(`\nAggiornata il ${s.updatedAt.toLocaleDateString("it-IT", { timeZone: "Europe/Rome" })} · id ${s.id}`);
  return r.join("\n");
}

async function acquisti(args: Record<string, unknown>) {
  const { id } = await trovaOrdine(args.ordine);
  const a = await acquistiOrdine(id);
  const r: string[] = [];
  r.push(`ACQUISTI ${id} — ${a.cliente ?? "cliente sconosciuto"} · ${a.nSchede} schede`);
  r.push(`Spesa stimata ${euro(a.riepilogo.totale)}${a.riepilogo.senzaPrezzo ? ` · ${a.riepilogo.senzaPrezzo} righe senza prezzo (escluse dalla stima)` : ""}`);
  if (a.riepilogo.referenze.some((d) => d.stimati)) r.push("Provvisorio: per alcune schede i capi sono presi dall'ordine perché le taglie non sono ancora arrivate.");
  for (const g of a.riepilogo.fornitori) {
    r.push(`\n${g.fornitore || "Fornitore non indicato"} — ${euro(g.stima)}`);
    for (const x of g.righe) {
      const q = x.acquisto ? `${num(x.acquisto.daComprare)} ${x.acquisto.unita} da comprare (netto ${num(x.acquisto.netto)}) · ${euro(x.acquisto.stima)}` : "quantità non calcolabile: mancano peso o altezza";
      r.push(`- ${x.materiale.nome}${x.materiale.codice ? ` [${x.materiale.codice}]` : ""}${x.coloreEtichetta ? ` · ${x.coloreEtichetta}` : ""}: ${q}`);
      r.push(`  per: ${x.referenze.map((ref) => `${ref.codice} ${ref.nomeArticolo}`).join(", ")}`);
    }
  }
  if (a.riepilogo.escluse.length) {
    r.push("\nSCHEDE ESCLUSE DAL CALCOLO");
    for (const e of a.riepilogo.escluse) r.push(`- ${e.codice} ${e.nomeArticolo}: ${e.motivo}`);
  }
  return r.join("\n");
}

async function consuntivo(args: Record<string, unknown>) {
  const { id } = await trovaOrdine(args.ordine);
  const c = await consuntivoOrdine(id);
  const k = c.riepilogo;
  const r: string[] = [];
  r.push(`CONSUNTIVO ${id} — ${c.cliente ?? "cliente sconosciuto"} · ${c.nSchede} schede · ${k.capi} capi${c.capiStimati ? " (in parte stimati dall'ordine)" : ""}`);
  r.push(c.chiusoIl ? `Consuntivo CHIUSO il ${c.chiusoIl.toLocaleDateString("it-IT", { timeZone: "Europe/Rome" })}: conta solo lo speso.` : "Consuntivo APERTO: per le fasi non complete conta il più alto tra speso e previsto.");
  r.push(`Ricavo (imponibile merce, Order App): ${euro(k.ricavo)}${c.vendita ? "" : " — Order App non raggiungibile"}`);
  r.push(`Previsto ${euro(k.previsto)} · Speso ${euro(k.speso)} (con fattura ${euro(k.conFattura)}, senza ${euro(k.senzaFattura)})`);
  r.push(`Costo reale operativo ${euro(k.costo)} · ${k.risparmio >= 0 ? "risparmio" : "sforamento"} ${euro(Math.abs(k.risparmio))}`);
  r.push(`Margine previsto ${perc(k.marginePrevisto)} · Margine reale ${perc(k.margineReale)}${k.margineDopoSviluppo != null ? ` · Dopo lo sviluppo (${euro(k.sviluppo)}) ${perc(k.margineDopoSviluppo)}` : ""}`);
  r.push("\nPER FASE (previsto / speso / costo che conta)");
  for (const f of k.righe) {
    if (!f.previsto && !f.speso) continue;
    r.push(`- ${f.fase}: ${euro(f.previsto)} / ${euro(f.speso)} (${f.nSpese} spese) / ${euro(f.costo)}${f.completa ? " · completa" : ""}`);
  }
  if (c.tessuto.length) {
    r.push("\nTESSUTO COMPRATO CONTRO FABBISOGNO");
    for (const t of c.tessuto)
      r.push(`- ${t.unita}: comprati ${num(t.comprato)} a ${euro(t.prezzoMedio)}/${t.unita} medi · fabbisogno netto ${num(t.netto)}, da comprare ${num(t.daComprare)}${t.prezzoListino != null ? ` · listino medio ${euro(t.prezzoListino)}/${t.unita}` : ""}`);
  }
  if (c.margini.length) {
    r.push("\nMARGINE PER RIGA DI VENDITA");
    for (const m of c.margini)
      r.push(`- ${m.nome} (${m.tipo}): ${m.quantita}${m.omaggi ? ` + ${m.omaggi} omaggio` : ""} × ${euro(m.prezzo)} · ricavo ${euro(m.ricavo)} · costo ${euro(m.costo)}${m.costoUnitario != null ? ` (${euro(m.costoUnitario)} cad.)` : ""} · margine ${perc(m.margine)}${m.senzaScheda ? ` · ${m.senzaScheda} articoli senza scheda` : ""}${m.scontoDaVerificare ? " · sconto da verificare" : ""}`);
  }
  if (c.spese.length) {
    r.push(`\nSPESE REGISTRATE (${c.spese.length})`);
    for (const sp of c.spese.slice(0, 50))
      r.push(`- ${dataIt(sp.data)} · ${sp.fase} · ${sp.fornitore ?? "—"}${sp.descrizione ? ` · ${sp.descrizione}` : ""} · ${euro(sp.importo)}${sp.fattura ? "" : " (senza fattura)"}${sp.riferimento ? ` · rif. ${sp.riferimento}` : ""}`);
  }
  return r.join("\n");
}

async function cercaMateriali(args: Record<string, unknown>) {
  const query = pulisci(args.query);
  const tutti = await prisma.materiale.findMany({ orderBy: [{ fornitore: "asc" }, { nome: "asc" }] });
  const trovati = query ? tutti.filter((m) => contiene([m.nome, m.fornitore, m.codice, m.tipo, m.composizione], query)) : tutti;
  if (!trovati.length) return `Nessun materiale trovato${query ? ` per "${query}"` : ""}.`;
  return `${trovati.length} materiali:\n` + trovati.map((m) => {
    const p = prezzoListino(m);
    const dati = [m.tipo, m.composizione, m.peso && `${m.peso}${m.unitaPeso ? ` ${m.unitaPeso}` : ""}`, m.larghezza && `h ${m.larghezza}`].filter(Boolean).join(" · ");
    const colori = json<string[]>(m.colori, []);
    return `- ${m.nome}${m.codice ? ` [${m.codice}]` : ""} · ${m.fornitore ?? "fornitore non indicato"}${dati ? ` · ${dati}` : ""} · ${p.valore != null ? `${num(p.valore)} ${p.unita}` : "prezzo mancante"}${colori.length ? ` · colori: ${colori.join(", ")}` : ""}`;
  }).join("\n");
}

async function cercaModelli(args: Record<string, unknown>) {
  const query = pulisci(args.query);
  const [modelli, uso] = await Promise.all([
    prisma.modello.findMany({ orderBy: { codice: "asc" } }),
    prisma.scheda.groupBy({ by: ["codiceModello"], _count: { _all: true }, where: { codiceModello: { not: null } } }),
  ]);
  const conteggio = new Map(uso.map((u) => [norm(u.codiceModello).replace(/\s+/g, ""), u._count._all]));
  const trovati = query ? modelli.filter((m) => contiene([m.codice, m.descrizione, m.categoria, m.fascia], query)) : modelli;
  if (!trovati.length) return `Nessun cartamodello trovato${query ? ` per "${query}"` : ""}.`;
  return `${trovati.length} cartamodelli:\n` + trovati
    .map((m) => `- ${m.codice} · ${m.descrizione} · ${m.categoria} · ${m.fascia} · ${conteggio.get(norm(m.codice).replace(/\s+/g, "")) ?? 0} schede${m.note ? ` · ${m.note}` : ""}`)
    .join("\n");
}

// ─── attività ───────────────────────────────────────────────────

function scadenzaTesto(a: AttivitaVista, oggi: string) {
  if (!a.scadenza) return "senza data";
  const g = giorniAllaScadenza(a.scadenza, oggi);
  const quando = g < 0 ? `scaduta da ${-g} gg` : g === 0 ? "scade oggi" : g === 1 ? "scade domani" : `tra ${g} gg`;
  return `scadenza ${dataIt(a.scadenza)} (${a.stato === "completata" ? "completata" : quando})`;
}

function rigaAttivita(a: AttivitaVista, oggi: string) {
  const righe = [`- [${etichettaStato(a.stato)}] ${a.titolo} · ${scadenzaTesto(a, oggi)}${a.completataIl ? ` · completata il ${dataIt(a.completataIl)}` : ""}`];
  if (a.riepilogo) righe.push(`  ${a.automatica === "accessori" ? "Da comprare" : "Da stampare"} (calcolato dall'app): ${a.riepilogo.replace(/\s*\n\s*/g, " / ")}`);
  if (a.nota) righe.push(`  Nota: ${a.nota.replace(/\s*\n\s*/g, " / ")}`);
  const rif = [
    a.ordineId ? `ordine ${a.ordineId}${a.cliente ? ` · ${a.cliente}` : ""}${a.statoOrdine ? ` (${a.statoOrdine})` : ""}` : a.cliente,
    a.scheda ? `scheda ${a.scheda.codice} · ${a.scheda.nomeArticolo} (id ${a.scheda.id})` : "sull'ordine",
  ].filter(Boolean).join(" · ");
  righe.push(`  Riferimento: ${rif}`);
  return righe.join("\n");
}

async function attivita(args: Record<string, unknown>) {
  const stato = pulisci(args.stato) || "aperte";
  const scadenza = pulisci(args.scadenza) || "tutte";
  if (!["aperte", "da_fare", "in_attesa", "completate", "tutte"].includes(stato)) throw new ErroreUtente(`Stato non valido: ${stato}.`);
  if (!["tutte", "oggi", "scadute", "prossimi_7_giorni", "future", "senza_data"].includes(scadenza)) throw new ErroreUtente(`Filtro scadenza non valido: ${scadenza}.`);

  let ordineId: string | undefined;
  if (pulisci(args.ordine)) {
    try {
      ordineId = (await trovaOrdine(args.ordine)).id;
    } catch (err) {
      // Order App non raggiungibile: vale anche il codice esatto di un ordine con attività.
      const conAttivita = await prisma.attivita.findFirst({ where: { ordineOrderAppId: { equals: pulisci(args.ordine), mode: "insensitive" } }, select: { ordineOrderAppId: true } });
      if (!conAttivita?.ordineOrderAppId) throw err;
      ordineId = conAttivita.ordineOrderAppId;
    }
  }
  let schedaId: string | undefined;
  if (pulisci(args.scheda)) {
    const chiave = pulisci(args.scheda);
    const s = (await prisma.scheda.findUnique({ where: { id: chiave }, select: { id: true } })) ??
      (await prisma.scheda.findFirst({ where: { codice: { equals: chiave, mode: "insensitive" } }, select: { id: true } }));
    if (!s) throw new ErroreUtente(`Scheda "${chiave}" non trovata: usa cerca_schede.`);
    schedaId = s.id;
  }

  const oggi = oggiIso();
  const elenco = (await elencoAttivita({ ordineId, schedaId, soloAperte: stato === "aperte" || stato === "da_fare" || stato === "in_attesa" }))
    .filter((a) => stato === "aperte" || stato === "tutte" || (stato === "completate" ? a.stato === "completata" : a.stato === stato))
    .filter((a) => {
      if (scadenza === "tutte") return true;
      if (scadenza === "senza_data") return !a.scadenza;
      if (!a.scadenza) return false;
      const g = giorniAllaScadenza(a.scadenza, oggi);
      return scadenza === "oggi" ? g <= 0 : scadenza === "scadute" ? g < 0 : scadenza === "prossimi_7_giorni" ? g >= 0 && g <= 7 : g > 0;
    });

  const filtri = [ordineId && `ordine ${ordineId}`, schedaId && `scheda ${pulisci(args.scheda)}`, `stato ${stato}`, scadenza !== "tutte" && `scadenza ${scadenza}`].filter(Boolean).join(", ");
  if (!elenco.length) return `Oggi è il ${dataIt(oggi)}. Nessuna attività (${filtri}).`;
  return `Oggi è il ${dataIt(oggi)}. ${elenco.length} attività (${filtri}), prima le scadenze più vicine, poi quelle senza data:\n` +
    elenco.map((a) => rigaAttivita(a, oggi)).join("\n");
}

/** Riepilogo per la panoramica: per oggi (scadute comprese), in attesa, senza data, prossime. Null se non leggibili. */
async function attivitaPanoramica(): Promise<string[]> {
  let elenco: AttivitaVista[];
  try {
    elenco = await elencoAttivita();
  } catch (err) {
    console.error("mcp: attività non leggibili", err);
    return ["\nATTIVITÀ: non leggibili ora."];
  }
  const oggi = oggiIso();
  const r = [`\nATTIVITÀ APERTE (${elenco.length}) — promemoria scritti a mano; dettagli e filtri con il tool attivita:`];
  if (!elenco.length) r.push("- nessuna");
  const gruppi: [string, AttivitaVista[]][] = [
    ["Per oggi (scadute comprese)", elenco.filter((a) => nelFiltro(a, "oggi", oggi))],
    ["Prossime", elenco.filter((a) => nelFiltro(a, "prossime", oggi))],
    ["Senza data", elenco.filter((a) => nelFiltro(a, "senza_data", oggi))],
  ];
  for (const [titolo, aa] of gruppi) {
    if (!aa.length) continue;
    r.push(`${titolo} (${aa.length}):`);
    for (const a of aa.slice(0, 20)) r.push(rigaAttivita(a, oggi));
    if (aa.length > 20) r.push(`  … e altre ${aa.length - 20}`);
  }
  return r;
}

const ESECUTORI: Record<string, (args: Record<string, unknown>) => Promise<string>> = {
  attivita,
  panoramica,
  cerca_schede: cercaSchede,
  leggi_scheda: leggiScheda,
  acquisti_ordine: acquisti,
  consuntivo_ordine: consuntivo,
  cerca_materiali: cercaMateriali,
  cerca_modelli: cercaModelli,
};

export function eseguiTool(nome: string, args: Record<string, unknown>) {
  const f = ESECUTORI[nome];
  if (!f) throw new ErroreUtente(`Tool sconosciuto: ${nome}`);
  return f(args && typeof args === "object" ? args : {});
}

// Cose da fare: un'unica lista che mette insieme le attività scritte a mano, le cose che l'app
// calcola da sola (solleciti, schede mancanti…) e le consegne in arrivo. Qui solo regole pure,
// usabili anche nel browser: raggruppamento per giorno e per ordine. Niente si scrive da qui.

import { aperta, giorniAllaScadenza, perScadenza, type AttivitaVista, type StatoAttivita, type Variante } from "@/lib/attivita";

export type UrgenzaOrdine = "scaduto" | "preavviso" | "ok" | "senza-data";

/** Ordine in lavorazione, come serve alla lista. */
export interface OrdineCdf {
  id: string;
  cliente: string;
  /** Consegna gg/mm/aaaa e giorni da oggi (negativo = passata). */
  consegna: string | null;
  giorni: number | null;
  capi: number;
  /** "8 al cartamodello (fino a 20 gg) · 2 tessuto in arrivo". */
  avanzamento: string;
}

/** Cosa calcolata dall'app (Dashboard): non si spunta, sparisce quando la produzione va avanti. */
export interface AzioneCdf {
  tipo: string;
  testo: string;
  dettaglio: string;
  href: string;
  urgenza: UrgenzaOrdine;
  ordineId: string | null;
  /** Solo per gli articoli fermi: dove sono fermi e da quanti giorni. */
  fermo?: { articolo: string; stato: string; giorni: number } | null;
}

/** Articoli fermi nello stesso stato (es. tutti al cartamodello), il più vecchio per primo. */
export interface GruppoFermi {
  stato: string;
  articoli: { articolo: string; giorni: number; href: string }[];
}

export type Voce =
  | { tipo: "attivita"; a: AttivitaVista }
  | { tipo: "consegna"; o: OrdineCdf }
  | { tipo: "app"; chiave: string; testo: string; dettaglio: string; href: string; righe: string[]; fermi?: GruppoFermi[] };

export interface Sezione {
  chiave: string;
  titolo: string;
  sotto?: string;
  voci: Voce[];
}

/** Giorni di agenda mostrati uno per uno dopo oggi; oltre vanno in "Più avanti". */
export const GIORNI_AGENDA = 7;

const dopo = (oggi: string, g: number) => {
  const d = new Date(`${oggi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + g);
  return d.toISOString().slice(0, 10);
};
const giornoData = (iso: string, opz: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("it-IT", { ...opz, timeZone: "UTC" });
const maiuscola = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Mercoledì 9 dicembre". */
export const dataEstesa = (oggi: string) => maiuscola(giornoData(oggi, { weekday: "long", day: "numeric", month: "long" }));

/** Link di una cosa calcolata, dal telefono: le schede hanno la loro pagina mobile. */
export function hrefApp(href: string, v: Variante) {
  if (v === "desktop") return href;
  if (/^\/schede\/[^/?#]+(#.*)?$/.test(href) && !href.startsWith("/schede/nuova")) return href.replace(/^\/schede\//, "/m/schede/");
  if (href.startsWith("/dashboard")) return "/m/produzione";
  return href;
}

/**
 * Solleciti raggruppati per stato: prima lo stato con l'articolo fermo da più tempo, e dentro
 * ogni stato il più vecchio per primo. Senza i dati strutturati (versioni vecchie) un gruppo solo.
 */
export function gruppiFermi(azioni: AzioneCdf[], v: Variante): GruppoFermi[] {
  const perStato = new Map<string, GruppoFermi["articoli"]>();
  for (const a of azioni) {
    const stato = a.fermo?.stato ?? "Fermi";
    const articolo = a.fermo?.articolo ?? a.testo.replace(/^Sollecita: /, "");
    perStato.set(stato, [...(perStato.get(stato) ?? []), { articolo, giorni: a.fermo?.giorni ?? 0, href: hrefApp(a.href, v) }]);
  }
  return [...perStato].map(([stato, articoli]) => ({ stato, articoli: articoli.sort((x, y) => y.giorni - x.giorni) }))
    .sort((x, y) => y.articoli[0].giorni - x.articoli[0].giorni);
}

/**
 * Cose calcolate, una voce ciascuna; i solleciti dello stesso ordine diventano una voce sola
 * ("Sollecita: 10 articoli fermi") con l'elenco sotto, così non riempiono la giornata.
 */
export function vociApp(azioni: AzioneCdf[], v: Variante): Voce[] {
  const voci: Voce[] = [];
  const fermi = new Map<string, AzioneCdf[]>();
  for (const a of azioni) {
    if (a.tipo === "fermo") {
      const k = a.ordineId ?? a.dettaglio;
      fermi.set(k, [...(fermi.get(k) ?? []), a]);
    } else {
      voci.push({ tipo: "app", chiave: `${a.tipo}:${a.href}:${a.testo}`, testo: a.testo, dettaglio: a.dettaglio, href: hrefApp(a.href, v), righe: [] });
    }
  }
  for (const [k, gruppo] of fermi) {
    const [primo] = gruppo;
    voci.unshift(gruppo.length === 1
      ? { tipo: "app", chiave: `fermo:${k}`, testo: primo.testo, dettaglio: primo.dettaglio, href: hrefApp(primo.href, v), righe: [] }
      : {
          tipo: "app", chiave: `fermo:${k}`, testo: `Sollecita: ${gruppo.length} articoli fermi`,
          // Il fasonista (se c'è) è in fondo al dettaglio: basta l'ordine.
          dettaglio: primo.dettaglio.split(" · ").slice(0, 2).join(" · "),
          href: v === "mobile" ? "/m/produzione" : "/dashboard#ordini",
          righe: gruppo.map((a) => a.testo.replace(/^Sollecita: /, "")),
          fermi: gruppiFermi(gruppo, v),
        });
  }
  return voci;
}

/** Dove sta un'attività: completata qui resta dov'era (stato di prima), barrata. */
type Posto = (a: AttivitaVista) => StatoAttivita;

/**
 * Agenda per giorno: In ritardo, Oggi, i prossimi giorni uno per uno, Più avanti, In attesa,
 * Senza data e, in fondo, le cose calcolate senza fretta. Oggi c'è sempre; le altre solo se piene.
 * Un'attività in attesa ma già scaduta va in ritardo (si vede subito); le altre in attesa stanno insieme.
 */
export function agendaPerGiorno({ attivita, ordini, azioni, oggi, variante, posto = (a) => a.stato }: {
  attivita: AttivitaVista[]; ordini: OrdineCdf[]; azioni: AzioneCdf[]; oggi: string; variante: Variante; posto?: Posto;
}): Sezione[] {
  const ritardo: Voce[] = [];
  const oggiVoci: Voce[] = [];
  const giorni = new Map<string, Voce[]>();
  const avanti: Voce[] = [];
  const attesa: Voce[] = [];
  const senzaData: Voce[] = [];
  const limite = dopo(oggi, GIORNI_AGENDA);

  for (const a of [...attivita].sort(perScadenza)) {
    const stato = posto(a);
    if (stato === "completata") continue;
    const v: Voce = { tipo: "attivita", a };
    if (a.scadenza && a.scadenza < oggi) ritardo.push(v);
    else if (stato === "in_attesa") attesa.push(v);
    else if (!a.scadenza) senzaData.push(v);
    else if (a.scadenza === oggi) oggiVoci.push(v);
    else if (a.scadenza <= limite) giorni.set(a.scadenza, [...(giorni.get(a.scadenza) ?? []), v]);
    else avanti.push(v);
  }

  for (const o of ordini) {
    if (o.giorni === null || o.giorni > GIORNI_AGENDA) continue;
    const v: Voce = { tipo: "consegna", o };
    if (o.giorni < 0) ritardo.push(v);
    else if (o.giorni === 0) oggiVoci.push(v);
    else {
      const g = dopo(oggi, o.giorni);
      giorni.set(g, [...(giorni.get(g) ?? []), v]);
    }
  }

  const urgenti = vociApp(azioni.filter((a) => a.urgenza === "scaduto" || a.urgenza === "preavviso"), variante);
  const calme = vociApp(azioni.filter((a) => a.urgenza === "ok" || a.urgenza === "senza-data"), variante);

  const sezioni: Sezione[] = [];
  if (ritardo.length) sezioni.push({ chiave: "ritardo", titolo: "In ritardo", voci: ritardo });
  sezioni.push({ chiave: "oggi", titolo: "Oggi", voci: [...oggiVoci, ...urgenti] });
  for (const g of [...giorni.keys()].sort()) {
    const n = giorniAllaScadenza(g, oggi);
    sezioni.push({
      chiave: g,
      titolo: n === 1 ? "Domani" : maiuscola(giornoData(g, { weekday: "long" })),
      sotto: giornoData(g, { weekday: n === 1 ? "short" : undefined, day: "numeric", month: "short" }) + (n > 1 ? ` · tra ${n} giorni` : ""),
      voci: giorni.get(g)!,
    });
  }
  if (avanti.length) sezioni.push({ chiave: "avanti", titolo: "Più avanti", voci: avanti });
  if (attesa.length) sezioni.push({ chiave: "attesa", titolo: "In attesa", sotto: "aspetti qualcuno", voci: attesa });
  if (senzaData.length) sezioni.push({ chiave: "senza-data", titolo: "Senza data", voci: senzaData });
  if (calme.length) sezioni.push({ chiave: "calme", titolo: "Da sistemare, senza fretta", voci: calme });
  return sezioni;
}

/** Numeri del riquadro in alto. */
export function riepilogoAgenda(sezioni: Sezione[], ordini: OrdineCdf[]) {
  const conta = (k: string) => sezioni.find((s) => s.chiave === k)?.voci.length ?? 0;
  return {
    ritardo: conta("ritardo"),
    oggi: conta("oggi"),
    consegne: ordini.filter((o) => o.giorni !== null && o.giorni >= 0 && o.giorni <= GIORNI_AGENDA).length,
  };
}

export interface GruppoOrdine {
  /** "" = attività su schede che non hanno un ordine. */
  id: string;
  cliente: string | null;
  ordine: OrdineCdf | null;
  attivita: AttivitaVista[];
  app: Voce[];
}

/**
 * Per ordine: prima gli ordini in lavorazione (chi consegna prima), poi gli altri ordini che hanno
 * attività aperte (es. consegna parziale), poi le schede senza ordine.
 */
export function perOrdine({ attivita, ordini, azioni, variante, posto = (a) => a.stato }: {
  attivita: AttivitaVista[]; ordini: OrdineCdf[]; azioni: AzioneCdf[]; variante: Variante; posto?: Posto;
}): GruppoOrdine[] {
  const gruppi = new Map<string, GruppoOrdine>();
  for (const o of ordini) gruppi.set(o.id, { id: o.id, cliente: o.cliente, ordine: o, attivita: [], app: [] });
  const altri: GruppoOrdine[] = [];
  for (const a of [...attivita].sort(perScadenza)) {
    if (posto(a) === "completata") continue;
    const id = a.ordineId ?? "";
    let g = gruppi.get(id);
    if (!g) {
      g = { id, cliente: a.cliente, ordine: null, attivita: [], app: [] };
      gruppi.set(id, g);
      altri.push(g);
    }
    g.attivita.push(a);
  }
  for (const o of ordini) gruppi.get(o.id)!.app = vociApp(azioni.filter((a) => a.ordineId === o.id), variante);
  const inLavorazione = ordini.map((o) => gruppi.get(o.id)!);
  // Gli altri: chi ha la scadenza più vicina prima; le schede senza ordine in fondo.
  altri.sort((a, b) => (a.id === "" ? 1 : b.id === "" ? -1 : perScadenza(a.attivita[0], b.attivita[0])));
  return [...inLavorazione, ...altri];
}

/** "2 gg", "oggi", "3 gg fa"… per la consegna di un ordine. */
export function testoConsegna(giorni: number | null) {
  if (giorni === null) return null;
  if (giorni === 0) return "oggi";
  if (giorni < 0) return `${-giorni} gg fa`;
  return `${giorni} gg`;
}

export const aperteDi = (g: GruppoOrdine) => g.attivita.filter(aperta).length;

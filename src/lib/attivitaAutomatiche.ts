// Attività che l'app apre da sola su un ordine in lavorazione: etichette composizione da stampare e
// accessori da comprare. Si fanno a blocchi, seguendo la produzione: ogni composizione (etichette) e ogni
// accessorio ha la sua spunta, con la data e le quantità fatte (per le etichette taglia per taglia).
// L'attività resta aperta finché c'è un blocco da fare, e mostra solo quello; si chiude da sola quando
// sono tutti fatti. Se poi l'ordine ne chiede di più, si riapre con le sole differenze ("M +2").
// Qui solo regole pure: la sincronizzazione con il database è in attivitaAutomaticheServer.

import { ordinaTaglie, type GruppoEtichette } from "@/lib/etichette";
import type { GruppoAccessorio } from "@/lib/accessori";

export const AUTOMATICHE = {
  etichette: { titolo: "Stampare etichette composizione", pagina: "etichette", fatto: "Stampate" },
  accessori: { titolo: "Acquistare accessori", pagina: "accessori", fatto: "Comprati" },
} as const;
export type TipoAutomatica = keyof typeof AUTOMATICHE;
export const TIPI_AUTOMATICI = Object.keys(AUTOMATICHE) as TipoAutomatica[];
export const tipoAutomatica = (s: string | null | undefined): TipoAutomatica | null =>
  s && s in AUTOMATICHE ? (s as TipoAutomatica) : null;

/** Quello che serve adesso: quantità per voce (etichette: "composizione · taglia"; accessori: nome). */
export interface Conto {
  voci: Record<string, number>;
  riepilogo: string;
}

const SEP = " · ";
const taglieTesto = (t: [string, number][], segno = "") => t.map(([k, q]) => `${k} ${segno}${q}`).join(SEP);

/** Blocco a cui appartiene una voce: la composizione per le etichette, l'accessorio stesso per gli accessori. */
export function gruppoDi(tipo: TipoAutomatica, voce: string) {
  if (tipo === "accessori") return voce;
  const i = voce.lastIndexOf(SEP);
  return i === -1 ? voce : voce.slice(0, i);
}
const tagliaDi = (voce: string) => voce.slice(voce.lastIndexOf(SEP) + SEP.length);

/** Etichette: una voce per composizione e taglia (è quello che si stampa). */
export function contoEtichette(gruppi: Pick<GruppoEtichette, "composizione" | "taglie" | "totale">[]): Conto {
  const voci: Record<string, number> = {};
  for (const g of gruppi) for (const [t, q] of g.taglie) voci[`${g.composizione.join(" + ")}${SEP}${t}`] = q;
  const totale = gruppi.reduce((t, g) => t + g.totale, 0);
  const righe = gruppi.map((g) => `${g.composizione.join(" + ")}: ${g.totale} (${taglieTesto(g.taglie)})`);
  return { voci, riepilogo: totale ? [`${totale} etichette`, ...righe].join("\n") : "" };
}

/** Accessori: una voce per accessorio. */
export function contoAccessori(gruppi: Pick<GruppoAccessorio, "nome" | "totale">[]): Conto {
  const voci = Object.fromEntries(gruppi.filter((g) => g.totale > 0).map((g) => [g.nome, g.totale]));
  return { voci, riepilogo: Object.entries(voci).map(([n, q]) => `${n} ${q}`).join(SEP) };
}

// ─── blocchi fatti ──────────────────────────────────────────────

/** Un blocco fatto: quando (AAAA-MM-GG) e quanto, voce per voce. */
export interface Blocco { il: string; voci: Record<string, number> }
/** Blocchi fatti per gruppo (salvati in quantitaFatte). */
export type Fatte = Record<string, Blocco>;

/** Voci del conto divise per blocco, nell'ordine del conto. */
function perGruppo(tipo: TipoAutomatica, voci: Record<string, number>) {
  const m = new Map<string, Record<string, number>>();
  for (const [v, q] of Object.entries(voci)) {
    const g = gruppoDi(tipo, v);
    m.set(g, { ...(m.get(g) ?? {}), [v]: q });
  }
  return m;
}

export interface StatoBlocco {
  gruppo: string;
  voci: Record<string, number>;
  /** Fatto (anche solo in parte): data e quantità. */
  fatto: Blocco | null;
  /** Voci cresciute dopo che il blocco è stato fatto: cosa manca. */
  mancano: [string, number][];
}

/** Stato di ogni blocco che l'ordine chiede adesso. */
export function blocchi(tipo: TipoAutomatica, conto: Conto, fatte: Fatte): StatoBlocco[] {
  return [...perGruppo(tipo, conto.voci)].map(([gruppo, voci]) => {
    const fatto = fatte[gruppo] ?? null;
    const mancano = fatto
      ? Object.entries(voci).map(([v, q]): [string, number] => [v, q - (fatto.voci[v] ?? 0)]).filter(([, d]) => d > 0)
      : [];
    return { gruppo, voci, fatto, mancano };
  });
}

export const daFare = (b: StatoBlocco) => !b.fatto || b.mancano.length > 0;

const dataBreve = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const somma = (v: Record<string, number>) => Object.values(v).reduce((t, q) => t + q, 0);
/** Taglie di un blocco di etichette, in ordine: "S 3 · M 5". */
const taglieVoci = (voci: Record<string, number>, segno = "") =>
  taglieTesto(ordinaTaglie(Object.fromEntries(Object.entries(voci).map(([v, q]) => [tagliaDi(v), q]))), segno);

/** Testo dell'attività: prima cosa c'è da fare, poi quello che manca dei blocchi fatti, infine i fatti. */
export function testoBlocchi(tipo: TipoAutomatica, bb: StatoBlocco[]) {
  const nuovi = bb.filter((b) => !b.fatto);
  const parziali = bb.filter((b) => b.fatto && b.mancano.length);
  const fatti = bb.filter((b) => b.fatto && !b.mancano.length);
  const righe: string[] = [];
  if (tipo === "etichette") {
    if (nuovi.length) righe.push(`Da stampare: ${nuovi.map((b) => `${b.gruppo} ${somma(b.voci)} (${taglieVoci(b.voci)})`).join("; ")}`);
    if (parziali.length) righe.push(`Da aggiungere: ${parziali.map((b) => `${b.gruppo} (${taglieVoci(Object.fromEntries(b.mancano), "+")})`).join("; ")}`);
    if (fatti.length) righe.push(`Stampate: ${fatti.map((b) => `${b.gruppo} ${somma(b.voci)} il ${dataBreve(b.fatto!.il)}`).join("; ")}`);
  } else {
    if (nuovi.length) righe.push(`Da comprare: ${nuovi.map((b) => `${b.gruppo} ${somma(b.voci)}`).join(SEP)}`);
    if (parziali.length) righe.push(`Da aggiungere: ${parziali.map((b) => `${b.gruppo} +${b.mancano.reduce((t, [, d]) => t + d, 0)}`).join(SEP)}`);
    if (fatti.length) righe.push(`Comprati: ${fatti.map((b) => `${b.gruppo} ${somma(b.voci)} il ${dataBreve(b.fatto!.il)}`).join(SEP)}`);
  }
  return righe.join("\n");
}

/** Segna fatto (con le quantità di adesso) o da fare un blocco. */
export function segnaBlocco(tipo: TipoAutomatica, fatte: Fatte, conto: Conto, gruppo: string, fatto: boolean, oggi: string): Fatte {
  const { [gruppo]: _tolto, ...resto } = fatte;
  void _tolto;
  if (!fatto) return resto;
  const voci = perGruppo(tipo, conto.voci).get(gruppo);
  return voci ? { ...resto, [gruppo]: { il: oggi, voci } } : resto;
}

/** Spunta sull'attività: tutti i blocchi da fare diventano fatti oggi, quelli già fatti restano com'erano. */
export function segnaTutto(tipo: TipoAutomatica, fatte: Fatte, conto: Conto, oggi: string): Fatte {
  const nuove = { ...fatte };
  for (const b of blocchi(tipo, conto, fatte)) if (daFare(b)) nuove[b.gruppo] = { il: oggi, voci: b.voci };
  return nuove;
}

// ─── attività nel database ──────────────────────────────────────

/** Attività automatica come sta nel database. */
export interface StatoAutomatica {
  stato: string;
  riepilogo: string | null;
  quantita: string | null;
  quantitaFatte: string | null;
  completataIl?: Date | string | null;
}

function leggi<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export const contoSalvato = (a: Pick<StatoAutomatica, "quantita">) => leggi<Conto | null>(a.quantita, null);

/**
 * Blocchi fatti salvati. Prima versione (build 115): solo {voce: quantità} di quando l'attività intera
 * era stata completata; diventano blocchi con la data di completamento.
 */
export function leggiFatte(tipo: TipoAutomatica, a: Pick<StatoAutomatica, "quantitaFatte" | "completataIl">, oggi: string): Fatte {
  const grezzo = leggi<Record<string, unknown>>(a.quantitaFatte, {});
  const vecchio = Object.values(grezzo).some((v) => typeof v === "number");
  if (!vecchio) return grezzo as Fatte;
  const il = a.completataIl ? new Date(a.completataIl).toISOString().slice(0, 10) : oggi;
  const fatte: Fatte = {};
  for (const [g, voci] of perGruppo(tipo, grezzo as Record<string, number>)) fatte[g] = { il, voci };
  return fatte;
}

export type Campi = { riepilogo?: string; quantita?: string; quantitaFatte?: string; stato?: string; completataIl?: Date | null };
export type Azione =
  | { tipo: "nessuna" }
  | { tipo: "crea"; riepilogo: string; quantita: string }
  | { tipo: "aggiorna"; campi: Campi }
  | { tipo: "elimina" };

/**
 * Cosa fare dell'attività automatica di un ordine dato il conto di adesso e i blocchi fatti
 * (`fatte`: quelli salvati, o quelli nuovi dopo una spunta).
 * - non c'è e c'è qualcosa da fare: si crea;
 * - c'è: riepilogo e quantità aggiornati; aperta finché un blocco è da fare, completata quando sono tutti fatti;
 * - aperta, senza blocchi fatti e senza più niente da fare (es. accessori tolti dalle schede): si toglie.
 */
export function decidi(tipo: TipoAutomatica, esistente: StatoAutomatica | null, conto: Conto, oggi: string, fatte?: Fatte, adesso = new Date()): Azione {
  const quantita = JSON.stringify(conto);
  const vuoto = Object.keys(conto.voci).length === 0;
  if (!esistente) return vuoto ? { tipo: "nessuna" } : { tipo: "crea", riepilogo: testoBlocchi(tipo, blocchi(tipo, conto, {})), quantita };

  const f = fatte ?? leggiFatte(tipo, esistente, oggi);
  const completata = esistente.stato === "completata";
  if (vuoto && !Object.keys(f).length && !completata) return { tipo: "elimina" };

  const bb = blocchi(tipo, conto, f);
  const aperta = bb.some(daFare);
  const campi: Campi = {};
  const riepilogo = testoBlocchi(tipo, bb);
  if (riepilogo !== esistente.riepilogo) campi.riepilogo = riepilogo;
  if (quantita !== esistente.quantita) campi.quantita = quantita;
  const salvate = JSON.stringify(f);
  if (salvate !== (esistente.quantitaFatte ?? "{}")) campi.quantitaFatte = salvate;
  if (aperta && completata) Object.assign(campi, { stato: "da_fare", completataIl: null });
  if (!aperta && !completata) Object.assign(campi, { stato: "completata", completataIl: adesso });
  return Object.keys(campi).length ? { tipo: "aggiorna", campi } : { tipo: "nessuna" };
}

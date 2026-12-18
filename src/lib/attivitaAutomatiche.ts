// Attività che l'app apre da sola su un ordine in lavorazione: etichette composizione da stampare e
// accessori da comprare. La spunta "completata" è il flag: stampate / comprati.
// Le quantità restano vive finché l'attività è aperta; completata, si ricordano quelle fatte e, se poi
// l'ordine ne chiede di più (capi aggiunti, taglie arrivate), l'attività si riapre con cosa manca.
// Qui solo regole pure: la sincronizzazione con il database è in attivitaAutomaticheServer.

import { ordinaTaglie, type GruppoEtichette } from "@/lib/etichette";
import type { GruppoAccessorio } from "@/lib/accessori";

export const AUTOMATICHE = {
  etichette: { titolo: "Stampare etichette composizione", pagina: "etichette" },
  accessori: { titolo: "Acquistare accessori", pagina: "accessori" },
} as const;
export type TipoAutomatica = keyof typeof AUTOMATICHE;
export const TIPI_AUTOMATICI = Object.keys(AUTOMATICHE) as TipoAutomatica[];
export const tipoAutomatica = (s: string | null | undefined): TipoAutomatica | null =>
  s && s in AUTOMATICHE ? (s as TipoAutomatica) : null;

/** Quello che c'è da fare adesso: quantità per voce e testo da mostrare nell'attività. */
export interface Conto {
  voci: Record<string, number>;
  riepilogo: string;
}

const taglieTesto = (t: [string, number][]) => t.map(([k, q]) => `${k} ${q}`).join(" · ");

/** Etichette: una voce per composizione e taglia (è quello che si stampa). */
export function contoEtichette(gruppi: Pick<GruppoEtichette, "composizione" | "taglie" | "totale">[]): Conto {
  const voci: Record<string, number> = {};
  for (const g of gruppi) for (const [t, q] of g.taglie) voci[`${g.composizione.join(" + ")} · ${t}`] = q;
  const totale = gruppi.reduce((t, g) => t + g.totale, 0);
  const righe = gruppi.map((g) => `${g.composizione.join(" + ")}: ${g.totale} (${taglieTesto(g.taglie)})`);
  return { voci, riepilogo: totale ? [`${totale} etichette`, ...righe].join("\n") : "" };
}

/** Accessori: una voce per accessorio. */
export function contoAccessori(gruppi: Pick<GruppoAccessorio, "nome" | "totale">[]): Conto {
  const voci = Object.fromEntries(gruppi.filter((g) => g.totale > 0).map((g) => [g.nome, g.totale]));
  return { voci, riepilogo: Object.entries(voci).map(([n, q]) => `${n} ${q}`).join(" · ") };
}

/** Voci cresciute rispetto a quelle già fatte: cosa manca. */
export function aggiunte(fatte: Record<string, number>, attuali: Record<string, number>): [string, number][] {
  return Object.entries(attuali)
    .map(([k, q]): [string, number] => [k, q - (fatte[k] ?? 0)])
    .filter(([, d]) => d > 0);
}

function testoAggiunte(tipo: TipoAutomatica, diff: [string, number][]) {
  if (tipo === "accessori") return `Da aggiungere: ${diff.map(([k, d]) => `${k} +${d}`).join(" · ")}`;
  // Etichette: raggruppate per composizione, taglie in ordine.
  const perComp = new Map<string, Record<string, number>>();
  for (const [k, d] of diff) {
    const i = k.lastIndexOf(" · ");
    const comp = k.slice(0, i);
    perComp.set(comp, { ...(perComp.get(comp) ?? {}), [k.slice(i + 3)]: d });
  }
  return `Da aggiungere: ${[...perComp].map(([c, t]) => `${c} (${ordinaTaglie(t).map(([x, q]) => `${x} +${q}`).join(" · ")})`).join("; ")}`;
}

/** Attività automatica come sta nel database. */
export interface StatoAutomatica {
  stato: string;
  riepilogo: string | null;
  quantita: string | null;
  quantitaFatte: string | null;
}

export type Azione =
  | { tipo: "nessuna" }
  | { tipo: "crea"; riepilogo: string; quantita: string }
  | { tipo: "aggiorna"; riepilogo?: string; quantita?: string; riapri?: boolean }
  | { tipo: "elimina" };

function leggi<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export const vociFatte = (a: Pick<StatoAutomatica, "quantitaFatte">) => leggi<Record<string, number>>(a.quantitaFatte, {});
export const contoSalvato = (a: Pick<StatoAutomatica, "quantita">) => leggi<Conto | null>(a.quantita, null);

/**
 * Cosa fare dell'attività automatica di un ordine dato il conto di adesso.
 * - non c'è e c'è qualcosa da fare: si crea;
 * - aperta: riepilogo e quantità aggiornati (se era già stata completata, in testa cosa manca);
 * - completata: si riapre solo se ora serve di più di quanto fatto;
 * - aperta, mai completata e non c'è più niente da fare (es. accessori tolti dalle schede): si toglie.
 */
export function decidi(tipo: TipoAutomatica, esistente: StatoAutomatica | null, conto: Conto): Azione {
  const quantita = JSON.stringify(conto);
  const vuoto = Object.keys(conto.voci).length === 0;
  if (!esistente) return vuoto ? { tipo: "nessuna" } : { tipo: "crea", riepilogo: conto.riepilogo, quantita };

  const fatte = esistente.quantitaFatte ? vociFatte(esistente) : null;
  if (esistente.stato !== "completata") {
    if (vuoto && !fatte) return { tipo: "elimina" };
    const diff = fatte ? aggiunte(fatte, conto.voci) : [];
    const riepilogo = diff.length ? `${testoAggiunte(tipo, diff)}\n${conto.riepilogo}` : conto.riepilogo;
    return riepilogo === esistente.riepilogo && quantita === esistente.quantita
      ? { tipo: "nessuna" }
      : { tipo: "aggiorna", riepilogo, quantita };
  }

  const diff = aggiunte(fatte ?? {}, conto.voci);
  if (diff.length) return { tipo: "aggiorna", riapri: true, riepilogo: `${testoAggiunte(tipo, diff)}\n${conto.riepilogo}`, quantita };
  // Completata e niente in più: il riepilogo resta quello fatto, le quantità seguono l'ordine.
  return quantita === esistente.quantita ? { tipo: "nessuna" } : { tipo: "aggiorna", quantita };
}

// Etichette di composizione da stampare in casa: una per capo, con taglia e composizione.
// La composizione è quella di tutti i tessuti della scheda (anagrafica materiali), in ordine e senza doppioni;
// le taglie sono quelle della scheda o, finché non ci sono, quelle dell'ordine.
// Le etichette uguali (stessa composizione) si sommano su tutto l'ordine, taglia per taglia.

import { TAGLIE } from "@/lib/utils";

export interface MaterialeEtichetta {
  id: string;
  nome: string;
  tipo: string;
  composizione: string | null;
}

export interface SchedaEtichetta {
  id: string;
  codice: string;
  nomeArticolo: string;
  /** Taglie della scheda; vuote = si usano quelle dell'ordine. */
  quantitaTaglia: Record<string, number> | null;
  /** Taglie della referenza nell'ordine (solo la parte della scheda: adulto o bambino). */
  taglieOrdine: Record<string, number> | null;
  consumi: { materialeId: string }[];
  /** Capo comprato già fatto (LS24). */
  acquistato?: boolean;
}

export interface ArticoloEtichetta {
  id: string;
  codice: string;
  nomeArticolo: string;
  taglie: Record<string, number>;
  capi: number;
  /** Taglie prese dall'ordine perché la scheda non le ha ancora. */
  daOrdine: boolean;
  acquistato: boolean;
}

export interface GruppoEtichette {
  /** Composizioni dei tessuti, una per riga dell'etichetta. */
  composizione: string[];
  taglie: [string, number][];
  totale: number;
  articoli: ArticoloEtichetta[];
}

export interface ProblemaEtichette {
  nome: string;
  motivo: string;
  href: string;
}

const pulisci = (s: string) => s.replace(/\s+/g, " ").replace(/\s*-\s*/g, " ").trim();

/** Taglie con almeno un capo, nell'ordine XS…XXXL, 4A…16A, poi le altre. */
export function ordinaTaglie(t: Record<string, number>): [string, number][] {
  const pos = (k: string) => {
    const i = (TAGLIE as readonly string[]).indexOf(k);
    return i === -1 ? TAGLIE.length : i;
  };
  return Object.entries(t)
    .filter(([k, q]) => !k.startsWith("__") && q > 0)
    .sort(([a], [b]) => pos(a) - pos(b) || a.localeCompare(b, "it"));
}

/** Composizioni dei tessuti della scheda, senza doppioni; `mancanti` = tessuti senza composizione in anagrafica. */
export function composizioneScheda(consumi: { materialeId: string }[], materiali: MaterialeEtichetta[]) {
  const righe: string[] = [];
  const mancanti: MaterialeEtichetta[] = [];
  for (const c of consumi) {
    const m = materiali.find((x) => x.id === c.materialeId);
    if (!m || m.tipo.trim().toLowerCase() !== "tessuto") continue;
    const comp = m.composizione ? pulisci(m.composizione) : "";
    if (!comp) { if (!mancanti.some((x) => x.id === m.id)) mancanti.push(m); continue; }
    if (!righe.some((r) => r.toLowerCase() === comp.toLowerCase())) righe.push(comp);
  }
  return { righe, mancanti };
}

export function riepilogoEtichette(schede: SchedaEtichetta[], materiali: MaterialeEtichetta[]) {
  const gruppi = new Map<string, { composizione: string[]; taglie: Record<string, number>; articoli: ArticoloEtichetta[] }>();
  const problemi: ProblemaEtichette[] = [];

  for (const s of schede) {
    const href = `/schede/${s.id}`;
    const nome = `${s.codice} ${s.nomeArticolo}`;
    const proprie = ordinaTaglie(s.quantitaTaglia ?? {});
    const dallOrdine = proprie.length ? [] : ordinaTaglie(s.taglieOrdine ?? {});
    const taglie = proprie.length ? proprie : dallOrdine;
    const { righe, mancanti } = composizioneScheda(s.consumi, materiali);

    if (!taglie.length) problemi.push({ nome, motivo: "mancano le taglie (né nella scheda né nell'ordine)", href });
    for (const m of mancanti)
      problemi.push({ nome: m.nome, motivo: `composizione non indicata in anagrafica (usato in ${s.nomeArticolo})`, href: `/materiali/${m.id}/modifica` });
    if (!righe.length && !mancanti.length)
      problemi.push({
        nome,
        motivo: s.acquistato
          ? "capo LS24 senza tessuto: aggiungi nei consumi il tessuto della t-shirt (consumo 0) per la composizione"
          : "nessun tessuto nei consumi: composizione sconosciuta",
        href: `${href}#sez-costi`,
      });
    // Senza taglie o senza composizione completa l'etichetta sarebbe sbagliata: resta fuori dal conto.
    if (!taglie.length || !righe.length || mancanti.length) continue;

    const chiave = righe.map((r) => r.toLowerCase()).join(" | ");
    const g = gruppi.get(chiave) ?? { composizione: righe, taglie: {}, articoli: [] };
    for (const [t, q] of taglie) g.taglie[t] = (g.taglie[t] ?? 0) + q;
    g.articoli.push({
      id: s.id, codice: s.codice, nomeArticolo: s.nomeArticolo, taglie: Object.fromEntries(taglie),
      capi: taglie.reduce((t, [, q]) => t + q, 0), daOrdine: !proprie.length, acquistato: !!s.acquistato,
    });
    gruppi.set(chiave, g);
  }

  const elenco: GruppoEtichette[] = [...gruppi.values()]
    .map((g) => {
      const taglie = ordinaTaglie(g.taglie);
      return { composizione: g.composizione, taglie, totale: taglie.reduce((t, [, q]) => t + q, 0), articoli: g.articoli };
    })
    .sort((a, b) => b.totale - a.totale);
  return { gruppi: elenco, problemi, totale: elenco.reduce((t, g) => t + g.totale, 0) };
}

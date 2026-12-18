// Accessori da comprare per un ordine: zip, lacci, puntali… presi dalle righe "Accessori" delle schede
// (pezzi per capo) moltiplicati per i capi della scheda. Stessa lunghezza e tono su tono: niente taglie né colori.
// Lo stesso accessorio (stesso nome) si somma su tutto l'ordine.

import { capiAcquisto, type SchedaAcquisto } from "@/lib/approvvigionamento";

export interface AccessorioScheda { nome?: string | null; quantita?: number | null }

export interface SchedaAccessori extends Pick<SchedaAcquisto, "id" | "codice" | "nomeArticolo" | "quantitaTaglia" | "capiOrdine" | "esclusa"> {
  accessori: AccessorioScheda[];
}

export interface ArticoloAccessorio {
  id: string;
  codice: string;
  nomeArticolo: string;
  perCapo: number;
  capi: number;
  pezzi: number;
  /** Capi presi dall'ordine perché la scheda non ha ancora le taglie. */
  stimati: boolean;
}

export interface GruppoAccessorio {
  nome: string;
  totale: number;
  articoli: ArticoloAccessorio[];
}

export interface ProblemaAccessori { nome: string; motivo: string; href: string }

/** Voci che non si comprano qui: le etichette composizione si stampano (pagina Etichette), il packaging si gestisce a parte. */
const ESCLUSI = /^(etichett|packaging)/i;

const pulisci = (s: string) => s.replace(/\s+/g, " ").trim();

export function riepilogoAccessori(schede: SchedaAccessori[]) {
  const gruppi = new Map<string, GruppoAccessorio>();
  const problemi: ProblemaAccessori[] = [];

  for (const s of schede) {
    if (s.esclusa) continue;
    const righe = s.accessori
      .map((a) => ({ nome: pulisci(a.nome ?? ""), perCapo: Number(a.quantita) || 0 }))
      .filter((a) => a.nome && !ESCLUSI.test(a.nome));
    if (!righe.length) continue;
    const { capi, stimati } = capiAcquisto({ ...s, consumoMateriale: null });
    if (capi <= 0) {
      problemi.push({ nome: `${s.codice} ${s.nomeArticolo}`, motivo: "mancano le taglie (né nella scheda né nell'ordine)", href: `/schede/${s.id}` });
      continue;
    }
    for (const r of righe) {
      if (r.perCapo <= 0) {
        problemi.push({ nome: `${s.codice} ${s.nomeArticolo}`, motivo: `${r.nome} senza pezzi per capo`, href: `/schede/${s.id}#sez-costi` });
        continue;
      }
      const chiave = r.nome.toLowerCase();
      const g = gruppi.get(chiave) ?? { nome: r.nome, totale: 0, articoli: [] };
      g.articoli.push({ id: s.id, codice: s.codice, nomeArticolo: s.nomeArticolo, perCapo: r.perCapo, capi, pezzi: r.perCapo * capi, stimati });
      gruppi.set(chiave, g);
    }
  }

  const elenco = [...gruppi.values()]
    // Pezzi interi: mezzo laccio non si compra.
    .map((g) => ({ ...g, totale: Math.ceil(g.articoli.reduce((t, a) => t + a.pezzi, 0) - 1e-9) }))
    .sort((a, b) => b.totale - a.totale || a.nome.localeCompare(b.nome, "it"));
  return { gruppi: elenco, problemi, totale: elenco.reduce((t, g) => t + g.totale, 0) };
}

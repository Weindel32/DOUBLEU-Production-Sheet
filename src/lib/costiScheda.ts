import { calcolaRiepilogoCosti, type RiepilogoCosti, type MaterialeCostoInfo } from "@/lib/utils";
import { vociCosto, type VoceCosto } from "@/lib/costoReferenza";

type SchedaCosti = {
  consumoMateriale: string | null;
  accessori: string | null;
  costoTaglio: number | null;
  costoCucitura: number | null;
  costoStampa: number | null;
  costoAcquisto?: number | null;
  costoRicamo: number | null;
  costoLavorazione: number | null;
};

function parseJson<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

/** Costo per capo di una scheda letta dal database, con i prezzi attuali dei materiali. */
export function riepilogoScheda(s: SchedaCosti, materiali: (MaterialeCostoInfo & { id: string })[]): RiepilogoCosti {
  const lavSplit = [s.costoTaglio, s.costoCucitura, s.costoStampa, s.costoRicamo];
  return calcolaRiepilogoCosti(
    {
      consumi: parseJson(s.consumoMateriale, []),
      accessori: parseJson(s.accessori, []),
      // Schede vecchie: solo il totale lavorazione, senza il dettaglio per voce.
      lavorazioni: lavSplit.some((v) => v !== null) ? lavSplit : [s.costoLavorazione],
      acquisto: s.costoAcquisto,
    },
    materiali,
  );
}

/** Voci del costo per capo di una scheda letta dal database: le stesse della scheda e del PDF interno. */
export function vociScheda(
  s: SchedaCosti,
  materiali: (MaterialeCostoInfo & { id: string; nome: string; fornitore?: string | null })[],
  pezzi: number,
): VoceCosto[] {
  // Schede vecchie col solo totale lavorazione: va in Confezione.
  const dettaglio = [s.costoTaglio, s.costoCucitura, s.costoStampa, s.costoRicamo].some((v) => v !== null);
  return vociCosto({
    consumi: parseJson(s.consumoMateriale, []),
    accessori: parseJson(s.accessori, []),
    taglio: s.costoTaglio,
    cucitura: dettaglio ? s.costoCucitura : s.costoLavorazione,
    stampa: s.costoStampa,
    ricamo: s.costoRicamo,
    acquisto: s.costoAcquisto,
  }, materiali, pezzi);
}

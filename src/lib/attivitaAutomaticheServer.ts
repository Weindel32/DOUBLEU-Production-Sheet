// Sincronizzazione delle attività automatiche (etichette e accessori) con il database.
// Si apre una sola attività per tipo e ordine, solo sugli ordini in lavorazione.

import { prisma } from "@/lib/prisma";
import { inLavorazione, type OrdineOrderApp } from "@/lib/orderApp";
import { calcolaEtichette } from "@/lib/etichetteServer";
import { calcolaAccessori } from "@/lib/accessoriServer";
import { AUTOMATICHE, TIPI_AUTOMATICI, contoAccessori, contoEtichette, decidi, type Conto, type TipoAutomatica } from "@/lib/attivitaAutomatiche";
import { TIPI_COSTO_DB } from "@/lib/utils";

type RigaScheda = Parameters<typeof calcolaEtichette>[1][number] & Parameters<typeof calcolaAccessori>[0][number] & { ordineOrderAppId: string | null };
type Materiale = Parameters<typeof calcolaEtichette>[3][number];

/** Conti di etichette e accessori di un ordine, con schede e materiali già letti. */
function conti(ordine: OrdineOrderApp, schede: RigaScheda[], materiali: Materiale[]): Record<TipoAutomatica, Conto> {
  return {
    etichette: contoEtichette(calcolaEtichette(ordine.id, schede, ordine, materiali).gruppi),
    accessori: contoAccessori(calcolaAccessori(schede, ordine).gruppi),
  };
}

/**
 * Allinea le attività automatiche degli ordini dati (solo quelli in lavorazione) ai conti di adesso.
 * `schede`: tutte le schede di produzione di questi ordini (altre schede vengono ignorate).
 * Non rompe mai la pagina che la chiama: in caso di errore lo scrive nel log e basta.
 */
export async function sincronizzaAttivitaAutomatiche(ordini: OrdineOrderApp[], schede: RigaScheda[], materiali?: Materiale[]) {
  const attivi = ordini.filter(inLavorazione);
  if (!attivi.length) return;
  try {
    const mat = materiali ?? await prisma.materiale.findMany({ select: { id: true, nome: true, tipo: true, composizione: true } });
    const esistenti = await prisma.attivita.findMany({
      where: { ordineOrderAppId: { in: attivi.map((o) => o.id) }, automatica: { not: null } },
      select: { id: true, ordineOrderAppId: true, automatica: true, stato: true, riepilogo: true, quantita: true, quantitaFatte: true },
    });
    const daCreare: { ordineOrderAppId: string; automatica: TipoAutomatica; titolo: string; riepilogo: string; quantita: string }[] = [];
    const scritture: Promise<unknown>[] = [];

    for (const o of attivi) {
      const c = conti(o, schede.filter((s) => s.ordineOrderAppId === o.id), mat);
      for (const tipo of TIPI_AUTOMATICI) {
        const e = esistenti.find((x) => x.ordineOrderAppId === o.id && x.automatica === tipo) ?? null;
        const azione = decidi(tipo, e, c[tipo]);
        if (azione.tipo === "crea") daCreare.push({ ordineOrderAppId: o.id, automatica: tipo, titolo: AUTOMATICHE[tipo].titolo, riepilogo: azione.riepilogo, quantita: azione.quantita });
        else if (azione.tipo === "elimina") scritture.push(prisma.attivita.deleteMany({ where: { id: e!.id, stato: { not: "completata" }, quantitaFatte: null } }));
        else if (azione.tipo === "aggiorna") {
          const { riapri, riepilogo, quantita } = azione;
          scritture.push(prisma.attivita.update({
            where: { id: e!.id },
            data: { riepilogo, quantita, ...(riapri ? { stato: "da_fare", completataIl: null } : {}) },
          }));
        }
      }
    }
    // Due pagine aperte insieme: l'indice unico per ordine e tipo evita i doppioni.
    if (daCreare.length) scritture.push(prisma.attivita.createMany({ data: daCreare, skipDuplicates: true }));
    await Promise.all(scritture);
  } catch (err) {
    console.error("Attività automatiche non aggiornate", err);
  }
}

/** Le attività automatiche di un solo ordine (pagine dell'ordine): legge da sé schede e materiali. */
export async function sincronizzaAttivitaOrdine(ordine: OrdineOrderApp | null) {
  if (!ordine || !inLavorazione(ordine)) return;
  const schede = await prisma.scheda.findMany({ where: { ordineOrderAppId: ordine.id, tipo: { notIn: TIPI_COSTO_DB } } })
    .catch((err) => { console.error("Schede non leggibili per le attività automatiche", err); return null; });
  if (schede) await sincronizzaAttivitaAutomatiche([ordine], schede);
}

// Sincronizzazione delle attività automatiche (etichette e accessori) con il database.
// Si apre una sola attività per tipo e ordine, solo sugli ordini in lavorazione.

import { prisma } from "@/lib/prisma";
import { after } from "next/server";
import { inLavorazione, ordiniOrderApp, type OrdineOrderApp } from "@/lib/orderApp";
import { calcolaEtichette } from "@/lib/etichetteServer";
import { calcolaAccessori } from "@/lib/accessoriServer";
import {
  AUTOMATICHE, TIPI_AUTOMATICI, blocchi, contoAccessori, contoEtichette, contoSalvato, decidi, leggiFatte, tipoAutomatica,
  type Conto, type Fatte, type StatoBlocco, type TipoAutomatica,
} from "@/lib/attivitaAutomatiche";
import { oggiIso } from "@/lib/attivita";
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
      select: { id: true, ordineOrderAppId: true, automatica: true, stato: true, riepilogo: true, quantita: true, quantitaFatte: true, completataIl: true },
    });
    const daCreare: { ordineOrderAppId: string; automatica: TipoAutomatica; titolo: string; riepilogo: string; quantita: string }[] = [];
    const scritture: Promise<unknown>[] = [];
    const oggi = oggiIso();

    for (const o of attivi) {
      const c = conti(o, schede.filter((s) => s.ordineOrderAppId === o.id), mat);
      for (const tipo of TIPI_AUTOMATICI) {
        const e = esistenti.find((x) => x.ordineOrderAppId === o.id && x.automatica === tipo) ?? null;
        const azione = decidi(tipo, e, c[tipo], oggi);
        if (azione.tipo === "crea") daCreare.push({ ordineOrderAppId: o.id, automatica: tipo, titolo: AUTOMATICHE[tipo].titolo, riepilogo: azione.riepilogo, quantita: azione.quantita });
        else if (azione.tipo === "elimina") scritture.push(prisma.attivita.deleteMany({ where: { id: e!.id, stato: { not: "completata" }, quantitaFatte: null } }));
        else if (azione.tipo === "aggiorna") scritture.push(prisma.attivita.update({ where: { id: e!.id }, data: azione.campi }));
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

/**
 * Cambia i blocchi fatti di un'attività automatica (spunta di un blocco o dell'attività intera) e
 * ricalcola riepilogo e stato sul conto salvato all'ultima sincronizzazione.
 */
export async function cambiaFatte(id: string, cambia: (tipo: TipoAutomatica, fatte: Fatte, conto: Conto, oggi: string) => Fatte) {
  const a = await prisma.attivita.findUnique({ where: { id } });
  const tipo = tipoAutomatica(a?.automatica);
  if (!a || !tipo) return null;
  const conto = contoSalvato(a) ?? { voci: {}, riepilogo: "" };
  const oggi = oggiIso();
  const fatte = cambia(tipo, leggiFatte(tipo, a, oggi), conto, oggi);
  const azione = decidi(tipo, a, conto, oggi, fatte);
  return azione.tipo === "aggiorna" ? prisma.attivita.update({ where: { id }, data: azione.campi }) : a;
}

/** Stato dei blocchi (composizioni o accessori) di un ordine per la sua pagina; null se l'attività non c'è. */
export async function blocchiOrdine(ordineId: string, tipo: TipoAutomatica, conto: Conto): Promise<{ id: string; blocchi: Map<string, StatoBlocco> } | null> {
  const a = await prisma.attivita.findFirst({ where: { ordineOrderAppId: ordineId, automatica: tipo } }).catch(() => null);
  if (!a) return null;
  const bb = blocchi(tipo, conto, leggiFatte(tipo, a, oggiIso()));
  return { id: a.id, blocchi: new Map(bb.map((b) => [b.gruppo, b])) };
}

/**
 * Dopo una modifica alle schede (salvataggio, nuova scheda, eliminazione): riallinea le attività automatiche
 * degli ordini toccati a risposta già inviata, così il salvataggio non aspetta l'Order App.
 */
export function aggiornaAttivitaDopo(...ordineIds: (string | null | undefined)[]) {
  const ids = [...new Set(ordineIds.filter((x): x is string => !!x))];
  if (!ids.length) return;
  after(async () => {
    const ordini = await ordiniOrderApp().catch(() => []);
    for (const id of ids) await sincronizzaAttivitaOrdine(ordini.find((o) => o.id === id) ?? null);
  });
}

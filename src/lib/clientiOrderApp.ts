import { prisma } from "@/lib/prisma";
import { clientiOrderApp, ordiniOrderApp } from "@/lib/orderApp";
import { firmaDi, type StatoReferenza } from "@/lib/referenze";
import { fasiAcquistato, leggiFasi, type Fasi } from "@/lib/fasi";

/**
 * Cliente locale collegato a un cliente dell'Order App: lo crea la prima volta, poi riusa sempre lo stesso.
 * Il nome è sempre quello dell'Order App: se lì cambia, si aggiorna anche qui.
 */
export async function collegaCliente(orderAppId: string) {
  const oa = (await clientiOrderApp()).find((c) => c.id === orderAppId);
  const esistente = await prisma.cliente.findUnique({ where: { orderAppId } });
  if (esistente) {
    if (oa && (oa.nome !== esistente.nome || oa.citta !== esistente.citta))
      return prisma.cliente.update({ where: { id: esistente.id }, data: { nome: oa.nome, citta: oa.citta } });
    return esistente;
  }
  if (!oa) return null;
  return prisma.cliente.create({ data: { nome: oa.nome, citta: oa.citta, orderAppId: oa.id } });
}

/** Ordine dell'Order App → campi della scheda: l'ordine porta con sé il cliente. */
export async function datiOrdine(ordineId: string | null): Promise<{ ordineOrderAppId: string | null; clienteId?: string | null } | { error: string }> {
  if (!ordineId) return { ordineOrderAppId: null };
  const ordine = (await ordiniOrderApp()).find((o) => o.id === ordineId);
  if (!ordine) return { error: "Ordine non trovato nell'Order App" };
  const cliente = ordine.clienteId ? await collegaCliente(ordine.clienteId) : null;
  // Ordine senza cliente collegato: si tiene il cliente che la scheda ha già.
  return cliente ? { ordineOrderAppId: ordine.id, clienteId: cliente.id } : { ordineOrderAppId: ordine.id };
}

/** L'articolo dell'ordine è comprato già fatto (linea LS24)? */
export async function articoloOrdineAcquistato(ordineId: string | null | undefined, articoloId: string | null | undefined) {
  if (!ordineId || !articoloId) return false;
  const ordine = (await ordiniOrderApp()).find((o) => o.id === ordineId);
  return !!ordine?.referenze.find((r) => r.ids.includes(articoloId))?.acquistato;
}

/**
 * Schede di articoli comprati già fatti con cartamodello, tessuto, taglio o confezione ancora vuoti:
 * si segnano "non serve" (anche quelle fatte prima che la linea LS24 fosse riconosciuta).
 * Una fase già iniziata o fatta resta com'è. Senza toccare updatedAt: non è una modifica dell'utente.
 */
export async function salvaFasiAcquistati(righe: { id: string; fasi: string | null; stato: StatoReferenza }[]) {
  await Promise.all(righe.map(({ id, fasi, stato }) => {
    if (stato.tipo !== "collegata" || !stato.referenza.acquistato) return null;
    const nuove = fasiAcquistato(leggiFasi(fasi));
    return nuove
      ? prisma.$executeRaw`UPDATE "Scheda" SET "fasi" = ${JSON.stringify(nuove)} WHERE "id" = ${id}`
          .catch((err) => console.error("Fasi scheda acquistata non salvate", id, err))
      : null;
  }));
}

/** Fasi delle schede chiuse dalla spedizione nell'Order App (vedi consegneSpedite): senza toccare updatedAt. */
export async function salvaConsegneSpedite(righe: { id: string; fasi: Fasi }[]) {
  await Promise.all(righe.map(({ id, fasi }) =>
    prisma.$executeRaw`UPDATE "Scheda" SET "fasi" = ${JSON.stringify(fasi)} WHERE "id" = ${id}`
      .catch((err) => console.error("Consegna scheda spedita non salvata", id, err))));
}

/** Firma dell'articolo dell'ordine, salvata con il collegamento: ritrova la referenza se l'Order App cambia l'id. */
export async function firmaArticoloOrdine(ordineId: string | null | undefined, articoloId: string | null | undefined) {
  if (!ordineId || !articoloId) return null;
  const ordine = (await ordiniOrderApp()).find((o) => o.id === ordineId);
  return ordine ? firmaDi(ordine.referenze, articoloId) : null;
}

/**
 * Schede ritrovate per firma (l'Order App aveva cambiato l'id dell'articolo): si salva l'id nuovo,
 * così il collegamento torna diretto. Senza toccare updatedAt: non è una modifica dell'utente.
 */
export async function salvaRicollegamenti(righe: { id: string; stato: StatoReferenza }[]) {
  await Promise.all(righe.map(({ id, stato }) => stato.tipo === "collegata" && stato.ricollegata
    ? prisma.$executeRaw`UPDATE "Scheda" SET "articoloOrderAppId" = ${stato.ricollegata} WHERE "id" = ${id}`
        .catch((err) => console.error("Ricollegamento scheda non salvato", id, err))
    : null));
}

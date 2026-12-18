import { prisma } from "@/lib/prisma";
import { ordiniOrderApp, type OrdineOrderApp } from "@/lib/orderApp";
import { statoReferenza } from "@/lib/referenze";
import { chiaveOrderApp, confrontaSchede } from "@/lib/ordineSchede";
import { schedaAcquisto } from "@/lib/approvvigionamentoServer";
import { riepilogoAccessori, type AccessorioScheda } from "@/lib/accessori";
import { TIPI_COSTO_DB } from "@/lib/utils";

function parseJson<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

type RigaScheda = Parameters<typeof schedaAcquisto>[0] & { posizione: number | null; accessori: string | null };

/** Il conto degli accessori con schede e ordine già letti (serve anche alle attività automatiche). */
export function calcolaAccessori(schedeRows: RigaScheda[], ordine: OrdineOrderApp | null) {
  const referenze = ordine?.referenze ?? null;
  const ordinate = [...schedeRows].sort((a, b) => confrontaSchede(
    { posizione: a.posizione, orderApp: chiaveOrderApp(statoReferenza(a, referenze), referenze), nome: a.nomeArticolo },
    { posizione: b.posizione, orderApp: chiaveOrderApp(statoReferenza(b, referenze), referenze), nome: b.nomeArticolo },
  ));
  // Capi LS24 comprati già fatti e schede tolte dall'ordine restano fuori, come negli acquisti di tessuto.
  const schede = ordinate.map((s) => ({ ...schedaAcquisto(s, ordine), accessori: parseJson<AccessorioScheda[]>(s.accessori, []) }));
  return { nSchede: schede.filter((s) => !s.esclusa).length, ...riepilogoAccessori(schede) };
}

/** Accessori da comprare per un ordine: per accessorio, sommati su tutte le schede. */
export async function accessoriOrdine(ordineId: string) {
  const [schedeRows, ordini] = await Promise.all([
    prisma.scheda.findMany({
      where: { ordineOrderAppId: ordineId, tipo: { notIn: TIPI_COSTO_DB } },
      orderBy: { codice: "asc" },
      include: { cliente: { select: { nome: true } } },
    }),
    ordiniOrderApp(),
  ]);
  const ordine = ordini.find((o) => o.id === ordineId) ?? null;
  return {
    ordineId,
    ordine,
    cliente: ordine?.cliente ?? schedeRows.find((s) => s.cliente)?.cliente?.nome ?? null,
    ...calcolaAccessori(schedeRows, ordine),
  };
}

export type AccessoriOrdine = Awaited<ReturnType<typeof accessoriOrdine>>;

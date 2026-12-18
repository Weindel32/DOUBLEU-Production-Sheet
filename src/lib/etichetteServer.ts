import { prisma } from "@/lib/prisma";
import { nomeReferenza, ordiniOrderApp, type OrdineOrderApp } from "@/lib/orderApp";
import { ETICHETTA_PARTE, chiaveParte, parteCoperta, partiReferenza, quotaReferenza, statoReferenza } from "@/lib/referenze";
import { chiaveOrderApp, confrontaSchede } from "@/lib/ordineSchede";
import { riepilogoEtichette, ordinaTaglie, type MaterialeEtichetta, type ProblemaEtichette } from "@/lib/etichette";
import { TIPI_COSTO_DB } from "@/lib/utils";

function parseJson<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

type RigaScheda = Parameters<typeof statoReferenza>[0] & {
  id: string; codice: string; nomeArticolo: string; posizione: number | null;
  quantitaTaglia: string | null; consumoMateriale: string | null; tessutoPrincipale: string | null;
};

/** Etichette di composizione da stampare per un ordine: per composizione, divise per taglia. */
export async function etichetteOrdine(ordineId: string) {
  const [schedeRows, materiali, ordini] = await Promise.all([
    prisma.scheda.findMany({
      where: { ordineOrderAppId: ordineId, tipo: { notIn: TIPI_COSTO_DB } },
      orderBy: { codice: "asc" },
      include: { cliente: { select: { nome: true } } },
    }),
    prisma.materiale.findMany({ select: { id: true, nome: true, tipo: true, composizione: true } }),
    ordiniOrderApp(),
  ]);
  const ordine = ordini.find((o) => o.id === ordineId) ?? null;
  return {
    ordineId,
    ordine,
    cliente: ordine?.cliente ?? schedeRows.find((s) => s.cliente)?.cliente?.nome ?? null,
    ...calcolaEtichette(ordineId, schedeRows, ordine, materiali),
  };
}

/** Il conto delle etichette con schede, ordine e materiali già letti (serve anche alle attività automatiche). */
export function calcolaEtichette(ordineId: string, schedeRows: RigaScheda[], ordine: OrdineOrderApp | null, materiali: MaterialeEtichetta[]) {
  const referenze = ordine?.referenze ?? null;
  const conStato = schedeRows.map((s) => ({ s, ref: statoReferenza(s, referenze) }));
  conStato.sort((a, b) => confrontaSchede(
    { posizione: a.s.posizione, orderApp: chiaveOrderApp(a.ref, referenze), nome: a.s.nomeArticolo },
    { posizione: b.s.posizione, orderApp: chiaveOrderApp(b.ref, referenze), nome: b.s.nomeArticolo },
  ));

  // Le schede tolte dall'ordine non si etichettano.
  const valide = conStato.filter(({ ref }) => ref.tipo !== "non-piu-nell-ordine");
  const { gruppi, problemi, totale } = riepilogoEtichette(valide.map(({ s, ref }) => ({
    id: s.id, codice: s.codice, nomeArticolo: s.nomeArticolo,
    quantitaTaglia: parseJson(s.quantitaTaglia, null),
    taglieOrdine: ref.tipo === "collegata" ? ref.referenza.taglie : null,
    consumi: parseJson<{ materialeId: string; consumoPerCapo?: number | null }[]>(s.consumoMateriale, []),
    tessutoPrincipale: s.tessutoPrincipale,
    acquistato: ref.tipo === "collegata" && ref.referenza.acquistato,
  })), materiali);

  // Referenze dell'ordine senza scheda: senza scheda non c'è il tessuto, quindi nemmeno la composizione.
  const chiavi = valide.flatMap(({ s, ref }) => ref.tipo === "collegata" ? [chiaveParte(s.articoloOrderAppId!, ref.parte)] : []);
  const senzaScheda: ProblemaEtichette[] = (referenze ?? []).flatMap((r) => {
    const parti = partiReferenza(r);
    return parti.filter((p) => !parteCoperta(r, p, chiavi)).map((p) => {
      const q = quotaReferenza(r, p);
      const taglie = ordinaTaglie(q.taglie ?? {}).map(([t, n]) => `${t} ${n}`).join(" · ");
      const nome = [nomeReferenza(r), parti.length > 1 ? ETICHETTA_PARTE[p] : null, r.colore].filter(Boolean).join(" · ");
      return {
        nome,
        motivo: `${r.acquistato ? `${r.linea ?? "LS24"} senza scheda` : "senza scheda"}${taglie ? ` (${taglie})` : q.capi ? ` (${q.capi} capi)` : ""}: crea la scheda e indica il tessuto`,
        href: `/schede/nuova?ordine=${encodeURIComponent(ordineId)}`,
      };
    });
  });

  return {
    nSchede: valide.length,
    gruppi,
    totale,
    problemi: [...senzaScheda, ...problemi],
  };
}

export type EtichetteOrdine = Awaited<ReturnType<typeof etichetteOrdine>>;

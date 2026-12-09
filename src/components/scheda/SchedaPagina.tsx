import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import SchedaDetail, { type SchedaCollegata } from "@/components/scheda/SchedaDetail";
import { baseScheda, normalizzaTipo } from "@/lib/utils";
import { clientiOrderApp, ordiniOrderApp, ordineBreve } from "@/lib/orderApp";
import { chiaveParte, parteScheda, statoReferenza } from "@/lib/referenze";
import { salvaRicollegamenti } from "@/lib/clientiOrderApp";
import { elencoAttivitaSicuro } from "@/lib/attivitaServer";
import { RiquadroAttivita } from "@/components/attivita/Attivita";

function parseJson<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

/**
 * Pagina di una scheda, condivisa da /schede/[id] (ordini) e /articoli/[id] (articoli di costo).
 * Una scheda aperta dal percorso sbagliato viene reindirizzata al suo elenco.
 */
export default async function SchedaPagina({ id, percorso }: { id: string; percorso: "/schede" | "/articoli" }) {
  const scheda = await prisma.scheda.findUnique({
    where: { id },
    include: { cliente: true, loghi: { include: { logo: true } }, materiali: { include: { materiale: true } } },
  });

  if (!scheda) notFound();
  const tipo = normalizzaTipo(scheda.tipo);
  if (baseScheda(tipo) !== percorso) redirect(`${baseScheda(tipo)}/${id}`);

  const [clienti, loghi, materiali, origineRow, ordiniRows, modelli, vociColori, clientiOA, ordiniOA, attivita] = await Promise.all([
    prisma.cliente.findMany({ orderBy: { nome: "asc" } }),
    prisma.logo.findMany({ orderBy: { nome: "asc" } }),
    prisma.materiale.findMany({ orderBy: { nome: "asc" } }),
    scheda.origineId
      ? prisma.scheda.findUnique({ where: { id: scheda.origineId }, select: { id: true, codice: true, nomeArticolo: true, stato: true } })
      : null,
    tipo === "costo"
      ? prisma.scheda.findMany({
          where: { origineId: scheda.id },
          orderBy: { createdAt: "desc" },
          select: { id: true, codice: true, nomeArticolo: true, stato: true, cliente: { select: { nome: true } } },
        })
      : [],
    prisma.modello.findMany({ orderBy: { codice: "asc" }, select: { codice: true, descrizione: true, categoria: true, fascia: true } }),
    prisma.coloreFornitore.findMany(),
    clientiOrderApp(),
    tipo === "costo" ? [] : ordiniOrderApp(),
    tipo === "costo" ? null : elencoAttivitaSicuro({ schedaId: id }),
  ]);

  // Referenze dell'ordine della scheda: null se l'ordine non si legge ora, per non dare falsi avvisi.
  const ordine = scheda.ordineOrderAppId ? ordiniOA.find((o) => o.id === scheda.ordineOrderAppId) : undefined;
  const referenzeOrdine = ordine?.referenze ?? null;
  // Parti di referenza (articolo + adulto/bambino) già prese dalle altre schede dell'ordine.
  const collegateAltrove = ordine
    ? (await prisma.scheda.findMany({
        where: { ordineOrderAppId: ordine.id, id: { not: scheda.id }, articoloOrderAppId: { not: null } },
        select: { articoloOrderAppId: true, firmaOrderApp: true, genere: true },
      })).flatMap((s) => {
        const ref = statoReferenza(s, ordine.referenze);
        return ref.tipo === "collegata" ? [chiaveParte(ref.ricollegata ?? s.articoloOrderAppId!, parteScheda(s.genere))] : [];
      })
    : [];
  // L'id dell'articolo può essere cambiato nell'Order App: ritrovato per firma, si salva quello nuovo.
  const statoRef = statoReferenza(scheda, referenzeOrdine);
  await salvaRicollegamenti([{ id: scheda.id, stato: statoRef }]);
  if (statoRef.tipo === "collegata" && statoRef.ricollegata) scheda.articoloOrderAppId = statoRef.ricollegata;
  const capiOrdine = statoRef.tipo === "collegata" ? statoRef.referenza.capi : null;

  const origine: SchedaCollegata | null = origineRow;
  const ordiniCollegati: SchedaCollegata[] = ordiniRows.map((o) => ({
    id: o.id, codice: o.codice, nomeArticolo: o.nomeArticolo, stato: o.stato, cliente: o.cliente?.nome ?? null,
  }));

  const n = <T,>(v: T | null) => v ?? undefined;
  const schedaData = {
    ...scheda,
    tipo,
    collezione: n(scheda.collezione),
    clienteId: n(scheda.clienteId),
    ordineOrderAppId: n(scheda.ordineOrderAppId),
    articoloOrderAppId: n(scheda.articoloOrderAppId),
    categoria: n(scheda.categoria),
    vestibilita: n(scheda.vestibilita),
    genere: n(scheda.genere),
    stagione: n(scheda.stagione),
    utilizzo: n(scheda.utilizzo),
    tessutoPrincipale: n(scheda.tessutoPrincipale),
    pesoTessuto: n(scheda.pesoTessuto),
    altezzaTessuto: n(scheda.altezzaTessuto),
    tessutoSecondario: n(scheda.tessutoSecondario),
    pesoTessutoSecondario: n(scheda.pesoTessutoSecondario),
    coloreBase: n(scheda.coloreBase),
    coloriSecondari: n(scheda.coloriSecondari),
    collo: n(scheda.collo),
    maniche: n(scheda.maniche),
    noteSpecifiche: n(scheda.noteSpecifiche),
    notePersonalizzazione: n(scheda.notePersonalizzazione),
    colorePrincipale: n(scheda.colorePrincipale),
    coloreSecondario: n(scheda.coloreSecondario),
    noteProduzione: n(scheda.noteProduzione),
    tolleranzaTaglio: n(scheda.tolleranzaTaglio),
    tolleranzaCucitura: n(scheda.tolleranzaCucitura),
    tolleranzaColore: n(scheda.tolleranzaColore),
    tolleranzaStampa: n(scheda.tolleranzaStampa),
    controlloQualita: n(scheda.controlloQualita),
    packaging: n(scheda.packaging),
    costoLavorazione: n(scheda.costoLavorazione),
    costoTaglio: n(scheda.costoTaglio),
    costoCucitura: n(scheda.costoCucitura),
    costoStampa: n(scheda.costoStampa),
    costoRicamo: n(scheda.costoRicamo),
    prezzoVendita: n(scheda.prezzoVendita),
    noteRapide: n(scheda.noteRapide),
    fasi: n(scheda.fasi),
    immagini: parseJson(scheda.immagini, []),
    tabellaMisure: parseJson(scheda.tabellaMisure, {}),
    quantitaTaglia: parseJson(scheda.quantitaTaglia, {}),
    allegati: parseJson(scheda.allegati, []),
    consumoMateriale: parseJson(scheda.consumoMateriale, []),
    accessori: parseJson(scheda.accessori, []),
    campioni: parseJson(scheda.campioni, []),
    createdAt: scheda.createdAt.toISOString(),
    updatedAt: scheda.updatedAt.toISOString(),
  };

  return (
    <SchedaDetail
      key={scheda.id}
      scheda={schedaData}
      clientiDisponibili={clienti}
      loghiDisponibili={loghi}
      materialiDisponibili={materiali}
      origine={origine}
      ordiniCollegati={ordiniCollegati}
      modelli={modelli}
      vociColori={vociColori}
      clientiOrderApp={clientiOA}
      ordiniOrderApp={ordiniOA.map(ordineBreve)}
      referenzeOrdine={referenzeOrdine}
      collegateAltrove={collegateAltrove}
      capiOrdine={capiOrdine}
      attivita={tipo === "costo" ? null : <RiquadroAttivita iniziali={attivita} schedaId={scheda.id} variante="desktop"
        contesto={{ scheda: { id: scheda.id, codice: scheda.codice, nomeArticolo: scheda.nomeArticolo }, ordineId: scheda.ordineOrderAppId, cliente: ordine?.cliente ?? scheda.cliente?.nome ?? null }} />}
    />
  );
}

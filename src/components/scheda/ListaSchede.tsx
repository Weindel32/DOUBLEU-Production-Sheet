import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { Plus, FileText, Search, ChevronRight, ShoppingCart, Receipt, Tag, Package } from "lucide-react";
import {
  formatData, STATI_SCHEDA, TIPI_COSTO_DB, formatEuro, totaleSviluppo,
  FASCE_MODELLO, FASCIA_STYLE, ordinaCategorie, statoOrdine,
} from "@/lib/utils";
import { ordiniOrderApp, type OrdineOrderApp } from "@/lib/orderApp";
import { capiScheda, chiaveParte, ETICHETTA_PARTE, parteCoperta, partiReferenza, statoReferenza } from "@/lib/referenze";
import { salvaRicollegamenti } from "@/lib/clientiOrderApp";
import SchedaRowMenu from "@/components/scheda/SchedaRowMenu";
import MemoriaElenco from "@/components/ui/MemoriaElenco";
import Miniatura from "@/components/ui/Miniatura";
import StatoSchedaToggle, { RendiEsecutive } from "@/components/scheda/StatoSchedaToggle";
import FasiChip from "@/components/scheda/FasiProduzione";
import { chiaveStato, leggiFasi, riepilogoFasi, tempoOrdine, vociStato } from "@/lib/fasi";
import BloccoFiltrabile, { CasellaScheda } from "@/components/ordine/FiltroStati";
import RigheTrascinabili from "@/components/ordine/RigheTrascinabili";
import { chiaveOrderApp, confrontaSchede } from "@/lib/ordineSchede";
import { riepilogoScheda } from "@/lib/costiScheda";
import type { Campione } from "@/types";

type Filtri = { stato?: string; campioni?: string; fascia?: string; q?: string };
type Vista = "articoli" | "ordini";

const SENZA_MODELLO = "Senza modello";

const TESTI: Record<Vista, { titolo: string; base: string; nuovo: string; nuovoHref: string; vuoto: string; singolare: string; plurale: string }> = {
  articoli: {
    titolo: "Articoli e costi", base: "/articoli", nuovo: "Nuovo articolo", nuovoHref: "/schede/nuova?tipo=costo",
    vuoto: "Crea il primo articolo per calcolarne il costo per capo.", singolare: "articolo", plurale: "articoli",
  },
  ordini: {
    titolo: "Schede produzione", base: "/schede", nuovo: "Nuova scheda", nuovoHref: "/schede/nuova",
    vuoto: "Crea la prima scheda di produzione, o parti da un articolo di costo.", singolare: "scheda", plurale: "schede",
  },
};

function parseJson<T>(s: string | null, fallback: T): T {
  if (!s) return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

/** Elenco schede: gli articoli di costo e gli ordini di produzione hanno pagine separate. */
export default async function ListaSchede({ vista, searchParams }: {
  vista: Vista;
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const t = TESTI[vista];
  const str = (k: string) => (typeof searchParams[k] === "string" ? (searchParams[k] as string) : undefined);
  const filtri: Filtri = { stato: str("stato"), campioni: str("campioni"), fascia: str("fascia"), q: str("q") };

  const hrefFiltri = (cambio: Filtri) => {
    const next = { ...filtri, ...cambio };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
    return qs ? `${t.base}?${qs}` : t.base;
  };

  const [schede, materiali, conteggiOrdini, modelli, ordiniOA] = await Promise.all([
    prisma.scheda.findMany({
      where: vista === "articoli" ? { tipo: { in: TIPI_COSTO_DB } } : { tipo: { notIn: TIPI_COSTO_DB } },
      orderBy: { updatedAt: "desc" },
      include: { cliente: true },
    }),
    prisma.materiale.findMany(),
    vista === "articoli"
      ? prisma.scheda.groupBy({ by: ["origineId"], where: { origineId: { not: null } }, _count: { _all: true } })
      : Promise.resolve([]),
    vista === "articoli"
      ? prisma.modello.findMany({ select: { codice: true, categoria: true, fascia: true } })
      : Promise.resolve([]),
    vista === "ordini" ? ordiniOrderApp() : Promise.resolve([] as OrdineOrderApp[]),
  ]);
  const ordineDi = new Map(ordiniOA.map((o) => [o.id, o]));
  const ordiniPerArticolo = new Map(conteggiOrdini.map((c) => [c.origineId, c._count._all]));
  const modelloDi = new Map(modelli.map((m) => [m.codice, m]));

  const righe = schede.map((s) => {
    const costi = riepilogoScheda(s, materiali);
    const campioni = parseJson<Campione[]>(s.campioni, []);
    // Referenza dell'ordine: dà i capi stimati quando mancano le taglie e segnala le schede rimaste orfane.
    const ref = statoReferenza(s, s.ordineOrderAppId ? ordineDi.get(s.ordineOrderAppId)?.referenze ?? null : null);
    const { capi, stimati } = capiScheda(parseJson<Record<string, number>>(s.quantitaTaglia, {}), ref.tipo === "collegata" ? ref.referenza : null);
    return {
      s,
      stato: ref,
      costi,
      copertina: parseJson<string[]>(s.immagini, [])[0],
      pezzi: capi,
      pezziStimati: stimati,
      ref: ref.tipo,
      sviluppo: totaleSviluppo(campioni),
      nCampioni: campioni.length,
      nOrdini: ordiniPerArticolo.get(s.id) ?? 0,
      // Categoria e fascia vengono dal modello collegato, come nella pagina Modelli.
      modello: s.codiceModello ? modelloDi.get(s.codiceModello) : undefined,
    };
  });

  await salvaRicollegamenti(righe.map((r) => ({ id: r.s.id, stato: r.stato })));

  const q = filtri.q?.trim().toLowerCase();
  const filtrate = righe.filter(({ s, nCampioni, modello }) =>
    (!filtri.stato || s.stato === filtri.stato) &&
    (!filtri.fascia || modello?.fascia === filtri.fascia) &&
    (filtri.campioni !== "si" || nCampioni > 0) &&
    (!q || [s.codice, s.codiceModello, s.nomeArticolo, s.cliente?.nome, s.categoria, s.collezione, s.ordineOrderAppId,
      s.ordineOrderAppId ? ordineDi.get(s.ordineOrderAppId)?.cliente : null].some((v) => v?.toLowerCase().includes(q))),
  );

  const chip = (label: string, cambio: Filtri, attivo: boolean) => (
    <Link key={label} href={hrefFiltri(cambio)} aria-current={attivo ? "true" : undefined}
      className={`h-10 px-4 rounded-full border text-sm inline-flex items-center whitespace-nowrap transition-colors ${attivo ? "bg-[#0E1B2C] border-[#0E1B2C] text-white font-semibold" : "bg-white border-[#D6D1C4] text-[#0E1B2C] hover:border-[#0E1B2C]/40"}`}>
      {label}
    </Link>
  );

  // Articoli: un blocco per categoria del modello, nell'ordine di Modelli; senza modello in fondo.
  const gruppi = vista === "articoli"
    ? [
        ...ordinaCategorie(filtrate.flatMap((r) => (r.modello ? [r.modello.categoria] : []))).map((categoria) => ({
          categoria,
          righe: filtrate.filter((r) => r.modello?.categoria === categoria)
            .sort((a, b) => a.s.codiceModello!.localeCompare(b.s.codiceModello!, "it", { numeric: true }) || a.s.nomeArticolo.localeCompare(b.s.nomeArticolo)),
        })),
        { categoria: SENZA_MODELLO, righe: filtrate.filter((r) => !r.modello) },
      ].filter((g) => g.righe.length > 0)
    : [];

  // Ordini: un blocco compatto per ordine dell'Order App, con dentro le sue referenze.
  // Le schede senza ordine si raccolgono per cliente. I blocchi seguono l'ultima scheda modificata.
  type Riga = (typeof filtrate)[number];
  const blocchi = new Map<string, { ordine?: OrdineOrderApp; ordineId?: string; cliente: string | null; righe: Riga[] }>();
  if (vista === "ordini") for (const r of filtrate) {
    const k = r.s.ordineOrderAppId ? `o:${r.s.ordineOrderAppId}` : `c:${r.s.clienteId ?? ""}`;
    const ordine = r.s.ordineOrderAppId ? ordineDi.get(r.s.ordineOrderAppId) : undefined;
    const b = blocchi.get(k) ?? { ordine, ordineId: r.s.ordineOrderAppId ?? undefined, cliente: ordine?.cliente ?? r.s.cliente?.nome ?? null, righe: [] };
    b.righe.push(r);
    blocchi.set(k, b);
  }
  // Dentro un ordine: priorità di produzione scelta a mano, altrimenti l'ordine dell'Order App.
  for (const b of blocchi.values()) if (b.ordineId) {
    const chiave = (r: Riga) => ({ posizione: r.s.posizione, orderApp: chiaveOrderApp(r.stato, b.ordine?.referenze), nome: r.s.nomeArticolo });
    b.righe.sort((x, y) => confrontaSchede(chiave(x), chiave(y)));
  }
  const blocchiOrdine = [...blocchi.values()];

  const aperti = !!filtri.q || blocchiOrdine.length === 1;
  const nessunFiltro = !filtri.stato && !filtri.campioni && !filtri.fascia && !filtri.q;
  const isArticoli = vista === "articoli";
  const cella = "px-3 py-2.5";
  const numero = `${cella} text-right font-mono whitespace-nowrap`;

  // Le righe nascono qui; dentro un ordine collegato le rende RigheTrascinabili (maniglia per cambiare l'ordine).
  const tabella = (righe: Riga[], ordineId?: string) => {
    const voci = righe.map(({ s, stato: statoRef, costi, copertina, pezzi, pezziStimati, ref, sviluppo, nCampioni, nOrdini, modello }) => {
      // Adulto o Bambino solo quando la referenza li ha entrambi: altrimenti non c'è niente da distinguere.
      const parte = statoRef.tipo === "collegata" && partiReferenza(statoRef.referenza).length > 1 ? statoRef.parte : null;
      const stato = STATI_SCHEDA.find((x) => x.value === s.stato);
      // Negli articoli categoria e fascia sono già nel blocco e nel badge.
      const dettagli = isArticoli
        ? (modello ? null : s.categoria)
        : [s.categoria, s.genere, pezzi > 0 ? `${pezzi} pz${pezziStimati ? " stimati" : ""}` : null].filter(Boolean).join(" · ");
      const href = `${t.base}/${s.id}`;
      return {
        id: s.id,
        stato: isArticoli ? undefined : chiaveStato(s.stato, leggiFasi(s.fasi)),
        nome: s.nomeArticolo,
        celle: (
          <>
                {!isArticoli && <td className="pl-3 py-2.5"><CasellaScheda id={s.id} nome={s.nomeArticolo} /></td>}
                <td className="pl-4 pr-2 py-2.5">
                  <Link href={href} tabIndex={-1} aria-hidden className="block w-14 h-14 rounded-[10px] bg-[#EEEBE3] overflow-hidden">
                    {copertina && <Miniatura src={copertina} lato={56} className="w-full h-full object-cover" />}
                  </Link>
                </td>
                <td className={`${cella} font-mono text-sm whitespace-nowrap`}>
                  {s.codiceModello
                    ? <><span className="font-semibold text-[#0E1B2C]">{s.codiceModello}</span><div className="text-xs text-[#5F6878]">{s.codice}</div></>
                    : <span className="text-[#0E1B2C]">{s.codice}</span>}
                </td>
                <td className={cella}>
                  <Link href={href} className="font-semibold text-[#0E1B2C] hover:text-[#1F3A68] hover:underline underline-offset-2">
                    {s.nomeArticolo}
                  </Link>
                  {modello && (
                    <span className={`ml-2 align-middle text-xs font-semibold px-2 py-0.5 rounded-full ${FASCIA_STYLE[modello.fascia] ?? "bg-[#EEEBE3] text-[#4A5566]"}`}>
                      {modello.fascia}
                    </span>
                  )}
                  {parte && (
                    <span className={`ml-2 align-middle text-xs font-semibold px-2 py-0.5 rounded-full ${parte === "bambino" ? FASCIA_STYLE.Kids : FASCIA_STYLE.Adulto}`}>{ETICHETTA_PARTE[parte]}</span>
                  )}
                  {ref === "non-piu-nell-ordine" && (
                    <span className="ml-2 align-middle text-xs font-semibold px-2 py-0.5 rounded-full bg-[#FBEDE5] text-[#A8461F]">Non più nell&apos;ordine</span>
                  )}
                  {ref === "da-collegare" && (
                    <span className="ml-2 align-middle text-xs font-medium px-2 py-0.5 rounded-full bg-[#EEF2F8] text-[#1F3A68]">Da collegare</span>
                  )}
                  {dettagli && <div className="text-[13px] text-[#5F6878]">{dettagli}</div>}
                </td>
                <td className={numero}>{costi.totale > 0 ? formatEuro(costi.totale) : "—"}</td>
                {isArticoli && (
                  <td className={`${numero} text-[#1F3A68]`}>
                    {nCampioni > 0 ? formatEuro(sviluppo) : "—"}
                    {nCampioni > 0 && <div className="text-xs text-[#5F6878] font-sans">{nCampioni} {nCampioni === 1 ? "campione" : "campioni"}</div>}
                  </td>
                )}
                {isArticoli && <td className={numero}>{nOrdini || "—"}</td>}
                <td className={cella}>
                  {!isArticoli && stato && <StatoSchedaToggle key={s.stato} id={s.id} stato={s.stato} />}
                  {/* Esecutiva = in produzione: al posto della data, la fase a cui è arrivata. */}
                  {!isArticoli && s.stato === "esecutiva"
                    ? <div className="mt-1 -mx-1.5"><FasiChip id={s.id} fasi={leggiFasi(s.fasi)} /></div>
                    : <div className={`text-xs text-[#5F6878] ${isArticoli ? "" : "mt-1"}`}>{formatData(s.updatedAt)}</div>}
                </td>
                <td className="px-2 py-2.5 text-right">
                  <SchedaRowMenu id={s.id} nome={s.nomeArticolo} statoCorrente={s.stato} base={t.base} />
                </td>
          </>
        ),
      };
    });
    return (
    <div className="overflow-x-auto">
      {/* Larghezze fisse: le colonne restano allineate tra un blocco e l'altro. */}
      <table className="w-full text-[15px] min-w-[720px] table-fixed">
        <colgroup>
          {!isArticoli && <><col className="w-8" /><col className="w-11" /></>}
          <col className="w-[72px]" /><col className="w-[140px]" /><col />
          <col className="w-[110px]" />
          {isArticoli && <><col className="w-[120px]" /><col className="w-[76px]" /></>}
          <col className="w-[120px]" /><col className="w-12" />
        </colgroup>
        <thead>
          <tr className="border-b border-[#E4E0D6] text-left">
            {!isArticoli && <th className="py-3"><span className="sr-only">Sposta</span></th>}
            {!isArticoli && <th className="pl-3 py-3"><span className="sr-only">Seleziona</span></th>}
            <th className="pl-4 pr-2 py-3 w-[72px]"><span className="sr-only">Foto</span></th>
            <th className={cella}>Modello / codice</th>
            <th className={cella}>Articolo</th>
              <th className={`${cella} text-right`}>Costo / capo</th>
            {isArticoli && <th className={`${cella} text-right`}>Sviluppo</th>}
            {isArticoli && <th className={`${cella} text-right`}>Ordini</th>}
            <th className={cella}>{isArticoli ? "Aggiornato" : "Stato"}</th>
            <th className="px-3 py-3 w-12"><span className="sr-only">Azioni</span></th>
          </tr>
        </thead>
        {ordineId ? <RigheTrascinabili ordineId={ordineId} righe={voci} /> : (
          <tbody>
            {voci.map((v) => (
              <tr key={v.id} data-stato={v.stato} className="border-b border-[#EFEBE2] last:border-0">
                {!isArticoli && <td />}
                {v.celle}
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
  };

  return (
    <div className="p-6 lg:p-8 space-y-5">
      <MemoriaElenco base={t.base} />
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[220px]">
          <h1 className="font-display text-[34px] font-extrabold tracking-tight text-[#0E1B2C] leading-tight">{t.titolo}</h1>
          <p className="text-sm text-[#5F6878] mt-1">
            {schede.length} {schede.length === 1 ? t.singolare : t.plurale}
            {!isArticoli && blocchiOrdine.length > 0 && ` · ${blocchiOrdine.length} ${blocchiOrdine.length === 1 ? "gruppo" : "gruppi"} per ordine`}
            {isArticoli && " · costo per capo per preventivi e ordini, sviluppo campioni a parte"}
          </p>
        </div>
        <form action={t.base} className="w-full sm:w-80">
          {filtri.stato && <input type="hidden" name="stato" value={filtri.stato} />}
          {filtri.campioni && <input type="hidden" name="campioni" value={filtri.campioni} />}
          {filtri.fascia && <input type="hidden" name="fascia" value={filtri.fascia} />}
          <label className="h-12 border border-[#D6D1C4] rounded-xl bg-white flex items-center gap-2.5 px-3.5 text-[#5F6878] focus-within:border-[#1F3A68]">
            <Search size={18} />
            <input type="search" name="q" defaultValue={filtri.q} placeholder={isArticoli ? "Cerca codice o articolo" : "Cerca ordine, club, articolo"} aria-label="Cerca"
              className="flex-1 min-w-0 border-0 !shadow-none bg-transparent p-0 text-[15px]" />
          </label>
        </form>
        <Link href={t.nuovoHref}
          className="h-12 px-5 rounded-xl bg-[#0E1B2C] hover:bg-[#1F3A68] text-white text-[15px] font-semibold inline-flex items-center gap-2">
          <Plus size={18} /> {t.nuovo}
        </Link>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {chip("Tutti", { stato: undefined, campioni: undefined, fascia: undefined }, nessunFiltro || (!filtri.stato && !filtri.campioni && !filtri.fascia))}
        {isArticoli && FASCE_MODELLO.map((f) => chip(f, { fascia: filtri.fascia === f ? undefined : f }, filtri.fascia === f))}
        {isArticoli && <span aria-hidden className="w-px h-6 bg-[#D6D1C4] mx-1" />}
        {!isArticoli && STATI_SCHEDA.map((st) => chip(st.label, { stato: filtri.stato === st.value ? undefined : st.value }, filtri.stato === st.value))}
        {isArticoli && chip("Con campioni", { campioni: filtri.campioni === "si" ? undefined : "si" }, filtri.campioni === "si")}
      </div>

      {filtrate.length === 0 ? (
        <div className="bg-white border border-[#E4E0D6] rounded-2xl text-center py-16 px-6">
          <FileText size={44} className="mx-auto mb-4 text-[#5F6878]" />
          <h2 className="font-display text-lg font-bold text-[#0E1B2C] mb-1">
            {schede.length === 0 ? `Nessun${isArticoli ? " articolo" : "a scheda"}` : "Niente con questi filtri"}
          </h2>
          <p className="text-[#5F6878] text-sm mb-5">{schede.length === 0 ? t.vuoto : "Togli qualche filtro o cambia ricerca."}</p>
          {schede.length === 0
            ? <Link href={t.nuovoHref} className="h-11 px-5 rounded-xl bg-[#0E1B2C] text-white text-sm font-semibold inline-flex items-center gap-2"><Plus size={16} /> {t.nuovo}</Link>
            : <Link href={t.base} className="h-11 px-5 rounded-xl border border-[#D6D1C4] text-[#0E1B2C] text-sm font-medium inline-flex items-center">Mostra tutti</Link>}
        </div>
      ) : (
        <div className="space-y-5">
          {isArticoli ? gruppi.map((g) => (
            <section key={g.categoria ?? "tutte"} className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden">
              {g.categoria && (
                <div className="px-5 py-3 border-b border-[#E4E0D6] bg-[#FBFAF7] flex items-baseline justify-between">
                  <h2 className="font-display text-[17px] font-bold text-[#0E1B2C]">{g.categoria}</h2>
                  <span className="text-xs text-[#5F6878]">{g.righe.length} {g.righe.length === 1 ? t.singolare : t.plurale}</span>
                </div>
              )}
              {tabella(g.righe)}
            </section>
          )) : blocchiOrdine.map((b) => {
            const pezzi = b.righe.filter((r) => r.ref !== "non-piu-nell-ordine").reduce((tot, r) => tot + r.pezzi, 0);
            const bozze = b.righe.filter((r) => r.s.stato === "bozza").length;
            const fasiEsecutive = b.righe.filter((r) => r.s.stato === "esecutiva" && r.ref !== "non-piu-nell-ordine").map((r) => leggiFasi(r.s.fasi));
            const fasiOrdine = riepilogoFasi(fasiEsecutive);
            const bozzeValide = b.righe.filter((r) => r.s.stato === "bozza" && r.ref !== "non-piu-nell-ordine").map((r) => r.s.id);
            const tempo = tempoOrdine(fasiEsecutive, bozzeValide.length === 0);
            const orfane = b.righe.filter((r) => r.ref === "non-piu-nell-ordine").length;
            const valide = b.righe.length - orfane;
            // Ogni referenza chiede una scheda per parte: adulto, e bambino se ci sono taglie bambino.
            const coperte = b.righe.flatMap((r) => r.stato.tipo === "collegata" ? [chiaveParte(r.s.articoloOrderAppId!, r.stato.parte)] : []);
            // I capi comprati già fatti (LS24) non chiedono una scheda.
            const necessarie = b.ordine ? b.ordine.referenze.filter((r) => !r.acquistato).flatMap((r) => partiReferenza(r).map((p) => ({ r, p }))) : [];
            const daCollegare = b.righe.filter((r) => r.ref === "da-collegare").length;
            const scoperte = necessarie.filter(({ r, p }) => !parteCoperta(r, p, coperte));
            const mancanti = Math.max(0, scoperte.length - daCollegare);
            return (
              <details key={b.ordineId ?? `c:${b.cliente}`} data-blocco={b.ordineId ?? `c:${b.cliente}`} open={aperti} className="group bg-white border border-[#E4E0D6] rounded-2xl overflow-clip">
                <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer px-5 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-1 hover:bg-[#FBFAF7] group-open:border-b group-open:border-[#E4E0D6] group-open:bg-[#FBFAF7]">
                  <ChevronRight size={18} className="text-[#5F6878] transition-transform group-open:rotate-90 flex-shrink-0" />
                  <div className="flex-1 min-w-[220px]">
                    <div className={`font-display text-[17px] font-bold ${b.cliente ? "text-[#1F3A68]" : "text-[#5F6878]"}`}>{b.cliente ?? "Senza cliente"}</div>
                    <div className="text-[13px] text-[#5F6878]">
                      {b.ordineId
                        ? <><span className="font-mono text-[#0E1B2C]">{b.ordineId}</span>{b.ordine?.data && <> · {b.ordine.data}</>}{b.ordine?.stato && <> · {statoOrdine(b.ordine.stato)}</>}</>
                        : "Senza ordine collegato"}
                    </div>
                    {(tempo || fasiOrdine) && (
                      <div className="text-[13px] mt-0.5">
                        {tempo && <span className={`font-bold ${tempo.chiuso ? "text-[#1D6B4A]" : "text-[#0E1B2C]"}`}>{tempo.testo}</span>}
                        {tempo && fasiOrdine && !tempo.chiuso && <span className="text-[#5F6878]"> · </span>}
                        {fasiOrdine && !tempo?.chiuso && <span className="font-semibold text-[#1F3A68]">{fasiOrdine}</span>}
                      </div>
                    )}
                  </div>
                  <div className="text-sm text-[#0E1B2C] text-right">
                    <span className="font-semibold">{valide} {valide === 1 ? "referenza" : "referenze"}</span>
                    {necessarie.length > 0 && <span className="text-[#5F6878]"> su {necessarie.length}</span>}
                    <div className="text-xs text-[#5F6878]">
                      {[pezzi > 0 ? `${pezzi} pz` : null, bozze > 0 ? `${bozze} in bozza` : null, orfane > 0 ? `${orfane} non più nell'ordine` : null,
                        mancanti > 0 ? `${mancanti} da creare` : null].filter(Boolean).join(" · ") || "\u00a0"}
                    </div>
                  </div>
                  {bozzeValide.length > 0 && <RendiEsecutive ids={bozzeValide} />}
                  {b.ordineId && (
                    <Link href={`/schede/ordine/${encodeURIComponent(b.ordineId)}`}
                      className="h-10 px-3.5 rounded-lg border border-[#D6D1C4] text-[13px] font-semibold text-[#0E1B2C] inline-flex items-center gap-1.5 hover:border-[#0E1B2C]/40">
                      <ShoppingCart size={15} /> Acquisti
                    </Link>
                  )}
                  {b.ordineId && (
                    <Link href={`/schede/ordine/${encodeURIComponent(b.ordineId)}/consuntivo`}
                      className="h-10 px-3.5 rounded-lg border border-[#D6D1C4] text-[13px] font-semibold text-[#0E1B2C] inline-flex items-center gap-1.5 hover:border-[#0E1B2C]/40">
                      <Receipt size={15} /> Consuntivo
                    </Link>
                  )}
                  {b.ordineId && (
                    <Link href={`/schede/ordine/${encodeURIComponent(b.ordineId)}/etichette`}
                      className="h-10 px-3.5 rounded-lg border border-[#D6D1C4] text-[13px] font-semibold text-[#0E1B2C] inline-flex items-center gap-1.5 hover:border-[#0E1B2C]/40">
                      <Tag size={15} /> Etichette
                    </Link>
                  )}
                  {b.ordineId && (
                    <Link href={`/schede/ordine/${encodeURIComponent(b.ordineId)}/accessori`}
                      className="h-10 px-3.5 rounded-lg border border-[#D6D1C4] text-[13px] font-semibold text-[#0E1B2C] inline-flex items-center gap-1.5 hover:border-[#0E1B2C]/40">
                      <Package size={15} /> Accessori
                    </Link>
                  )}
                  {b.ordineId && (
                    <Link href={`/schede/nuova?ordine=${encodeURIComponent(b.ordineId)}`}
                      className={`h-10 px-3.5 rounded-lg border text-[13px] font-semibold inline-flex items-center gap-1.5 ${mancanti > 0 ? "border-[#0E1B2C] text-[#0E1B2C] hover:bg-[#0E1B2C] hover:text-white" : "border-[#D6D1C4] text-[#4A5566] hover:border-[#0E1B2C]/40"}`}>
                      <Plus size={15} /> Referenza
                    </Link>
                  )}
                </summary>
                <BloccoFiltrabile ordineId={b.ordineId}
                  voci={vociStato(b.righe.map((r) => ({ stato: r.s.stato, fasi: leggiFasi(r.s.fasi) })))}
                  righe={b.righe.map((r) => ({ id: r.s.id, pezzi: r.pezzi, stato: chiaveStato(r.s.stato, leggiFasi(r.s.fasi)) }))}>
                  {tabella(b.righe, b.ordineId)}
                </BloccoFiltrabile>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FileDown, Copy, CheckCircle, Trash2, Loader2, Save, AlertCircle, PackagePlus, ArrowUpRight } from "lucide-react";
import {
  STATI_SCHEDA, StatoScheda, TIPI_SCHEDA, normalizzaTipo, baseScheda, formatData, formatOra, formatEuro,
  calcolaTotaleQuantita, totaleSviluppo, type RiepilogoCosti,
} from "@/lib/utils";
import TabArticolo, { type TabArticoloHandle, type ColoriMeta } from "./TabArticolo";
import TabPersonalizzazione, { type TabPersonalizzazioneHandle } from "./TabPersonalizzazione";
import TabMisure, { type TabMisureHandle } from "./TabMisure";
import TabProduzione, { type TabProduzioneHandle, type AcquistoRiepilogo } from "./TabProduzione";
import TabCampioni from "./TabCampioni";
import CostiStampa, { type CostiStampaHandle } from "./CostiStampa";
import { Segmented } from "@/components/ui/Form";
import type { SchedaCompleta, QuantitaTaglia, Campione } from "@/types";
import type { ModelloBreve } from "@/components/modelli/CampoModello";
import type { VoceColore } from "@/lib/colori";
import type { ClienteOrderApp, OrdineBreve, ReferenzaOrderApp } from "@/lib/orderApp";
import AvvisiReferenza from "./AvvisiReferenza";
import { LinkElenco } from "@/components/ui/MemoriaElenco";
import { FasiLista } from "./FasiProduzione";
import { leggiFasi } from "@/lib/fasi";
import { statoReferenza } from "@/lib/referenze";

export interface SchedaCollegata {
  id: string;
  codice: string;
  nomeArticolo: string;
  stato: string;
  cliente?: string | null;
}

interface Props {
  scheda: SchedaCompleta;
  clientiDisponibili: { id: string; nome: string; orderAppId?: string | null }[];
  loghiDisponibili: { id: string; nome: string; file: string; tipo: string }[];
  materialiDisponibili: { id: string; nome: string; tipo: string; costoMetro: number | null; prezzoKg: number | null; unitaMisura: string | null; peso: string | null; unitaPeso: string | null; larghezza: string | null; fornitore?: string | null; colori?: string | null; coloriNomi?: string | null }[];
  /** Ordine nato da un articolo di costo: l'articolo di partenza. */
  origine?: SchedaCollegata | null;
  /** Articolo di costo: gli ordini creati da lui. */
  ordiniCollegati?: SchedaCollegata[];
  modelli?: ModelloBreve[];
  vociColori?: VoceColore[];
  clientiOrderApp?: ClienteOrderApp[];
  ordiniOrderApp?: OrdineBreve[];
  /** Referenze dell'ordine della scheda (null = nessun ordine o ordine non leggibile ora). */
  referenzeOrdine?: ReferenzaOrderApp[] | null;
  collegateAltrove?: string[];
  /** Capi della referenza nell'ordine: stima per costi e acquisti finché la scheda non ha le taglie. */
  capiOrdine?: number | null;
  /** Riquadro delle attività della scheda (solo schede di produzione). */
  attivita?: ReactNode;
}

const SEZIONI = [
  { id: "sez-articolo", label: "Articolo", soloOrdine: false },
  { id: "sez-personalizzazione", label: "Personalizzazione", soloOrdine: true },
  { id: "sez-misure", label: "Misure e quantità", soloOrdine: true },
  { id: "sez-costi", label: "Costi", soloOrdine: false },
  { id: "sez-costo-referenza", label: "Costo referenza", soloOrdine: true },
  { id: "sez-produzione", label: "Produzione", soloOrdine: true },
  { id: "sez-campioni", label: "Campioni", soloOrdine: false },
];

const STATI_OPZIONI = STATI_SCHEDA.map((s) => ({ value: s.value, label: s.label }));

const RIEPILOGO_VUOTO: RiepilogoCosti = { materiali: 0, accessori: 0, lavorazioni: 0, acquisto: 0, totale: 0 };

/** Scheda stampa di un capo comprato già fatto (LS24): solo taglie e i due costi. */
const SEZIONI_STAMPA = [
  { id: "sez-misure", label: "Taglie e quantità" },
  { id: "sez-costi", label: "Costi" },
];

export default function SchedaDetail({ scheda, clientiDisponibili, loghiDisponibili, materialiDisponibili, origine, ordiniCollegati = [], modelli = [], vociColori = [], clientiOrderApp = [], ordiniOrderApp = [], referenzeOrdine = null, collegateAltrove = [], capiOrdine = null, attivita }: Props) {
  const router = useRouter();
  const tipo = normalizzaTipo(scheda.tipo);
  const isCosto = tipo === "costo";
  const base = baseScheda(tipo);
  const tipoInfo = TIPI_SCHEDA.find((t) => t.value === tipo)!;

  const [statoCorrente, setStatoCorrente] = useState<StatoScheda>(scheda.stato as StatoScheda);
  const [meta, setMeta] = useState({
    nomeArticolo: scheda.nomeArticolo, codice: scheda.codice, categoria: scheda.categoria || "", codiceModello: scheda.codiceModello || "",
    produttore: scheda.produttore || "",
  });
  // Tessuto e colori come sono ora nella scheda articolo: i Materiali chiedono il consumo di ogni colore.
  const [colori, setColori] = useState<ColoriMeta>({
    tessutoPrincipale: scheda.tessutoPrincipale || "", coloreBase: scheda.coloreBase || "", coloreBaseCodice: scheda.coloreBaseCodice || "",
    coloriSecondari: scheda.coloriSecondari || "", coloriSecondariCodice: scheda.coloriSecondariCodice || "",
  });
  // Categoria e modello cambiati in Articolo decidono subito l'elastico in Misure, senza ricaricare
  const schedaMisure = useMemo(() => ({ ...scheda, categoria: meta.categoria, codiceModello: meta.codiceModello }), [scheda, meta.categoria, meta.codiceModello]);
  const [savedAt, setSavedAt] = useState(formatOra(scheda.updatedAt));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [noteRapide, setNoteRapide] = useState(scheda.noteRapide || "");
  const [riepilogo, setRiepilogo] = useState<RiepilogoCosti>(RIEPILOGO_VUOTO);
  const [sviluppo, setSviluppo] = useState(() => {
    const c = (scheda.campioni as Campione[]) || [];
    return { totale: totaleSviluppo(c), numero: c.length };
  });
  const [quantita, setQuantita] = useState<QuantitaTaglia>((scheda.quantitaTaglia as QuantitaTaglia) || {});
  const [sezioneAttiva, setSezioneAttiva] = useState("sez-articolo");
  const [creandoOrdine, setCreandoOrdine] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const tabArticoloRef = useRef<TabArticoloHandle>(null);
  const tabPersonalizzazioneRef = useRef<TabPersonalizzazioneHandle>(null);
  const tabMisureRef = useRef<TabMisureHandle>(null);
  const tabProduzioneRef = useRef<TabProduzioneHandle>(null);
  const costiStampaRef = useRef<CostiStampaHandle>(null);

  // Referenza dell'ordine acquistata già fatta (linea LS24): la scheda serve solo per la stampa.
  const statoRef = !isCosto ? statoReferenza({ articoloOrderAppId: scheda.articoloOrderAppId ?? null, firmaOrderApp: scheda.firmaOrderApp ?? null, genere: scheda.genere ?? null }, referenzeOrdine) : null;
  const soloStampa = statoRef?.tipo === "collegata" && statoRef.referenza.acquistato;
  const sezioni = soloStampa ? SEZIONI_STAMPA : SEZIONI.filter((s) => !s.soloOrdine || !isCosto);
  // Senza taglie si usano i capi dell'ordine, come stima.
  const pezziPropri = isCosto ? 0 : calcolaTotaleQuantita(quantita);
  const pezziStimati = !isCosto && pezziPropri === 0 && !!capiOrdine;
  const totalePezzi = pezziStimati ? capiOrdine! : pezziPropri;
  const [acquisti, setAcquisti] = useState<AcquistoRiepilogo[]>([]);

  // Evidenzia nell'indice la sezione che si sta leggendo.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visibile = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visibile) setSezioneAttiva(visibile.target.id);
      },
      { root, rootMargin: "-10% 0px -75% 0px" },
    );
    sezioni.forEach((s) => { const el = document.getElementById(s.id); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Link diretto a una sezione (es. nuovo articolo di costo → #sez-costi).
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id.startsWith("sez-")) setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 50);
  }, []);

  const vaiA = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setSezioneAttiva(id);
  };

  // Salvataggi sovrapposti (il tasto Salva ne lancia uno per sezione) si giudicano insieme:
  // l'indicatore cambia solo quando sono finiti tutti, e basta un errore per mostrarlo.
  const inCorso = useRef(0);
  const erroreLotto = useRef<string | null>(null);

  const handleSave = useCallback(async (data: Partial<SchedaCompleta>) => {
    if (inCorso.current++ === 0) erroreLotto.current = null;
    setSaving(true);
    try {
      const res = await fetch(`/api/schede/${scheda.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        erroreLotto.current ??= body?.error || `Salvataggio non riuscito (errore ${res.status})`;
      }
    } catch {
      erroreLotto.current ??= "Salvataggio non riuscito: controlla la connessione";
    } finally {
      if (--inCorso.current === 0) {
        setSaving(false);
        setSaveError(erroreLotto.current);
        if (!erroreLotto.current) setSavedAt(formatOra(new Date()));
      }
    }
  }, [scheda.id]);

  const handleGlobalSave = useCallback(async () => {
    await Promise.all([
      tabArticoloRef.current?.save(),
      tabPersonalizzazioneRef.current?.save(),
      tabMisureRef.current?.save(),
      tabProduzioneRef.current?.save(),
      costiStampaRef.current?.save(),
    ]);
  }, []);

  const cambiaStato = async (nuovo: string) => {
    setStatoCorrente(nuovo as StatoScheda);
    await handleSave({ stato: nuovo });
  };

  const handleElimina = async () => {
    const avviso = ordiniCollegati.length > 0
      ? ` Gli ${ordiniCollegati.length} ordini creati da questo articolo restano, ma perdono il collegamento.`
      : "";
    if (!confirm(`Eliminare definitivamente "${meta.nomeArticolo}"? L'operazione non è reversibile.${avviso}`)) return;
    await fetch(`/api/schede/${scheda.id}`, { method: "DELETE" });
    router.push(base);
  };

  // Copia lato server dallo stato salvato: prima salvo tutto, così la copia include le ultime modifiche.
  const copia = async (modo: "ordine" | "duplica" | "bambino") => {
    await handleGlobalSave();
    const res = await fetch(`/api/schede/${scheda.id}/copia`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modo }),
    });
    const nuova = await res.json().catch(() => ({}));
    if (!res.ok || !nuova.id) {
      setSaveError(nuova.error || (modo === "ordine" ? "Creazione ordine non riuscita" : modo === "bambino" ? "Creazione scheda Bambino non riuscita" : "Duplicazione non riuscita"));
      return false;
    }
    window.location.href = `${baseScheda(nuova.tipo)}/${nuova.id}`;
    return true;
  };

  const creaOrdine = async () => {
    setCreandoOrdine(true);
    if (!(await copia("ordine"))) setCreandoOrdine(false);
  };

  const quote = riepilogo.totale > 0 ? soloStampa ? [
    { label: "Acquisto", v: riepilogo.acquisto, c: "#E8A27E" },
    { label: "Stampa", v: riepilogo.lavorazioni, c: "#7F97BC" },
    { label: "Altro", v: riepilogo.materiali + riepilogo.accessori, c: "#F3D3BF" },
  ].filter((q) => q.label !== "Altro" || q.v > 0) : [
    { label: "Acquisto", v: riepilogo.acquisto, c: "#C9A24A" },
    { label: "Materiali", v: riepilogo.materiali, c: "#E8A27E" },
    { label: "Accessori", v: riepilogo.accessori, c: "#F3D3BF" },
    { label: "Lavorazioni", v: riepilogo.lavorazioni, c: "#7F97BC" },
  ].filter((q) => q.label !== "Acquisto" || q.v > 0) : [];

  return (
    <div className="flex flex-col h-screen">

      {/* ── Intestazione ─────────────────────────────────── */}
      <header className="flex-shrink-0 bg-[#FBFAF7] border-b border-[#E4E0D6] px-6 py-3 flex flex-wrap lg:flex-nowrap items-center gap-3 xl:gap-4">
        <LinkElenco base={base} aria-label={isCosto ? "Torna ad articoli e costi" : "Torna alle schede produzione"}
          className="w-11 h-11 rounded-[10px] border border-[#D6D1C4] bg-white flex items-center justify-center text-[#0E1B2C] hover:border-[#0E1B2C]/40">
          <ArrowLeft size={18} />
        </LinkElenco>
        <div className="flex-1 min-w-[260px] lg:min-w-0">
          <div className="text-xs text-[#5F6878]">
            {meta.codiceModello && <><span className="font-mono font-semibold text-[#0E1B2C]">{meta.codiceModello}</span> · </>}
            <span className="font-mono">{meta.codice}</span>
            {scheda.cliente?.nome && <> · <span className="font-semibold text-[#1F3A68]">{scheda.cliente.nome}</span></>}
            {meta.categoria && <> · {meta.categoria}</>}
          </div>
          <div className="flex items-center gap-2.5 mt-0.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0E1B2C] truncate">{meta.nomeArticolo}</h1>
            <span className={`badge badge-${tipo} flex-shrink-0`}>{tipoInfo.breve}</span>
          </div>
        </div>

        <Segmented options={STATI_OPZIONI} value={statoCorrente} onChange={cambiaStato} className="w-[190px] flex-shrink-0" />

        <div className="flex items-center gap-1.5 text-[13px] flex-shrink-0" aria-live="polite">
          {saving
            ? <><Loader2 size={15} className="animate-spin text-[#1F3A68]" /><span className="text-[#1F3A68] hidden xl:inline">Salvataggio…</span></>
            : saveError
              ? <><AlertCircle size={15} className="text-red-700" /><span className="text-red-700">Non salvato</span></>
              : <><CheckCircle size={15} className="text-[#1D6B4A]" /><span className="text-[#1D6B4A]"><span className="hidden xl:inline">Salvato </span>{savedAt}</span></>}
        </div>

        <button type="button" onClick={handleGlobalSave} disabled={saving} aria-label="Salva tutto"
          className="h-11 px-3 xl:px-4 flex-shrink-0 rounded-[10px] border border-[#D6D1C4] bg-white text-sm font-medium text-[#0E1B2C] flex items-center gap-2 hover:border-[#0E1B2C]/40 disabled:opacity-50">
          <Save size={16} /> <span className="hidden xl:inline">Salva</span>
        </button>
        {!isCosto && (
          <a href={`/api/schede/${scheda.id}/pdf?tipo=tecnico`} target="_blank" rel="noreferrer"
            className="h-11 px-3 xl:px-4 flex-shrink-0 rounded-[10px] border border-[#D6D1C4] bg-white text-sm font-medium text-[#0E1B2C] flex items-center gap-2 hover:border-[#0E1B2C]/40">
            <FileDown size={16} /> <span><span className="hidden xl:inline">PDF </span>Produttore</span>
          </a>
        )}
        <a href={`/api/schede/${scheda.id}/pdf?tipo=interno`} target="_blank" rel="noreferrer"
          className="h-11 px-3 xl:px-4 flex-shrink-0 rounded-[10px] bg-[#0E1B2C] text-sm font-semibold text-white flex items-center gap-2 hover:bg-[#1F3A68]">
          <FileDown size={16} /> <span><span className="hidden xl:inline">PDF </span>Interno</span>
        </a>
      </header>

      {saveError && (
        <div role="alert" className="flex-shrink-0 bg-red-50 border-b border-red-200 text-red-800 text-sm px-6 py-2 flex items-center justify-between gap-3">
          <span>{saveError}</span>
          <button type="button" onClick={() => setSaveError(null)} className="text-red-800 underline underline-offset-2">Chiudi</button>
        </div>
      )}

      {/* Indice orizzontale: schermi medi (iPad) */}
      <nav aria-label="Sezioni della scheda" className="2xl:hidden flex-shrink-0 border-b border-[#E4E0D6] bg-[#F6F4EF] px-6 py-2 flex gap-1.5 overflow-x-auto">
        {sezioni.map((s) => (
          <button key={s.id} type="button" onClick={() => vaiA(s.id)} aria-current={sezioneAttiva === s.id ? "location" : undefined}
            className={`h-10 px-4 rounded-full text-sm whitespace-nowrap transition-colors ${sezioneAttiva === s.id ? "bg-[#0E1B2C] text-white font-semibold" : "text-[#4A5566] hover:bg-[#0E1B2C]/5"}`}>
            {s.label}
          </button>
        ))}
      </nav>

      {/* ── Corpo: una sola pagina che scorre ─────────────── */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="flex gap-6 px-6 py-6 items-start">

          {/* Indice verticale: schermi larghi */}
          <nav aria-label="Sezioni della scheda" className="hidden 2xl:flex sticky top-6 w-48 flex-shrink-0 flex-col gap-1">
            <div className="text-[11px] font-semibold tracking-wider uppercase text-[#5F6878] mb-2 ml-3">{isCosto ? "Articolo" : "Scheda"}</div>
            {sezioni.map((s) => (
              <button key={s.id} type="button" onClick={() => vaiA(s.id)} aria-current={sezioneAttiva === s.id ? "location" : undefined}
                className={`h-11 px-3 rounded-[10px] text-left text-sm transition-colors ${sezioneAttiva === s.id ? "bg-white text-[#0E1B2C] font-semibold shadow-[0_1px_2px_rgba(14,27,44,0.08)]" : "text-[#4A5566] hover:bg-[#0E1B2C]/5"}`}>
                {s.label}
              </button>
            ))}
          </nav>

          {/* Sezioni */}
          <div className="flex-1 min-w-0 space-y-10 pb-24">
            {origine && (
              <Link href={`/articoli/${origine.id}`}
                className="flex items-center justify-between gap-3 bg-[#FBEDE5] border border-[#F2D2C1] rounded-2xl px-5 py-3 text-sm text-[#0E1B2C] hover:border-[#A8461F]/40">
                <span>
                  Ordine creato dall&apos;articolo di costo{" "}
                  <span className="font-mono">{origine.codice}</span> · <span className="font-semibold">{origine.nomeArticolo}</span>
                </span>
                <span className="flex items-center gap-1 font-semibold text-[#A8461F]">Apri articolo <ArrowUpRight size={15} /></span>
              </Link>
            )}

            {!isCosto && scheda.ordineOrderAppId && (
              <AvvisiReferenza scheda={scheda} referenze={referenzeOrdine} collegateAltrove={collegateAltrove}
                quantita={quantita as Record<string, number>} onSave={handleSave} onCreaBambino={() => copia("bambino")} />
            )}

            {!isCosto && attivita}

            {/* Le fasi partono quando la scheda è esecutiva: in bozza non è ancora in produzione. */}
            {!isCosto && statoCorrente === "esecutiva" && (
              <section aria-label="Avanzamento produzione" className="bg-white border border-[#E4E0D6] rounded-2xl p-5">
                <h2 className="font-display text-lg font-bold text-[#0E1B2C] mb-3">Avanzamento produzione</h2>
                <div className="max-w-xl"><FasiLista id={scheda.id} fasi={leggiFasi(scheda.fasi)} aggiorna={false} /></div>
              </section>
            )}

            {soloStampa ? (
              <>
                <p className="rounded-2xl border border-[#EADFC4] bg-[#F7F1E3] px-5 py-3 text-sm text-[#5C4613]">
                  <strong>Scheda stampa</strong> · capo acquistato già fatto ({statoRef.referenza.linea ?? "LS24"}): bastano taglie, costo di acquisto e costo di stampa.
                </p>
                <section id="sez-misure" className="scheda-section space-y-4">
                  <h2 className="font-display text-xl font-bold text-[#0E1B2C]">Taglie e quantità</h2>
                  <TabMisure ref={tabMisureRef} scheda={schedaMisure} onSave={handleSave} onQuantitaChange={setQuantita} soloQuantita />
                </section>
                <CostiStampa ref={costiStampaRef} scheda={scheda} onSave={handleSave} materialiDisponibili={materialiDisponibili} onRiepilogoChange={setRiepilogo} />
              </>
            ) : (<>
            <section id="sez-articolo" className="scheda-section">
              <TabArticolo ref={tabArticoloRef} scheda={scheda} onSave={handleSave} clienti={clientiDisponibili}
                materiali={materialiDisponibili} modelli={modelli} vociColori={vociColori} clientiOrderApp={clientiOrderApp} ordiniOrderApp={ordiniOrderApp} onMetaChange={({ colori: c, ...m }) => { if (c) setColori(c); setMeta((prev) => ({ ...prev, ...m })); }} />
            </section>

            {!isCosto && (
              <>
                <section id="sez-personalizzazione" className="scheda-section space-y-4">
                  <h2 className="font-display text-xl font-bold text-[#0E1B2C]">Personalizzazione</h2>
                  <TabPersonalizzazione ref={tabPersonalizzazioneRef} scheda={scheda} onSave={handleSave} loghiDisponibili={loghiDisponibili} />
                </section>

                <section id="sez-misure" className="scheda-section space-y-4">
                  <h2 className="font-display text-xl font-bold text-[#0E1B2C]">Misure e quantità</h2>
                  <TabMisure ref={tabMisureRef} scheda={schedaMisure} onSave={handleSave} onQuantitaChange={setQuantita} />
                </section>
              </>
            )}

            <TabProduzione ref={tabProduzioneRef} scheda={scheda} onSave={handleSave} materialiDisponibili={materialiDisponibili}
              soloCosti={isCosto} quantita={quantita} capiOrdine={capiOrdine} onRiepilogoChange={setRiepilogo} onAcquistiChange={setAcquisti} produttore={meta.produttore}
              vociColori={vociColori} colori={colori} />

            <section id="sez-campioni" className="scheda-section">
              <TabCampioni scheda={scheda} onSave={handleSave} onTotaleChange={(totale, numero) => setSviluppo({ totale, numero })} />
            </section>
            </>)}
          </div>

          {/* ── Riepilogo fisso ─────────────────────────── */}
          <aside aria-label="Riepilogo" className="hidden lg:flex sticky top-6 w-[290px] flex-shrink-0 flex-col gap-4">
            <div className="bg-[#0E1B2C] text-white rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider uppercase text-[#B7C4D8]">Costo per capo</span>
                <span className="text-[11px] text-[#B7C4D8]">solo interno</span>
              </div>
              <div className="font-mono text-[40px] font-semibold leading-none tracking-tight">{formatEuro(riepilogo.totale)}</div>
              {quote.length > 0 && (
                <>
                  <div className="flex h-2.5 rounded overflow-hidden gap-0.5" aria-hidden>
                    {quote.filter((q) => q.v > 0).map((q) => (
                      <div key={q.label} style={{ width: `${(q.v / riepilogo.totale) * 100}%`, background: q.c }} />
                    ))}
                  </div>
                  <div className="flex flex-col gap-1.5 text-sm">
                    {quote.map((q) => (
                      <div key={q.label} className="flex justify-between">
                        <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: q.c }} />{q.label}</span>
                        <span className="font-mono">{formatEuro(q.v)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              {totalePezzi > 0 && <div className="h-px bg-white/15" />}
              {totalePezzi > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-[#B7C4D8]">Ordine · {totalePezzi} pz{pezziStimati && " stimati"}</span>
                  <span className="font-mono">{formatEuro(riepilogo.totale * totalePezzi)}</span>
                </div>
              )}
              {!isCosto && acquisti.length > 0 && (
                <>
                  <div className="h-px bg-white/15" />
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#B7C4D8]">Da acquistare</div>
                  {acquisti.map((a, i) => (
                    <div key={`${a.nome}${i}`} className="flex justify-between gap-3 text-sm">
                      <span className="truncate">{a.nome}</span>
                      <span className="font-mono font-semibold whitespace-nowrap">{a.quantita}</span>
                    </div>
                  ))}
                  {scheda.ordineOrderAppId && (
                    <Link href={`/schede/ordine/${encodeURIComponent(scheda.ordineOrderAppId)}`}
                      className="text-sm font-semibold text-white underline underline-offset-2 decoration-white/40 hover:decoration-white">
                      Acquisti di tutto l&apos;ordine →
                    </Link>
                  )}
                </>
              )}
              <button type="button" onClick={() => vaiA("sez-costi")}
                className="h-11 rounded-[10px] bg-white text-[#0E1B2C] text-sm font-semibold hover:bg-[#F6F4EF]">
                Vai ai costi
              </button>
            </div>

            {/* Sviluppo: separato e fuori dal costo per capo */}
            {!soloStampa && <button type="button" onClick={() => vaiA("sez-campioni")}
              className="text-left bg-white border border-[#E4E0D6] rounded-2xl p-4 flex flex-col gap-1.5 hover:border-[#1F3A68]/40">
              <span className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider uppercase text-[#5F6878]">Sviluppo campioni</span>
                <span className="text-[11px] text-[#5F6878]">fuori dal costo/capo</span>
              </span>
              <span className="font-mono text-2xl font-semibold text-[#1F3A68]">{formatEuro(sviluppo.totale)}</span>
              <span className="text-xs text-[#5F6878]">
                {sviluppo.numero === 0 ? "Nessun campione registrato" : `${sviluppo.numero} ${sviluppo.numero === 1 ? "campione" : "campioni"}`}
              </span>
            </button>}

            {isCosto && (
              <div className="bg-white border border-[#E4E0D6] rounded-2xl p-4 flex flex-col gap-3">
                <button type="button" onClick={creaOrdine} disabled={creandoOrdine}
                  className="h-12 rounded-[10px] bg-[#0E1B2C] hover:bg-[#1F3A68] text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
                  {creandoOrdine ? <Loader2 size={16} className="animate-spin" /> : <PackagePlus size={16} />}
                  Crea ordine da questo articolo
                </button>
                <p className="text-xs text-[#5F6878] leading-snug">
                  Nuova scheda di produzione con tessuto, costi e foto già compilati. L&apos;articolo resta qui.
                </p>
                {ordiniCollegati.length > 0 && (
                  <div className="border-t border-[#EFEBE2] pt-3 flex flex-col gap-1">
                    <span className="text-[11px] font-semibold tracking-wider uppercase text-[#5F6878] mb-1">
                      Ordini da questo articolo · {ordiniCollegati.length}
                    </span>
                    {ordiniCollegati.map((o) => (
                      <Link key={o.id} href={`/schede/${o.id}`}
                        className="flex items-center justify-between gap-2 min-h-11 px-2 -mx-2 rounded-lg text-sm hover:bg-[#FBFAF7]">
                        <span className="min-w-0">
                          <span className="font-mono text-xs text-[#0E1B2C]">{o.codice}</span>
                          <span className="block text-[#4A5566] truncate">{o.cliente || "Senza cliente"}</span>
                        </span>
                        <span className={`badge badge-${o.stato} flex-shrink-0`}>{STATI_SCHEDA.find((s) => s.value === o.stato)?.label ?? o.stato}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            <label className="bg-white border border-[#E4E0D6] rounded-2xl p-4 flex flex-col gap-2">
              <span className="text-[11px] font-semibold tracking-wider uppercase text-[#5F6878]">Note rapide</span>
              <textarea value={noteRapide} onChange={(e) => setNoteRapide(e.target.value)} onBlur={() => handleSave({ noteRapide })}
                rows={4} placeholder="Promemoria veloci…"
                className="w-full text-sm border border-[#D6D1C4] rounded-[10px] p-2.5 resize-none" />
            </label>

            <div className="flex flex-col gap-2 text-xs text-[#5F6878] px-1">
              <span>Creata da {scheda.createdBy} · {formatData(scheda.createdAt)}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => copia("duplica")}
                className="h-11 rounded-[10px] border border-[#D6D1C4] bg-white text-sm font-medium text-[#0E1B2C] flex items-center justify-center gap-2 hover:border-[#0E1B2C]/40">
                <Copy size={15} /> Duplica
              </button>
              <button type="button" onClick={handleElimina}
                className="h-11 rounded-[10px] border border-red-200 bg-white text-sm font-medium text-red-700 flex items-center justify-center gap-2 hover:bg-red-50">
                <Trash2 size={15} /> Elimina
              </button>
            </div>
          </aside>
        </div>
      </div>

      {/* Riepilogo compatto: schermi stretti (iPad verticale) */}
      <div className="lg:hidden flex-shrink-0 bg-[#0E1B2C] text-white px-6 py-3 flex items-center gap-6">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-[#B7C4D8]">Costo / capo</div>
          <div className="font-mono text-xl font-semibold">{formatEuro(riepilogo.totale)}</div>
        </div>
        {totalePezzi > 0 && (
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#B7C4D8]">Ordine · {totalePezzi} pz{pezziStimati && " stimati"}</div>
            <div className="font-mono text-xl font-semibold">{formatEuro(riepilogo.totale * totalePezzi)}</div>
          </div>
        )}
        <div className="flex-1" />
        {isCosto && (
          <button type="button" onClick={creaOrdine} disabled={creandoOrdine}
            className="h-11 px-4 rounded-[10px] border border-white/40 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60">
            <PackagePlus size={16} /> Crea ordine
          </button>
        )}
        <button type="button" onClick={() => vaiA("sez-costi")} className="h-11 px-4 rounded-[10px] bg-white text-[#0E1B2C] text-sm font-semibold">
          Costi
        </button>
      </div>
    </div>
  );
}

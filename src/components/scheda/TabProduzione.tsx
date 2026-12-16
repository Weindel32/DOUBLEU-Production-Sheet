"use client";

import { useState, useEffect, forwardRef, useImperativeHandle } from "react";
import { Plus, Trash2, Upload, Lock } from "lucide-react";
import type { SchedaCompleta, ConsumoMateriale, Accessorio } from "@/types";
import {
  calcolaTotaleQuantita, ACCESSORI_STANDARD, parseNumIt, calcolaKgPerMetroLineare, calcolaCostoUnitarioConsumo,
  calcolaRiepilogoCosti, prezzoDaMargine, formatEuro, type RiepilogoCosti, calcolaAcquistoMateriale, SCARTO_ACQUISTO,
} from "@/lib/utils";
import { Field, SectionCard, EuroInput, numStr, inputCls, textareaCls } from "@/components/ui/Form";
import CostoReferenza from "./CostoReferenza";
import { vociCosto } from "@/lib/costoReferenza";
import { coloriTessuto, dizionarioFornitore, leggiCodici, leggiNomiTessuto, nomeScheda, coloriSecondariLista, ruoloSecondario, type VoceColore } from "@/lib/colori";
import type { ColoriMeta } from "./TabArticolo";

interface MaterialeDisp {
  id: string;
  nome: string;
  tipo: string;
  costoMetro: number | null;
  prezzoKg: number | null;
  unitaMisura: string | null;
  peso: string | null;
  unitaPeso: string | null;
  larghezza: string | null;
  fornitore?: string | null;
  /** Codici colore del tessuto e nomi validi solo qui: per scegliere il colore di ogni consumo. */
  colori?: string | null;
  coloriNomi?: string | null;
}

interface Props {
  scheda: SchedaCompleta;
  onSave: (data: Partial<SchedaCompleta>) => Promise<void>;
  materialiDisponibili: MaterialeDisp[];
  /** Articolo di costo: solo costi, niente note di produzione, tolleranze e allegati. */
  soloCosti?: boolean;
  /** Quantità per taglia come sono ora in "Misure e quantità": l'acquisto si ricalcola mentre le scrivi. */
  quantita?: Record<string, number>;
  /** Capi della referenza nell'ordine: stima per l'acquisto finché non ci sono le taglie. */
  capiOrdine?: number | null;
  /** Il riepilogo vive nel riquadro fisso della pagina: gli passo i numeri a ogni modifica. */
  onRiepilogoChange?: (r: RiepilogoCosti) => void;
  /** Materiali da comprare per questa referenza, per il riquadro fisso. */
  onAcquistiChange?: (a: AcquistoRiepilogo[]) => void;
  /** Fasonista della scheda, per la riga Confezione del costo della referenza. */
  produttore?: string;
  /** Anagrafica dei colori dei fornitori, per i colori di ogni tessuto. */
  vociColori?: VoceColore[];
  /** Tessuto principale e colori come sono ora nella scheda articolo. */
  colori?: ColoriMeta;
}

export interface AcquistoRiepilogo { nome: string; quantita: string; stima: number | null }

export interface TabProduzioneHandle {
  save: () => Promise<void>;
}

const parseNum = parseNumIt;
const num1 = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 1 });

const ACCESSORI_RAPIDI = ["Zip", "Laccio", "Etichetta", "Puntali", "Bottone", "Elastico", "Packaging"];
const MARGINI_OBIETTIVO = [35, 45, 55];

// Colonne condivise da intestazione e righe di materiali e accessori.
const ACQ_COLS = "grid grid-cols-[minmax(0,1fr)_140px_100px_100px] gap-3 items-center";
const RIGA_COLS = "grid grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_44px] gap-2.5 items-center";

const TabProduzione = forwardRef<TabProduzioneHandle, Props>(function TabProduzione(
  { scheda, onSave, materialiDisponibili, soloCosti, onRiepilogoChange, onAcquistiChange, produttore = "", quantita, capiOrdine, vociColori = [], colori: coloriArticolo }, ref,
) {
  const [noteProduzione, setNoteProduzione] = useState(scheda.noteProduzione || "");
  const [tolleranzaTaglio, setTolleranzaTaglio] = useState(scheda.tolleranzaTaglio || "");
  const [tolleranzaCucitura, setTolleranzaCucitura] = useState(scheda.tolleranzaCucitura || "");
  const [tolleranzaColore, setTolleranzaColore] = useState(scheda.tolleranzaColore || "");
  const [tolleranzaStampa, setTolleranzaStampa] = useState(scheda.tolleranzaStampa || "");
  const [controlloQualita, setControlloQualita] = useState(scheda.controlloQualita || "");
  const [packaging, setPackaging] = useState(scheda.packaging || "");
  const [consumi, setConsumi] = useState<ConsumoMateriale[]>(
    (scheda.consumoMateriale as ConsumoMateriale[]) || []
  );
  const [consumiStr, setConsumiStr] = useState<string[]>(
    ((scheda.consumoMateriale as ConsumoMateriale[]) || []).map((c) => numStr(c.consumoPerCapo))
  );
  const [accessori, setAccessori] = useState<Accessorio[]>((scheda.accessori as Accessorio[]) || []);
  const [accessoriStr, setAccessoriStr] = useState<{ quantita: string; prezzo: string }[]>(
    ((scheda.accessori as Accessorio[]) || []).map((a) => ({ quantita: numStr(a.quantita), prezzo: numStr(a.prezzoUnitario) }))
  );
  const [costoTaglio, setCostoTaglio] = useState(numStr(scheda.costoTaglio));
  const [costoCucitura, setCostoCucitura] = useState(numStr(scheda.costoCucitura));
  const [costoStampa, setCostoStampa] = useState(numStr(scheda.costoStampa));
  const [costoRicamo, setCostoRicamo] = useState(numStr(scheda.costoRicamo));
  const [margineObiettivo, setMargineObiettivo] = useState(45);
  const [focusAcc, setFocusAcc] = useState<string | null>(null);

  const quantitaTaglia = quantita ?? (scheda.quantitaTaglia as Record<string, number>) ?? {};
  const pezziPropri = soloCosti ? 0 : calcolaTotaleQuantita(quantitaTaglia);
  const pezziStimati = !soloCosti && pezziPropri === 0 && !!capiOrdine;
  const totalePezzi = pezziStimati ? capiOrdine! : pezziPropri;

  // Dopo "+ Zip" il cursore va dritto sul prezzo (l'unico dato che manca); dopo "Altro" sul nome.
  useEffect(() => {
    if (focusAcc) document.getElementById(focusAcc)?.focus();
  }, [focusAcc]);

  /**
   * Salva tutto. Le liste appena modificate si passano esplicitamente: lo stato React
   * si aggiorna solo al render successivo, e salvare quello vecchio rimetterebbe
   * in scheda una riga appena eliminata.
   */
  const salva = async (over: { consumi?: ConsumoMateriale[]; accessori?: Accessorio[] } = {}) => {
    const lav = [costoTaglio, costoCucitura, costoStampa, costoRicamo].map((v) => parseNum(v) ?? 0);
    const costoLavorazione = lav.reduce((a, b) => a + b, 0);

    const consumiAggiornati = (over.consumi ?? consumi).map((c) => {
      const mat = materialiDisponibili.find((m) => m.id === c.materialeId);
      return { ...c, costoUnitario: calcolaCostoUnitarioConsumo(mat) };
    });

    await onSave({
      noteProduzione, tolleranzaTaglio, tolleranzaCucitura, tolleranzaColore,
      tolleranzaStampa, controlloQualita, packaging,
      consumoMateriale: consumiAggiornati,
      accessori: over.accessori ?? accessori,
      costoTaglio: parseNum(costoTaglio),
      costoCucitura: parseNum(costoCucitura),
      costoStampa: parseNum(costoStampa),
      costoRicamo: parseNum(costoRicamo),
      costoLavorazione: costoLavorazione || null,
    });
  };

  useImperativeHandle(ref, () => ({ save: () => salva() }));

  // ── Materiali ────────────────────────────────────────────
  /** Nuova riga, nel colore del gruppo da cui si aggiunge: un materiale non ancora usato in quel colore. */
  const aggiungiConsumo = (col?: ColoreArt) => {
    if (materialiDisponibili.length === 0) return;
    const ci = col ? coloriArt.indexOf(col) : -2;
    const usati = new Set(consumi.filter((c) => ci === -2 || coloreDi(c) === ci).map((c) => c.materialeId));
    const candidati = principale ? [principale, ...materialiDisponibili] : materialiDisponibili;
    const m = candidati.find((x) => !usati.has(x.id)) ?? materialiDisponibili[0];
    setConsumi((prev) => [...prev, {
      materialeId: m.id, nomeM: m.nome, consumoPerCapo: 0, unita: m.unitaMisura === "pz" ? "pz" : "m",
      costoUnitario: calcolaCostoUnitarioConsumo(m),
      ...(col && !col.base ? campiColore(m, col) : {}),
    }]);
    setConsumiStr((prev) => [...prev, ""]);
  };

  const rimuoviConsumo = (idx: number) => {
    const nuovi = consumi.filter((_, i) => i !== idx);
    setConsumi(nuovi);
    setConsumiStr((prev) => prev.filter((_, i) => i !== idx));
    salva({ consumi: nuovi });
  };

  const cambiaMateriale = (idx: number, materialeId: string) => {
    const m = materialiDisponibili.find((x) => x.id === materialeId);
    // Il colore della scheda resta (la riga Bordeaux resta Bordeaux), col codice del nuovo materiale.
    const col = consumi[idx] ? coloriArt[coloreDi(consumi[idx])] : undefined;
    const nuovi = consumi.map((c, i) => i !== idx ? c : {
      ...c, materialeId, nomeM: m?.nome || "", unita: m?.unitaMisura === "pz" ? "pz" : "m",
      costoUnitario: calcolaCostoUnitarioConsumo(m), ...(col ? campiColore(m, col) : { colore: null, codiceColore: null }),
    });
    setConsumi(nuovi);
    salva({ consumi: nuovi });
  };

  // Colore del consumo: per i capi a più colori ogni materiale va in più righe, una per colore.
  const coloriMateriale = (m: MaterialeDisp | undefined) =>
    m ? coloriTessuto(leggiCodici(m.colori), dizionarioFornitore(vociColori, m.fornitore), leggiNomiTessuto(m.coloriNomi)) : [];

  // ── Colori della scheda ──────────────────────────────────
  // I colori si scelgono nella scheda articolo (base, secondario, terziario…). Qui ogni riga dice di quale
  // colore è e di quale materiale: il secondario può essere la felpa, o le strisce in piquet applicate sopra.
  // Una riga senza colore è del colore base.
  const art = coloriArticolo ?? {
    tessutoPrincipale: scheda.tessutoPrincipale || "", coloreBase: scheda.coloreBase || "", coloreBaseCodice: scheda.coloreBaseCodice || "",
    coloriSecondari: scheda.coloriSecondari || "", coloriSecondariCodice: scheda.coloriSecondariCodice || "",
  };
  const principale = materialiDisponibili.find((m) => m.nome === art.tessutoPrincipale);
  const coloriArt = [
    ...(art.coloreBase ? [{ ruolo: "Base", nome: art.coloreBase, codice: art.coloreBaseCodice || null, base: true }] : []),
    ...coloriSecondariLista(art.coloriSecondari, art.coloriSecondariCodice).map((c, i) => ({ ruolo: ruoloSecondario(i), ...c, base: false })),
  ];
  type ColoreArt = (typeof coloriArt)[number];
  const norm = (x: string | null | undefined) => (x ?? "").trim().toLowerCase();
  /** Indice in coloriArt del colore della riga, -1 se è un colore che la scheda non ha. */
  const coloreDi = (c: ConsumoMateriale) => {
    if (!c.colore && !c.codiceColore) return coloriArt.findIndex((x) => x.base);
    return coloriArt.findIndex((x) => (!!c.colore && norm(c.colore) === norm(x.nome))
      || (!!x.codice && c.codiceColore === x.codice && c.materialeId === principale?.id));
  };
  /** Colore e codice da scrivere sulla riga di un materiale per un colore della scheda. */
  const campiColore = (m: MaterialeDisp | undefined, col: ColoreArt) => {
    if (col.base) return { colore: null, codiceColore: null };
    const palette = coloriMateriale(m);
    const delPrincipale = !!m && m.id === principale?.id;
    const trovato = (delPrincipale && col.codice ? palette.find((p) => p.codice === col.codice) : undefined)
      ?? palette.find((p) => norm(nomeScheda(p)) === norm(col.nome));
    return { colore: col.nome, codiceColore: trovato?.codice ?? (delPrincipale ? col.codice : null) };
  };
  // Stesso materiale nello stesso colore due volte: la seconda riga è un doppione.
  const chiaveRiga = (c: ConsumoMateriale) => {
    const ci = coloreDi(c);
    return `${c.materialeId}|${ci >= 0 ? `s${ci}` : `p${c.codiceColore ?? norm(c.colore)}`}`;
  };
  const doppione = (c: ConsumoMateriale, i: number) => consumi.findIndex((x) => chiaveRiga(x) === chiaveRiga(c)) !== i;

  // Valore della tendina colore: "s<n>" colore della scheda, "p<codice>" altro colore del tessuto.
  const valoreColore = (c: ConsumoMateriale) => {
    const ci = coloreDi(c);
    if (ci >= 0) return `s${ci}`;
    if (c.codiceColore) return `p${c.codiceColore}`;
    return c.colore ? "n" : "";
  };
  const cambiaColore = (idx: number, valore: string) => {
    const mat = materialiDisponibili.find((m) => m.id === consumi[idx]?.materialeId);
    let campi: { colore: string | null; codiceColore: string | null } = { colore: null, codiceColore: null };
    if (valore.startsWith("s")) {
      const col = coloriArt[Number(valore.slice(1))];
      if (col) campi = campiColore(mat, col);
    } else if (valore.startsWith("p")) {
      const scelto = coloriMateriale(mat).find((x) => x.codice === valore.slice(1));
      if (scelto) campi = { colore: nomeScheda(scelto) || null, codiceColore: scelto.codice };
    } else if (valore === "n") return;
    const nuovi = consumi.map((c, i) => (i !== idx ? c : { ...c, ...campi }));
    setConsumi(nuovi);
    salva({ consumi: nuovi });
  };

  // Colori della scheda senza nessuna riga: si chiede il consumo, nel materiale scelto (di base il principale).
  const coloriSenzaConsumo = principale ? coloriArt.filter((_, ci) => !consumi.some((c) => coloreDi(c) === ci)) : [];
  const [nuoviStr, setNuoviStr] = useState<Record<string, string>>({});
  const [nuoviMat, setNuoviMat] = useState<Record<string, string>>({});
  const chiaveColore = (col: { nome: string; codice: string | null }) => `${col.codice ?? ""}|${col.nome}`;
  const materialeNuovo = (col: ColoreArt) =>
    materialiDisponibili.find((m) => m.id === nuoviMat[chiaveColore(col)]) ?? principale;
  const aggiungiConsumoColore = (col: ColoreArt) => {
    const k = chiaveColore(col), raw = nuoviStr[k] ?? "", n = parseNum(raw);
    const mat = materialeNuovo(col);
    if (!mat || !(n && n > 0)) return;
    const riga: ConsumoMateriale = {
      materialeId: mat.id, nomeM: mat.nome, consumoPerCapo: n, unita: mat.unitaMisura === "pz" ? "pz" : "m",
      costoUnitario: calcolaCostoUnitarioConsumo(mat),
      ...(col.base ? {} : campiColore(mat, col)),
    };
    const nuovi = [...consumi, riga];
    setConsumi(nuovi);
    setConsumiStr((prev) => [...prev, raw]);
    setNuoviStr((prev) => { const resto = { ...prev }; delete resto[k]; return resto; });
    setNuoviMat((prev) => { const resto = { ...prev }; delete resto[k]; return resto; });
    salva({ consumi: nuovi });
  };

  // La sezione si legge come la distinta del capo: righe raggruppate per colore, nell'ordine della scheda.
  const gruppi = [
    ...coloriArt.map((col, ci) => ({ col: col as ColoreArt | null, righe: consumi.flatMap((c, i) => (coloreDi(c) === ci ? [i] : [])) })),
    { col: null, righe: consumi.flatMap((c, i) => (coloreDi(c) < 0 ? [i] : [])) },
  ];
  const conGruppi = coloriArt.length > 1 || coloriSenzaConsumo.length > 0;

  const aggiornaConsumoStr = (idx: number, raw: string) => {
    setConsumiStr((prev) => prev.map((s, i) => i === idx ? raw : s));
    const n = parseNum(raw);
    setConsumi((prev) => prev.map((c, i) => i === idx ? { ...c, consumoPerCapo: n ?? 0 } : c));
  };

  // ── Accessori ────────────────────────────────────────────
  const aggiungiAccessorio = (nome = "") => {
    const idx = accessori.length;
    // Elastico e packaging hanno un costo standard: la riga arriva già compilata e salvata
    const std = ACCESSORI_STANDARD[nome];
    if (std) {
      const nuovi = [...accessori, { nome: std.nome, quantita: 1, prezzoUnitario: std.prezzo }];
      setAccessori(nuovi);
      setAccessoriStr((prev) => [...prev, { quantita: "1", prezzo: numStr(std.prezzo) }]);
      setFocusAcc(null);
      salva({ accessori: nuovi });
      return;
    }
    setAccessori((prev) => [...prev, { nome, quantita: 1, prezzoUnitario: 0 }]);
    setAccessoriStr((prev) => [...prev, { quantita: "1", prezzo: "" }]);
    setFocusAcc(nome ? `acc-prezzo-${idx}` : `acc-nome-${idx}`);
  };

  const rimuoviAccessorio = (idx: number) => {
    const nuovi = accessori.filter((_, i) => i !== idx);
    setAccessori(nuovi);
    setAccessoriStr((prev) => prev.filter((_, i) => i !== idx));
    setFocusAcc(null);
    salva({ accessori: nuovi });
  };

  const aggiornaAccessorio = (idx: number, patch: Partial<Accessorio>) =>
    setAccessori((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)));

  const aggiornaAccessorioStr = (idx: number, field: "quantita" | "prezzo", raw: string) => {
    setAccessoriStr((prev) => prev.map((s, i) => (i === idx ? { ...s, [field]: raw } : s)));
    const n = parseNum(raw) ?? 0;
    aggiornaAccessorio(idx, field === "quantita" ? { quantita: n } : { prezzoUnitario: n });
  };

  const lasciaAccessorio = () => { setFocusAcc(null); salva(); };

  // ── Riepilogo ────────────────────────────────────────────
  const riepilogo = calcolaRiepilogoCosti(
    {
      consumi,
      accessori,
      lavorazioni: [costoTaglio, costoCucitura, costoStampa, costoRicamo].map((v) => parseNum(v)),
    },
    materialiDisponibili,
  );

  useEffect(() => {
    onRiepilogoChange?.(riepilogo);
    // Dipendo dai numeri, non dall'oggetto (nuovo a ogni render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riepilogo.materiali, riepilogo.accessori, riepilogo.lavorazioni]);

  const prezzoSuggerito = riepilogo.totale > 0 ? prezzoDaMargine(riepilogo.totale, margineObiettivo) : 0;

  const lavorazioni = [
    { label: "Taglio", value: costoTaglio, set: setCostoTaglio },
    { label: "Cucitura", value: costoCucitura, set: setCostoCucitura },
    { label: "Stampa", value: costoStampa, set: setCostoStampa },
    { label: "Ricamo", value: costoRicamo, set: setCostoRicamo },
  ];

  const acquistiNominati = consumi.flatMap((c) => {
    const mat = materialiDisponibili.find((m) => m.id === c.materialeId);
    const a = mat ? calcolaAcquistoMateriale(mat, c.consumoPerCapo, totalePezzi) : null;
    const colore = c.colore || (coloriArt.length > 1 ? coloriArt[coloreDi(c)]?.nome : null);
    return a && mat ? [{ ...a, materiale: mat.nome, colore, nome: mat.nome + (colore ? ` · ${colore}` : "") }] : [];
  });
  const acquisti = acquistiNominati;
  const firmaAcquisti = acquistiNominati.map((a) => `${a.nome}:${a.daComprare}${a.unita}:${a.stima}`).join("|");
  useEffect(() => {
    onAcquistiChange?.(acquistiNominati.map((a) => ({ nome: a.nome, quantita: `${a.daComprare.toLocaleString("it-IT")} ${a.unita}`, stima: a.stima })));
    // Dipendo dai valori (firma), non dall'array nuovo a ogni render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaAcquisti]);

  const voci = vociCosto(
    {
      consumi, accessori,
      taglio: parseNum(costoTaglio), cucitura: parseNum(costoCucitura), stampa: parseNum(costoStampa), ricamo: parseNum(costoRicamo),
    },
    materialiDisponibili,
    totalePezzi,
  );

  const spesaOrdine = acquisti.reduce((t, a) => t + (a.stima ?? 0), 0);
  const senzaPrezzo = acquisti.filter((a) => a.stima === null).length;

  const subtotale = (n: number) => (
    <span className="font-mono text-[15px] font-semibold text-[#A8461F]">{formatEuro(n)} / capo</span>
  );

  const rigaMateriale = (i: number) => {
    const c = consumi[i];
    const mat = materialiDisponibili.find((m) => m.id === c.materialeId);
    const unitario = calcolaCostoUnitarioConsumo(mat);
    const isPz = mat?.unitaMisura === "pz";
    const isKg = mat?.unitaMisura === "kg";
    const kgPerM = mat ? calcolaKgPerMetroLineare(mat) : null;
    // Nella tendina: prima i colori della scheda, poi gli altri colori del tessuto.
    const palette = coloriMateriale(mat).filter((x) => !coloriArt.some((col) => norm(col.nome) === norm(nomeScheda(x))));
    const valore = valoreColore(c);
    const fuoriCartella = valore.startsWith("p") && !palette.some((x) => `p${x.codice}` === valore);
    // Il colore lo dà il gruppo: la tendina resta solo per le righe in un colore che la scheda non ha.
    const conTendina = coloreDi(c) < 0 && (coloriArt.length > 0 || palette.length > 0 || valore === "n" || fuoriCartella);
    return (
      <div key={i} className="border-t border-[#EFEBE2] py-1.5">
        <div className={RIGA_COLS}>
          <select value={c.materialeId} onChange={(e) => cambiaMateriale(i, e.target.value)} aria-label="Materiale" className={inputCls}>
            {materialiDisponibili.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          <span className="flex items-center gap-1 h-11 border border-[#D6D1C4] rounded-[10px] bg-white px-3 focus-within:border-[#1F3A68]">
            <input
              type="text" inputMode="decimal" aria-label={`Consumo per capo in ${isPz ? "pezzi" : "metri"}`}
              value={consumiStr[i] ?? ""} onChange={(e) => aggiornaConsumoStr(i, e.target.value)} onBlur={() => salva()}
              placeholder="0" className="w-full min-w-0 border-0 !shadow-none bg-transparent p-0 text-right font-mono text-[15px]"
            />
            <span className="text-[#5F6878] text-sm">{isPz ? "pz" : "m"}</span>
          </span>
          <span className="text-right leading-tight">
            <span className="block font-mono text-sm text-[#4A5566]">
              {unitario > 0 ? `${formatEuro(unitario)}/${isPz ? "pz" : "m"}` : <span className="text-[#A8461F]">manca</span>}
            </span>
            {isKg && mat?.prezzoKg ? <span className="block text-xs text-[#5F6878]">{formatEuro(mat.prezzoKg)}/kg</span> : null}
          </span>
          <span className="text-right font-mono text-[15px] font-semibold">{formatEuro((c.consumoPerCapo || 0) * unitario)}</span>
          <button type="button" onClick={() => rimuoviConsumo(i)} aria-label={`Rimuovi ${c.nomeM || "materiale"}`}
            className="w-11 h-11 rounded-[10px] text-[#5F6878] hover:text-red-700 hover:bg-red-50 flex items-center justify-center">
            <Trash2 size={17} />
          </button>
        </div>
        {conTendina && (
          <label className="mt-1.5 flex items-center gap-2 text-xs text-[#5F6878]">
            Colore
            <select value={valore} onChange={(e) => cambiaColore(i, e.target.value)}
              aria-label={`Colore di ${c.nomeM || "materiale"}`} className={`${inputCls} !h-9 max-w-[320px] text-sm`}>
              {!coloriArt.some((x) => x.base) && <option value="">Senza colore</option>}
              {coloriArt.map((col, ci) => <option key={`s${ci}`} value={`s${ci}`}>{col.nome} · {col.ruolo.toLowerCase()}</option>)}
              {valore === "n" && <option value="n">{c.colore}</option>}
              {(palette.length > 0 || fuoriCartella) && (
                <optgroup label="Altri colori del tessuto">
                  {palette.map((x) => (
                    <option key={x.codice} value={`p${x.codice}`}>
                      {nomeScheda(x) || "Senza nome"} · col. {x.codice}{x.nome && x.nome !== nomeScheda(x) ? ` ${x.nome}` : ""}
                    </option>
                  ))}
                  {fuoriCartella && <option value={valore}>{c.colore || "Colore"} · col. {c.codiceColore}</option>}
                </optgroup>
              )}
            </select>
          </label>
        )}
        {doppione(c, i) && (
          <div className="mt-1 text-xs text-[#A8461F]">
            Riga doppia: {c.nomeM || "questo materiale"} in questo colore c&apos;è già. Cambia materiale o elimina la riga.
          </div>
        )}
        {isKg && c.consumoPerCapo > 0 && kgPerM === null && (
          <div className="text-xs text-[#A8461F] mt-1">Inserisci peso e altezza nel materiale per il costo al metro</div>
        )}
      </div>
    );
  };

  // Colore della scheda senza righe: si sceglie il materiale (di base il tessuto principale) e si scrive il consumo.
  const rigaDaCompletare = (col: ColoreArt) => {
    const k = chiaveColore(col);
    const mat = materialeNuovo(col);
    const isPz = mat?.unitaMisura === "pz";
    return (
      <div key={`nuovo-${k}`} className="border-t border-[#EFEBE2] py-1.5">
        <div className={RIGA_COLS}>
          <select value={mat?.id ?? ""} onChange={(e) => setNuoviMat((prev) => ({ ...prev, [k]: e.target.value }))}
            aria-label={`Materiale del colore ${col.nome}`} className={`${inputCls} border-dashed`}>
            {materialiDisponibili.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          <span className="flex items-center gap-1 h-11 border border-dashed border-[#C9A27A] rounded-[10px] bg-[#FFFBF5] px-3 focus-within:border-[#1F3A68]">
            <input
              type="text" inputMode="decimal" aria-label={`Consumo per capo del colore ${col.nome}`}
              value={nuoviStr[k] ?? ""} onChange={(e) => setNuoviStr((prev) => ({ ...prev, [k]: e.target.value }))}
              onBlur={() => aggiungiConsumoColore(col)} onKeyDown={(e) => { if (e.key === "Enter") aggiungiConsumoColore(col); }}
              placeholder="0" className="w-full min-w-0 border-0 !shadow-none bg-transparent p-0 text-right font-mono text-[15px]"
            />
            <span className="text-[#5F6878] text-sm">{isPz ? "pz" : "m"}</span>
          </span>
          <span className="col-span-3 text-xs text-[#A8461F]">
            Manca il consumo del {col.nome}: scegli il materiale e scrivi i metri
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* ── Costi interni ───────────────────────────────── */}
      <div id="sez-costi" className="scheda-section space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#0E1B2C]">Costi interni</h2>
          <span className="flex items-center gap-1.5 text-[13px] text-[#A8461F] bg-[#FBEDE5] px-3 py-1.5 rounded-lg">
            <Lock size={14} /> Mai nel PDF produttore
          </span>
        </div>

        {/* Prezzo e margine a destra solo su schermi molto larghi; su iPad vanno sotto, affiancati */}
        <div className="grid gap-4 items-start min-[1600px]:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-4 min-w-0">
            {/* Materiali */}
            <SectionCard title="Materiali" action={subtotale(riepilogo.materiali)}>
              {consumi.length > 0 && (
                <div className={`${RIGA_COLS} text-xs text-[#5F6878] pb-1.5`}>
                  <span>Materiale</span><span className="text-right">Consumo</span><span className="text-right">Prezzo</span><span className="text-right">€ / capo</span><span />
                </div>
              )}
              {gruppi.map(({ col, righe }, gi) => {
                const daCompletare = !!col && coloriSenzaConsumo.includes(col);
                if (!righe.length && !daCompletare) return null;
                const costoGruppo = righe.reduce((t, i) => {
                  const mat = materialiDisponibili.find((m) => m.id === consumi[i].materialeId);
                  return t + (consumi[i].consumoPerCapo || 0) * calcolaCostoUnitarioConsumo(mat);
                }, 0);
                return (
                  <div key={col ? chiaveColore(col) : "altri"}>
                    {conGruppi && (
                      <div className={`${RIGA_COLS} ${gi > 0 ? "mt-3" : ""} border-t border-[#E4E0D6] pt-3 pb-1`}>
                        <span className="col-span-3 text-[13px] text-[#5F6878]">
                          {col ? (
                            <><strong className="text-[15px] text-[#0E1B2C]">{col.nome}</strong> · colore {col.ruolo.toLowerCase()}{col.codice ? ` · col. ${col.codice}` : ""}</>
                          ) : (
                            <strong className="text-[15px] text-[#0E1B2C]">Altri colori</strong>
                          )}
                        </span>
                        <span className="text-right font-mono text-[13px] text-[#4A5566]">{righe.length > 0 ? formatEuro(costoGruppo) : ""}</span>
                        <span />
                      </div>
                    )}
                    {righe.map((i) => rigaMateriale(i))}
                    {daCompletare && col && rigaDaCompletare(col)}
                    {conGruppi && col && !daCompletare && (
                      <button type="button" onClick={() => aggiungiConsumo(col)} disabled={materialiDisponibili.length === 0}
                        className="h-9 px-2 flex items-center gap-1 text-[13px] text-[#1F3A68] disabled:opacity-40">
                        <Plus size={14} /> materiale in {col.nome}
                      </button>
                    )}
                  </div>
                );
              })}
              {!conGruppi && (
                <button type="button" onClick={() => aggiungiConsumo()} disabled={materialiDisponibili.length === 0}
                  className="mt-1 h-11 px-2 flex items-center gap-1.5 text-sm font-semibold text-[#1F3A68] disabled:opacity-40">
                  <Plus size={16} /> Aggiungi materiale
                </button>
              )}
              {materialiDisponibili.length === 0 && (
                <p className="text-sm text-[#5F6878]">Nessun materiale in anagrafica: aggiungilo da Materiali.</p>
              )}
            </SectionCard>

            {/* Acquisto per l'ordine: la lista della spesa, separata dal costo per capo */}
            {acquisti.length > 0 && (
              <SectionCard title="Acquisto per l'ordine" action={<span className="font-mono text-[15px] font-semibold text-[#0E1B2C]">{formatEuro(spesaOrdine)}</span>}>
                <p className="-mt-3 mb-3 text-[13px] text-[#5F6878]">
                  {totalePezzi} capi{pezziStimati && " (stima dall'ordine)"} · tessuti +{SCARTO_ACQUISTO * 100}% di scarto · arrotondato per eccesso
                  {senzaPrezzo > 0 && <span className="text-[#A8461F]"> · {senzaPrezzo} senza prezzo, esclus{senzaPrezzo === 1 ? "o" : "i"} dal totale</span>}
                </p>
                <div className="overflow-x-auto">
                  <div className="min-w-[520px]">
                    <div className={`${ACQ_COLS} text-xs text-[#5F6878] pb-1.5 border-b border-[#E4E0D6]`}>
                      <span>Materiale · colore</span><span className="text-right">Fabbisogno</span><span className="text-right">Da comprare</span><span className="text-right">Stima</span>
                    </div>
                    {acquisti.map((a, k) => (
                      <div key={k} className={`${ACQ_COLS} py-2.5 text-sm ${k > 0 ? "border-t border-[#EFEBE2]" : ""}`}>
                        <span className="min-w-0">{a.materiale}{a.colore && <span className="text-[#5F6878]"> · {a.colore}</span>}</span>
                        <span className="text-right font-mono text-[13px] text-[#4A5566]">
                          {a.unita === "kg" ? `${num1(a.metri!)} m · ${num1(a.netto)} kg` : `${num1(a.netto)} ${a.unita}`}
                        </span>
                        <strong className="text-right font-mono">{a.daComprare.toLocaleString("it-IT")} {a.unita}</strong>
                        <span className="text-right font-mono">
                          {a.stima !== null ? formatEuro(a.stima) : <span className="text-xs text-[#A8461F]">manca il prezzo</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </SectionCard>
            )}

            {/* Accessori */}
            <SectionCard title="Accessori" action={subtotale(riepilogo.accessori)}>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="text-xs text-[#5F6878] mr-1">Rapidi</span>
                {ACCESSORI_RAPIDI.map((nome) => (
                  <button key={nome} type="button" onClick={() => aggiungiAccessorio(nome)}
                    className="h-9 px-3 rounded-full border border-[#D6D1C4] bg-[#FBFAF7] text-[13px] text-[#0E1B2C] hover:border-[#0E1B2C]/40">
                    + {nome}
                  </button>
                ))}
              </div>
              {accessori.length > 0 && (
                <div className={`${RIGA_COLS} text-xs text-[#5F6878] pb-1.5`}>
                  <span>Accessorio</span><span className="text-right">Pz / capo</span><span className="text-right">€ unitario</span><span className="text-right">€ / capo</span><span />
                </div>
              )}
              {accessori.map((a, i) => (
                <div key={i} className={`${RIGA_COLS} border-t border-[#EFEBE2] py-1.5`}>
                  <input id={`acc-nome-${i}`} type="text" value={a.nome} aria-label="Nome accessorio"
                    onChange={(e) => aggiornaAccessorio(i, { nome: e.target.value })} onBlur={lasciaAccessorio}
                    placeholder="es. Zip YKK 60 cm" className={inputCls} />
                  <input type="text" inputMode="decimal" aria-label="Pezzi per capo" value={accessoriStr[i]?.quantita ?? ""}
                    onChange={(e) => aggiornaAccessorioStr(i, "quantita", e.target.value)} onBlur={lasciaAccessorio}
                    placeholder="1" className={`${inputCls} text-right font-mono`} />
                  <EuroInput id={`acc-prezzo-${i}`} label="Prezzo unitario" value={accessoriStr[i]?.prezzo ?? ""}
                    onChange={(v) => aggiornaAccessorioStr(i, "prezzo", v)} onBlur={lasciaAccessorio} />
                  <span className="text-right font-mono text-[15px] font-semibold">{formatEuro((a.quantita || 0) * (a.prezzoUnitario || 0))}</span>
                  <button type="button" onClick={() => rimuoviAccessorio(i)} aria-label={`Rimuovi ${a.nome || "accessorio"}`}
                    className="w-11 h-11 rounded-[10px] text-[#5F6878] hover:text-red-700 hover:bg-red-50 flex items-center justify-center">
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => aggiungiAccessorio()}
                className="mt-1 h-11 px-2 flex items-center gap-1.5 text-sm font-semibold text-[#1F3A68]">
                <Plus size={16} /> Altro accessorio
              </button>
            </SectionCard>

            {/* Lavorazioni */}
            <SectionCard title="Lavorazioni" action={subtotale(riepilogo.lavorazioni)}>
              <div className="grid grid-cols-4 gap-3">
                {lavorazioni.map(({ label, value, set }) => (
                  <div key={label} className="flex flex-col gap-1.5 text-[13px] text-[#4A5566]">
                    <span>{label}</span>
                    <EuroInput label={`Costo ${label.toLowerCase()} per capo`} value={value} onChange={set} onBlur={() => salva()} />
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>

          {/* Il prezzo si decide nel Kit Builder, per kit: qui solo il riferimento per capo. */}
          <div className="grid gap-4 items-start">
            <SectionCard title="Prezzo indicativo per capo">
              <div className="space-y-3">
                <div role="group" aria-label="Margine obiettivo" className="flex gap-1.5">
                  {MARGINI_OBIETTIVO.map((m) => (
                    <button key={m} type="button" aria-pressed={m === margineObiettivo} onClick={() => setMargineObiettivo(m)}
                      className={`flex-1 h-10 rounded-lg border text-sm ${m === margineObiettivo ? "bg-[#0E1B2C] border-[#0E1B2C] text-white font-semibold" : "bg-white border-[#D6D1C4] text-[#0E1B2C]"}`}>
                      {m}%
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-[#4A5566]">Prezzo suggerito</span>
                  <span className="font-mono text-xl font-semibold">{prezzoSuggerito > 0 ? formatEuro(prezzoSuggerito) : "—"}</span>
                </div>
                <p className="text-xs text-[#5F6878] leading-snug">
                  Prezzo per capo che dà il margine scelto su questo costo: un riferimento per comporre il kit nel Kit Builder.
                  Il prezzo vero è quello del kit nell&apos;Order App, e il margine si legge nel consuntivo dell&apos;ordine.
                </p>
              </div>
            </SectionCard>
          </div>
        </div>
      </div>

      {/* ── Costo della referenza: costo per capo × pezzi, prima della produzione ── */}
      {!soloCosti && (
        <CostoReferenza voci={voci} pezzi={totalePezzi} stimati={pezziStimati}
          produttore={produttore} onVaiAiCosti={() => document.getElementById("sez-costi")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
      )}

      {/* ── Produzione ─────────────────────────────────── */}
      {!soloCosti && (
        <div id="sez-produzione" className="scheda-section space-y-4">
          <h2 className="font-display text-xl font-bold text-[#0E1B2C] pt-2">Produzione</h2>
          <div className="grid grid-cols-2 gap-4">
            <SectionCard title="Note per il produttore">
              <textarea value={noteProduzione} onChange={(e) => setNoteProduzione(e.target.value)} onBlur={() => salva()}
                rows={6} placeholder="Istruzioni, attenzioni, riferimenti…" aria-label="Note per il produttore" className={textareaCls} />
            </SectionCard>

            <SectionCard title="Allegati">
              <div className="space-y-2 mb-3">
                {(scheda.allegati || []).map((a, i) => (
                  <div key={i} className="flex items-center gap-2 p-2 bg-[#FBFAF7] rounded-lg text-sm text-[#4A5566]">
                    <div className="w-9 h-9 bg-[#E3E9F3] rounded flex items-center justify-center text-[#1F3A68] text-xs font-bold">
                      {a.split(".").pop()?.toUpperCase()}
                    </div>
                    <span className="flex-1 truncate">{a}</span>
                  </div>
                ))}
                {(scheda.allegati || []).length === 0 && <p className="text-sm text-[#5F6878]">Nessun allegato.</p>}
              </div>
              <button type="button" className="w-full h-11 border-2 border-dashed border-[#D6D1C4] rounded-[10px] flex items-center justify-center gap-2 text-sm text-[#5F6878] hover:border-[#1F3A68] hover:text-[#1F3A68] transition-colors">
                <Upload size={15} /> Aggiungi allegato
              </button>
            </SectionCard>

            <SectionCard title="Tolleranze e controllo" className="col-span-2">
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "Taglio", value: tolleranzaTaglio, set: setTolleranzaTaglio },
                  { label: "Cucitura", value: tolleranzaCucitura, set: setTolleranzaCucitura },
                  { label: "Colore", value: tolleranzaColore, set: setTolleranzaColore },
                  { label: "Stampa / ricamo", value: tolleranzaStampa, set: setTolleranzaStampa },
                  { label: "Controllo qualità", value: controlloQualita, set: setControlloQualita },
                  { label: "Packaging", value: packaging, set: setPackaging },
                ].map(({ label, value, set }) => (
                  <Field key={label} label={label}>
                    <textarea value={value} onChange={(e) => set(e.target.value)} onBlur={() => salva()} rows={2} className={textareaCls} />
                  </Field>
                ))}
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
});

export default TabProduzione;

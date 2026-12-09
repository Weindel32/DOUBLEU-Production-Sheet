"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, ChevronRight, Hourglass, Trash2, ListTodo, BellPlus, CircleCheck } from "lucide-react";
import PannelloBasso from "@/components/ui/PannelloBasso";
import {
  FILTRI_ATTIVITA, STATI_ATTIVITA, aperta, datiPromemoria, giorniAllaScadenza, hrefCollegamento, nelFiltro, oggiIso, perScadenza, testoCollegamento, testoScadenza, urlPromemoria,
  type AttivitaVista, type FiltroAttivita, type StatoAttivita, type Variante,
} from "@/lib/attivita";

function stileScadenza(a: Pick<AttivitaVista, "scadenza" | "stato">, oggi: string) {
  if (!aperta(a)) return "bg-[#EEEBE3] text-[#8A93A3]";
  if (!a.scadenza) return "bg-[#EEEBE3] text-[#4A5566]";
  const g = giorniAllaScadenza(a.scadenza, oggi);
  if (g < 0) return "bg-[#A8461F] text-white";
  if (g === 0) return "bg-[#FBEDE5] text-[#A8461F] ring-1 ring-[#F2D2C1]";
  return "bg-[#EEF2F8] text-[#1F3A68]";
}

async function chiama(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!res?.ok) throw new Error((await res?.json().catch(() => ({})))?.error || "Non salvato: riprova");
  return res.json();
}

// ─── riga ───────────────────────────────────────────────────────

function Riga({ a, oggi, onSpunta, onApri, collegamento, variante }: {
  a: AttivitaVista; oggi: string; onSpunta: () => void; onApri: () => void; collegamento: boolean; variante: Variante;
}) {
  const fatta = !aperta(a);
  const href = collegamento ? hrefCollegamento(a, variante) : null;
  return (
    <li className="flex items-stretch">
      <button type="button" role="checkbox" aria-checked={fatta} onClick={onSpunta}
        aria-label={fatta ? `Riapri: ${a.titolo}` : `Completa: ${a.titolo}`}
        className="w-14 flex-shrink-0 flex items-center justify-center active:bg-[#0E1B2C]/5">
        <span className={`w-7 h-7 rounded-full border-2 flex items-center justify-center ${fatta ? "bg-[#1D6B4A] border-[#1D6B4A] text-white" : "border-[#C9C3B5] text-transparent"}`}>
          <Check size={16} strokeWidth={3} />
        </span>
      </button>
      <button type="button" onClick={onApri} className="flex-1 min-w-0 text-left py-3 pr-2 active:bg-[#0E1B2C]/5 hover:bg-[#FBFAF7]">
        <span className={`block text-[15px] font-semibold leading-snug ${fatta ? "line-through text-[#8A93A3]" : "text-[#0E1B2C]"}`}>{a.titolo}</span>
        {a.nota && <span className="block text-[13px] text-[#5F6878] leading-snug line-clamp-2 whitespace-pre-line">{a.nota}</span>}
        <span className="flex flex-wrap items-center gap-1.5 mt-1.5">
          <span className={`inline-flex items-center h-6 px-2 rounded-full text-[12px] font-semibold ${stileScadenza(a, oggi)}`}>{fatta ? "Completata" : testoScadenza(a.scadenza, oggi)}</span>
          {a.stato === "in_attesa" && (
            <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[12px] font-semibold bg-[#FFF4D6] text-[#8A5A00]"><Hourglass size={12} /> In attesa</span>
          )}
          {collegamento && <span className="text-[12px] text-[#5F6878] min-w-0 truncate">{testoCollegamento(a)}</span>}
        </span>
      </button>
      {href && (
        <Link href={href} aria-label={`Apri ${a.scheda ? "la scheda" : "l'ordine"}`}
          className="w-12 flex-shrink-0 flex items-center justify-center text-[#C9C3B5] hover:text-[#1F3A68] active:bg-[#0E1B2C]/5">
          <ChevronRight size={20} />
        </Link>
      )}
    </li>
  );
}

// ─── Promemoria di Apple ────────────────────────────────────────

/** iPhone, iPad o Mac: dove c'è l'app Comandi. Letto dopo il montaggio (niente differenze col server). */
function useApple() {
  const [apple, setApple] = useState<{ telefono: boolean } | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- serve il browser: sul server non si sa
    if (ios || /Macintosh/.test(ua)) setApple({ telefono: /iPhone|iPod/.test(ua) });
  }, []);
  return apple;
}

/** Apre il Comando rapido "DOUBLEU Promemoria" con i dati dell'attività; sotto, il link alle istruzioni. */
function PulsantePromemoria({ a, telefono, principale = false }: { a: AttivitaVista; telefono: boolean; principale?: boolean }) {
  const href = hrefCollegamento(a, telefono ? "mobile" : "desktop");
  const url = urlPromemoria(datiPromemoria(a, href ? `${window.location.origin}${href}` : window.location.origin));
  return (
    <div className="space-y-1.5">
      <a href={url}
        className={`w-full h-12 rounded-xl text-[15px] font-semibold inline-flex items-center justify-center gap-2 ${principale ? "bg-[#0E1B2C] text-white active:bg-[#1F3A68]" : "border border-[#D6D1C4] bg-white text-[#0E1B2C] active:bg-[#FBFAF7]"}`}>
        <BellPlus size={18} /> Aggiungi a Promemoria
      </a>
      <p className="text-center text-[12px] text-[#5F6878]">
        {a.scadenza ? "Con avviso alle 9:00 del giorno di scadenza. " : "Senza data: promemoria senza avviso. "}
        <Link href="/m/attivita/promemoria" className="underline underline-offset-2">Come si imposta</Link>
      </p>
    </div>
  );
}

// ─── pannello aggiungi / modifica ───────────────────────────────

const dopoGiorni = (oggi: string, g: number) => {
  const d = new Date(`${oggi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + g);
  return d.toISOString().slice(0, 10);
};

function Pannello({ attivita, oggi, onChiudi, onSalva, onElimina }: {
  attivita: AttivitaVista | null;
  oggi: string;
  onChiudi: () => void;
  /** Restituisce l'attività salvata: dopo una creazione si può mandare a Promemoria. */
  onSalva: (dati: { titolo: string; nota: string; scadenza: string; stato: StatoAttivita }) => Promise<AttivitaVista>;
  onElimina?: () => Promise<void>;
}) {
  const apple = useApple();
  const [creata, setCreata] = useState<AttivitaVista | null>(null);
  const [titolo, setTitolo] = useState(attivita?.titolo ?? "");
  const [nota, setNota] = useState(attivita?.nota ?? "");
  const [scadenza, setScadenza] = useState(attivita?.scadenza ?? "");
  const [stato, setStato] = useState<StatoAttivita>(attivita?.stato ?? "da_fare");
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [esci, setEsci] = useState(false);
  const [confermaElimina, setConfermaElimina] = useState(false);

  const esegui = async (azione: () => Promise<unknown>, dopo?: (r: unknown) => boolean) => {
    setSalvando(true);
    setErrore(null);
    try {
      const r = await azione();
      // dopo() può tenere aperto il pannello (es. conferma con "Aggiungi a Promemoria").
      if (!dopo?.(r)) setEsci(true);
    } catch (e) {
      setErrore((e as Error).message);
    } finally {
      setSalvando(false);
    }
  };
  const salva = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titolo.trim()) { setErrore("Scrivi cosa c'è da fare"); return; }
    // Nuova attività su un dispositivo Apple: il pannello resta aperto con la conferma e il pulsante Promemoria.
    esegui(() => onSalva({ titolo, nota, scadenza, stato }), (r) => {
      if (attivita || !apple) return false;
      setCreata(r as AttivitaVista);
      return true;
    });
  };

  const rapide = [{ label: "Oggi", v: oggi }, { label: "Domani", v: dopoGiorni(oggi, 1) }, { label: "Tra 7 giorni", v: dopoGiorni(oggi, 7) }, { label: "Nessuna", v: "" }];
  const campo = "w-full border border-[#D6D1C4] rounded-xl px-3 text-[16px] bg-white focus:outline-none focus:border-[#1F3A68]";

  if (creata && apple) return (
    <PannelloBasso titolo="Attività aggiunta" onChiudi={onChiudi} chiudi={esci}>
      <div className="max-w-xl mx-auto space-y-4 pt-1 pb-2">
        <p className="flex items-start gap-2 text-[15px] text-[#1D6B4A]">
          <CircleCheck size={20} className="flex-shrink-0 mt-0.5" />
          <span><span className="font-semibold">{creata.titolo}</span>{creata.scadenza ? ` · ${testoScadenza(creata.scadenza, oggi)}` : ""}</span>
        </p>
        <PulsantePromemoria a={creata} telefono={apple.telefono} principale />
        <button type="button" onClick={() => setEsci(true)}
          className="w-full h-12 rounded-xl border border-[#D6D1C4] bg-white text-[15px] font-semibold text-[#0E1B2C]">Fatto</button>
      </div>
    </PannelloBasso>
  );

  return (
    <PannelloBasso titolo={attivita ? "Modifica attività" : "Nuova attività"} onChiudi={onChiudi} chiudi={esci}>
      <form onSubmit={salva} className="max-w-xl mx-auto space-y-4 pt-1 pb-2">
        <label className="block">
          <span className="block text-[13px] font-semibold text-[#4A5566] mb-1">Cosa c&apos;è da fare</span>
          <input value={titolo} onChange={(e) => setTitolo(e.target.value)} autoFocus={!attivita} maxLength={200} enterKeyHint="done"
            placeholder="Es. Portare al fasonista le 12 zip mancanti" className={`${campo} h-12`} />
        </label>
        <label className="block">
          <span className="block text-[13px] font-semibold text-[#4A5566] mb-1">Nota <span className="font-normal text-[#8A93A3]">(facoltativa)</span></span>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={2000} className={`${campo} py-2.5 resize-none`} />
        </label>
        <div>
          <span className="block text-[13px] font-semibold text-[#4A5566] mb-1">Scadenza <span className="font-normal text-[#8A93A3]">(facoltativa)</span></span>
          <div className="flex flex-wrap gap-2 mb-2">
            {rapide.map((r) => (
              <button key={r.label} type="button" onClick={() => setScadenza(r.v)} aria-pressed={scadenza === r.v}
                className={`h-10 px-3.5 rounded-full border text-[14px] ${scadenza === r.v ? "bg-[#0E1B2C] border-[#0E1B2C] text-white font-semibold" : "bg-white border-[#D6D1C4] text-[#0E1B2C]"}`}>
                {r.label}
              </button>
            ))}
          </div>
          <input type="date" value={scadenza} onChange={(e) => setScadenza(e.target.value)} aria-label="Data di scadenza" className={`${campo} h-12`} />
        </div>
        <div role="radiogroup" aria-label="Stato" className="flex bg-[#EEEBE3] rounded-xl p-1">
          {STATI_ATTIVITA.map((s) => (
            <button key={s.value} type="button" role="radio" aria-checked={stato === s.value} onClick={() => setStato(s.value)}
              className={`flex-1 h-11 rounded-lg text-[14px] ${stato === s.value ? "bg-white font-semibold shadow-[0_1px_2px_rgba(14,27,44,0.12)]" : "text-[#4A5566]"}`}>
              {s.label}
            </button>
          ))}
        </div>
        {errore && <p role="alert" className="text-[14px] text-red-700">{errore}</p>}
        <button type="submit" disabled={salvando}
          className="w-full h-12 rounded-xl bg-[#0E1B2C] text-white text-[16px] font-semibold disabled:opacity-60 active:bg-[#1F3A68]">
          {salvando ? "Salvataggio…" : attivita ? "Salva" : "Aggiungi"}
        </button>
        {/* Promemoria con i dati salvati (non quelli in modifica): prima si salva, poi si manda. */}
        {attivita && apple && aperta(attivita) && <PulsantePromemoria a={attivita} telefono={apple.telefono} />}
        {onElimina && (confermaElimina ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfermaElimina(false)} className="flex-1 h-12 rounded-xl border border-[#D6D1C4] bg-white text-[15px]">Annulla</button>
            <button type="button" disabled={salvando} onClick={() => esegui(onElimina)} className="flex-1 h-12 rounded-xl bg-red-700 text-white text-[15px] font-semibold disabled:opacity-60">Elimina</button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfermaElimina(true)}
            className="w-full h-11 rounded-xl text-[14px] text-red-700 inline-flex items-center justify-center gap-1.5"><Trash2 size={15} /> Elimina attività</button>
        ))}
      </form>
    </PannelloBasso>
  );
}

// ─── stato condiviso: elenco locale + salvataggi ────────────────

/** A cosa appartengono le attività nuove di un riquadro (per mostrarle e mandarle a Promemoria). */
export interface Contesto {
  scheda?: { id: string; codice: string; nomeArticolo: string } | null;
  ordineId?: string | null;
  cliente?: string | null;
}

function useAttivita(iniziali: AttivitaVista[], collegamento: { schedaId?: string; ordineId?: string }, contesto: Contesto = {}) {
  const router = useRouter();
  const [elenco, setElenco] = useState(iniziali);
  const [pannello, setPannello] = useState<{ attivita: AttivitaVista | null } | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  // Completate qui: restano in elenco (barrate) anche quando il server non le manda più.
  const [fatteQui, setFatteQui] = useState<Map<string, StatoAttivita>>(() => new Map()); // id → stato di prima
  // Dati nuovi dal server (router.refresh): si riparte da quelli, tenendo le completate qui.
  const [precedenti, setPrecedenti] = useState(iniziali);
  if (iniziali !== precedenti) {
    setPrecedenti(iniziali);
    const nuovi = new Set(iniziali.map((x) => x.id));
    setElenco([...iniziali, ...elenco.filter((x) => !nuovi.has(x.id) && fatteQui.has(x.id))].sort(perScadenza));
  }

  const aggiorna = (id: string, campi: Partial<AttivitaVista>) => setElenco((l) => l.map((x) => (x.id === id ? { ...x, ...campi } : x)));

  // La spunta resta visibile (barrata) finché non si ricarica: un secondo tocco la riapre.
  const spunta = async (a: AttivitaVista) => {
    // Riaperta: torna com'era prima della spunta (es. In attesa).
    const stato: StatoAttivita = aperta(a) ? "completata" : (fatteQui.get(a.id) ?? "da_fare");
    const prima = a.stato;
    aggiorna(a.id, { stato });
    if (stato === "completata") setFatteQui((f) => new Map(f).set(a.id, prima));
    setErrore(null);
    try {
      await chiama(`/api/attivita/${a.id}`, "PATCH", { stato });
      router.refresh();
    } catch (e) {
      aggiorna(a.id, { stato: prima });
      setErrore((e as Error).message);
    }
  };

  const salva = async (a: AttivitaVista | null, dati: { titolo: string; nota: string; scadenza: string; stato: StatoAttivita }): Promise<AttivitaVista> => {
    let vista: AttivitaVista;
    if (a) {
      const r = await chiama(`/api/attivita/${a.id}`, "PATCH", dati);
      vista = { ...a, titolo: r.titolo, nota: r.nota, scadenza: r.scadenza, stato: r.stato };
      aggiorna(a.id, vista);
    } else {
      const r = await chiama("/api/attivita", "POST", { ...dati, ...collegamento });
      vista = {
        id: r.id, titolo: r.titolo, nota: r.nota, scadenza: r.scadenza, stato: r.stato, completataIl: null,
        scheda: contesto.scheda ?? null, ordineId: contesto.ordineId ?? collegamento.ordineId ?? null, cliente: contesto.cliente ?? null, statoOrdine: null,
      };
      setElenco((l) => [...l, vista].sort(perScadenza));
    }
    router.refresh();
    return vista;
  };

  const elimina = async (a: AttivitaVista) => {
    await chiama(`/api/attivita/${a.id}`, "DELETE");
    setElenco((l) => l.filter((x) => x.id !== a.id));
    router.refresh();
  };

  return { elenco, fatteQui, pannello, setPannello, errore, spunta, salva, elimina };
}

// ─── riquadro su scheda / ordine ────────────────────────────────

const NESSUNA: AttivitaVista[] = [];

/**
 * Attività di una scheda o di un ordine, con "Aggiungi attività". Mostra le aperte;
 * quelle completate qui restano barrate fino al prossimo caricamento.
 */
export function RiquadroAttivita({ iniziali, schedaId, ordineId, contesto, variante, titolo = "Attività", nota }: {
  iniziali: AttivitaVista[] | null;
  schedaId?: string;
  ordineId?: string;
  /** Scheda, ordine e club delle attività nuove (riferimento nel promemoria). */
  contesto?: Contesto;
  variante: Variante;
  titolo?: string;
  /** Riga sotto il titolo (es. sul consuntivo: non entra nei costi). */
  nota?: string;
}) {
  const oggi = oggiIso();
  const s = useAttivita(iniziali ?? NESSUNA, { schedaId, ordineId }, contesto);
  const aperte = s.elenco.filter(aperta).length;

  return (
    <section aria-label={titolo} className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden">
      <div className={`flex items-center justify-between gap-3 border-b border-[#EFEBE2] ${variante === "mobile" ? "px-4 py-2.5" : "px-5 py-3"}`}>
        <div className="min-w-0">
          <h2 className={`font-display font-bold text-[#0E1B2C] ${variante === "mobile" ? "text-[16px]" : "text-lg"}`}>
            {titolo}{aperte > 0 && <span className="ml-2 text-[13px] font-semibold text-[#A8461F]">{aperte} {aperte === 1 ? "aperta" : "aperte"}</span>}
          </h2>
          {nota && <p className="text-[12px] text-[#5F6878]">{nota}</p>}
        </div>
        <button type="button" onClick={() => s.setPannello({ attivita: null })} disabled={iniziali === null}
          className="h-11 px-3.5 flex-shrink-0 rounded-xl bg-[#0E1B2C] text-white text-[14px] font-semibold inline-flex items-center gap-1.5 active:bg-[#1F3A68] hover:bg-[#1F3A68] disabled:opacity-50">
          <Plus size={17} /> Aggiungi attività
        </button>
      </div>
      {iniziali === null ? (
        <p className="px-5 py-4 text-[14px] text-[#A8461F]">Attività non disponibili ora: riprova tra poco.</p>
      ) : s.elenco.length === 0 ? (
        <p className="px-5 py-4 text-[14px] text-[#5F6878]">Nessuna attività aperta.</p>
      ) : (
        <ul className="divide-y divide-[#EFEBE2]">
          {s.elenco.map((a) => (
            <Riga key={a.id} a={a} oggi={oggi} variante={variante} collegamento={false} onSpunta={() => s.spunta(a)} onApri={() => s.setPannello({ attivita: a })} />
          ))}
        </ul>
      )}
      {s.errore && <p role="alert" className="px-5 pb-3 text-[13px] text-red-700">{s.errore}</p>}
      {s.pannello && (
        <Pannello attivita={s.pannello.attivita} oggi={oggi} onChiudi={() => s.setPannello(null)}
          onSalva={(d) => s.salva(s.pannello!.attivita, d)}
          onElimina={s.pannello.attivita ? () => s.elimina(s.pannello!.attivita!) : undefined} />
      )}
    </section>
  );
}

// ─── vista "Cose da fare" ───────────────────────────────────────

/** Tutte le attività aperte, con i filtri Oggi / In attesa / Senza data / Prossime / Tutte. */
export function CoseDaFare({ iniziali, variante, filtroIniziale = "oggi" }: {
  iniziali: AttivitaVista[];
  variante: Variante;
  filtroIniziale?: FiltroAttivita;
}) {
  const oggi = oggiIso();
  const s = useAttivita(iniziali, {});
  const [filtro, setFiltro] = useState<FiltroAttivita>(filtroIniziale);
  const conta = (f: FiltroAttivita) => s.elenco.filter((a) => nelFiltro(a, f, oggi)).length;
  // Una spunta non fa sparire la riga sotto il dito: completata qui, resta nel suo filtro, barrata.
  const righe = s.elenco.filter((a) => nelFiltro(a, filtro, oggi) || (!aperta(a) && s.fatteQui.has(a.id) && nelFiltro({ ...a, stato: s.fatteQui.get(a.id)! }, filtro, oggi)));

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Filtri" className={`flex gap-2 overflow-x-auto pb-1 ${variante === "mobile" ? "-mx-4 px-4" : ""}`}>
        {FILTRI_ATTIVITA.map((f) => {
          const n = conta(f.value);
          const attivo = filtro === f.value;
          return (
            <button key={f.value} type="button" role="tab" aria-selected={attivo} onClick={() => setFiltro(f.value)}
              className={`h-10 px-4 rounded-full border text-[14px] inline-flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 ${attivo ? "bg-[#0E1B2C] border-[#0E1B2C] text-white font-semibold" : "bg-white border-[#D6D1C4] text-[#0E1B2C]"}`}>
              {f.label}<span className={attivo ? "text-[#B7C4D8]" : "text-[#8A93A3]"}>{n}</span>
            </button>
          );
        })}
      </div>
      <div className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden">
        {righe.length === 0 ? (
          <div className="p-8 text-center text-[#5F6878] flex flex-col items-center gap-2">
            <ListTodo size={26} className="text-[#C9C3B5]" />
            <span className="text-[14px]">{s.elenco.length === 0 ? "Nessuna attività aperta. Si aggiungono da una scheda o da un ordine." : "Niente in questo filtro."}</span>
          </div>
        ) : (
          <ul className="divide-y divide-[#EFEBE2]">
            {righe.map((a) => (
              <Riga key={a.id} a={a} oggi={oggi} variante={variante} collegamento onSpunta={() => s.spunta(a)} onApri={() => s.setPannello({ attivita: a })} />
            ))}
          </ul>
        )}
      </div>
      {s.errore && <p role="alert" className="text-[13px] text-red-700">{s.errore}</p>}
      {s.pannello?.attivita && (
        <Pannello attivita={s.pannello.attivita} oggi={oggi} onChiudi={() => s.setPannello(null)}
          onSalva={(d) => s.salva(s.pannello!.attivita, d)} onElimina={() => s.elimina(s.pannello!.attivita!)} />
      )}
    </div>
  );
}

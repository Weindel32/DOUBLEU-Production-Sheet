"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, ChevronRight, Hourglass, Trash2 } from "lucide-react";
import PannelloBasso from "@/components/ui/PannelloBasso";
import {
  STATI_ATTIVITA, aperta, giorniAllaScadenza, hrefCollegamento, oggiIso, perScadenza, testoCollegamento, testoScadenza,
  type AttivitaVista, type StatoAttivita, type Variante,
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

export function Riga({ a, oggi, onSpunta, onApri, collegamento, variante, nascondiScadenza = false, dettaglio }: {
  a: AttivitaVista; oggi: string; onSpunta: () => void; onApri: () => void; collegamento: boolean; variante: Variante;
  /** La data è già nel titolo della sezione (Oggi, Domani…): niente etichetta ripetuta. */
  nascondiScadenza?: boolean;
  /** Testo del collegamento al posto di quello completo (null = nessuno), es. dentro la scheda dell'ordine. */
  dettaglio?: string | null;
}) {
  const fatta = !aperta(a);
  const testoDove = dettaglio === undefined ? (collegamento ? testoCollegamento(a) : null) : dettaglio;
  const etichetta = fatta || !nascondiScadenza || a.stato === "in_attesa";
  // Etichette e accessori: anche dentro l'ordine si apre la pagina con il conto.
  const href = collegamento || (a.automatica && variante === "desktop") ? hrefCollegamento(a, variante) : null;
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
        {a.riepilogo && <span className="block text-[13px] text-[#0E1B2C] leading-snug whitespace-pre-line">{a.riepilogo}</span>}
        {a.nota && <span className="block text-[13px] text-[#5F6878] leading-snug line-clamp-2 whitespace-pre-line">{a.nota}</span>}
        <span className="flex flex-wrap items-center gap-1.5 mt-1.5">
          {etichetta && <span className={`inline-flex items-center h-6 px-2 rounded-full text-[12px] font-semibold ${stileScadenza(a, oggi)}`}>{fatta ? "Completata" : testoScadenza(a.scadenza, oggi)}</span>}
          {a.stato === "in_attesa" && (
            <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[12px] font-semibold bg-[#FFF4D6] text-[#8A5A00]"><Hourglass size={12} /> In attesa</span>
          )}
          {testoDove && <span className="text-[12px] text-[#5F6878] min-w-0 truncate">{testoDove}</span>}
        </span>
      </button>
      {href && (
        <Link href={href} aria-label={`Apri ${a.scheda ? "la scheda" : a.automatica ? "il conto" : "l'ordine"}`}
          className="w-12 flex-shrink-0 flex items-center justify-center text-[#C9C3B5] hover:text-[#1F3A68] active:bg-[#0E1B2C]/5">
          <ChevronRight size={20} />
        </Link>
      )}
    </li>
  );
}

// ─── pannello aggiungi / modifica ───────────────────────────────

const dopoGiorni = (oggi: string, g: number) => {
  const d = new Date(`${oggi}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + g);
  return d.toISOString().slice(0, 10);
};

/** Ordine scelto nel pannello: dalla lista Cose da fare l'attività va collegata a un ordine. */
export interface OrdineScelta { id: string; cliente: string }
export type DatiPannello = { titolo: string; nota: string; scadenza: string; stato: StatoAttivita; ordine?: OrdineScelta };

export function Pannello({ attivita, oggi, onChiudi, onSalva, onElimina, ordini, ordineFisso }: {
  attivita: AttivitaVista | null;
  oggi: string;
  onChiudi: () => void;
  onSalva: (dati: DatiPannello) => Promise<void>;
  onElimina?: () => Promise<void>;
  /** Nuova attività dalla lista generale: si sceglie l'ordine. */
  ordini?: OrdineScelta[];
  /** Nuova attività dalla scheda di un ordine nella lista: ordine già deciso. */
  ordineFisso?: OrdineScelta;
}) {
  const [titolo, setTitolo] = useState(attivita?.titolo ?? "");
  const [nota, setNota] = useState(attivita?.nota ?? "");
  const [scadenza, setScadenza] = useState(attivita?.scadenza ?? "");
  const [stato, setStato] = useState<StatoAttivita>(attivita?.stato ?? "da_fare");
  const [ordineId, setOrdineId] = useState(ordineFisso?.id ?? "");
  const sceltaOrdine = !attivita && !ordineFisso && !!ordini;
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);
  const [esci, setEsci] = useState(false);
  const [confermaElimina, setConfermaElimina] = useState(false);

  const esegui = async (azione: () => Promise<void>) => {
    setSalvando(true);
    setErrore(null);
    try {
      await azione();
      setEsci(true);
    } catch (e) {
      setErrore((e as Error).message);
    } finally {
      setSalvando(false);
    }
  };
  const salva = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titolo.trim()) { setErrore("Scrivi cosa c'è da fare"); return; }
    const ordine = ordineFisso ?? ordini?.find((o) => o.id === ordineId);
    if (sceltaOrdine && !ordine) { setErrore("Scegli l'ordine"); return; }
    esegui(() => onSalva({ titolo, nota, scadenza, stato, ...(ordine && !attivita ? { ordine } : {}) }));
  };

  const rapide = [{ label: "Oggi", v: oggi }, { label: "Domani", v: dopoGiorni(oggi, 1) }, { label: "Tra 7 giorni", v: dopoGiorni(oggi, 7) }, { label: "Nessuna", v: "" }];
  const campo = "w-full border border-[#D6D1C4] rounded-xl px-3 text-[16px] bg-white focus:outline-none focus:border-[#1F3A68]";

  return (
    <PannelloBasso titolo={attivita ? "Modifica attività" : "Nuova attività"} onChiudi={onChiudi} chiudi={esci}>
      <form onSubmit={salva} className="max-w-xl mx-auto space-y-4 pt-1 pb-2">
        {ordineFisso && !attivita && (
          <p className="text-[13px] text-[#5F6878]">Ordine <span className="font-mono">{ordineFisso.id}</span> · {ordineFisso.cliente}</p>
        )}
        <label className="block">
          <span className="block text-[13px] font-semibold text-[#4A5566] mb-1">Cosa c&apos;è da fare</span>
          <input value={titolo} onChange={(e) => setTitolo(e.target.value)} autoFocus={!attivita} maxLength={200} enterKeyHint="done"
            placeholder="Es. Portare al fasonista le 12 zip mancanti" className={`${campo} h-12`} />
        </label>
        {sceltaOrdine && (
          <label className="block">
            <span className="block text-[13px] font-semibold text-[#4A5566] mb-1">Ordine</span>
            <select value={ordineId} onChange={(e) => setOrdineId(e.target.value)} className={`${campo} h-12`}>
              <option value="">Scegli l&apos;ordine…</option>
              {ordini!.map((o) => <option key={o.id} value={o.id}>{o.cliente} · {o.id.replace(/^DU-\d{4}-/, "")}</option>)}
            </select>
          </label>
        )}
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

export function useAttivita(iniziali: AttivitaVista[], collegamento: { schedaId?: string; ordineId?: string }) {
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

  const salva = async (a: AttivitaVista | null, { ordine, ...dati }: DatiPannello) => {
    if (a) {
      const r = await chiama(`/api/attivita/${a.id}`, "PATCH", dati);
      aggiorna(a.id, { titolo: r.titolo, nota: r.nota, scadenza: r.scadenza, stato: r.stato });
    } else {
      const dove = ordine ? { ordineId: ordine.id } : collegamento;
      const r = await chiama("/api/attivita", "POST", { ...dati, ...dove });
      setElenco((l) => [...l, {
        id: r.id, titolo: r.titolo, nota: r.nota, scadenza: r.scadenza, stato: r.stato, completataIl: null,
        scheda: null, ordineId: dove.ordineId ?? null, cliente: ordine?.cliente ?? null, statoOrdine: null, automatica: null, riepilogo: null,
      }].sort(perScadenza));
    }
    router.refresh();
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
export function RiquadroAttivita({ iniziali, schedaId, ordineId, variante, titolo = "Attività", nota }: {
  iniziali: AttivitaVista[] | null;
  schedaId?: string;
  ordineId?: string;
  variante: Variante;
  titolo?: string;
  /** Riga sotto il titolo (es. sul consuntivo: non entra nei costi). */
  nota?: string;
}) {
  const oggi = oggiIso();
  const s = useAttivita(iniziali ?? NESSUNA, { schedaId, ordineId });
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
          onElimina={s.pannello.attivita && !s.pannello.attivita.automatica ? () => s.elimina(s.pannello!.attivita!) : undefined} />
      )}
    </section>
  );
}

// ─── elenco semplice (attività delle schede di un ordine) ───────

/** Attività già raccolte altrove (es. sulle schede di un ordine): righe con collegamento, senza filtri. */
export function ElencoAttivita({ iniziali, variante }: { iniziali: AttivitaVista[]; variante: Variante }) {
  const oggi = oggiIso();
  const s = useAttivita(iniziali, {});
  return (
    <div className="space-y-2">
      <ul className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden divide-y divide-[#EFEBE2]">
        {s.elenco.map((a) => (
          <Riga key={a.id} a={a} oggi={oggi} variante={variante} collegamento onSpunta={() => s.spunta(a)} onApri={() => s.setPannello({ attivita: a })} />
        ))}
      </ul>
      {s.errore && <p role="alert" className="text-[13px] text-red-700">{s.errore}</p>}
      {s.pannello?.attivita && (
        <Pannello attivita={s.pannello.attivita} oggi={oggi} onChiudi={() => s.setPannello(null)}
          onSalva={(d) => s.salva(s.pannello!.attivita, d)} onElimina={s.pannello.attivita.automatica ? undefined : () => s.elimina(s.pannello!.attivita!)} />
      )}
    </div>
  );
}

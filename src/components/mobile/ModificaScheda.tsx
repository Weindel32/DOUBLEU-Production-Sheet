"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Check, X } from "lucide-react";
import { CATEGORIE, CATEGORIE_ELASTICO, TAGLIE_ADULTO, TAGLIE_KIDS, parseNumIt } from "@/lib/utils";

/** Campi di testo della scheda modificabili dal telefono (tessuto e colori restano al computer: hanno i loro selettori). */
export type DatiTesto = {
  nomeArticolo: string; collezione: string | null; categoria: string | null; genere: string | null;
  vestibilita: string | null; collo: string | null; maniche: string | null;
  modellista: string | null; fornitoreTessuto: string | null; produttore: string | null;
  noteSpecifiche: string | null; noteProduzione: string | null;
};
type Misure = Record<string, Record<string, number | string | undefined>>;

const GENERI = ["Unisex", "Uomo", "Donna", "Junior", "Bambina"];
const VESTIBILITA = ["Regular Fit", "Slim Fit", "Loose Fit", "Athletic Fit"];
const COLLI = ["Girocollo", "V-neck", "Polo", "Zip", "Cappuccio", "Collo alto", "Bomber"];
const MANICHE = ["Corte", "Lunghe", "Senza maniche", "3/4", "Raglan", "Giro Manica"];
const COLONNE_STANDARD = [
  { k: "torace", l: "Torace" }, { k: "lunghezza", l: "Lungh." }, { k: "spalla", l: "Spalla" },
  { k: "lungManica", l: "Manica" }, { k: "fianchi", l: "Fianchi" }, { k: "vita", l: "Vita" },
];
const COLONNE_ELASTICO = [{ k: "lunghezzaElastico", l: "Lungh. elastico" }, { k: "altezzaElastico", l: "Altezza" }];

const testo = (v: unknown) => (v === null || v === undefined || v === "" ? "" : String(v).replace(".", ","));

/**
 * Modifica dal telefono dei dati della scheda: articolo, quantità per taglia, misure, fornitori e note,
 * tutti insieme e salvati con un solo tocco. Le misure non toccate (e le specifiche dell'elastico) restano come sono.
 */
export default function ModificaScheda({ schedaId, dati, quantita, misure }: {
  schedaId: string;
  dati: DatiTesto;
  quantita: Record<string, number>;
  misure: Misure;
}) {
  const router = useRouter();
  const iniziali = () => Object.fromEntries(Object.entries(dati).map(([k, v]) => [k, v ?? ""])) as Record<keyof DatiTesto, string>;
  const qtaIniziali = () => Object.fromEntries([...TAGLIE_ADULTO, ...TAGLIE_KIDS].map((t) => [t, quantita[t] ? String(quantita[t]) : ""]));
  const misIniziali = () => Object.fromEntries(Object.entries(misure).filter(([t]) => t !== "__specs")
    .map(([t, m]) => [t, Object.fromEntries(Object.entries(m || {}).map(([k, v]) => [k, testo(v)]))])) as Record<string, Record<string, string>>;

  const [aperto, setAperto] = useState(false);
  const [v, setV] = useState(iniziali);
  const [qta, setQta] = useState<Record<string, string>>(qtaIniziali);
  const [mis, setMis] = useState(misIniziali);
  const [kids, setKids] = useState(() => TAGLIE_KIDS.some((t) => quantita[t] || misure[t]));
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const isElastico = CATEGORIE_ELASTICO.includes(v.categoria);
  const colonne = isElastico ? COLONNE_ELASTICO : COLONNE_STANDARD;
  const taglieVisibili = [...TAGLIE_ADULTO, ...(kids ? TAGLIE_KIDS : [])];
  // Misure per le taglie in uso: con una quantità o già misurate.
  const taglieMisure = [...TAGLIE_ADULTO, ...TAGLIE_KIDS].filter((t) => (parseNumIt(qta[t]) ?? 0) > 0 || mis[t]);
  const totale = Object.values(qta).reduce((s, q) => s + (parseNumIt(q) ?? 0), 0);

  const annulla = () => {
    setV(iniziali()); setQta(qtaIniziali()); setMis(misIniziali());
    setErrore(null); setAperto(false);
  };

  const salva = async () => {
    if (!v.nomeArticolo.trim()) { setErrore("Il nome dell'articolo non può essere vuoto"); return; }
    const quantitaTaglia: Record<string, number> = {};
    for (const [t, q] of Object.entries(qta)) {
      if (!q.trim()) continue;
      const n = parseNumIt(q);
      if (n === null || n < 0 || !Number.isInteger(n)) { setErrore(`Quantità ${t} non valida`); return; }
      if (n > 0) quantitaTaglia[t] = n;
    }
    const tabellaMisure: Misure = { ...misure };
    for (const [t, campi] of Object.entries(mis)) {
      const riga: Record<string, number | string | undefined> = { ...(misure[t] || {}) };
      for (const [k, s] of Object.entries(campi)) {
        if (!s.trim()) { delete riga[k]; continue; }
        const n = parseNumIt(s);
        if (n === null || n < 0) { setErrore(`Misura ${t} non valida`); return; }
        riga[k] = n;
      }
      if (Object.keys(riga).length) tabellaMisure[t] = riga; else delete tabellaMisure[t];
    }
    const { nomeArticolo, ...resto } = v;
    setSalvando(true);
    setErrore(null);
    const res = await fetch(`/api/schede/${schedaId}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nomeArticolo: nomeArticolo.trim(),
        ...Object.fromEntries(Object.entries(resto).map(([k, s]) => [k, s.trim() || null])),
        quantitaTaglia: Object.keys(quantitaTaglia).length ? quantitaTaglia : null,
        tabellaMisure: Object.keys(tabellaMisure).length ? tabellaMisure : null,
      }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) {
      const msg = await res?.json().then((j) => j.error as string | undefined).catch(() => undefined);
      setErrore(msg || "Non salvato: riprova");
      return;
    }
    setAperto(false);
    router.refresh();
  };

  if (!aperto)
    return (
      <button type="button" onClick={() => setAperto(true)}
        className="w-full h-12 rounded-xl bg-[#0E1B2C] text-white text-[15px] font-semibold flex items-center justify-center gap-2 active:opacity-90">
        <Pencil size={17} /> Modifica dati scheda
      </button>
    );

  const input = "w-full h-11 rounded-lg border border-[#D6D1C4] bg-white px-3 text-[16px] focus:outline-none focus:border-[#1F3A68]";
  const num = "w-full h-11 rounded-lg border border-[#D6D1C4] bg-white px-1 text-center font-mono text-[16px] focus:outline-none focus:border-[#1F3A68]";
  const titolo = "px-4 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-[#5F6878]";
  const set = (k: keyof DatiTesto) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }));
  const Testo = ({ k, label }: { k: keyof DatiTesto; label: string }) => (
    <label className="block px-4 py-1.5">
      <span className="block text-[13px] text-[#5F6878] mb-1">{label}</span>
      <input value={v[k]} onChange={set(k)} className={input} />
    </label>
  );
  const Scelta = ({ k, label, opzioni }: { k: keyof DatiTesto; label: string; opzioni: string[] }) => (
    <label className="block px-4 py-1.5">
      <span className="block text-[13px] text-[#5F6878] mb-1">{label}</span>
      <select value={v[k]} onChange={set(k)} className={input}>
        <option value="">—</option>
        {/* Un valore salvato che non è tra le opzioni resta scelto. */}
        {[...(v[k] && !opzioni.includes(v[k]) ? [v[k]] : []), ...opzioni].map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
  const Note = ({ k, label }: { k: keyof DatiTesto; label: string }) => (
    <label className="block px-4 py-1.5">
      <span className="block text-[13px] text-[#5F6878] mb-1">{label}</span>
      <textarea value={v[k]} onChange={set(k)} rows={3}
        className="w-full rounded-lg border border-[#D6D1C4] bg-white px-3 py-2 text-[16px] focus:outline-none focus:border-[#1F3A68]" />
    </label>
  );

  return (
    <section className="bg-white border border-[#1F3A68] rounded-2xl overflow-hidden">
      <h2 className="px-4 py-3 border-b border-[#EFEBE2] font-display font-bold text-[16px]">Modifica dati scheda</h2>

      <div className={titolo}>Articolo</div>
      {/* Chiamate come funzioni, non come componenti: un componente ridefinito a ogni render farebbe perdere il focus. */}
      {Testo({ k: "nomeArticolo", label: "Nome articolo" })}
      {Testo({ k: "collezione", label: "Collezione" })}
      {Scelta({ k: "categoria", label: "Categoria", opzioni: CATEGORIE })}
      <div className="grid grid-cols-2">
        {Scelta({ k: "genere", label: "Genere", opzioni: GENERI })}
        {Scelta({ k: "vestibilita", label: "Vestibilità", opzioni: VESTIBILITA })}
      </div>
      {!isElastico && (
        <div className="grid grid-cols-2">
          {Scelta({ k: "collo", label: "Collo", opzioni: COLLI })}
          {Scelta({ k: "maniche", label: "Maniche", opzioni: MANICHE })}
        </div>
      )}

      <div className={`${titolo} flex items-baseline justify-between`}>
        <span>Quantità per taglia</span>
        <span className="font-mono normal-case tracking-normal text-[13px] text-[#1F3A68]">{totale} pz</span>
      </div>
      <div className="grid grid-cols-4 gap-2 px-4">
        {taglieVisibili.map((t) => (
          <label key={t} className="block text-center">
            <span className="block text-xs text-[#5F6878] mb-0.5">{t}</span>
            <input inputMode="numeric" value={qta[t]} placeholder="0" aria-label={`Quantità ${t}`}
              onChange={(e) => setQta((p) => ({ ...p, [t]: e.target.value }))} className={num} />
          </label>
        ))}
      </div>
      {!kids && (
        <button type="button" onClick={() => setKids(true)} className="mx-4 mt-2 text-[14px] font-semibold text-[#1F3A68]">
          + Taglie bambino
        </button>
      )}

      {taglieMisure.length > 0 && (
        <>
          <div className={titolo}>{isElastico ? "Elastico vita (cm)" : "Misure (cm)"}</div>
          <div className="overflow-x-auto px-4">
            <table className="text-[14px]">
              <thead>
                <tr>
                  <th className="pr-2 py-1 text-left text-xs">Taglia</th>
                  {colonne.map((c) => <th key={c.k} className="px-1 py-1 text-xs font-medium text-[#5F6878]">{c.l}</th>)}
                </tr>
              </thead>
              <tbody>
                {taglieMisure.map((t) => (
                  <tr key={t}>
                    <td className="pr-2 py-1 font-semibold">{t}</td>
                    {colonne.map((c) => (
                      <td key={c.k} className="px-1 py-1">
                        <input inputMode="decimal" value={mis[t]?.[c.k] ?? ""} aria-label={`${c.l} ${t}`}
                          onChange={(e) => setMis((p) => ({ ...p, [t]: { ...(p[t] || {}), [c.k]: e.target.value } }))}
                          className={`${num} w-16`} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className={titolo}>Fornitori</div>
      {Testo({ k: "modellista", label: "Modellista" })}
      {Testo({ k: "fornitoreTessuto", label: "Fornitore tessuto" })}
      {Testo({ k: "produttore", label: "Produttore" })}

      <div className={titolo}>Note</div>
      {Note({ k: "noteSpecifiche", label: "Note articolo" })}
      {Note({ k: "noteProduzione", label: "Note per il produttore" })}

      <p className="px-4 pt-2 text-[12px] text-[#5F6878]">Tessuto, colori, loghi e immagini si cambiano dal computer.</p>
      {errore && <p role="alert" className="px-4 pt-2 text-[13px] text-red-700">{errore}</p>}
      <div className="grid grid-cols-2 gap-2 p-3 mt-2 border-t border-[#EFEBE2]">
        <button type="button" onClick={annulla} disabled={salvando}
          className="h-12 rounded-xl border border-[#D6D1C4] text-[15px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50">
          <X size={17} /> Annulla
        </button>
        <button type="button" onClick={salva} disabled={salvando}
          className="h-12 rounded-xl bg-[#0E1B2C] text-white text-[15px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50">
          <Check size={17} /> {salvando ? "Salvo…" : "Salva tutto"}
        </button>
      </div>
    </section>
  );
}

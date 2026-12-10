"use client";

import { useState, forwardRef, useImperativeHandle } from "react";
import { PlusCircle, Trash2, ExternalLink, X } from "lucide-react";
import { TECNICHE_LOGO, POSIZIONI_LOGO } from "@/lib/utils";
import type { SchedaCompleta, LogoSchedaCompleto } from "@/types";
import ColorPickerNamed from "@/components/ui/ColorPickerNamed";
import { etichetteColori, leggiColoriPersonalizzazione, scriviColoriPersonalizzazione, type VoceColorePers } from "@/lib/colori";

interface Props {
  scheda: SchedaCompleta;
  onSave: (data: Partial<SchedaCompleta>) => Promise<void>;
  loghiDisponibili: { id: string; nome: string; file: string; tipo: string }[];
}

export interface TabPersonalizzazioneHandle {
  save: () => Promise<void>;
}

const DESTINAZIONI_COLORE = [
  "Colletto",
  "Bordino manica",
  "Striscia orizzontale",
  "Striscia verticale",
  "Altro",
];

// Voce a schermo: il colore con tutte le sue destinazioni, più un id per React.
type ColoreSecondarioVoce = VoceColorePers & { id: string };
const nuovoId = () => Math.random().toString(36).slice(2);
const parseColoriSecondari = (raw: string | null | undefined): ColoreSecondarioVoce[] =>
  leggiColoriPersonalizzazione(raw).map((v) => ({ ...v, id: nuovoId() }));
const serializeColoriSecondari = (voci: ColoreSecondarioVoce[]) => scriviColoriPersonalizzazione(voci);

const TabPersonalizzazione = forwardRef<TabPersonalizzazioneHandle, Props>(function TabPersonalizzazione({ scheda, onSave, loghiDisponibili }, ref) {
  const [loghi, setLoghi] = useState<LogoSchedaCompleto[]>(scheda.loghi || []);
  const [colorePrincipale, setColorePrincipale] = useState(scheda.colorePrincipale || "");
  const [coloriSecondari, setColoriSecondari] = useState<ColoreSecondarioVoce[]>(
    parseColoriSecondari(scheda.coloreSecondario)
  );
  const [notePersonalizzazione, setNotePersonalizzazione] = useState(scheda.notePersonalizzazione || "");

  const salvaAll = async () => {
    await onSave({
      colorePrincipale,
      coloreSecondario: serializeColoriSecondari(coloriSecondari),
      notePersonalizzazione,
    });
  };

  useImperativeHandle(ref, () => ({ save: salvaAll }));

  const aggiungiLogo = async () => {
    if (loghiDisponibili.length === 0) return;
    const logo = loghiDisponibili[0];
    const res = await fetch(`/api/schede/${scheda.id}/loghi`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logoId: logo.id, posizione: POSIZIONI_LOGO[0], tecnica: TECNICHE_LOGO[0] }),
    });
    const nuovoLogo = await res.json();
    setLoghi((prev) => [...prev, nuovoLogo]);
  };

  const rimuoviLogo = async (logoSchedaId: string) => {
    await fetch(`/api/schede/${scheda.id}/loghi/${logoSchedaId}`, { method: "DELETE" });
    setLoghi((prev) => prev.filter((l) => l.id !== logoSchedaId));
  };

  const aggiornaLogo = async (logoSchedaId: string, field: string, value: string) => {
    setLoghi((prev) => prev.map((l) => (l.id === logoSchedaId ? { ...l, [field]: value } : l)));
    await fetch(`/api/schede/${scheda.id}/loghi/${logoSchedaId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [field]: value }),
    });
  };

  // --- Colori secondari multipli ---
  // Secondario, terziario… nell'ordine: ogni colore una volta, con le sue destinazioni.
  const etichette = etichetteColori(colorePrincipale, coloriSecondari.map((v) => v.colore));

  const aggiungiColoreSecondario = () => {
    setColoriSecondari((prev) => [
      ...prev,
      { id: nuovoId(), colore: "", destinazioni: [], altroTesto: "" },
    ]);
  };

  const rimuoviColoreSecondario = (id: string) => {
    const aggiornate = coloriSecondari.filter((v) => v.id !== id);
    setColoriSecondari(aggiornate);
    onSave({ coloreSecondario: serializeColoriSecondari(aggiornate) });
  };

  const aggiornaColoreSecondario = (
    id: string,
    field: "colore" | "altroTesto",
    val: string
  ) => {
    const aggiornate = coloriSecondari.map((v) => (v.id === id ? { ...v, [field]: val } : v));
    setColoriSecondari(aggiornate);
    return aggiornate;
  };

  const salvaColoreSecondario = (aggiornate: ColoreSecondarioVoce[]) => {
    onSave({ coloreSecondario: serializeColoriSecondari(aggiornate) });
  };

  // Destinazioni: più d'una per colore (il Bordeaux va su striscia, colletto e bordino).
  const cambiaDestinazione = (id: string, d: string) => {
    const aggiornate = coloriSecondari.map((v) => v.id !== id ? v : {
      ...v,
      destinazioni: v.destinazioni.includes(d) ? v.destinazioni.filter((x) => x !== d) : [...v.destinazioni, d],
      ...(d === "Altro" && v.destinazioni.includes(d) ? { altroTesto: "" } : {}),
    });
    setColoriSecondari(aggiornate);
    salvaColoreSecondario(aggiornate);
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-5">
        {/* Loghi applicati */}
        <div className="card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="section-title">Loghi applicati</h3>
            <a
              href="/loghi/nuovo"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-[#1F3A68] hover:text-blue-800"
            >
              <ExternalLink size={12} /> Libreria loghi
            </a>
          </div>

          <div className="space-y-3 mb-4">
            {loghi.length === 0 ? (
              <div className="text-center py-6">
                <div className="text-sm text-[#5F6878] mb-2">Nessun logo aggiunto</div>
                {loghiDisponibili.length === 0 ? (
                  <a
                    href="/loghi/nuovo"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[#1F3A68] hover:underline"
                  >
                    Aggiungi loghi alla libreria →
                  </a>
                ) : (
                  <button onClick={aggiungiLogo} className="text-xs text-[#1F3A68] hover:underline">
                    Aggiungi il primo logo
                  </button>
                )}
              </div>
            ) : (
              loghi.map((l) => (
                <div key={l.id} className="border border-[#E4E0D6] rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {l.logo?.file ? (
                        <img
                          src={l.logo.file}
                          alt={l.logo.nome}
                          className="w-8 h-8 object-contain rounded bg-[#0E1B2C]/[0.03] border border-[#E4E0D6]"
                        />
                      ) : (
                        <div className="w-8 h-8 bg-[#0E1B2C]/[0.05] rounded flex items-center justify-center text-xs text-[#5F6878]">
                          {l.logo?.nome?.[0] || "L"}
                        </div>
                      )}
                      <div>
                        <select
                          value={l.logoId}
                          onChange={(e) => aggiornaLogo(l.id, "logoId", e.target.value)}
                          className="text-sm font-medium text-[#0E1B2C] bg-transparent border-0 p-0"
                        >
                          {loghiDisponibili.map((logo) => (
                            <option key={logo.id} value={logo.id}>
                              {logo.nome}
                            </option>
                          ))}
                        </select>
                        <div className="text-xs text-[#5F6878]">
                          <select
                            value={l.tecnica}
                            onChange={(e) => aggiornaLogo(l.id, "tecnica", e.target.value)}
                            className="text-xs text-[#4A5566] bg-transparent border-0 p-0"
                          >
                            {TECNICHE_LOGO.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => rimuoviLogo(l.id)}
                      className="text-[#5F6878] hover:text-red-700 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="text-xs text-[#5F6878] mb-1">Posizione</div>
                      <select
                        value={l.posizione}
                        onChange={(e) => aggiornaLogo(l.id, "posizione", e.target.value)}
                        className="w-full text-xs text-[#4A5566] border border-[#E4E0D6] rounded p-1"
                      >
                        {POSIZIONI_LOGO.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <div className="text-xs text-[#5F6878] mb-1">Dimensione</div>
                      <input
                        type="text"
                        value={l.dimensione || ""}
                        onChange={(e) => aggiornaLogo(l.id, "dimensione", e.target.value)}
                        placeholder="es. 8 cm"
                        className="w-full text-xs text-[#4A5566] border border-[#E4E0D6] rounded p-1"
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {loghiDisponibili.length > 0 && (
            <button
              onClick={aggiungiLogo}
              className="w-full flex items-center justify-center gap-2 border border-dashed border-[#D6D1C4] rounded-lg py-2 text-sm text-[#4A5566] hover:border-blue-500/50 hover:text-[#1F3A68] transition-colors"
            >
              <PlusCircle size={15} />
              Aggiungi logo
            </button>
          )}
        </div>

        {/* Colori e note */}
        <div className="card space-y-4">
          <h3 className="section-title">Colori</h3>

          <div className="space-y-3">
            {/* Colore principale */}
            <div>
              <label className="text-xs text-[#5F6878] block mb-1">Colore principale</label>
              <ColorPickerNamed
                value={colorePrincipale}
                onChange={(val) => {
                  setColorePrincipale(val);
                  onSave({ colorePrincipale: val });
                }}
                placeholder="es. Blu royal"
              />
            </div>

            {/* Colori secondari multipli */}
            <div>
              <label className="text-xs text-[#5F6878] block mb-2">Altri colori</label>

              {coloriSecondari.length === 0 ? (
                <div className="text-xs text-[#5F6878] italic mb-2">Nessun altro colore</div>
              ) : (
                <div className="space-y-2 mb-2">
                  {coloriSecondari.map((voce, i) => (
                    <div
                      key={voce.id}
                      className="border border-[#E4E0D6] rounded-lg p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-[#4A5566] font-medium">{etichette[i]}</span>
                        <button
                          onClick={() => rimuoviColoreSecondario(voce.id)}
                          className="text-[#5F6878] hover:text-red-700 transition-colors"
                        >
                          <X size={13} />
                        </button>
                      </div>
                      <ColorPickerNamed
                        value={voce.colore}
                        onChange={(val) => {
                          const aggiornate = aggiornaColoreSecondario(voce.id, "colore", val);
                          salvaColoreSecondario(aggiornate);
                        }}
                        placeholder="es. Bianco"
                      />
                      <div>
                        <div className="text-xs text-[#5F6878] mb-1">Destinazioni <span className="text-[#8A93A3]">(anche più d&apos;una)</span></div>
                        <div className="flex flex-wrap gap-1.5">
                          {DESTINAZIONI_COLORE.map((d) => {
                            const on = voce.destinazioni.includes(d);
                            return (
                              <button key={d} type="button" aria-pressed={on} onClick={() => cambiaDestinazione(voce.id, d)}
                                className={`h-8 px-2.5 rounded-full border text-xs transition-colors ${on ? "bg-[#0E1B2C] border-[#0E1B2C] text-white font-semibold" : "bg-white border-[#D6D1C4] text-[#4A5566] hover:border-[#0E1B2C]/40"}`}>
                                {d}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      {voce.destinazioni.includes("Altro") && (
                        <input
                          type="text"
                          value={voce.altroTesto}
                          onChange={(e) =>
                            aggiornaColoreSecondario(voce.id, "altroTesto", e.target.value)
                          }
                          onBlur={() => salvaColoreSecondario(coloriSecondari)}
                          placeholder="Specifica destinazione..."
                          className="w-full text-xs text-[#4A5566] border border-[#E4E0D6] rounded p-1.5 outline-none focus:border-blue-500/50"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button
                onClick={aggiungiColoreSecondario}
                className="w-full flex items-center justify-center gap-1.5 border border-dashed border-[#D6D1C4] rounded-lg py-1.5 text-xs text-[#4A5566] hover:border-blue-500/50 hover:text-[#1F3A68] transition-colors"
              >
                <PlusCircle size={13} />
                Aggiungi colore
              </button>
            </div>
          </div>

          <div>
            <h3 className="section-title mb-2">Note personalizzazione</h3>
            <textarea
              value={notePersonalizzazione}
              onChange={(e) => setNotePersonalizzazione(e.target.value)}
              onBlur={() => onSave({ notePersonalizzazione })}
              rows={5}
              placeholder="es. Mantenere distanza minima 1 cm dalle cuciture..."
              className="w-full text-sm text-[#0E1B2C] border border-[#E4E0D6] rounded-lg p-3 resize-none focus:border-blue-500/50 outline-none"
            />
          </div>
        </div>
      </div>

    </>
  );
});

export default TabPersonalizzazione;

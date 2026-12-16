"use client";

import { useState, useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import { TAGLIE_ADULTO, TAGLIE_KIDS, calcolaTotaleQuantita, CATEGORIE_ELASTICO } from "@/lib/utils";
import type { SchedaCompleta, TabellaTaglie, QuantitaTaglia, ElasticoSpecs, MisureTaglia } from "@/types";

interface Props {
  scheda: SchedaCompleta;
  onSave: (data: Partial<SchedaCompleta>) => Promise<void>;
  /** Per il riepilogo della pagina (totale ordine) mentre si scrivono le quantità. */
  onQuantitaChange?: (q: QuantitaTaglia) => void;
  /** Scheda stampa (capo comprato): solo taglie e quantità, niente misure né elastico. */
  soloQuantita?: boolean;
}

export interface TabMisureHandle {
  save: () => Promise<void>;
}

const CATEGORIE_GONNELLINO = ["Gonnellino"];
/** Modelli con l'elastico del gonnellino (h 1 cm) anche se la categoria è un'altra: DUSP 34 = Pantaloncino DDR. */
const MODELLI_ELASTICO_GONNELLINO = ["DUSP 34"];

const ELASTICO_ADULTO: Record<string, { pantaloncino: number; gonnellino: number }> = {
  "XS":   { pantaloncino: 70, gonnellino: 64 },
  "S":    { pantaloncino: 72, gonnellino: 66 },
  "M":    { pantaloncino: 74, gonnellino: 68 },
  "L":    { pantaloncino: 76, gonnellino: 70 },
  "XL":   { pantaloncino: 78, gonnellino: 72 },
  "XXL":  { pantaloncino: 80, gonnellino: 74 },
  "XXXL": { pantaloncino: 82, gonnellino: 76 },
};

const ELASTICO_KIDS: Record<string, { pantaloncino: number; gonnellino: number }> = {
  "4A":  { pantaloncino: 54, gonnellino: 54 },
  "6A":  { pantaloncino: 56, gonnellino: 56 },
  "8A":  { pantaloncino: 58, gonnellino: 58 },
  "10A": { pantaloncino: 60, gonnellino: 60 },
  "12A": { pantaloncino: 62, gonnellino: 62 },
  "14A": { pantaloncino: 64, gonnellino: 64 },
  "16A": { pantaloncino: 66, gonnellino: 66 },
};

function usaElasticoGonnellino(scheda: Pick<SchedaCompleta, "categoria" | "codiceModello">): boolean {
  const modello = (scheda.codiceModello || "").trim().toUpperCase();
  return CATEGORIE_GONNELLINO.includes(scheda.categoria || "") || MODELLI_ELASTICO_GONNELLINO.includes(modello);
}

function getElasticoDefault(scheda: Pick<SchedaCompleta, "categoria" | "codiceModello">, taglia: string): { lunghezzaElastico: number; altezzaElastico: number } | null {
  const isGonnellino = usaElasticoGonnellino(scheda);
  const altezzaElastico = isGonnellino ? 1 : 4;
  const misure = ELASTICO_KIDS[taglia] ?? ELASTICO_ADULTO[taglia];
  const lunghezzaElastico = misure && (isGonnellino ? misure.gonnellino : misure.pantaloncino);
  return lunghezzaElastico ? { lunghezzaElastico, altezzaElastico } : null;
}

const COLONNE_STANDARD = [
  { key: "torace", label: "X. Torace" },
  { key: "lunghezza", label: "Lunghezza" },
  { key: "spalla", label: "Spalla" },
  { key: "lungManica", label: "Lung. manica" },
  { key: "fianchi", label: "Fianchi" },
  { key: "vita", label: "Vita" },
];

const COLONNE_ELASTICO = [
  { key: "lunghezzaElastico", label: "Lung. Elastico (cm)" },
  { key: "altezzaElastico", label: "Altezza (cm)" },
];

const TabMisure = forwardRef<TabMisureHandle, Props>(function TabMisure({ scheda, onSave, onQuantitaChange, soloQuantita }, ref) {
  const isElastico = CATEGORIE_ELASTICO.includes(scheda.categoria || "");
  const colonne = isElastico ? COLONNE_ELASTICO : COLONNE_STANDARD;

  const rawTabella = (scheda.tabellaMisure as TabellaTaglie) || {};
  const [tabellaMisure, setTabellaMisure] = useState<TabellaTaglie>(rawTabella);
  const [quantitaTaglia, setQuantitaTaglia] = useState<QuantitaTaglia>(
    (scheda.quantitaTaglia as QuantitaTaglia) || {}
  );
  const [specsElastico, setSpecsElastico] = useState<ElasticoSpecs>(() => {
    const existing = (rawTabella.__specs as ElasticoSpecs) || {};
    if (isElastico && !existing.altezza) {
      const defaultAltezza = usaElasticoGonnellino(scheda) ? "1" : "4";
      return { ...existing, altezza: defaultAltezza };
    }
    return existing;
  });

  const tutteLeTaglie = [...TAGLIE_ADULTO, ...TAGLIE_KIDS];
  const [tagliAttive, setTagliAttive] = useState<string[]>(
    tutteLeTaglie.filter((t) => tabellaMisure[t] || quantitaTaglia[t])
  );

  // Le taglie arrivate dall'Order App sono già attive e non passano dal clic: l'elastico mancante si compila all'apertura
  const elasticoCompletato = useRef(false);
  useEffect(() => {
    if (!isElastico || elasticoCompletato.current) return;
    elasticoCompletato.current = true;
    const mancanti = tagliAttive.filter((t) => !(tabellaMisure[t] as MisureTaglia)?.lunghezzaElastico);
    let nuovaTabella: TabellaTaglie | null = null;
    for (const taglia of mancanti) {
      const defaults = getElasticoDefault(scheda, taglia);
      if (!defaults) continue;
      nuovaTabella ??= { ...tabellaMisure };
      nuovaTabella[taglia] = { ...(tabellaMisure[taglia] as MisureTaglia || {}), ...defaults };
    }
    if (!nuovaTabella) return;
    const specs = specsElastico.altezza ? specsElastico : { ...specsElastico, altezza: usaElasticoGonnellino(scheda) ? "1" : "4" };
    setSpecsElastico(specs);
    nuovaTabella.__specs = specs;
    setTabellaMisure(nuovaTabella);
    onSave({ tabellaMisure: nuovaTabella });
  }, [isElastico, tagliAttive, tabellaMisure, scheda, specsElastico, onSave]);

  const totale = calcolaTotaleQuantita(quantitaTaglia as Record<string, number>);

  const aggiornaMisura = (taglia: string, campo: string, valore: string) => {
    const normalizzato = valore.replace(",", ".");
    setTabellaMisure((prev) => ({
      ...prev,
      [taglia]: { ...(prev[taglia] as MisureTaglia), [campo]: normalizzato ? Number(normalizzato) : undefined },
    }));
  };

  const aggiornaSpec = (campo: keyof ElasticoSpecs, valore: string) => {
    setSpecsElastico((prev) => ({ ...prev, [campo]: valore }));
  };

  const aggiornaQuantita = (taglia: string, valore: string) => {
    const nuove = { ...quantitaTaglia, [taglia]: valore ? Number(valore) : 0 };
    setQuantitaTaglia(nuove);
    onQuantitaChange?.(nuove);
  };

  const salva = async () => {
    const tabellaDaSalvare = isElastico
      ? { ...tabellaMisure, __specs: specsElastico }
      : tabellaMisure;
    await onSave({ tabellaMisure: tabellaDaSalvare, quantitaTaglia });
  };

  useImperativeHandle(ref, () => ({ save: salva }));

  const toggleTaglia = async (taglia: string) => {
    if (tagliAttive.includes(taglia)) {
      setTagliAttive((prev) => prev.filter((t) => t !== taglia));
    } else {
      setTagliAttive((prev) => [...prev, taglia]);
      if (isElastico && !(tabellaMisure[taglia] as MisureTaglia)?.lunghezzaElastico) {
        const defaults = getElasticoDefault(scheda, taglia);
        if (defaults) {
          const nuovaTabella: TabellaTaglie = {
            ...tabellaMisure,
            [taglia]: { ...(tabellaMisure[taglia] as MisureTaglia || {}), ...defaults },
            __specs: specsElastico,
          };
          setTabellaMisure(nuovaTabella);
          await onSave({ tabellaMisure: nuovaTabella, quantitaTaglia });
        }
      }
    }
  };

  return (
    <>
    <div className="space-y-5">
      {/* Selezione taglie */}
      <div className="card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="section-title">Taglie attive</h3>
        </div>
        <div className="space-y-2">
          <div>
            <p className="text-xs text-[#5F6878] mb-1.5 font-medium">ADULTO</p>
            <div className="flex gap-2 flex-wrap">
              {TAGLIE_ADULTO.map((t) => (
                <button
                  key={t}
                  onClick={() => toggleTaglia(t)}
                  className={`px-3 py-1 rounded-full text-sm font-medium border transition-colors ${
                    tagliAttive.includes(t)
                      ? "bg-[#0E1B2C] text-white border-blue-700"
                      : "bg-[#FFFFFF] text-[#4A5566] border-[#D6D1C4] hover:border-blue-500/50"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-[#5F6878] mb-1.5 font-medium">KIDS</p>
            <div className="flex gap-2 flex-wrap">
              {TAGLIE_KIDS.map((t) => (
                <button
                  key={t}
                  onClick={() => toggleTaglia(t)}
                  className={`px-3 py-1 rounded-full text-sm font-medium border transition-colors ${
                    tagliAttive.includes(t)
                      ? "bg-orange-500 text-white border-orange-500"
                      : "bg-[#FFFFFF] text-[#4A5566] border-[#D6D1C4] hover:border-orange-300"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Specifiche Elastico Vita — solo per Pantaloncino / Gonnellino / Sweatpants */}
      {isElastico && !soloQuantita && (
        <div className="card">
          <h3 className="section-title">
            Specifiche Elastico Vita
          </h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            {[
              { key: "altezza",     label: "Altezza elastico (cm)", placeholder: "es. 4" },
              { key: "tipo",        label: "Tipo",                  placeholder: "es. elastico interno con tunnel" },
              { key: "costruzione", label: "Costruzione",           placeholder: "es. ribattitura superiore e inferiore" },
              { key: "applicazione",label: "Applicazione",          placeholder: "es. con leggera tensione per stabilità" },
            ].map(({ key, label, placeholder }) => (
              <div key={key} className="flex flex-col">
                <label className="text-xs text-[#4A5566] mb-1 whitespace-nowrap">{label}</label>
                <input
                  type="text"
                  value={specsElastico[key as keyof ElasticoSpecs] ?? ""}
                  onChange={(e) => aggiornaSpec(key as keyof ElasticoSpecs, e.target.value)}
                  onBlur={salva}
                  placeholder={placeholder}
                  className="w-full border border-[#D6D1C4] rounded-lg px-3 py-2 text-sm focus:border-blue-500/50 outline-none bg-[#FFFFFF]"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={soloQuantita ? "grid gap-5" : "grid grid-cols-2 gap-5"}>
        {/* Tabella misure */}
        {!soloQuantita && <div className="card p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E4E0D6]">
            <h3 className="section-title">
              {isElastico ? "Tabella elastico per taglia" : "Tabella misure (cm)"}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#0E1B2C]/[0.03]">
                  <th className="text-left px-3 py-2 text-[#4A5566] font-medium text-xs">Taglia</th>
                  {colonne.map((c) => (
                    <th key={c.key} className="text-right px-2 py-2 text-[#4A5566] font-medium text-xs whitespace-nowrap">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {tagliAttive.map((taglia) => (
                  <tr key={taglia} className="hover:bg-[#0E1B2C]/[0.03]">
                    <td className="px-3 py-1.5 font-semibold text-[#0E1B2C] text-xs">{taglia}</td>
                    {colonne.map((c) => (
                      <td key={c.key} className="px-2 py-1 text-right">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={(tabellaMisure[taglia] as MisureTaglia)?.[c.key as keyof MisureTaglia] ?? ""}
                          onChange={(e) => aggiornaMisura(taglia, c.key, e.target.value)}
                          onBlur={salva}
                          className="w-full text-right text-xs text-[#0E1B2C] border border-transparent focus:border-blue-300 rounded px-1 py-0.5 outline-none"
                          placeholder="—"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2 text-xs text-[#5F6878] italic">Clicca sui valori per modificarli</div>
        </div>}

        {/* Quantità per taglia */}
        <div className="card p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E4E0D6] flex items-center justify-between">
            <h3 className="section-title">Quantità per taglia</h3>
            <span className="text-xs text-[#1F3A68] font-semibold">Totale: {totale} pz</span>
          </div>
          <div className="overflow-x-auto px-4 py-4">
            <table className="text-sm">
              <thead>
                <tr>
                  {tagliAttive.map((t) => (
                    <th key={t} className="text-center px-3 py-1 text-xs font-semibold text-[#4A5566] min-w-[52px]">{t}</th>
                  ))}
                  <th className="text-center px-3 py-1 text-xs font-semibold text-[#1F3A68] min-w-[52px]">TOT</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  {tagliAttive.map((taglia) => (
                    <td key={taglia} className="text-center px-2 py-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={quantitaTaglia[taglia] ?? ""}
                        onChange={(e) => aggiornaQuantita(taglia, e.target.value.replace(/\D/g, ""))}
                        onBlur={salva}
                        className="w-12 text-center text-sm font-medium text-[#0E1B2C] border border-[#E4E0D6] focus:border-blue-500/50 rounded-lg px-1 py-1 outline-none"
                        placeholder="0"
                      />
                    </td>
                  ))}
                  <td className="text-center px-3 py-1 font-bold text-[#1F3A68] text-sm">{totale}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    </>
  );
});

export default TabMisure;

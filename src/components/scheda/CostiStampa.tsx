"use client";

import { useState, useEffect, forwardRef, useImperativeHandle } from "react";
import type { SchedaCompleta } from "@/types";
import { calcolaRiepilogoCosti, parseNumIt, formatEuro, type RiepilogoCosti, type MaterialeCostoInfo } from "@/lib/utils";
import { Field, SectionCard, EuroInput, numStr } from "@/components/ui/Form";

/**
 * Costi di una scheda stampa: il capo arriva già fatto (linea LS24), qui si mette solo
 * quanto costa comprarlo e quanto costa stamparlo. Il costo d'acquisto va nella fase
 * "Capi acquistati" del consuntivo, la stampa nella fase "Stampa".
 */
export interface CostiStampaHandle {
  save: () => Promise<void>;
}

interface Props {
  scheda: SchedaCompleta;
  onSave: (data: Partial<SchedaCompleta>) => Promise<void>;
  materialiDisponibili: (MaterialeCostoInfo & { id: string })[];
  onRiepilogoChange?: (r: RiepilogoCosti) => void;
}

const CostiStampa = forwardRef<CostiStampaHandle, Props>(function CostiStampa({ scheda, onSave, materialiDisponibili, onRiepilogoChange }, ref) {
  const [acquisto, setAcquisto] = useState(numStr(scheda.costoAcquisto));
  const [stampa, setStampa] = useState(numStr(scheda.costoStampa));

  // Voci rimaste da prima (es. scheda nata come produzione completa): restano nel costo per capo,
  // come nella lista e nel consuntivo, e si dichiarano qui sotto.
  const altreLav = [scheda.costoTaglio, scheda.costoCucitura, scheda.costoRicamo];
  const riepilogo = calcolaRiepilogoCosti(
    {
      consumi: scheda.consumoMateriale || [],
      accessori: scheda.accessori || [],
      lavorazioni: [...altreLav, parseNumIt(stampa)],
      acquisto: parseNumIt(acquisto),
    },
    materialiDisponibili,
  );
  const altri = riepilogo.totale - (parseNumIt(acquisto) ?? 0) - (parseNumIt(stampa) ?? 0);

  useEffect(() => {
    onRiepilogoChange?.(riepilogo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [riepilogo.materiali, riepilogo.accessori, riepilogo.lavorazioni, riepilogo.acquisto]);

  const salva = async () => {
    const lav = [...altreLav, parseNumIt(stampa)].reduce<number>((t, v) => t + (v || 0), 0);
    await onSave({
      costoAcquisto: parseNumIt(acquisto),
      costoStampa: parseNumIt(stampa),
      costoLavorazione: lav || null,
    });
  };

  useImperativeHandle(ref, () => ({ save: salva }));

  return (
    <section id="sez-costi" className="scheda-section">
      <SectionCard title="Costi per capo">
        <div className="grid gap-4 sm:grid-cols-2 max-w-xl">
          <Field label="Costo di acquisto">
            <EuroInput id="costo-acquisto" label="Costo di acquisto per capo" value={acquisto} onChange={setAcquisto} onBlur={salva} big />
          </Field>
          <Field label="Costo di stampa">
            <EuroInput id="costo-stampa" label="Costo di stampa per capo" value={stampa} onChange={setStampa} onBlur={salva} big />
          </Field>
        </div>
        <p className="text-xs text-[#5F6878] mt-3">Capo comprato già fatto: niente tessuto, taglio e confezione.</p>
        {altri > 0.004 && (
          <p className="text-xs text-[#8A6A1F] mt-1">Nel costo per capo ci sono anche {formatEuro(altri)} di voci inserite prima (materiali, accessori o lavorazioni).</p>
        )}
      </SectionCard>
    </section>
  );
});

export default CostiStampa;

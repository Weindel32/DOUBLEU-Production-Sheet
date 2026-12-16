"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Loader2 } from "lucide-react";

/** Dati della prossima scheda stampa, preparati dal server come li precompila il form da computer. */
export interface DatiSchedaStampa {
  nomeArticolo: string;
  categoria: string;
  genere: string;
  articoloOrderAppId: string;
  quantitaTaglia?: Record<string, number>;
}

/**
 * Da iPhone: crea con un tocco la scheda stampa di un capo acquistato (LS24) dell'ordine
 * e apre la scheda, dove si scrivono costo di acquisto e stampa.
 */
export default function CreaSchedaStampa({ ordineId, dati, quante }: { ordineId: string; dati: DatiSchedaStampa; quante: number }) {
  const router = useRouter();
  const [creando, setCreando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const crea = async () => {
    setCreando(true);
    setErrore(null);
    const res = await fetch("/api/schede", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...dati, tipo: "produzione", stato: "bozza", versione: "1.0", vestibilita: "Regular Fit", ordineOrderAppId: ordineId }),
    }).catch(() => null);
    const scheda = await res?.json().catch(() => null);
    if (!res?.ok || !scheda?.id) { setErrore(scheda?.error || "Scheda non creata: riprova"); setCreando(false); return; }
    router.push(`/m/schede/${scheda.id}`);
  };

  return (
    <div className="space-y-1">
      <button type="button" onClick={crea} disabled={creando}
        className="w-full min-h-11 px-3 rounded-lg border border-[#D9C48F] bg-[#F7F1E3] text-[14px] font-semibold text-[#5C4613] inline-flex items-center justify-center gap-2 disabled:opacity-60 active:bg-[#EFE4C8]">
        {creando ? <Loader2 size={16} className="animate-spin" /> : <FilePlus2 size={16} />}
        Crea scheda stampa · {dati.nomeArticolo}{quante > 1 ? ` (1 di ${quante})` : ""}
      </button>
      {errore && <p role="alert" className="text-[12px] text-red-700">{errore}</p>}
    </div>
  );
}

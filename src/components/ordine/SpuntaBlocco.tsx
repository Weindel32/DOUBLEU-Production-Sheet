"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";

const dataBreve = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/**
 * Spunta di un blocco dell'ordine: una composizione di etichette stampata o un accessorio comprato.
 * `mancano`: testo di quello che l'ordine chiede in più dopo la spunta (es. "M +2"): si può rispuntare.
 */
export default function SpuntaBlocco({ ordineId, tipo, gruppo, etichetta, il, mancano }: {
  ordineId: string; tipo: "etichette" | "accessori"; gruppo: string; etichetta: string; il: string | null; mancano?: string | null;
}) {
  const router = useRouter();
  const [salvando, setSalvando] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const cambia = async (fatto: boolean) => {
    setSalvando(true);
    setErrore(null);
    const res = await fetch(`/api/ordini/${encodeURIComponent(ordineId)}/blocchi`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo, gruppo, fatto }),
    }).catch(() => null);
    setSalvando(false);
    if (!res?.ok) { setErrore((await res?.json().catch(() => ({})))?.error || "Non salvato"); return; }
    router.refresh();
  };

  const fatto = !!il && !mancano;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" role="checkbox" aria-checked={fatto} disabled={salvando}
        // Fatto in parte (l'ordine ne chiede di più): un tocco segna fatto anche il resto.
        onClick={() => cambia(!fatto)}
        className={`min-h-10 px-3 rounded-lg border inline-flex items-center gap-2 text-[13px] font-semibold disabled:opacity-50 ${fatto ? "border-[#1D6B4A] bg-[#E3EFE8] text-[#1D6B4A]" : mancano ? "border-[#E8C98A] bg-[#FBF3DF] text-[#7A5B12]" : "border-[#D6D1C4] bg-white text-[#0E1B2C] hover:border-[#0E1B2C]/40"}`}>
        <span className={`w-5 h-5 rounded border inline-flex items-center justify-center flex-shrink-0 ${fatto ? "bg-[#1D6B4A] border-[#1D6B4A] text-white" : "border-[#C9C3B5] text-transparent"}`}>
          <Check size={13} strokeWidth={3} />
        </span>
        {fatto ? `${etichetta} il ${dataBreve(il!)}` : mancano ? `${etichetta} il ${dataBreve(il!)} · mancano ${mancano}` : etichetta}
      </button>
      {errore && <span role="alert" className="text-[12px] text-red-700">{errore}</span>}
    </div>
  );
}

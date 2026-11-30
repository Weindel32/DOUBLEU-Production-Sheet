"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { BUILD } from "@/lib/build";

const CHIAVE = "doubleu_ps_build_prima";

/**
 * Ricarica l'app scaricando l'ultima versione pubblicata: serve nelle app installate (Dock del
 * Mac, schermata Home) dove non c'è la barra del browser. Dopo il ricaricamento un avviso dice
 * se la build è cambiata o era già l'ultima. Ricarica e basta: quello che non è ancora salvato
 * in un modulo aperto si perde, come con ⌘R.
 */
export default function PulsanteAggiorna({ variante = "scuro" }: { variante?: "scuro" | "chiaro" }) {
  const [inCorso, setInCorso] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);

  useEffect(() => {
    // sessionStorage esiste solo nel browser: si legge dopo il primo render
    let prima: string | null = null;
    try { prima = sessionStorage.getItem(CHIAVE); } catch {}
    if (!prima) return;
    const testo = prima === String(BUILD) ? `Già all'ultima versione (build ${BUILD})` : `App aggiornata: build ${prima} → ${BUILD}`;
    const mostra = setTimeout(() => {
      try { sessionStorage.removeItem(CHIAVE); } catch {}
      setAvviso(testo);
    }, 0);
    const nascondi = setTimeout(() => setAvviso(null), 4500);
    return () => { clearTimeout(mostra); clearTimeout(nascondi); };
  }, []);

  const aggiorna = () => {
    if (inCorso) return;
    setInCorso(true);
    try { sessionStorage.setItem(CHIAVE, String(BUILD)); } catch {}
    window.location.reload();
  };

  const stile = variante === "scuro"
    ? "text-[#9FB0C8] hover:text-white hover:bg-white/10"
    : "text-[#1F3A68] bg-white border border-[#E4E0D6] active:bg-[#FBFAF7]";

  return (
    <>
      <button
        type="button"
        onClick={aggiorna}
        aria-label="Aggiorna l'app"
        title="Aggiorna l'app all'ultima versione"
        className={`w-full h-10 flex items-center justify-center ${variante === "scuro" ? "xl:justify-start" : ""} gap-2 text-xs px-2 rounded-lg transition-colors ${stile} ${inCorso ? "opacity-60 pointer-events-none" : ""}`}
      >
        <RefreshCw size={15} className={`text-[#E87C2B] ${inCorso ? "animate-spin" : ""}`} />
        <span className={variante === "scuro" ? "hidden xl:inline" : ""}>Aggiorna</span>
      </button>
      {avviso && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 bottom-[calc(84px+env(safe-area-inset-bottom))] xl:bottom-6 z-50 px-4 py-2.5 rounded-full bg-[#0E1B2C] text-white text-sm font-medium shadow-lg whitespace-nowrap">
          {avviso}
        </div>
      )}
    </>
  );
}

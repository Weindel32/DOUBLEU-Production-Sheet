"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Barra in cima che parte nell'istante del tocco su un link interno e resta finché la pagina nuova non arriva:
 * si vede subito che il comando è stato preso, anche con rete lenta, e non serve premere di nuovo.
 */
export default function ToccoPreso() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  // Pagina da cui è partito il tocco: quando l'indirizzo cambia il viaggio è finito e la barra si spegne da sé.
  const [partitoDa, setPartitoDa] = useState<string | null>(null);
  const qui = `${pathname}?${search}`;
  // Cambiata pagina: si dimentica il tocco, così tornando qui più tardi la barra non si riaccende.
  const [ultima, setUltima] = useState(qui);
  if (ultima !== qui) { setUltima(qui); setPartitoDa(null); }
  const attivo = partitoDa === qui;

  useEffect(() => {
    let scadenza: ReturnType<typeof setTimeout> | undefined;
    const suTocco = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
      // Stesso indirizzo (o solo un'ancora): non parte nessuna navigazione.
      if (url.pathname === location.pathname && url.search === location.search) return;
      setPartitoDa(`${location.pathname}?${new URLSearchParams(location.search).toString()}`);
      // Rete persa o navigazione annullata: la barra non resta accesa per sempre.
      clearTimeout(scadenza);
      scadenza = setTimeout(() => setPartitoDa(null), 15000);
    };
    document.addEventListener("click", suTocco, true);
    return () => { document.removeEventListener("click", suTocco, true); clearTimeout(scadenza); };
  }, []);

  return (
    <div aria-hidden className={`fixed top-0 inset-x-0 z-50 h-[3px] pointer-events-none overflow-hidden transition-opacity duration-150 ${attivo ? "opacity-100" : "opacity-0"}`}>
      <div className={`h-full w-1/3 bg-[#1F3A68] ${attivo ? "animate-[tocco_1s_ease-in-out_infinite]" : ""}`} />
    </div>
  );
}

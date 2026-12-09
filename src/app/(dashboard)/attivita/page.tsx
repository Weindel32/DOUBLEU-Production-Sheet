export const dynamic = "force-dynamic";
import { CoseDaFare } from "@/components/attivita/Attivita";
import { elencoAttivitaSicuro } from "@/lib/attivitaServer";
import { FILTRI_ATTIVITA, type FiltroAttivita } from "@/lib/attivita";

/** Cose da fare: attività aperte di schede e ordini, con i filtri. Si aggiungono dalla scheda o dall'ordine. */
export default async function AttivitaPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const sp = await searchParams;
  const f = typeof sp.filtro === "string" && FILTRI_ATTIVITA.some((x) => x.value === sp.filtro) ? (sp.filtro as FiltroAttivita) : "oggi";
  const elenco = await elencoAttivitaSicuro();
  return (
    <div className="p-6 lg:p-8 space-y-5 max-w-4xl">
      <div>
        <h1 className="font-display text-[28px] font-extrabold tracking-tight text-[#0E1B2C]">Cose da fare</h1>
        <p className="text-[14px] text-[#5F6878]">Attività aperte su schede e ordini. Si aggiungono dalla scheda o dall&apos;ordine; completarle non cambia schede né consuntivo.</p>
      </div>
      {elenco === null
        ? <p role="alert" className="bg-white border border-[#F2D2C1] rounded-2xl p-4 text-[14px] text-[#A8461F]">Attività non disponibili ora: riprova tra poco.</p>
        : <CoseDaFare iniziali={elenco} variante="desktop" filtroIniziale={f} />}
    </div>
  );
}

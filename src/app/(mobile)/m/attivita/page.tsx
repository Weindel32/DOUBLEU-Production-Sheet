export const dynamic = "force-dynamic";
import Testata from "@/components/mobile/Testata";
import { CoseDaFare, RiquadroAttivita } from "@/components/attivita/Attivita";
import { elencoAttivitaSicuro } from "@/lib/attivitaServer";
import { FILTRI_ATTIVITA, type FiltroAttivita } from "@/lib/attivita";
import { ordiniOrderApp } from "@/lib/orderApp";
import { statoOrdine } from "@/lib/utils";

/**
 * Cose da fare dal telefono: tutte le attività aperte con i filtri; con ?ordine=… le attività di un
 * ordine (e delle sue schede), con "Aggiungi attività" sull'ordine.
 */
export default async function AttivitaMobile({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const sp = await searchParams;
  const ordineId = typeof sp.ordine === "string" && sp.ordine.trim() ? sp.ordine.trim() : null;

  if (ordineId) {
    const [elenco, ordini] = await Promise.all([elencoAttivitaSicuro({ ordineId }), ordiniOrderApp().catch(() => [])]);
    const ordine = ordini.find((o) => o.id === ordineId);
    // Sull'ordine si aggiungono attività dell'ordine; quelle delle sue schede si vedono a parte.
    const dellOrdine = elenco?.filter((a) => !a.scheda) ?? null;
    const delleSchede = elenco?.filter((a) => a.scheda) ?? [];
    return (
      <>
        <Testata indietro="/m/attivita" sopra={`Attività · ${ordineId}`} titolo={ordine?.cliente ?? "Ordine"} />
        <div className="px-4 space-y-3 pb-6">
          {ordine?.stato && <p className="text-[13px] text-[#5F6878] -mt-1">{statoOrdine(ordine.stato)}</p>}
          <RiquadroAttivita iniziali={dellOrdine} ordineId={ordineId} variante="mobile" titolo="Sull'ordine"
            contesto={{ ordineId, cliente: ordine?.cliente ?? elenco?.find((a) => a.cliente)?.cliente ?? null }} />
          {delleSchede.length > 0 && (
            <>
              <h2 className="font-display font-bold text-[16px] px-1 pt-2">Sulle schede dell&apos;ordine</h2>
              <CoseDaFare iniziali={delleSchede} variante="mobile" filtroIniziale="tutte" />
            </>
          )}
        </div>
      </>
    );
  }

  const elenco = await elencoAttivitaSicuro();
  const f = typeof sp.filtro === "string" && FILTRI_ATTIVITA.some((x) => x.value === sp.filtro) ? (sp.filtro as FiltroAttivita) : "oggi";
  return (
    <>
      <Testata indietro="/m" sopra="Double U" titolo="Cose da fare" />
      <div className="px-4 pb-6">
        {elenco === null
          ? <p role="alert" className="bg-white border border-[#F2D2C1] rounded-2xl p-4 text-[14px] text-[#A8461F]">Attività non disponibili ora: riprova tra poco.</p>
          : <CoseDaFare iniziali={elenco} variante="mobile" filtroIniziale={f} />}
      </div>
    </>
  );
}

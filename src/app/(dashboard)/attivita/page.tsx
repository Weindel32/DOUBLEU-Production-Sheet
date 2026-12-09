export const dynamic = "force-dynamic";
import CoseDaFare from "@/components/attivita/CoseDaFare";
import { caricaCoseDaFare } from "@/lib/attivitaServer";

/** Cose da fare: attività scritte a mano, solleciti dell'app e consegne, per giorno o per ordine. */
export default async function AttivitaPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const sp = await searchParams;
  const d = await caricaCoseDaFare();
  return (
    <div className="p-6 lg:p-8 space-y-5 max-w-3xl xl:max-w-[1320px]">
      <h1 className="font-display text-[28px] font-extrabold tracking-tight text-[#0E1B2C]">Cose da fare</h1>
      {d.attivita === null
        ? <p role="alert" className="bg-white border border-[#F2D2C1] rounded-2xl p-4 text-[14px] text-[#A8461F]">Attività non disponibili ora: riprova tra poco.</p>
        : <CoseDaFare attivita={d.attivita} ordini={d.ordini} azioni={d.azioni} ordiniScelta={d.ordiniScelta} produzioneOk={d.produzioneOk}
            variante="desktop" vistaIniziale={sp.vista === "ordine" ? "ordine" : "giorno"} />}
    </div>
  );
}

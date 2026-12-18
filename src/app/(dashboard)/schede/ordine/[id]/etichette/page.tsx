export const dynamic = "force-dynamic";
import Link from "next/link";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { etichetteOrdine } from "@/lib/etichetteServer";
import { ordinaTaglie } from "@/lib/etichette";
import { statoOrdine } from "@/lib/utils";
import PulsantePdf from "@/components/ui/PulsantePdf";
import SpuntaBlocco from "@/components/ordine/SpuntaBlocco";
import { blocchiOrdine, sincronizzaAttivitaOrdine } from "@/lib/attivitaAutomaticheServer";
import { contoEtichette } from "@/lib/attivitaAutomatiche";

/** Etichette di composizione da stampare in casa: per composizione, divise per taglia, su tutto l'ordine. */
export default async function EtichetteOrdinePage({ params }: { params: Promise<{ id: string }> }) {
  const ordineId = decodeURIComponent((await params).id);
  const { ordine, cliente, nSchede, gruppi, totale, problemi } = await etichetteOrdine(ordineId);
  // Spunta per composizione: stampate a blocchi, seguendo la produzione.
  await sincronizzaAttivitaOrdine(ordine);
  const stato = await blocchiOrdine(ordineId, "etichette", contoEtichette(gruppi));
  const base = `/schede/ordine/${encodeURIComponent(ordineId)}`;
  const cella = "px-3 py-2.5";

  const chip = (label: string, href: string, attivo: boolean) => (
    <Link href={href} aria-current={attivo ? "page" : undefined}
      className={`h-10 px-4 rounded-full border text-sm inline-flex items-center whitespace-nowrap ${attivo ? "bg-[#0E1B2C] border-[#0E1B2C] text-white font-semibold" : "bg-white border-[#D6D1C4] text-[#0E1B2C] hover:border-[#0E1B2C]/40"}`}>
      {label}
    </Link>
  );

  return (
    <div className="p-6 lg:p-8 space-y-5 max-w-6xl">
      <Link href={`/schede?q=${encodeURIComponent(ordineId)}`} className="inline-flex items-center gap-2 h-11 text-sm text-[#4A5566] hover:text-[#0E1B2C]">
        <ArrowLeft size={16} /> Schede produzione
      </Link>

      <div className="flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-[260px]">
          <div className="text-sm text-[#5F6878]">Etichette composizione</div>
          <h1 className="font-display text-[30px] font-extrabold tracking-tight text-[#1F3A68] leading-tight">{cliente ?? "Ordine"}</h1>
          <p className="text-sm text-[#5F6878] mt-1">
            <span className="font-mono text-[#0E1B2C]">{ordineId}</span>
            {ordine?.data && <> · {ordine.data}</>}
            {ordine?.stato && <> · {statoOrdine(ordine.stato)}</>}
            {` · ${nSchede} ${nSchede === 1 ? "scheda" : "schede"} · ${totale} etichette`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {chip("Acquisti", base, false)}
          {chip("Consuntivo", `${base}/consuntivo`, false)}
          {chip("Etichette", `${base}/etichette`, true)}
          {chip("Accessori", `${base}/accessori`, false)}
        </div>
        {gruppi.length > 0 && (
          <PulsantePdf url={`/api/etichette/${encodeURIComponent(ordineId)}`} nomeFile={`Etichette ${ordineId}.pdf`}
            etichetta="PDF etichette" className="w-full sm:w-auto" />
        )}
      </div>

      <p className="text-sm text-[#5F6878]">
        Un&apos;etichetta per capo. La composizione è quella del tessuto principale della scheda, come scritta in anagrafica materiali
        (costine e strisce no; senza tessuto principale, il tessuto con più consumo);
        le taglie sono quelle della scheda, o dell&apos;ordine finché la scheda non le ha. Per i capi LS24 aggiungi nei consumi il tessuto della t-shirt con consumo 0.
        Spunta &quot;Stampate&quot; su ogni composizione quando la stampi: l&apos;attività dell&apos;ordine mostra solo quelle che restano e si chiude quando sono tutte fatte.
      </p>

      {problemi.length > 0 && (
        <div role="alert" className="rounded-xl border border-[#E8C98A] bg-[#FBF3DF] px-4 py-3 text-sm text-[#7A5B12] space-y-1">
          <div className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> Non tutto è nel conto</div>
          {problemi.map((p, i) => (
            <div key={i}>
              <Link href={p.href} className="font-semibold underline underline-offset-2">{p.nome}</Link>: {p.motivo}
            </div>
          ))}
        </div>
      )}

      {gruppi.length === 0 ? (
        <div className="bg-white border border-[#E4E0D6] rounded-2xl text-center py-16 px-6 text-sm text-[#5F6878]">
          {nSchede === 0 ? "Nessuna scheda collegata a questo ordine." : "Indica tessuti e taglie nelle schede per vedere le etichette da stampare."}
        </div>
      ) : (
        gruppi.map((g) => {
          const taglie = g.taglie.map(([t]) => t);
          const b = stato?.blocchi.get(g.composizione.join(" + "));
          const mancano = b?.mancano.length ? b.mancano.map(([v, d]) => `${v.slice(v.lastIndexOf(" · ") + 3)} +${d}`).join(" · ") : null;
          return (
            <section key={g.composizione.join("|")} className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-[#E4E0D6] bg-[#FBFAF7] flex flex-wrap items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  {g.composizione.map((c) => <div key={c} className="font-display text-[17px] font-bold text-[#0E1B2C]">{c}</div>)}
                </div>
                <span className="font-mono text-[15px] font-semibold text-[#0E1B2C] whitespace-nowrap">{g.totale} etichette</span>
                {b && <div className="w-full"><SpuntaBlocco ordineId={ordineId} tipo="etichette" gruppo={b.gruppo} etichetta="Stampate" il={b.fatto?.il ?? null} mancano={mancano} /></div>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[15px]" style={{ minWidth: 260 + taglie.length * 64 }}>
                  <thead>
                    <tr className="border-b border-[#E4E0D6] text-left text-[13px] text-[#5F6878]">
                      <th className={`${cella} font-medium`}>Articolo</th>
                      {taglie.map((t) => <th key={t} className={`${cella} font-medium text-right w-16`}>{t}</th>)}
                      <th className={`${cella} font-medium text-right w-20`}>Totale</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.articoli.map((a) => (
                      <tr key={a.id} className="border-b border-[#EFEBE2] align-top">
                        <td className={cella}>
                          <Link href={`/schede/${a.id}`} className="font-semibold text-[#0E1B2C] hover:text-[#1F3A68] hover:underline underline-offset-2">{a.nomeArticolo}</Link>
                          <div className="text-xs text-[#5F6878]">
                            <span className="font-mono">{a.codice}</span>
                            {a.acquistato && " · LS24"}
                            {a.daOrdine && <span className="text-[#7A5B12]"> · taglie dall&apos;ordine</span>}
                          </div>
                        </td>
                        {taglie.map((t) => <td key={t} className={`${cella} text-right font-mono text-[#4A5566]`}>{a.taglie[t] || ""}</td>)}
                        <td className={`${cella} text-right font-mono text-[#4A5566]`}>{a.capi}</td>
                      </tr>
                    ))}
                    <tr className="bg-[#FBFAF7]">
                      <td className={`${cella} font-semibold text-[#0E1B2C]`}>Da stampare</td>
                      {g.taglie.map(([t, q]) => <td key={t} className={`${cella} text-right font-mono font-semibold text-[#0E1B2C]`}>{q}</td>)}
                      <td className={`${cella} text-right font-mono font-semibold text-[#0E1B2C]`}>{g.totale}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          );
        })
      )}

      {gruppi.length > 1 && (
        <div className="flex flex-wrap items-baseline justify-end gap-x-3 text-[15px]">
          <span className="text-[#4A5566]">Totale etichette ordine</span>
          <strong className="font-mono text-xl text-[#0E1B2C]">{totale}</strong>
          <span className="text-sm text-[#5F6878]">({ordinaTaglie(Object.fromEntries(gruppi.flatMap((g) => g.taglie).reduce((m, [t, q]) => m.set(t, (m.get(t) ?? 0) + q), new Map<string, number>()))).map(([t, q]) => `${t} ${q}`).join(" · ")})</span>
        </div>
      )}
    </div>
  );
}

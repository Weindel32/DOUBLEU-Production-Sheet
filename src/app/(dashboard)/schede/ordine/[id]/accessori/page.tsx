export const dynamic = "force-dynamic";
import Link from "next/link";
import { ArrowLeft, AlertTriangle } from "lucide-react";
import { accessoriOrdine } from "@/lib/accessoriServer";
import { statoOrdine } from "@/lib/utils";
import SpuntaBlocco from "@/components/ordine/SpuntaBlocco";
import PulsantePdf from "@/components/ui/PulsantePdf";
import { blocchiOrdine, sincronizzaAttivitaOrdine } from "@/lib/attivitaAutomaticheServer";
import { contoAccessori } from "@/lib/attivitaAutomatiche";

const num = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 2 });

/** Accessori da comprare per un ordine (zip, lacci…): pezzi per capo delle schede × capi, sommati su tutto l'ordine. */
export default async function AccessoriOrdinePage({ params }: { params: Promise<{ id: string }> }) {
  const ordineId = decodeURIComponent((await params).id);
  const { ordine, cliente, nSchede, gruppi, totale, problemi } = await accessoriOrdine(ordineId);
  // Spunta per accessorio: si comprano anche in momenti diversi.
  await sincronizzaAttivitaOrdine(ordine);
  const stato = await blocchiOrdine(ordineId, "accessori", contoAccessori(gruppi));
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
          <div className="text-sm text-[#5F6878]">Accessori da comprare</div>
          <h1 className="font-display text-[30px] font-extrabold tracking-tight text-[#1F3A68] leading-tight">{cliente ?? "Ordine"}</h1>
          <p className="text-sm text-[#5F6878] mt-1">
            <span className="font-mono text-[#0E1B2C]">{ordineId}</span>
            {ordine?.data && <> · {ordine.data}</>}
            {ordine?.stato && <> · {statoOrdine(ordine.stato)}</>}
            {` · ${nSchede} ${nSchede === 1 ? "scheda" : "schede"} · ${totale} pezzi`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chip("Acquisti", base, false)}
          {chip("Consuntivo", `${base}/consuntivo`, false)}
          {chip("Etichette", `${base}/etichette`, false)}
          {chip("Accessori", `${base}/accessori`, true)}
        </div>
        {gruppi.length > 0 && (
          <PulsantePdf url={`/api/accessori/${encodeURIComponent(ordineId)}`} nomeFile={`Accessori ${ordineId}.pdf`}
            etichetta="PDF accessori" className="w-full sm:w-auto" />
        )}
      </div>

      <p className="text-sm text-[#5F6878]">
        Dalle righe &quot;Accessori&quot; dei costi di ogni scheda: pezzi per capo × capi della scheda (o dell&apos;ordine finché la scheda
        non ha le taglie). Stessa lunghezza e tono su tono: si conta solo il numero. Fuori i capi LS24 comprati già fatti, le etichette
        (pagina Etichette) e il packaging. Spunta &quot;Comprati&quot; su ogni accessorio quando lo compri: l&apos;attività dell&apos;ordine
        mostra solo quelli che restano e si chiude quando sono tutti comprati.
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
          {nSchede === 0 ? "Nessuna scheda collegata a questo ordine." : "Nessun accessorio nelle schede: aggiungili nei costi della scheda (es. Laccio, Zip) con i pezzi per capo."}
        </div>
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            {gruppi.map((g) => {
              const b = stato?.blocchi.get(g.nome);
              return (
              <section key={g.nome} className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-[#E4E0D6] bg-[#FBFAF7] flex flex-wrap items-baseline justify-between gap-3">
                  <h2 className="font-display text-[17px] font-bold text-[#0E1B2C] min-w-0 truncate">{g.nome}</h2>
                  <span className="font-mono text-[15px] font-semibold text-[#0E1B2C] whitespace-nowrap">{g.totale} pz</span>
                  {b && <div className="w-full"><SpuntaBlocco ordineId={ordineId} tipo="accessori" gruppo={b.gruppo} etichetta="Comprati" il={b.fatto?.il ?? null}
                    mancano={b.mancano.length ? `+${b.mancano.reduce((t, [, d]) => t + d, 0)}` : null} /></div>}
                </div>
                <table className="w-full text-[15px]">
                  <thead>
                    <tr className="border-b border-[#E4E0D6] text-left text-[13px] text-[#5F6878]">
                      <th className={`${cella} font-medium`}>Articolo</th>
                      <th className={`${cella} font-medium text-right w-20`}>Pz/capo</th>
                      <th className={`${cella} font-medium text-right w-16`}>Capi</th>
                      <th className={`${cella} font-medium text-right w-16`}>Pezzi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.articoli.map((a) => (
                      <tr key={a.id} className="border-b border-[#EFEBE2] last:border-0 align-top">
                        <td className={cella}>
                          <Link href={`/schede/${a.id}#sez-costi`} className="font-semibold text-[#0E1B2C] hover:text-[#1F3A68] hover:underline underline-offset-2">{a.nomeArticolo}</Link>
                          <div className="text-xs text-[#5F6878]">
                            <span className="font-mono">{a.codice}</span>
                            {a.stimati && <span className="text-[#7A5B12]"> · capi dall&apos;ordine</span>}
                          </div>
                        </td>
                        <td className={`${cella} text-right font-mono text-[#4A5566]`}>{num(a.perCapo)}</td>
                        <td className={`${cella} text-right font-mono text-[#4A5566]`}>{a.capi}</td>
                        <td className={`${cella} text-right font-mono text-[#0E1B2C]`}>{num(a.pezzi)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
              );
            })}
          </div>
          <div className="flex flex-wrap items-baseline justify-end gap-x-3 text-[15px]">
            <span className="text-[#4A5566]">Da comprare</span>
            <strong className="font-mono text-lg text-[#0E1B2C]">{gruppi.map((g) => `${g.nome} ${g.totale}`).join(" · ")}</strong>
          </div>
        </>
      )}
    </div>
  );
}

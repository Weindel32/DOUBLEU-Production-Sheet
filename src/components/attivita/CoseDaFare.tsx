"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ChevronUp, Clock, Plus, Truck } from "lucide-react";
import { Pannello, Riga, useAttivita, type OrdineScelta } from "@/components/attivita/Attivita";
import { hrefCollegamento, oggiIso, type AttivitaVista, type Variante } from "@/lib/attivita";
import {
  agendaPerGiorno, dataEstesa, perOrdine, riepilogoAgenda, testoConsegna,
  type AzioneCdf, type GruppoFermi, type OrdineCdf, type Voce,
} from "@/lib/coseDaFare";

export type VistaCdf = "giorno" | "ordine";

const breve = (id: string) => id.replace(/^DU-\d{4}-/, "");

// ─── voci che non sono attività ─────────────────────────────────

function RigaConsegna({ o, variante }: { o: OrdineCdf; variante: Variante }) {
  const tardi = o.giorni !== null && o.giorni < 0;
  return (
    <li>
      <Link href={hrefCollegamento({ scheda: null, ordineId: o.id }, variante)!} className="flex items-center gap-3 px-4 py-3 active:bg-[#0E1B2C]/5 hover:bg-[#FBFAF7]">
        <span aria-hidden="true" className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${tardi ? "bg-[#A8461F] text-white" : "bg-[#E3E9F3] text-[#1F3A68]"}`}><Truck size={15} /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-semibold leading-snug">Consegna {o.cliente}</span>
          <span className="block text-[12px] text-[#5F6878]">
            <span className="font-mono">{breve(o.id)}</span>{o.capi > 0 && ` · ${o.capi} capi`}{tardi && <span className="text-[#A8461F] font-semibold"> · prevista {-o.giorni!} gg fa</span>}
          </span>
        </span>
        <ChevronRight size={18} className="text-[#C9C3B5] flex-shrink-0" />
      </Link>
    </li>
  );
}

function RigaApp({ v }: { v: Extract<Voce, { tipo: "app" }> }) {
  if (v.fermi?.length) return <RigaFermi v={v} fermi={v.fermi} />;
  return (
    <li>
      <Link href={v.href} className="flex items-start gap-3 px-4 py-3 active:bg-[#0E1B2C]/5 hover:bg-[#FBFAF7]">
        <IconaApp />
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-semibold leading-snug">{v.testo}</span>
          {v.righe.length > 0 && <span className="block text-[13px] text-[#4A5566] leading-snug line-clamp-2">{v.righe.join(" · ")}</span>}
          <span className="block text-[12px] text-[#5F6878] mt-0.5">{v.dettaglio} · <span className="text-[#8A5A00]">dall&apos;app</span></span>
        </span>
        <ChevronRight size={18} className="text-[#C9C3B5] flex-shrink-0 mt-1" />
      </Link>
    </li>
  );
}

const IconaApp = () => (
  <span aria-hidden="true" className="w-7 h-7 rounded-lg bg-[#FBEDE5] text-[#A8461F] flex items-center justify-center flex-shrink-0 mt-px"><Clock size={15} /></span>
);

/**
 * "Sollecita: 10 articoli fermi": una riga per stato col più vecchio e "+N";
 * aperta, tutti gli articoli, ognuno col link alla sua scheda.
 */
function RigaFermi({ v, fermi }: { v: Extract<Voce, { tipo: "app" }>; fermi: GruppoFermi[] }) {
  const [aperta, setAperta] = useState(false);
  const totale = fermi.reduce((n, g) => n + g.articoli.length, 0);
  const altri = totale > fermi.length;
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <IconaApp />
      <div className="flex-1 min-w-0">
        <Link href={v.href} className="group flex items-center gap-2 text-[15px] font-semibold leading-snug">
          <span className="group-hover:underline underline-offset-2">{v.testo}</span>
          <ChevronRight size={16} className="text-[#C9C3B5] flex-shrink-0" />
        </Link>
        <ul className="mt-1.5 space-y-1">
          {fermi.map((g) => (
            <li key={g.stato} className="text-[13px] leading-snug">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="flex-shrink-0 rounded-md bg-[#F3F0E8] px-1.5 py-px text-[12px] font-semibold text-[#0E1B2C]">{g.stato} · {g.articoli.length}</span>
                {!aperta && (
                  <span className="min-w-0 truncate text-[#4A5566]">
                    <Link href={g.articoli[0].href} className="hover:underline underline-offset-2">{g.articoli[0].articolo}</Link>
                    <span className="text-[#5F6878]"> da {g.articoli[0].giorni} gg</span>
                  </span>
                )}
                {!aperta && g.articoli.length > 1 && <span className="flex-shrink-0 text-[12px] font-semibold text-[#5F6878]">+{g.articoli.length - 1}</span>}
              </div>
              {aperta && (
                <ul className="mt-1 mb-1.5 ml-1 max-w-md border-l-2 border-[#EFEBE2] pl-3 space-y-0.5">
                  {g.articoli.map((a, i) => (
                    <li key={`${a.href}:${i}`} className="flex items-baseline justify-between gap-3">
                      <Link href={a.href} className="min-w-0 truncate text-[#0E1B2C] hover:underline underline-offset-2">{a.articolo}</Link>
                      <span className={`flex-shrink-0 text-[12px] ${a.giorni >= 14 ? "text-[#A8461F] font-semibold" : "text-[#5F6878]"}`}>{a.giorni} gg</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#5F6878]">
          {altri && (
            <button type="button" aria-expanded={aperta} onClick={() => setAperta(!aperta)}
              className="inline-flex items-center gap-1 min-h-8 font-semibold text-[#1F3A68] hover:underline underline-offset-2">
              {aperta ? <>Riduci <ChevronUp size={14} /></> : <>Vedi tutti i {totale} <ChevronDown size={14} /></>}
            </button>
          )}
          <span>{v.dettaglio} · <span className="text-[#8A5A00]">dall&apos;app</span></span>
        </div>
      </div>
    </li>
  );
}

/** Desktop largo: gli ordini in lavorazione accanto all'agenda, per data di consegna. */
function ColonnaOrdini({ ordini, variante }: { ordini: OrdineCdf[]; variante: Variante }) {
  const elenco = [...ordini].sort((a, b) => (a.giorni ?? Infinity) - (b.giorni ?? Infinity));
  return (
    <aside aria-label="Ordini in lavorazione" className="hidden xl:block sticky top-6">
      <h2 className="flex items-baseline justify-between gap-2 px-1 mb-2 text-[13px] font-semibold tracking-wider uppercase text-[#0E1B2C]">
        Ordini in lavorazione
        <span className="text-[12px] font-medium tracking-normal normal-case text-[#5F6878]">per consegna</span>
      </h2>
      {elenco.length === 0 ? (
        <p className="bg-white border border-[#E4E0D6] rounded-2xl px-4 py-3.5 text-[14px] text-[#5F6878]">Nessun ordine in lavorazione.</p>
      ) : (
        <ul className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden divide-y divide-[#EFEBE2] max-h-[calc(100vh-7rem)] overflow-y-auto">
          {elenco.map((o) => {
            const consegna = testoConsegna(o.giorni);
            const tardi = o.giorni !== null && o.giorni < 0;
            const vicina = o.giorni !== null && o.giorni >= 0 && o.giorni <= 7;
            return (
              <li key={o.id}>
                <Link href={hrefCollegamento({ scheda: null, ordineId: o.id }, variante)!} className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-[#FBFAF7]">
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold leading-snug truncate">{o.cliente}</span>
                    <span className="block text-[12px] text-[#5F6878]"><span className="font-mono">{breve(o.id)}</span>{o.capi > 0 && ` · ${o.capi} capi`}</span>
                    {o.avanzamento && <span className="block text-[12px] text-[#1F3A68] leading-snug mt-0.5 line-clamp-2">{o.avanzamento}</span>}
                  </span>
                  <span className="flex flex-col items-end flex-shrink-0">
                    {consegna
                      ? <span className={`font-display font-bold text-[17px] leading-none ${tardi ? "text-[#A8461F]" : vicina ? "text-[#0E1B2C]" : "text-[#4A5566]"}`}>{consegna}</span>
                      : <span className="text-[12px] text-[#5F6878]">senza data</span>}
                    {o.consegna && <span className="text-[11px] text-[#5F6878] mt-0.5">{o.consegna.slice(0, 5)}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}

// ─── vista ──────────────────────────────────────────────────────

/**
 * Cose da fare in una lista sola: le attività scritte a mano (si spuntano), le cose calcolate
 * dall'app e le consegne (si chiudono da sole). Per giorno o per ordine, con il selettore in alto.
 */
export default function CoseDaFare({ attivita, ordini, azioni, ordiniScelta, variante, vistaIniziale = "giorno", produzioneOk }: {
  attivita: AttivitaVista[];
  ordini: OrdineCdf[];
  azioni: AzioneCdf[];
  /** Ordini a cui si può collegare una nuova attività. */
  ordiniScelta: OrdineScelta[];
  variante: Variante;
  vistaIniziale?: VistaCdf;
  /** false = Order App non raggiungibile: solo le attività scritte a mano. */
  produzioneOk: boolean;
}) {
  const oggi = oggiIso();
  const s = useAttivita(attivita, {});
  const [vista, setVista] = useState<VistaCdf>(vistaIniziale);
  const [nuova, setNuova] = useState<{ ordine?: OrdineScelta } | null>(null);
  // Completata qui: resta al suo posto, barrata, finché non si ricarica.
  const posto = (a: AttivitaVista) => s.fatteQui.get(a.id) ?? a.stato;

  const sezioni = agendaPerGiorno({ attivita: s.elenco, ordini, azioni, oggi, variante, posto });
  const numeri = riepilogoAgenda(sezioni, ordini);
  const gruppi = vista === "ordine" ? perOrdine({ attivita: s.elenco, ordini, azioni, variante, posto }) : [];

  // conData: la sezione dice già il giorno; nellOrdine: la scheda dell'ordine dice già ordine e club.
  const voce = (v: Voce, { conData = false, nellOrdine = false } = {}) =>
    v.tipo === "attivita" ? (
      <Riga key={v.a.id} a={v.a} oggi={oggi} variante={variante} collegamento nascondiScadenza={conData}
        dettaglio={nellOrdine ? (v.a.scheda ? `${v.a.scheda.codice} · ${v.a.scheda.nomeArticolo}` : null) : undefined}
        onSpunta={() => s.spunta(v.a)} onApri={() => s.setPannello({ attivita: v.a })} />
    ) : v.tipo === "consegna" ? <RigaConsegna key={`c:${v.o.id}`} o={v.o} variante={variante} /> : <RigaApp key={v.chiave} v={v} />;

  const mobile = variante === "mobile";
  // Desktop largo: per giorno l'agenda a sinistra e gli ordini a destra; per ordine le schede su due colonne.
  const dueColonne = !mobile && vista === "giorno";
  return (
    <div className={dueColonne ? "xl:grid xl:grid-cols-[minmax(0,1fr)_360px] xl:gap-8 xl:items-start" : ""}>
    <div className="space-y-4 min-w-0">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] font-semibold tracking-wider uppercase text-[#5F6878]">{dataEstesa(oggi)}</p>
        <button type="button" onClick={() => setNuova({})}
          className="h-11 px-3.5 rounded-xl bg-[#1F3A68] text-white text-[14px] font-semibold inline-flex items-center gap-1.5 active:bg-[#0E1B2C] hover:bg-[#0E1B2C]">
          <Plus size={17} /> Nuova attività
        </button>
      </div>

      <section aria-label="Riepilogo" className="bg-[#0E1B2C] text-white rounded-2xl px-4 py-4 grid grid-cols-3">
        {[
          { n: numeri.ritardo, t: "in ritardo" },
          { n: numeri.oggi, t: "per oggi" },
          { n: numeri.consegne, t: `consegne in ${7} gg` },
        ].map((x, i) => (
          <div key={x.t} className={`flex flex-col gap-0.5 ${i ? "border-l border-[#2A3B55] pl-3" : ""}`}>
            <span className={`font-display font-bold text-[28px] leading-none ${i === 0 && x.n > 0 ? "text-[#F2B79C]" : ""}`}>{x.n}</span>
            <span className="text-[12px] text-[#B9C3D3]">{x.t}</span>
          </div>
        ))}
      </section>

      <div role="radiogroup" aria-label="Raggruppa" className="grid grid-cols-2 gap-1 bg-[#EEEBE3] rounded-xl p-1">
        {([["giorno", "Per giorno"], ["ordine", "Per ordine"]] as const).map(([k, t]) => (
          <button key={k} type="button" role="radio" aria-checked={vista === k} onClick={() => setVista(k)}
            className={`h-10 rounded-lg text-[14px] ${vista === k ? "bg-white font-semibold shadow-[0_1px_2px_rgba(14,27,44,0.12)]" : "text-[#4A5566]"}`}>
            {t}
          </button>
        ))}
      </div>

      {!produzioneOk && (
        <p role="status" className="text-[13px] text-[#8A5A00] bg-[#FFF4D6] rounded-xl px-3 py-2">Order App non raggiungibile: vedi solo le attività scritte a mano, senza solleciti e consegne.</p>
      )}

      {vista === "giorno" ? (
        sezioni.map((sez) => (
          <section key={sez.chiave} aria-label={sez.titolo}>
            <h2 className={`flex items-baseline justify-between gap-2 px-1 mb-2 text-[13px] font-semibold tracking-wider uppercase ${sez.chiave === "ritardo" ? "text-[#A8461F]" : sez.chiave === "calme" ? "text-[#5F6878]" : "text-[#0E1B2C]"}`}>
              {sez.titolo}
              {sez.sotto && <span className="text-[12px] font-medium tracking-normal normal-case text-[#5F6878]">{sez.sotto}</span>}
            </h2>
            {sez.voci.length === 0 ? (
              <p className="bg-white border border-[#E4E0D6] rounded-2xl px-4 py-3.5 text-[14px] text-[#5F6878]">Niente per oggi.</p>
            ) : (
              <ul className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden divide-y divide-[#EFEBE2]">
                {sez.voci.map((v) => voce(v, { conData: sez.chiave === "oggi" || /^\d{4}-/.test(sez.chiave) }))}
              </ul>
            )}
          </section>
        ))
      ) : gruppi.length === 0 ? (
        <p className="bg-white border border-[#E4E0D6] rounded-2xl px-4 py-6 text-center text-[14px] text-[#5F6878]">Nessun ordine in lavorazione e nessuna attività aperta.</p>
      ) : (
        <div className={mobile ? "space-y-4" : "space-y-4 xl:space-y-0 xl:columns-2 xl:gap-4"}>
        {gruppi.map((g) => {
          const consegna = testoConsegna(g.ordine?.giorni ?? null);
          const tardi = (g.ordine?.giorni ?? 0) < 0;
          const href = g.id ? hrefCollegamento({ scheda: null, ordineId: g.id }, variante)! : null;
          const testa = (
            <>
              <span className="min-w-0">
                <span className="block font-display font-bold text-[18px] leading-tight">{g.id ? g.cliente ?? `Ordine ${g.id}` : "Schede senza ordine"}</span>
                {g.id && (
                  <span className="block text-[12px] text-[#5F6878] mt-0.5">
                    <span className="font-mono">{breve(g.id)}</span>
                    {g.ordine ? [g.ordine.capi > 0 ? `${g.ordine.capi} capi` : null, g.ordine.consegna ? null : "senza data di consegna"].filter(Boolean).map((t) => ` · ${t}`) : (produzioneOk ? " · non in lavorazione" : "")}
                  </span>
                )}
              </span>
              {consegna && (
                <span className="flex flex-col items-end flex-shrink-0">
                  <span className={`font-display font-bold text-[22px] leading-none ${tardi ? "text-[#A8461F]" : ""}`}>{consegna}</span>
                  <span className="text-[11px] text-[#4A5566] mt-0.5">{g.ordine!.consegna!.slice(0, 5)}</span>
                </span>
              )}
            </>
          );
          return (
            <article key={g.id || "senza-ordine"} className="bg-white border border-[#E4E0D6] rounded-2xl overflow-hidden break-inside-avoid xl:mb-4">
              {href
                ? <Link href={href} className="flex items-start justify-between gap-3 px-4 pt-4 pb-3 active:bg-[#0E1B2C]/5 hover:bg-[#FBFAF7]">{testa}</Link>
                : <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-3">{testa}</div>}
              {g.ordine?.avanzamento && <p className="px-4 -mt-1 pb-3 text-[13px] text-[#1F3A68]">{g.ordine.avanzamento}</p>}
              {(g.attivita.length > 0 || g.app.length > 0) && (
                <ul className="border-t border-[#EFEBE2] divide-y divide-[#EFEBE2]">
                  {g.attivita.map((a) => voce({ tipo: "attivita", a }, { nellOrdine: true }))}
                  {g.app.map((v) => voce(v))}
                </ul>
              )}
              {g.id && (
                <button type="button" onClick={() => setNuova({ ordine: { id: g.id, cliente: g.cliente ?? g.id } })}
                  className="w-full h-11 px-4 border-t border-[#EFEBE2] flex items-center gap-2 text-[14px] font-medium text-[#1F3A68] active:bg-[#0E1B2C]/5 hover:bg-[#FBFAF7]">
                  <Plus size={16} /> Aggiungi attività
                </button>
              )}
            </article>
          );
        })}
        </div>
      )}

      {s.errore && <p role="alert" className="text-[13px] text-red-700">{s.errore}</p>}
      {s.pannello?.attivita && (
        <Pannello attivita={s.pannello.attivita} oggi={oggi} onChiudi={() => s.setPannello(null)}
          onSalva={(d) => s.salva(s.pannello!.attivita, d)} onElimina={s.pannello.attivita.automatica ? undefined : () => s.elimina(s.pannello!.attivita!)} />
      )}
      {nuova && (
        <Pannello attivita={null} oggi={oggi} onChiudi={() => setNuova(null)}
          ordini={ordiniScelta} ordineFisso={nuova.ordine} onSalva={(d) => s.salva(null, d)} />
      )}
      {!mobile && <p className="text-[12px] text-[#5F6878]">Completare un&apos;attività non cambia schede, quantità né consuntivo. Le voci &quot;dall&apos;app&quot; spariscono da sole quando la produzione va avanti.</p>}
    </div>
    {dueColonne && <ColonnaOrdini ordini={ordini} variante={variante} />}
    </div>
  );
}

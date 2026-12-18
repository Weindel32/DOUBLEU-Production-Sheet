// PDF accessori da comprare per un ordine: lista d'acquisto per accessorio (pezzi totali, stato, casella
// da spuntare) e, sotto, il dettaglio per articolo (pezzi per capo × capi).

import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { AccessoriOrdine } from "@/lib/accessoriServer";
import type { StatoBlocco } from "@/lib/attivitaAutomatiche";
import { statoOrdine } from "@/lib/utils";
import { C, Campi, Intestazione, Piede, s } from "@/lib/pdf/base";

const casella = { width: 9, height: 9, borderWidth: 0.8, borderColor: C.muted, borderRadius: 1.5 };
const num = (n: number) => n.toLocaleString("it-IT", { maximumFractionDigits: 2 });
const dataBreve = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export interface DatiPdfAccessori extends AccessoriOrdine {
  /** Spunte "Comprati" per accessorio; assenti se l'ordine non ha l'attività (es. non in lavorazione). */
  blocchi: Map<string, StatoBlocco> | null;
}

/** Stato dell'acquisto: "Da comprare", "Comprati il 18/12", "Comprati il 18/12 · mancano +3". */
function stato(b: StatoBlocco | undefined) {
  if (!b?.fatto) return { testo: "Da comprare", colore: C.ink, fatto: false };
  const mancano = b.mancano.reduce((t, [, d]) => t + d, 0);
  return mancano
    ? { testo: `Comprati il ${dataBreve(b.fatto.il)} · mancano +${mancano}`, colore: C.warn, fatto: false }
    : { testo: `Comprati il ${dataBreve(b.fatto.il)}`, colore: C.verde, fatto: true };
}

function Documento({ dati }: { dati: DatiPdfAccessori }) {
  const { ordineId, ordine, cliente, gruppi, totale, problemi, blocchi } = dati;
  return (
    <Document title={`Accessori ${ordineId}`} author="Double U">
      <Page size="A4" style={s.page}>
        <Intestazione titolo="ACCESSORI DA COMPRARE" interno />
        <Campi campi={[
          ["Club", cliente], ["Ordine DOUBLEU", ordineId], ["Stato ordine", ordine?.stato ? statoOrdine(ordine.stato) : null],
          ["Pezzi", String(totale)],
        ]} />

        <Text style={[s.bold, { fontSize: 12, color: C.navy, marginBottom: 6 }]}>Lista d&apos;acquisto</Text>
        <View style={{ borderWidth: 0.5, borderColor: C.line, borderRadius: 4, marginBottom: 14 }} wrap={false}>
          <View style={s.th}>
            <Text style={[s.thText, { width: "44%" }]}>Accessorio</Text>
            <Text style={[s.thText, s.right, { width: "14%" }]}>Pezzi</Text>
            <Text style={[s.thText, { width: "32%", paddingLeft: 12 }]}>Stato</Text>
            <Text style={[s.thText, s.right, { width: "10%" }]}>Preso</Text>
          </View>
          {gruppi.map((g, i) => {
            const st = stato(blocchi?.get(g.nome));
            return (
              <View key={g.nome} style={[s.tr, i === gruppi.length - 1 ? { borderBottomWidth: 0 } : {}]}>
                <Text style={[s.bold, { width: "44%", fontSize: 11 }]}>{g.nome}</Text>
                <Text style={[s.monoBold, s.right, { width: "14%", fontSize: 12 }]}>{g.totale}</Text>
                <Text style={[s.small, { width: "32%", paddingLeft: 12, color: st.colore }]}>{blocchi ? st.testo : ""}</Text>
                <View style={{ width: "10%", alignItems: "flex-end" }}>
                  <View style={[casella, st.fatto ? { backgroundColor: C.verde, borderColor: C.verde } : {}]} />
                </View>
              </View>
            );
          })}
        </View>

        <Text style={[s.bold, { fontSize: 12, color: C.navy, marginBottom: 6 }]}>Dettaglio per articolo</Text>
        {gruppi.map((g) => (
          <View key={g.nome} style={{ borderWidth: 0.5, borderColor: C.line, borderRadius: 4, marginBottom: 10 }} wrap={false}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", backgroundColor: "#F9FAFB", paddingVertical: 5, paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: C.line }}>
              <Text style={[s.bold, { color: C.navy }]}>{g.nome}</Text>
              <Text style={s.monoBold}>{g.totale} pz</Text>
            </View>
            <View style={s.th}>
              <Text style={[s.thText, { width: "55%" }]}>Articolo</Text>
              <Text style={[s.thText, s.right, { width: "15%" }]}>Pz/capo</Text>
              <Text style={[s.thText, s.right, { width: "15%" }]}>Capi</Text>
              <Text style={[s.thText, s.right, { width: "15%" }]}>Pezzi</Text>
            </View>
            {g.articoli.map((a, i) => (
              <View key={a.id} style={[s.tr, i === g.articoli.length - 1 ? { borderBottomWidth: 0 } : {}]}>
                <View style={{ width: "55%", paddingRight: 6 }}>
                  <Text style={s.bold}>{a.nomeArticolo}</Text>
                  <Text style={s.small}>{[a.codice, a.stimati ? "capi dall'ordine" : null].filter(Boolean).join(" · ")}</Text>
                </View>
                <Text style={[s.mono, s.right, { width: "15%", color: C.muted }]}>{num(a.perCapo)}</Text>
                <Text style={[s.mono, s.right, { width: "15%", color: C.muted }]}>{a.capi}</Text>
                <Text style={[s.mono, s.right, { width: "15%" }]}>{num(a.pezzi)}</Text>
              </View>
            ))}
          </View>
        ))}

        {problemi.length > 0 && (
          <View style={{ borderWidth: 0.5, borderColor: C.warn, borderRadius: 4, padding: 8, marginTop: 2 }} wrap={false}>
            <Text style={[s.bold, { color: C.warn, marginBottom: 3 }]}>Fuori dal conto</Text>
            {problemi.map((p, i) => <Text key={i} style={[s.small, { color: C.warn }]}>{p.nome}: {p.motivo}</Text>)}
          </View>
        )}
        <Text style={s.note}>Pezzi per capo dalle schede × capi (della scheda o, se mancano le taglie, dell&apos;ordine), arrotondati per eccesso. Stessa lunghezza e tono su tono. Esclusi capi LS24, etichette e packaging.</Text>
        <Piede testo={`Accessori ${ordineId}`} />
      </Page>
    </Document>
  );
}

export const creaPdfAccessori = (dati: DatiPdfAccessori) => renderToBuffer(<Documento dati={dati} />);

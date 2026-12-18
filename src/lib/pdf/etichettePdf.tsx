// PDF etichette di composizione da stampare in casa: per ogni composizione le etichette per taglia,
// con il dettaglio per articolo e una casella da spuntare a stampa fatta.

import { Document, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { EtichetteOrdine } from "@/lib/etichetteServer";
import { statoOrdine } from "@/lib/utils";
import { C, Campi, Intestazione, Piede, s } from "@/lib/pdf/base";

type Gruppo = EtichetteOrdine["gruppi"][number];

const casella = { width: 9, height: 9, borderWidth: 0.8, borderColor: C.muted, borderRadius: 1.5 };

function TabellaGruppo({ g }: { g: Gruppo }) {
  const taglie = g.taglie.map(([t]) => t);
  // Articolo largo, il resto diviso tra le taglie e il totale.
  const wArt = 34;
  const wTot = 10;
  const wTaglia = `${(100 - wArt - wTot) / Math.max(taglie.length, 1)}%`;
  return (
    <View style={{ borderWidth: 0.5, borderColor: C.line, borderRadius: 4, marginBottom: 12 }} wrap={false}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", backgroundColor: "#F9FAFB", paddingVertical: 6, paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: C.line }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          {g.composizione.map((c) => <Text key={c} style={[s.bold, { fontSize: 11, color: C.navy }]}>{c}</Text>)}
        </View>
        <Text style={[s.monoBold, { fontSize: 11 }]}>{g.totale} etichette</Text>
      </View>
      <View style={s.th}>
        <Text style={[s.thText, { width: `${wArt}%` }]}>Articolo</Text>
        {taglie.map((t) => <Text key={t} style={[s.thText, s.right, { width: wTaglia }]}>{t}</Text>)}
        <Text style={[s.thText, s.right, { width: `${wTot}%` }]}>Totale</Text>
      </View>
      {g.articoli.map((a) => (
        <View key={a.id} style={s.tr}>
          <View style={{ width: `${wArt}%`, paddingRight: 6 }}>
            <Text style={s.bold}>{a.nomeArticolo}</Text>
            <Text style={s.small}>{[a.codice, a.acquistato ? "LS24" : null, a.daOrdine ? "taglie dall'ordine" : null].filter(Boolean).join(" · ")}</Text>
          </View>
          {taglie.map((t) => <Text key={t} style={[s.mono, s.right, { width: wTaglia, color: C.muted }]}>{a.taglie[t] || ""}</Text>)}
          <Text style={[s.mono, s.right, { width: `${wTot}%`, color: C.muted }]}>{a.capi}</Text>
        </View>
      ))}
      <View style={[s.tr, { borderBottomWidth: 0, backgroundColor: "#F9FAFB" }]}>
        <Text style={[s.bold, { width: `${wArt}%` }]}>Da stampare</Text>
        {g.taglie.map(([t, q]) => <Text key={t} style={[s.monoBold, s.right, { width: wTaglia, fontSize: 12 }]}>{q}</Text>)}
        <Text style={[s.monoBold, s.right, { width: `${wTot}%`, fontSize: 12 }]}>{g.totale}</Text>
      </View>
      <View style={{ flexDirection: "row", paddingVertical: 5, paddingHorizontal: 6, borderTopWidth: 0.5, borderTopColor: C.line }}>
        <Text style={[s.small, { width: `${wArt}%` }]}>Stampate</Text>
        {taglie.map((t) => (
          <View key={t} style={{ width: wTaglia, alignItems: "flex-end" }}><View style={casella} /></View>
        ))}
        <View style={{ width: `${wTot}%` }} />
      </View>
    </View>
  );
}

function Documento({ dati }: { dati: EtichetteOrdine }) {
  const { ordineId, ordine, cliente, gruppi, totale, problemi } = dati;
  return (
    <Document title={`Etichette ${ordineId}`} author="Double U">
      <Page size="A4" style={s.page}>
        <Intestazione titolo="ETICHETTE COMPOSIZIONE" interno />
        <Campi campi={[
          ["Club", cliente], ["Ordine DOUBLEU", ordineId], ["Stato ordine", ordine?.stato ? statoOrdine(ordine.stato) : null],
          ["Etichette", String(totale)],
        ]} />
        {gruppi.map((g) => <TabellaGruppo key={g.composizione.join("|")} g={g} />)}
        {problemi.length > 0 && (
          <View style={{ borderWidth: 0.5, borderColor: C.warn, borderRadius: 4, padding: 8, marginTop: 2 }} wrap={false}>
            <Text style={[s.bold, { color: C.warn, marginBottom: 3 }]}>Fuori dal conto</Text>
            {problemi.map((p, i) => <Text key={i} style={[s.small, { color: C.warn }]}>{p.nome}: {p.motivo}</Text>)}
          </View>
        )}
        <Text style={s.note}>Un&apos;etichetta per capo. Composizione del tessuto principale della scheda come in anagrafica materiali (costine e strisce no); taglie della scheda o, se mancano, dell&apos;ordine.</Text>
        <Piede testo={`Etichette ${ordineId}`} />
      </Page>
    </Document>
  );
}

export const creaPdfEtichette = (dati: EtichetteOrdine) => renderToBuffer(<Documento dati={dati} />);

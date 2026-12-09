import type { ReactNode } from "react";
import { BellPlus } from "lucide-react";
import Testata from "@/components/mobile/Testata";
import { COMANDO_PROMEMORIA, ORA_AVVISO, oggiIso, urlPromemoria } from "@/lib/attivita";

const Passo = ({ n, children }: { n: number; children: ReactNode }) => (
  <li className="flex gap-3 px-4 py-3">
    <span className="w-7 h-7 rounded-full bg-[#0E1B2C] text-white text-[13px] font-bold flex items-center justify-center flex-shrink-0">{n}</span>
    <div className="text-[15px] leading-snug space-y-1.5 min-w-0">{children}</div>
  </li>
);
const K = ({ children }: { children: ReactNode }) => <span className="font-semibold text-[#1F3A68]">{children}</span>;

/**
 * Come creare (una volta sola) il Comando rapido che il pulsante "Aggiungi a Promemoria" apre.
 * Promemoria non si scrive da una pagina web: passa dall'app Comandi del telefono.
 */
export default function ImpostaPromemoria() {
  const domani = new Date(`${oggiIso()}T12:00:00Z`);
  domani.setUTCDate(domani.getUTCDate() + 1);
  const prova = urlPromemoria({
    titolo: "Prova DOUBLEU: puoi cancellarmi",
    note: "Promemoria di prova dal Production Sheet",
    scadenza: `${domani.toISOString().slice(0, 10)} ${ORA_AVVISO}`,
    link: "",
  });

  return (
    <>
      <Testata indietro="/m/attivita" sopra="Cose da fare" titolo="Promemoria di Apple" />
      <div className="px-4 space-y-3 pb-6">
        <p className="text-[14px] text-[#4A5566] leading-snug">
          Il pulsante <K>Aggiungi a Promemoria</K> di un&apos;attività apre il Comando rapido <K>{COMANDO_PROMEMORIA}</K>, che crea il
          promemoria con titolo, nota, riferimento a scheda o ordine, link e {`avviso alle ${ORA_AVVISO} del giorno di scadenza.`}
          Si imposta una volta sola, sull&apos;iPhone (con iCloud arriva anche su iPad e Mac).
        </p>
        <p className="text-[13px] text-[#A8461F] bg-[#FBEDE5] border border-[#F2D2C1] rounded-xl px-3 py-2 leading-snug">
          Va in una sola direzione: completare l&apos;attività nell&apos;app non spunta il promemoria, e viceversa.
        </p>

        <ol className="bg-white border border-[#E4E0D6] rounded-2xl divide-y divide-[#EFEBE2]">
          <Passo n={1}>
            <p>Apri l&apos;app <K>Comandi</K>, tocca <K>+</K> e chiama il comando esattamente <K>{COMANDO_PROMEMORIA}</K> (tocca il nome in alto → Rinomina).</p>
          </Passo>
          <Passo n={2}>
            <p>Aggiungi l&apos;azione <K>Ottieni dizionario da input</K> e come input scegli <K>Input comando</K>.</p>
            <p className="text-[13px] text-[#5F6878]">Se in cima compare &quot;Ricevi … in input&quot;, lasciala com&apos;è.</p>
          </Passo>
          <Passo n={3}>
            <p>Per ognuna di queste chiavi aggiungi <K>Ottieni valore dizionario</K> (chiave scritta così, minuscola) seguita da <K>Imposta variabile</K> con il nome a destra:</p>
            <ul className="text-[14px] font-mono bg-[#F6F4EF] rounded-lg px-3 py-2 space-y-0.5">
              <li>titolo → Titolo</li>
              <li>note → Note</li>
              <li>link → Link</li>
              <li>scadenza → Scadenza</li>
            </ul>
          </Passo>
          <Passo n={4}>
            <p>Aggiungi <K>Se</K>: <K>Scadenza</K> <K>ha qualsiasi valore</K>.</p>
          </Passo>
          <Passo n={5}>
            <p>Dentro <K>Se</K>: <K>Aggiungi nuovo promemoria</K> con testo <K>Titolo</K>, elenco a scelta (es. Promemoria). Attiva <K>Avvisa</K> → <K>In una data</K> e come data metti la variabile <K>Scadenza</K>. In <K>Mostra altro</K>: Note = <K>Note</K>, URL = <K>Link</K>.</p>
          </Passo>
          <Passo n={6}>
            <p>Dentro <K>Altrimenti</K>: lo stesso <K>Aggiungi nuovo promemoria</K>, senza avviso (Titolo, Note, Link).</p>
          </Passo>
          <Passo n={7}>
            <p>Salva e prova con il pulsante qui sotto: deve comparire in Promemoria &quot;Prova DOUBLEU&quot; per domani alle {ORA_AVVISO}. La prima volta iOS chiede il permesso di accedere a Promemoria: consenti.</p>
          </Passo>
        </ol>

        <a href={prova} className="w-full h-12 rounded-xl bg-[#0E1B2C] text-white text-[15px] font-semibold inline-flex items-center justify-center gap-2 active:bg-[#1F3A68]">
          <BellPlus size={18} /> Prova il comando
        </a>
        <p className="text-[12px] text-[#5F6878] leading-snug">
          Il comando riceve un testo JSON con le chiavi titolo, note, scadenza (&quot;AAAA-MM-GG {ORA_AVVISO}&quot;, vuota se senza data) e link.
          I nomi delle azioni possono cambiare un po&apos; tra le versioni di iOS.
        </p>
      </div>
    </>
  );
}

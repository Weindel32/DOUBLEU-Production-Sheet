// Connettore MCP della Production Sheet per Claude e ChatGPT: SOLO LETTURA.
// Protocollo MCP Streamable HTTP senza sessione (JSON-RPC su POST), come il connettore dell'Order App.
//
// Indirizzo: /api/mcp/<codice di accesso>, oppure /api/mcp con "Authorization: Bearer <codice>".
// Variabile d'ambiente (Vercel): MCP_ACCESS_KEYS = "claude:xxxx,chatgpt:yyyy" (codici di almeno 24 caratteri).
// Senza codice valido: 401. Senza MCP_ACCESS_KEYS nessuno entra.
//
// I tool leggono e basta: nessuna scrittura, nemmeno i ricollegamenti automatici della dashboard.

import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { TOOLS, eseguiTool, ErroreUtente } from "@/lib/mcpTools";
import { BUILD } from "@/lib/build";

export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const ISTRUZIONI = `Connettore Production Sheet DOUBLEU (produzione artigianale di abbigliamento sportivo per club di tennis, padel e pickleball).
Solo lettura: niente si modifica da qui, per quello si usa l'app.
- panoramica: ordini in lavorazione (consegna, urgenza, avanzamento), attività aperte, cose da fare, margini sotto il minimo, preventivi, tessuto da comprare.
- cerca_schede / leggi_scheda: schede di produzione e articoli di costo, con materiali, loghi, taglie, fasi e costo per capo.
- acquisti_ordine: tessuto e materiali da comprare per un ordine, per fornitore.
- consuntivo_ordine: previsto contro speso per fase, ricavo e margine di un ordine.
- cerca_materiali, cerca_modelli: anagrafica tessuti/accessori e archivio cartamodelli.
- attivita: promemoria su schede e ordini (titolo, nota, stato, scadenza, ordine/scheda), filtrabili per ordine, scheda, stato e scadenza, comprese quelle senza data. Anche la panoramica le riassume.
Gli ordini si indicano con il codice dell'Order App (es. DU-2026-1625), anche solo il numero finale, o con il nome del club.
I numeri sono calcolati con le stesse regole dell'app: riportali così come sono, senza ricalcolarli.
Se un tool restituisce un errore, riportalo all'utente e chiedi ciò che manca.`;

// "claude:xxxx,chatgpt:yyyy" → [{ etichetta, codice }]. Un codice senza nome vale "connettore".
export function codiciAccesso(raw: string | undefined) {
  return String(raw || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .map((voce) => {
      const i = voce.indexOf(":");
      return i > 0 ? { etichetta: voce.slice(0, i).trim(), codice: voce.slice(i + 1).trim() } : { etichetta: "connettore", codice: voce };
    })
    .filter((k) => k.codice.length >= 24);
}

const impronta = (s: string) => createHash("sha256").update(s).digest();

/** Quale app sta chiamando (nome del codice), oppure null. Confronto a tempo costante. */
export function autentica(dato: string | null | undefined, codici: ReturnType<typeof codiciAccesso>): string | null {
  const g = (dato || "").trim();
  if (!g) return null;
  const h = impronta(g);
  // Tutti i confronti sempre eseguiti: il tempo non dice quale codice è quasi giusto.
  let trovato: string | null = null;
  for (const k of codici) if (timingSafeEqual(impronta(k.codice), h)) trovato ??= k.etichetta;
  return trovato;
}

type Messaggio = { jsonrpc?: unknown; id?: string | number | null; method?: unknown; params?: { protocolVersion?: string; name?: string; arguments?: Record<string, unknown> } };

const erroreRpc = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const risultato = (id: unknown, result: unknown) => ({ jsonrpc: "2.0", id, result });
const testo = (t: string) => ({ content: [{ type: "text", text: t }] });

export async function gestisciMessaggio(msg: Messaggio) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return erroreRpc(msg?.id, -32600, "Richiesta JSON-RPC non valida");
  // Notifiche (senza id): nessuna risposta.
  if (msg.id === undefined || msg.id === null) return null;

  const { id, method, params } = msg;
  switch (method) {
    case "initialize": {
      const chiesta = params?.protocolVersion;
      return risultato(id, {
        protocolVersion: chiesta && PROTOCOL_VERSIONS.includes(chiesta) ? chiesta : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "doubleu-production-sheet", title: "DOUBLEU Production Sheet", version: `1.0.${BUILD}` },
        instructions: ISTRUZIONI,
      });
    }
    case "ping":
      return risultato(id, {});
    case "tools/list":
      return risultato(id, { tools: TOOLS });
    case "tools/call": {
      const nome = params?.name;
      if (!nome || !TOOLS.some((t) => t.name === nome)) return erroreRpc(id, -32602, `Tool sconosciuto: ${nome}`);
      try {
        return risultato(id, testo(await eseguiTool(nome, params?.arguments ?? {})));
      } catch (err) {
        if (err instanceof ErroreUtente) return risultato(id, { ...testo(err.message), isError: true });
        console.error(`mcp: errore in ${nome}`, err);
        return risultato(id, { ...testo("Errore interno del server: riprova tra poco."), isError: true });
      }
    }
    default:
      return erroreRpc(id, -32601, `Metodo non supportato: ${method}`);
  }
}

/** Corpo della richiesta → corpo della risposta, o null (= 202, solo notifiche). */
export async function gestisciCorpo(corpo: unknown) {
  if (Array.isArray(corpo)) {
    if (!corpo.length) return erroreRpc(null, -32600, "Batch vuoto");
    const out = (await Promise.all(corpo.map((m) => gestisciMessaggio(m as Messaggio)))).filter(Boolean);
    return out.length ? out : null;
  }
  return gestisciMessaggio(corpo as Messaggio);
}

/** Codice dall'indirizzo (/api/mcp/<codice>) o dall'intestazione Authorization: Bearer. */
export async function rispondiMcp(req: NextRequest, codiceUrl: string | null) {
  const header = req.headers.get("authorization") || "";
  const connettore = autentica(codiceUrl || (header.startsWith("Bearer ") ? header.slice(7) : ""), codiciAccesso(process.env.MCP_ACCESS_KEYS));
  if (!connettore) return NextResponse.json({ error: "Accesso negato: codice di accesso mancante o non valido." }, { status: 401 });

  if (req.method !== "POST")
    return NextResponse.json({ error: "Usa POST: il connettore funziona solo come MCP Streamable HTTP." }, { status: 405, headers: { Allow: "POST" } });

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON non valido" } }, { status: 400 });
  }
  const out = await gestisciCorpo(corpo);
  if (out === null) return new NextResponse(null, { status: 202 });
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}


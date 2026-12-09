// Attività di produzione: promemoria scritti a mano su una scheda o su un ordine dell'Order App.
// Qui solo regole pure (usabili anche nel browser): stati, filtri, validazione del form.
// Le attività non toccano stato della scheda, quantità, consumi né consuntivo.

export const STATI_ATTIVITA = [
  { value: "da_fare", label: "Da fare" },
  { value: "in_attesa", label: "In attesa" },
  { value: "completata", label: "Completata" },
] as const;
export type StatoAttivita = (typeof STATI_ATTIVITA)[number]["value"];
export const etichettaStato = (s: string) => STATI_ATTIVITA.find((x) => x.value === s)?.label ?? s;

/** Riga pronta per le viste: attività + a cosa è collegata. */
export interface AttivitaVista {
  id: string;
  titolo: string;
  nota: string | null;
  scadenza: string | null; // AAAA-MM-GG
  stato: StatoAttivita;
  completataIl: string | null;
  /** Scheda collegata (null se l'attività è sull'ordine). */
  scheda: { id: string; codice: string; nomeArticolo: string } | null;
  /** Ordine: quello dell'attività, o quello della sua scheda. */
  ordineId: string | null;
  cliente: string | null;
  /** Stato dell'ordine nell'Order App, se leggibile ora. */
  statoOrdine: string | null;
}

/** Dove si apre la scheda o l'ordine collegato: pagine del telefono o del computer. */
export type Variante = "mobile" | "desktop";

export function hrefCollegamento(a: Pick<AttivitaVista, "scheda" | "ordineId">, v: Variante) {
  if (a.scheda) return v === "mobile" ? `/m/schede/${a.scheda.id}` : `/schede/${a.scheda.id}`;
  if (a.ordineId) return v === "mobile" ? `/m/attivita?ordine=${encodeURIComponent(a.ordineId)}` : `/schede/ordine/${encodeURIComponent(a.ordineId)}/consuntivo`;
  return null;
}

/** Collegamento in una riga: "SH-2610-002 · Short DDR" o "Ordine DU-2026-1625", più il club. */
export function testoCollegamento(a: AttivitaVista) {
  const dove = a.scheda ? `${a.scheda.codice} · ${a.scheda.nomeArticolo}` : a.ordineId ? `Ordine ${a.ordineId}` : "";
  return [dove, a.cliente].filter(Boolean).join(" · ");
}

/** Oggi a Cava de' Tirreni, come AAAA-MM-GG. */
export function oggiIso(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export const aperta = (a: { stato: string }) => a.stato !== "completata";

/** Filtri della vista "Cose da fare". */
export const FILTRI_ATTIVITA = [
  { value: "oggi", label: "Oggi" },
  { value: "in_attesa", label: "In attesa" },
  { value: "senza_data", label: "Senza data" },
  { value: "prossime", label: "Prossime" },
  { value: "tutte", label: "Tutte aperte" },
] as const;
export type FiltroAttivita = (typeof FILTRI_ATTIVITA)[number]["value"];

/**
 * Una attività aperta rientra nel filtro?
 * oggi = scadute o di oggi (anche se in attesa); in_attesa = tutte le in attesa; senza_data = senza scadenza;
 * prossime = scadenza futura; tutte = tutte le aperte. Le completate non rientrano mai.
 */
export function nelFiltro(a: { stato: string; scadenza: string | null }, filtro: FiltroAttivita, oggi = oggiIso()) {
  if (!aperta(a)) return false;
  switch (filtro) {
    case "oggi": return !!a.scadenza && a.scadenza <= oggi;
    case "in_attesa": return a.stato === "in_attesa";
    case "senza_data": return !a.scadenza;
    case "prossime": return !!a.scadenza && a.scadenza > oggi;
    case "tutte": return true;
  }
}

/** Ordinamento: prima le scadute/più vicine, poi quelle senza data, a parità la più vecchia. */
export function perScadenza<T extends { scadenza: string | null }>(a: T, b: T) {
  if (a.scadenza && b.scadenza) return a.scadenza.localeCompare(b.scadenza);
  if (a.scadenza) return -1;
  if (b.scadenza) return 1;
  return 0;
}

/** Giorni da oggi alla scadenza (negativo = scaduta). */
export function giorniAllaScadenza(scadenza: string, oggi = oggiIso()) {
  const t = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((t(scadenza) - t(oggi)) / 86_400_000);
}

/** "Scaduta da 2 giorni", "Oggi", "Domani", "Ven 12 dic". */
export function testoScadenza(scadenza: string | null, oggi = oggiIso()) {
  if (!scadenza) return "Senza data";
  const g = giorniAllaScadenza(scadenza, oggi);
  if (g < 0) return `Scaduta da ${-g} ${g === -1 ? "giorno" : "giorni"}`;
  if (g === 0) return "Oggi";
  if (g === 1) return "Domani";
  const d = new Date(Date.UTC(+scadenza.slice(0, 4), +scadenza.slice(5, 7) - 1, +scadenza.slice(8, 10)));
  return d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

const testo = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
/** AAAA-MM-GG di un giorno che esiste (il 31 febbraio no). */
const dataValida = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/**
 * Corpo del form → campi da salvare. `parziale` (modifica): solo i campi presenti.
 * Il collegamento (scheda o ordine) non si cambia da qui.
 */
export function leggiAttivita(body: Record<string, unknown>, parziale = false) {
  const dati: { titolo?: string; nota?: string | null; scadenza?: string | null; stato?: StatoAttivita; completataIl?: Date | null } = {};
  if (!parziale || "titolo" in body) {
    const titolo = testo(body.titolo, 200);
    if (!titolo) return { errore: "Scrivi cosa c'è da fare" } as const;
    dati.titolo = titolo;
  }
  if (!parziale || "nota" in body) dati.nota = testo(body.nota, 2000);
  if (!parziale || "scadenza" in body) {
    const s = testo(body.scadenza, 10);
    if (s && !dataValida(s)) return { errore: "Data non valida" } as const;
    dati.scadenza = s;
  }
  if (!parziale || "stato" in body) {
    const stato = body.stato ?? "da_fare";
    if (!STATI_ATTIVITA.some((x) => x.value === stato)) return { errore: "Stato non valido" } as const;
    dati.stato = stato as StatoAttivita;
    dati.completataIl = stato === "completata" ? new Date() : null;
  }
  return { dati } as const;
}

// ─── notifiche del mattino ──────────────────────────────────────

export interface Notifica { titolo: string; testo: string; url: string; tag: string }

/** Oltre questo numero le attività del giorno arrivano in un'unica notifica di riepilogo. */
export const MAX_NOTIFICHE_SINGOLE = 4;

/**
 * Notifiche del mattino: una per ogni attività aperta scaduta o in scadenza oggi (In attesa comprese),
 * con link alla scheda o all'ordine sul telefono; oltre MAX_NOTIFICHE_SINGOLE, le altre in un riepilogo.
 */
export function notificheDelGiorno(elenco: AttivitaVista[], oggi = oggiIso()): Notifica[] {
  const perOggi = elenco.filter((a) => nelFiltro(a, "oggi", oggi)).sort(perScadenza);
  const singole = perOggi.length > MAX_NOTIFICHE_SINGOLE ? perOggi.slice(0, MAX_NOTIFICHE_SINGOLE - 1) : perOggi;
  const resto = perOggi.slice(singole.length);
  const out: Notifica[] = singole.map((a) => ({
    titolo: a.titolo,
    testo: [testoScadenza(a.scadenza, oggi) + (a.stato === "in_attesa" ? " · in attesa" : ""), testoCollegamento(a)].filter(Boolean).join(" · "),
    url: hrefCollegamento(a, "mobile") ?? "/m/attivita",
    tag: `attivita-${a.id}`,
  }));
  if (resto.length)
    out.push({
      titolo: `Altre ${resto.length} attività per oggi`,
      testo: resto.map((a) => a.titolo).join(" · "),
      url: "/m/attivita?filtro=oggi",
      tag: "attivita-riepilogo",
    });
  return out;
}

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const STATI_SCHEDA = [
  { value: "bozza",     label: "Bozza",     color: "bg-gray-100 text-gray-700" },
  { value: "esecutiva", label: "Esecutiva", color: "bg-green-100 text-green-700" },
] as const;

export type StatoScheda = typeof STATI_SCHEDA[number]["value"];

/** Margine minimo sul prezzo di vendita (%): sotto è "a rischio" in elenchi, scheda e dashboard. */
export const MARGINE_MINIMO = 35;
/** Sopra questa soglia il margine è pieno (verde); tra minimo e pieno è giusto (ambra). */
export const MARGINE_PIENO = 40;
/** Colore del margine in tre fasce: rosso sotto il minimo, ambra fino al pieno, verde sopra. */
export const coloreMargine = (m: number | null | undefined) =>
  m === null || m === undefined ? "text-[#5F6878]" : m >= MARGINE_PIENO ? "text-[#1D6B4A]" : m >= MARGINE_MINIMO ? "text-[#7A5B12]" : "text-[#A8461F]";

/** Stato di un ordine dell'Order App (PREVENTIVO, IN PRODUZIONE…) scritto per esteso: "In produzione". */
export const statoOrdine = (s: string | null | undefined) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : "");

/** "DU-2026-1625 · 05/10/2026 · Confermato · 12 ref." per scegliere un ordine dell'Order App. */
export const etichettaOrdine = (o: { id: string; data: string | null; stato: string | null; nReferenze: number }) =>
  [o.id, o.data, statoOrdine(o.stato), o.nReferenze ? `${o.nReferenze} ref.` : null].filter(Boolean).join(" · ");

export const TAGLIE_ADULTO = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"] as const;
export const TAGLIE_KIDS = ["4A", "6A", "8A", "10A", "12A", "14A", "16A"] as const;
export const TAGLIE = [...TAGLIE_ADULTO, ...TAGLIE_KIDS] as const;

export const CATEGORIE = [
  "T-Shirt PRF", "T-Shirt Donna", "Canotta Donna", "T-Shirt COT",
  "Polo", "Hoodie", "Zip Hoodie", "Sweatshirt", "Jacket",
  "Sweatpants", "Pantaloncino", "Gonnellino", "Dress", "Altro",
];

export const TIPI_SCHEDA = [
  { value: "costo", label: "Costo articolo", breve: "Costo articolo" },
  { value: "produzione", label: "Ordine di produzione", breve: "Ordine" },
] as const;

export type TipoScheda = typeof TIPI_SCHEDA[number]["value"];

/** Accessori con un costo standard per capo, precompilato quando si aggiungono.
 *  Elastico h 4 cm: 10 € ogni 50 m = 0,20 €/m; da 68 cm (XXS) a 80 cm (XXL),
 *  2 cm per taglia, la media è 74 cm = 0,148 € → 0,15 €. */
export const ACCESSORI_STANDARD: Record<string, { nome: string; prezzo: number }> = {
  Elastico: { nome: "Elastico h 4 cm (media taglie)", prezzo: 0.15 },
  Packaging: { nome: "Packaging", prezzo: 0.8 },
};

/** Ogni nuovo articolo di costo parte con il packaging: è un costo del prodotto e si dimentica facilmente. */
export const ACCESSORI_NUOVO_COSTO = [
  { nome: ACCESSORI_STANDARD.Packaging.nome, quantita: 1, prezzoUnitario: ACCESSORI_STANDARD.Packaging.prezzo },
];

/** Valori di `Scheda.tipo` che indicano un articolo di solo costo ("preventivo" è il nome storico). */
export const TIPI_COSTO_DB = ["costo", "preventivo"];

export function normalizzaTipo(tipo: string | null | undefined): TipoScheda {
  return tipo && TIPI_COSTO_DB.includes(tipo) ? "costo" : "produzione";
}

/** Articoli di costo e ordini hanno due elenchi separati: ogni scheda vive sotto il suo. */
export function baseScheda(tipo: string | null | undefined): "/articoli" | "/schede" {
  return normalizzaTipo(tipo) === "costo" ? "/articoli" : "/schede";
}

// Kids è il bambino unisex; Bambina è il modello da bambina (taglie bambino, linea donna).
/** Generi della scheda che producono la parte bambino dell'ordine (taglie 4A–16A). */
export const GENERI_BAMBINO = ["Junior", "Bambina"];

export const FASCE_MODELLO = ["Adulto", "Uomo", "Donna", "Kids", "Bambina"] as const;
export type FasciaModello = typeof FASCE_MODELLO[number];

/** Colori del badge della fascia, uguali in Modelli e in Articoli e costi. */
export const FASCIA_STYLE: Record<string, string> = {
  Adulto: "bg-[#E3E9F3] text-[#1F3A68]",
  Uomo: "bg-[#E6EEF0] text-[#1E5260]",
  Donna: "bg-[#F7E6EC] text-[#8A2E52]",
  Kids: "bg-[#FBEDE5] text-[#A8461F]",
  Bambina: "bg-[#F9E4E0] text-[#9C3A2E]",
};

/** Fascia del modello → genere della scheda (Adulto è unisex, Kids è junior, Bambina resta Bambina). */
export function genereDaFascia(fascia: string | null | undefined): string {
  return fascia === "Kids" ? "Junior" : fascia === "Bambina" ? "Bambina" : fascia === "Donna" ? "Donna" : fascia === "Uomo" ? "Uomo" : "Unisex";
}

export function fasciaDaGenere(genere: string | null | undefined): FasciaModello {
  return genere === "Junior" ? "Kids" : genere === "Bambina" ? "Bambina" : genere === "Donna" ? "Donna" : genere === "Uomo" ? "Uomo" : "Adulto";
}

/** Ordina le categorie come nel menu delle schede; quelle nuove in fondo, in ordine alfabetico. */
/** Codice modello confrontabile: senza maiuscole né spazi ("DUSP218" e "dusp 218" sono lo stesso modello). */
export const chiaveCodice = (codice: string) => codice.replace(/\s+/g, "").toLowerCase();

export function ordinaCategorie(categorie: string[]): string[] {
  const pos = (c: string) => { const i = CATEGORIE.indexOf(c); return i === -1 ? 999 : i; };
  return [...new Set(categorie)].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b));
}

/** Voci tipiche del costo di un campione, proposte come scorciatoie. */
export const VOCI_CAMPIONE = [
  "Studio modello", "Cartamodello", "Taglio", "Tessuto", "Confezione (fasonista)", "Stampa / ricamo", "Spedizione",
];

export function totaleCampione(c: { voci: { importo: number }[] }): number {
  return c.voci.reduce((s, v) => s + (v.importo || 0), 0);
}

export function totaleSviluppo(campioni: { voci: { importo: number }[] }[]): number {
  return campioni.reduce((s, c) => s + totaleCampione(c), 0);
}

export const CATEGORIE_ELASTICO = ["Pantaloncino", "Gonnellino", "Sweatpants"];

export const TECNICHE_LOGO = ["Ricamo", "Stampa", "Transfer", "Sublimazione", "Patch"];

export const POSIZIONI_LOGO = [
  "Lato cuore", "Lato destro", "Retro centro", "Manica destra", "Manica sinistra",
  "Petto centro", "Collo retro", "Fondo schiena", "Cappuccio",
];

export function formatData(date: Date | string): string {
  return new Date(date).toLocaleDateString("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatOra(date: Date | string): string {
  return new Date(date).toLocaleTimeString("it-IT", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function generaCodiceScheda(categoria: string): string {
  const prefix = categoria.substring(0, 3).toUpperCase().replace(/\s/g, "");
  const num = Math.floor(Math.random() * 900) + 100;
  return `${prefix}-${Date.now().toString().slice(-4)}-${num}`;
}

export function calcolaTotaleQuantita(quantitaTaglia: Record<string, number>): number {
  return Object.values(quantitaTaglia).reduce((sum, q) => sum + (q || 0), 0);
}

export function parseNumIt(s: string | null | undefined): number | null {
  if (!s) return null;
  const n = parseFloat(s.replace(",", "."));
  return isNaN(n) ? null : n;
}

interface MaterialePesoInfo {
  peso?: string | null;
  unitaPeso?: string | null;
  larghezza?: string | null;
}

/**
 * Converte un peso espresso in g/m (grammi al metro lineare, "GR MTL") nell'equivalente
 * g/m² (grammatura standard da comunicare al cliente), dividendo per l'altezza del
 * tessuto in metri. I due valori non sono la stessa grandezza: un rotolo più stretto
 * "pesa" meno al metro lineare a parità di grammatura reale del tessuto.
 */
export function calcolaGrammiMq(mat: MaterialePesoInfo): number | null {
  if (mat.unitaPeso !== "g/m") return null;
  const pesoGm = parseNumIt(mat.peso);
  const larghezzaCm = parseNumIt(mat.larghezza);
  if (!pesoGm || !larghezzaCm) return null;
  return pesoGm / (larghezzaCm / 100);
}

/**
 * Grammatura commerciale (g/m²) di un materiale, indipendentemente dall'unità in cui
 * è stato inserito il peso: se già g/m² è il peso stesso, se g/m lineare va convertito
 * (serve l'altezza tessuto). Questo è il numero da comunicare al cliente/catalogo.
 */
export function calcolaGrammaturaCommerciale(mat: MaterialePesoInfo): number | null {
  if (mat.unitaPeso === "g/m²") return parseNumIt(mat.peso);
  if (mat.unitaPeso === "g/m") return calcolaGrammiMq(mat);
  return null;
}

/**
 * Come calcolaGrammaturaCommerciale, ma a partire dai campi testo liberi della scheda
 * produzione ("195 g/m²", "660 g/m") invece che dai campi strutturati del materiale.
 */
export function parseGrammaturaCommerciale(
  pesoTessuto: string | null | undefined,
  altezzaTessuto: string | null | undefined
): number | null {
  if (!pesoTessuto) return null;
  const peso = parseNumIt(pesoTessuto);
  if (!peso) return null;
  if (/m\s*[²2]/i.test(pesoTessuto)) return peso;
  if (/g\s*\/\s*m\b/i.test(pesoTessuto)) {
    const larghezzaCm = parseNumIt(altezzaTessuto);
    if (!larghezzaCm) return null;
    return peso / (larghezzaCm / 100);
  }
  return null;
}

/** Kg per metro lineare, dato peso (g/m² o g/m) e altezza tessuto (cm). Null se dati insufficienti. */
export function calcolaKgPerMetroLineare(mat: MaterialePesoInfo): number | null {
  const peso = parseNumIt(mat.peso);
  if (!peso) return null;
  if (mat.unitaPeso === "g/m") return peso / 1000;
  const larghezza = parseNumIt(mat.larghezza);
  if (!larghezza) return null;
  return (peso * larghezza) / 100000;
}

/** Metri lineari in 1 kg (1000 / g/m), a 2 decimali. Null se dati insufficienti. */
export function calcolaMetriPerKg(mat: MaterialePesoInfo): number | null {
  const kgPerM = calcolaKgPerMetroLineare(mat);
  return kgPerM ? Math.round(100 / kgPerM) / 100 : null;
}

export interface MaterialeCostoInfo extends MaterialePesoInfo {
  costoMetro?: number | null;
  prezzoKg?: number | null;
  unitaMisura?: string | null;
}

/** Arrotonda ai centesimi evitando gli errori di virgola mobile (2.925 → 2.93). */
function arrotondaCentesimi(n: number): number {
  return Math.round(parseFloat((n * 100).toFixed(6))) / 100;
}

/**
 * €/m di un tessuto acquistato al kg: kg per metro lineare × prezzo al kg.
 * È il valore da salvare in costoMetro (stessa convenzione del Kit Builder).
 * Null se mancano prezzo, peso o altezza tessuto.
 */
export function calcolaCostoMetroDaPrezzoKg(mat: MaterialeCostoInfo): number | null {
  if (!mat.prezzoKg) return null;
  const kgPerM = calcolaKgPerMetroLineare(mat);
  if (kgPerM === null) return null;
  return arrotondaCentesimi(kgPerM * mat.prezzoKg);
}

/**
 * Costo effettivo per metro lineare di un materiale. costoMetro è sempre €/m anche per
 * i tessuti acquistati al kg (il prezzo al kg sta in prezzoKg): se per un tessuto al kg
 * costoMetro manca, lo si ricava da prezzoKg. Per i materiali al pezzo ritorna null.
 */
export function calcolaCostoAlMetro(mat: MaterialeCostoInfo): number | null {
  if (mat.unitaMisura === "pz") return null;
  if (mat.costoMetro) return mat.costoMetro;
  if (mat.unitaMisura === "kg") return calcolaCostoMetroDaPrezzoKg(mat);
  return null;
}

/**
 * Costo unitario da moltiplicare per il consumo per capo: €/m per tessuti (a metro o
 * al kg), €/pz per i materiali al pezzo. 0 se non determinabile.
 */
export function calcolaCostoUnitarioConsumo(mat: MaterialeCostoInfo | null | undefined): number {
  if (!mat) return 0;
  if (mat.unitaMisura === "pz") return mat.costoMetro || 0;
  return calcolaCostoAlMetro(mat) ?? 0;
}

/** Scarto aggiunto alla quantità di tessuto da comprare per un ordine. */
export const SCARTO_ACQUISTO = 0.05;

export interface AcquistoMateriale {
  unita: "kg" | "m" | "pz";
  /** Metri lineari netti per l'ordine (capi × consumo), solo tessuti. */
  metri: number | null;
  /** Quantità netta nell'unità di acquisto, senza scarto. */
  netto: number;
  /** Quantità da ordinare: netto + scarto (solo tessuti), arrotondata per eccesso. */
  daComprare: number;
  /** Spesa stimata su daComprare, null se manca il prezzo. */
  stima: number | null;
}

/**
 * Quanto comprare di un materiale per un ordine di `capi` pezzi, nell'unità in cui lo si
 * acquista (kg, metri o pezzi), con la spesa stimata. Null se mancano i dati: consumo,
 * capi, oppure peso e altezza per un tessuto al kg.
 */
export function calcolaAcquistoMateriale(mat: MaterialeCostoInfo, consumoPerCapo: number, capi: number): AcquistoMateriale | null {
  if (!(consumoPerCapo > 0) || !(capi > 0)) return null;
  const totale = capi * consumoPerCapo;
  const perEccesso = (n: number) => Math.ceil(parseFloat(n.toFixed(6)));
  if (mat.unitaMisura === "pz") {
    const daComprare = perEccesso(totale);
    return { unita: "pz", metri: null, netto: totale, daComprare, stima: mat.costoMetro ? daComprare * mat.costoMetro : null };
  }
  if (mat.unitaMisura === "kg") {
    const kgPerM = calcolaKgPerMetroLineare(mat);
    if (kgPerM === null) return null;
    const netto = totale * kgPerM;
    const daComprare = perEccesso(netto * (1 + SCARTO_ACQUISTO));
    return { unita: "kg", metri: totale, netto, daComprare, stima: mat.prezzoKg ? daComprare * mat.prezzoKg : null };
  }
  const daComprare = perEccesso(totale * (1 + SCARTO_ACQUISTO));
  const alMetro = calcolaCostoAlMetro(mat);
  return { unita: "m", metri: totale, netto: totale, daComprare, stima: alMetro ? daComprare * alMetro : null };
}

export interface RiepilogoCosti {
  materiali: number;
  accessori: number;
  lavorazioni: number;
  /** Capo comprato già fatto (schede stampa LS24). */
  acquisto: number;
  totale: number;
}

/**
 * Costo per capo di una scheda: consumo materiali × costo unitario attuale del materiale,
 * più accessori e lavorazioni. Usato da scheda e lista, così il numero è lo stesso ovunque.
 */
export function calcolaRiepilogoCosti(
  input: {
    consumi: { materialeId: string; consumoPerCapo: number; costoUnitario?: number }[];
    accessori: { quantita: number; prezzoUnitario: number }[];
    lavorazioni: (number | null | undefined)[];
    acquisto?: number | null;
  },
  materiali: (MaterialeCostoInfo & { id: string })[],
): RiepilogoCosti {
  const mat = input.consumi.reduce((sum, c) => {
    const m = materiali.find((x) => x.id === c.materialeId);
    const unitario = m ? calcolaCostoUnitarioConsumo(m) : (c.costoUnitario || 0);
    return sum + (c.consumoPerCapo || 0) * unitario;
  }, 0);
  const acc = input.accessori.reduce((sum, a) => sum + (a.quantita || 0) * (a.prezzoUnitario || 0), 0);
  const lav = input.lavorazioni.reduce<number>((sum, v) => sum + (v || 0), 0);
  const acq = input.acquisto || 0;
  return { materiali: mat, accessori: acc, lavorazioni: lav, acquisto: acq, totale: mat + acc + lav + acq };
}

/** Prezzo di vendita che dà il margine indicato (in %) sul costo. */
export function prezzoDaMargine(costo: number, marginePct: number): number {
  if (marginePct >= 100) return 0;
  return costo / (1 - marginePct / 100);
}

export function formatEuro(n: number): string {
  return "€ " + n.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

-- Spedizioni a carico del cliente: colonna già creata in produzione dal Kit Builder (Analisi ordine), qui solo per allineare lo schema.
ALTER TABLE "SpesaOrdine" ADD COLUMN IF NOT EXISTS "aCaricoCliente" BOOLEAN NOT NULL DEFAULT false;

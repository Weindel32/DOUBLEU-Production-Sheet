-- Costo d'acquisto per capo dei capi comprati già fatti (schede stampa degli articoli LS24).
ALTER TABLE "Scheda" ADD COLUMN IF NOT EXISTS "costoAcquisto" DOUBLE PRECISION;

-- Attività create dall'app su un ordine: etichette composizione da stampare e accessori da comprare.
-- Solo aggiunte: le attività scritte a mano restano come sono (automatica = NULL).
ALTER TABLE "Attivita" ADD COLUMN IF NOT EXISTS "automatica" TEXT;
ALTER TABLE "Attivita" ADD COLUMN IF NOT EXISTS "riepilogo" TEXT;
ALTER TABLE "Attivita" ADD COLUMN IF NOT EXISTS "quantita" TEXT;
ALTER TABLE "Attivita" ADD COLUMN IF NOT EXISTS "quantitaFatte" TEXT;
-- Una sola attività automatica per tipo e ordine.
CREATE UNIQUE INDEX IF NOT EXISTS "Attivita_ordine_automatica_key" ON "Attivita"("ordineOrderAppId", "automatica") WHERE "automatica" IS NOT NULL;

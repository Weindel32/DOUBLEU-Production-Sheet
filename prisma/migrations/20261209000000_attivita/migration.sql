-- Attività di produzione (promemoria) su una scheda oppure su un ordine dell'Order App.
-- Solo aggiunte: nessuna tabella esistente viene modificata.
CREATE TABLE IF NOT EXISTS "Attivita" (
  "id" TEXT NOT NULL,
  "titolo" TEXT NOT NULL,
  "nota" TEXT,
  "scadenza" TEXT,
  "stato" TEXT NOT NULL DEFAULT 'da_fare',
  "completataIl" TIMESTAMP(3),
  "schedaId" TEXT,
  "ordineOrderAppId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Attivita_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Attivita_schedaId_fkey" FOREIGN KEY ("schedaId") REFERENCES "Scheda"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  -- Collegata a una scheda oppure a un ordine: esattamente uno dei due.
  CONSTRAINT "Attivita_scheda_o_ordine" CHECK (("schedaId" IS NULL) <> ("ordineOrderAppId" IS NULL)),
  CONSTRAINT "Attivita_stato" CHECK ("stato" IN ('da_fare', 'in_attesa', 'completata'))
);
CREATE INDEX IF NOT EXISTS "Attivita_stato_scadenza_idx" ON "Attivita"("stato", "scadenza");
CREATE INDEX IF NOT EXISTS "Attivita_schedaId_idx" ON "Attivita"("schedaId");
CREATE INDEX IF NOT EXISTS "Attivita_ordineOrderAppId_idx" ON "Attivita"("ordineOrderAppId");
ALTER TABLE "Attivita" ENABLE ROW LEVEL SECURITY;

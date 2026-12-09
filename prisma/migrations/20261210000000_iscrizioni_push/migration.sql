-- Dispositivi iscritti alle notifiche delle attività (Web Push). Solo aggiunte.
CREATE TABLE IF NOT EXISTS "IscrizionePush" (
  "id" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "etichetta" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IscrizionePush_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "IscrizionePush_endpoint_key" ON "IscrizionePush"("endpoint");
ALTER TABLE "IscrizionePush" ENABLE ROW LEVEL SECURITY;

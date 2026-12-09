-- Allinea le migration allo schema: "codice" e "prezzoKg" erano stati aggiunti
-- in produzione con `prisma db push`. Idempotente: no-op dove esistono già.
ALTER TABLE "Materiale" ADD COLUMN IF NOT EXISTS "codice" TEXT,
ADD COLUMN IF NOT EXISTS "prezzoKg" DOUBLE PRECISION;

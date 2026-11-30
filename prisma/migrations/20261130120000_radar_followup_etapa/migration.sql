-- AlterTable
ALTER TABLE "EtapaFunil" ADD COLUMN     "followupDias" INTEGER,
ADD COLUMN     "followupTexto" TEXT;

-- AlterTable
ALTER TABLE "MensagemAgendada" ADD COLUMN     "origem" TEXT;

-- AlterTable
ALTER TABLE "Negocio" ADD COLUMN     "etapaDesde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "followupEm" TIMESTAMP(3);

-- Negócios que já existiam: conta a etapa a partir da última alteração.
UPDATE "Negocio" SET "etapaDesde" = "atualizadoEm";

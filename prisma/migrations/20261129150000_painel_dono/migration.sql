-- CreateTable
CREATE TABLE "RegistroDono" (
    "id" TEXT NOT NULL,
    "donoEmail" TEXT NOT NULL,
    "organizacaoId" TEXT,
    "organizacaoNome" TEXT,
    "acao" TEXT NOT NULL,
    "detalhe" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegistroDono_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RegistroDono_criadoEm_idx" ON "RegistroDono"("criadoEm");

-- CreateIndex
CREATE INDEX "RegistroDono_organizacaoId_idx" ON "RegistroDono"("organizacaoId");

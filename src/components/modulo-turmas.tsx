// Portão das telas de Turmas e Certificados (Fase F3): com o módulo desligado na
// empresa, mostra um aviso no lugar da tela (as gravações também são barradas em
// src/lib/auth.ts, exigirCuidadoDeTurmas).
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Carregando } from "@/components/ui";
import { AVISO_MODULO_TURMAS, getUsuarioAtual } from "@/lib/auth";

async function Portao({ children }: { children: React.ReactNode }) {
  await connection();
  const eu = await getUsuarioAtual();
  if (eu.organizacao.moduloTurmas) return children;
  return (
    <div className="cartao max-w-xl space-y-3 p-6 text-sm">
      <h1 className="text-lg font-semibold">Módulo desligado</h1>
      <p>{AVISO_MODULO_TURMAS}</p>
      {eu.papel === "ADMIN" && (
        <Link href="/empresa" className="botao">
          Abrir Empresa
        </Link>
      )}
    </div>
  );
}

export function PortaoTurmas({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Carregando />}>
      <Portao>{children}</Portao>
    </Suspense>
  );
}

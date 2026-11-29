import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Cabecalho, Carregando } from "@/components/ui";
import { exigirCuidadoDeTurmas, semModuloTurmas } from "@/lib/auth";
import { db } from "@/lib/db";
import { FormularioTurma } from "../../formulario-turma";

export const metadata: Metadata = { title: "Editar turma" };

export default function PaginaEditarTurma({ params }: PageProps<"/turmas/[id]/editar">) {
  return (
    <>
      <Cabecalho titulo="Editar turma" />
      <Suspense fallback={<Carregando />}>
        <Conteudo params={params} />
      </Suspense>
    </>
  );
}

async function Conteudo({ params }: { params: PageProps<"/turmas/[id]/editar">["params"] }) {
  await connection();
  if (await semModuloTurmas()) return null; // módulo desligado: o layout mostra o aviso
  const { id } = await params;
  const { organizacao: org } = await exigirCuidadoDeTurmas();
  const turma = await db.turma.findFirst({ where: { id, organizacaoId: org.id } });
  if (!turma) notFound();
  return <FormularioTurma turma={turma} />;
}

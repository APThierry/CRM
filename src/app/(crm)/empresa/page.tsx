// Empresa: módulos ligados (Fase F3). Só o administrador.
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Cabecalho, Carregando } from "@/components/ui";
import { exigirPapel } from "@/lib/auth";
import { db } from "@/lib/db";
import { definirModuloTurmas } from "./actions";

export const metadata: Metadata = { title: "Empresa" };

export default function PaginaEmpresa() {
  return (
    <>
      <Cabecalho titulo="Empresa" subtitulo="O que aparece no CRM da sua empresa" />
      <Suspense fallback={<Carregando />}>
        <Conteudo />
      </Suspense>
    </>
  );
}

async function Conteudo() {
  await connection();
  const eu = await exigirPapel("ADMIN");
  const org = await db.organizacao.findUniqueOrThrow({
    where: { id: eu.organizacao.id },
    select: { nome: true, ramo: true, moduloTurmas: true, _count: { select: { turmas: true } } },
  });
  const ligado = org.moduloTurmas;

  return (
    <div className="max-w-3xl space-y-4">
      <section className="cartao p-4 text-sm">
        <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Empresa</div>
        <div className="mt-1 text-lg font-semibold">{org.nome}</div>
        <div className="text-slate-500">Ramo: {org.ramo ?? "não informado"}</div>
      </section>

      <section className="cartao space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Turmas e certificados</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ligado ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>
            {ligado ? "ligado" : "desligado"}
          </span>
        </div>
        <p className="text-slate-600">
          Para escolas de treinamento e cursos: turmas, inscrições, presença, certificados numerados e o aviso de reciclagem quando o certificado
          vai vencer. Com o módulo desligado, essas telas somem do menu e &quot;Cursos&quot; vira &quot;Produtos e serviços&quot;.
        </p>
        {ligado && org._count.turmas > 0 && (
          <p className="rounded bg-amber-50 p-2 text-amber-900">
            Esta empresa tem {org._count.turmas} turma(s) cadastrada(s). Ao desligar, nada é apagado: as turmas e os certificados voltam a aparecer
            quando você ligar de novo.
          </p>
        )}
        <form action={definirModuloTurmas.bind(null, !ligado)}>
          <button className={ligado ? "botao-secundario" : "botao"}>{ligado ? "Desligar o módulo" : "Ligar o módulo"}</button>
        </form>
      </section>
    </div>
  );
}

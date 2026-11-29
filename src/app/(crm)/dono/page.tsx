// Painel do dono do sistema (Fase F4): todas as empresas, o uso de cada uma e as
// ações de ativar, suspender, prorrogar o teste, liberar campanhas, exportar e apagar.
// Só quem está em DONO_EMAILS (src/lib/dono.ts); para os outros, a página não existe.
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Cabecalho, Carregando, Etiqueta } from "@/components/ui";
import { db } from "@/lib/db";
import { exigirDono } from "@/lib/dono";
import { empresaLiberada } from "@/lib/empresas/situacao";
import { data, dataHora } from "@/lib/formatar";
import { ativarEmpresa, definirCampanhas, prorrogarTeste, suspenderEmpresa } from "./actions";
import { FormApagar } from "./formularios";

export const metadata: Metadata = { title: "Painel do dono" };

const FILTROS = [
  { id: "todas", rotulo: "Todas" },
  { id: "teste", rotulo: "Em teste" },
  { id: "ativas", rotulo: "Ativas" },
  { id: "bloqueadas", rotulo: "Suspensas ou teste vencido" },
  { id: "aprovar", rotulo: "Campanhas a liberar" },
] as const;

export default function PaginaDono({ searchParams }: PageProps<"/dono">) {
  return (
    <>
      <Cabecalho titulo="Painel do dono" subtitulo="Todas as empresas do CRM" />
      <Suspense fallback={<Carregando />}>
        <Conteudo searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Conteudo({ searchParams }: { searchParams: PageProps<"/dono">["searchParams"] }) {
  await connection();
  const eu = await exigirDono();
  const sp = await searchParams;
  const filtro = FILTROS.find((f) => f.id === sp.filtro)?.id ?? "todas";
  const busca = String(sp.busca ?? "").trim().slice(0, 80);
  const agora = new Date();
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);

  const empresas = await db.organizacao.findMany({
    where: busca ? { OR: [{ nome: { contains: busca, mode: "insensitive" } }, { slug: { contains: busca } }, { email: { contains: busca, mode: "insensitive" } }] } : {},
    orderBy: { criadoEm: "desc" },
    take: 200,
    include: {
      whatsapp: { select: { ativo: true } },
      _count: { select: { usuarios: { where: { ativo: true } }, clientes: true, conversas: true } },
    },
  });
  const ids = empresas.map((e) => e.id);
  const [mensagensMes, acessos, registros] = await Promise.all([
    db.mensagemWhatsapp.groupBy({ by: ["organizacaoId"], where: { organizacaoId: { in: ids }, criadoEm: { gte: inicioMes } }, _count: true }),
    db.usuario.groupBy({ by: ["organizacaoId"], where: { organizacaoId: { in: ids } }, _max: { ultimoAcesso: true } }),
    db.registroDono.findMany({ orderBy: { criadoEm: "desc" }, take: 30 }),
  ]);
  const msgs = new Map(mensagensMes.map((m) => [m.organizacaoId, m._count]));
  const acesso = new Map(acessos.map((a) => [a.organizacaoId, a._max.ultimoAcesso]));

  const lista = empresas.filter((e) => {
    if (filtro === "teste") return e.situacao === "EM_TESTE" && empresaLiberada(e, agora);
    if (filtro === "ativas") return e.situacao === "ATIVA";
    if (filtro === "bloqueadas") return !empresaLiberada(e, agora);
    if (filtro === "aprovar") return !e.campanhasLiberadas;
    return true;
  });
  const total = {
    empresas: empresas.length,
    teste: empresas.filter((e) => e.situacao === "EM_TESTE" && empresaLiberada(e, agora)).length,
    bloqueadas: empresas.filter((e) => !empresaLiberada(e, agora)).length,
    aprovar: empresas.filter((e) => !e.campanhasLiberadas).length,
  };

  const situacao = (e: (typeof empresas)[number]) => {
    if (e.situacao === "SUSPENSA") return { rotulo: "suspensa", cor: "#dc2626" };
    if (e.situacao === "ATIVA") return { rotulo: "ativa", cor: "#16a34a" };
    if (!empresaLiberada(e, agora)) return { rotulo: "teste vencido", cor: "#dc2626" };
    return { rotulo: `teste até ${data(e.testeAte)}`, cor: "#ca8a04" };
  };

  return (
    <div className="space-y-6">
      {sp.apagada && <p className="rounded-md bg-green-50 p-3 text-sm text-green-800">Empresa apagada. O registro está no fim da página.</p>}

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          ["Empresas", total.empresas],
          ["Em teste", total.teste],
          ["Bloqueadas", total.bloqueadas],
          ["Campanhas a liberar", total.aprovar],
        ].map(([rotulo, valor]) => (
          <div key={rotulo} className="cartao p-4">
            <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{rotulo}</div>
            <div className="mt-2 text-2xl font-semibold">{valor}</div>
          </div>
        ))}
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/dono">
        <div>
          <label className="rotulo" htmlFor="busca">Procurar (nome, identificador ou e-mail)</label>
          <input id="busca" name="busca" defaultValue={busca} className="campo w-72" />
        </div>
        <input type="hidden" name="filtro" value={filtro} />
        <button className="botao-secundario">Procurar</button>
      </form>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filtro">
        {FILTROS.map((f) => (
          <Link
            key={f.id}
            href={`/dono?${new URLSearchParams({ filtro: f.id, ...(busca ? { busca } : {}) })}`}
            aria-current={f.id === filtro ? "page" : undefined}
            className={`rounded-full border px-3 py-1 ${f.id === filtro ? "border-marca-700 bg-marca-50 font-medium text-marca-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            {f.rotulo}
          </Link>
        ))}
      </nav>

      <ul className="space-y-3">
        {lista.length === 0 && <li className="cartao p-6 text-center text-sm text-slate-500">Nenhuma empresa neste filtro.</li>}
        {lista.map((e) => {
          const s = situacao(e);
          const propria = e.id === eu.organizacao.id;
          return (
            <li key={e.id} className="cartao p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold">{e.nome}</span>
                    <Etiqueta cor={s.cor}>{s.rotulo}</Etiqueta>
                    {!e.campanhasLiberadas && <Etiqueta cor="#7c3aed">campanhas bloqueadas</Etiqueta>}
                    {propria && <Etiqueta>a sua empresa</Etiqueta>}
                  </div>
                  <div className="text-xs text-slate-500">
                    {e.slug} · {e.ramo ?? "ramo não informado"} · desde {data(e.criadoEm)} · {e.email ?? "sem e-mail"}
                  </div>
                </div>
                <a href={`/api/dono/exportar/${e.id}`} className="botao-secundario text-xs">⬇ Exportar dados</a>
              </div>

              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-6">
                {[
                  ["Usuários ativos", e._count.usuarios],
                  ["Clientes", e._count.clientes],
                  ["Conversas", e._count.conversas],
                  ["Mensagens no mês", msgs.get(e.id) ?? 0],
                  ["WhatsApp", e.whatsapp?.ativo ? "conectado" : "não"],
                  ["Arquivos", e.arquivosKb == null ? "—" : `${(e.arquivosKb / 1024).toFixed(1)} MB`],
                ].map(([rotulo, valor]) => (
                  <div key={rotulo as string}>
                    <dt className="text-slate-500">{rotulo}</dt>
                    <dd className="font-medium">{valor}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-1 text-xs text-slate-500">Último acesso: {acesso.get(e.id) ? dataHora(acesso.get(e.id)!) : "nunca"}</div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {e.situacao !== "ATIVA" && (
                  <form action={ativarEmpresa.bind(null, e.id)}>
                    <button className="botao">Ativar</button>
                  </form>
                )}
                {e.situacao !== "SUSPENSA" && !propria && (
                  <form action={suspenderEmpresa.bind(null, e.id)}>
                    <button className="botao-secundario">Suspender</button>
                  </form>
                )}
                <form action={prorrogarTeste.bind(null, e.id)} className="flex items-center gap-1">
                  <input name="dias" type="number" min={1} max={365} defaultValue={14} aria-label="Dias de teste" className="campo w-20 py-1" />
                  <button className="botao-secundario">Dar dias de teste</button>
                </form>
                <form action={definirCampanhas.bind(null, e.id, !e.campanhasLiberadas)}>
                  <button className="botao-secundario">{e.campanhasLiberadas ? "Bloquear campanhas" : "Liberar campanhas"}</button>
                </form>
              </div>

              {!propria && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-medium text-red-700">Apagar empresa…</summary>
                  <div className="mt-2">
                    <FormApagar id={e.id} slug={e.slug} />
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ul>
      {empresas.length === 200 && <p className="text-xs text-slate-500">Mostrando as 200 mais recentes. Use a busca para achar as outras.</p>}

      <section className="cartao p-4 text-sm">
        <h2 className="mb-2 font-semibold">Registro das ações do dono</h2>
        {registros.length === 0 ? (
          <p className="text-slate-500">Nenhuma ação ainda.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {registros.map((r) => (
              <li key={r.id} className="py-2">
                <span className="text-slate-500">{dataHora(r.criadoEm)}</span> · {r.donoEmail} <strong>{r.acao}</strong>
                {r.organizacaoNome && <> · {r.organizacaoNome}</>}
                {r.detalhe && <span className="text-slate-500"> ({r.detalhe})</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

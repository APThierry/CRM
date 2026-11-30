// Radar: o que está esfriando e ainda está aberto.
// - clientes esperando resposta da equipe (a última mensagem é deles);
// - clientes que pararam de responder (a última mensagem é nossa);
// - negócios parados na mesma etapa do funil.
// Conversas: cada um vê as que pode ver no Atendimento. Negócios: todos, como no Funil.
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { Cabecalho, Carregando, Etiqueta, Vazio } from "@/components/ui";
import { getUsuarioAtual } from "@/lib/auth";
import { conversasVisiveis } from "@/lib/atendimento";
import { db } from "@/lib/db";
import { moeda, telefone } from "@/lib/formatar";

export const metadata: Metadata = { title: "Radar" };

const HORA = 3600_000;
const DIA = 24 * HORA;
const OPCOES = {
  espera: {
    rotulo: "Esperando resposta há mais de",
    valores: [1, 4, 24],
    padrao: 4,
    unidade: "h",
  },
  sumiu: {
    rotulo: "Sem resposta do cliente há mais de",
    valores: [1, 3, 7, 15],
    padrao: 3,
    unidade: "dias",
  },
  parado: {
    rotulo: "Negócio parado na etapa há mais de",
    valores: [3, 7, 15, 30],
    padrao: 7,
    unidade: "dias",
  },
} as const;
type Chave = keyof typeof OPCOES;
const LIMITE = 100;

function escolher(chave: Chave, valor: unknown) {
  const n = Number(valor);
  return (OPCOES[chave].valores as readonly number[]).includes(n)
    ? n
    : OPCOES[chave].padrao;
}

/** "há 3 h", "há 5 dias". */
function ha(d: Date, agora: Date) {
  const ms = agora.getTime() - d.getTime();
  if (ms < DIA) return `há ${Math.max(1, Math.floor(ms / HORA))} h`;
  const dias = Math.floor(ms / DIA);
  return `há ${dias} dia${dias > 1 ? "s" : ""}`;
}

type Conv = Prisma.ConversaGetPayload<{
  include: {
    atendente: { select: { nome: true } };
    cliente: { select: { nome: true } };
    contato: { select: { nome: true } };
  };
}>;

function ListaConversas({
  itens,
  vazio,
  agora,
}: {
  itens: Conv[];
  vazio: string;
  agora: Date;
}) {
  if (itens.length === 0) return <Vazio>{vazio}</Vazio>;
  return (
    <ul className="divide-y divide-slate-100">
      {itens.map((c) => (
        <li
          key={c.id}
          className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm"
        >
          <div className="min-w-0">
            <Link
              href={`/atendimento?c=${c.id}`}
              className="font-medium text-marca-700 hover:underline"
            >
              {c.contato?.nome ??
                c.cliente?.nome ??
                c.nome ??
                telefone(c.telefone)}
            </Link>
            {c.cliente && c.contato && (
              <span className="text-xs text-slate-500">
                {" "}
                · {c.cliente.nome}
              </span>
            )}
            <p className="line-clamp-1 text-slate-600">
              {c.ultimaTexto ?? "—"}
            </p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <div className="font-medium text-amber-700">
              {ha(c.ultimaEm, agora)}
            </div>
            <div>
              {c.atendente ? c.atendente.nome.split(" ")[0] : "na fila"}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Mais({ total, mostrados }: { total: number; mostrados: number }) {
  return total > mostrados ? (
    <p className="mt-2 text-xs text-slate-500">
      Mostrando os {mostrados} mais antigos de {total}.
    </p>
  ) : null;
}

export default function PaginaRadar({ searchParams }: PageProps<"/radar">) {
  return (
    <>
      <Cabecalho
        titulo="Radar"
        subtitulo="Quem está esfriando e ainda está em aberto"
      />
      <Suspense fallback={<Carregando />}>
        <Conteudo searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Conteudo({
  searchParams,
}: {
  searchParams: PageProps<"/radar">["searchParams"];
}) {
  await connection();
  const eu = await getUsuarioAtual();
  const sp = await searchParams;
  const espera = escolher("espera", sp.espera);
  const sumiu = escolher("sumiu", sp.sumiu);
  const parado = escolher("parado", sp.parado);
  const agora = new Date();
  const org = eu.organizacao.id;

  const visiveis = conversasVisiveis(eu);
  const ondeEspera = {
    AND: [
      visiveis,
      {
        status: "ABERTA" as const,
        ultimaDirecao: "ENTRADA" as const,
        ultimaEm: { lte: new Date(agora.getTime() - espera * HORA) },
      },
    ],
  };
  const ondeSumiu = {
    AND: [
      visiveis,
      {
        status: "ABERTA" as const,
        ultimaDirecao: "SAIDA" as const,
        ultimaEm: { lte: new Date(agora.getTime() - sumiu * DIA) },
      },
    ],
  };
  const ondeParado = {
    organizacaoId: org,
    etapa: { tipo: "ABERTA" as const },
    etapaDesde: { lte: new Date(agora.getTime() - parado * DIA) },
  };
  const incluirConversa = {
    atendente: { select: { nome: true } },
    cliente: { select: { nome: true } },
    contato: { select: { nome: true } },
  };

  const [
    esperando,
    totalEsperando,
    sumidos,
    totalSumidos,
    parados,
    totalParados,
  ] = await Promise.all([
    db.conversa.findMany({
      where: ondeEspera,
      orderBy: { ultimaEm: "asc" },
      take: LIMITE,
      include: incluirConversa,
    }),
    db.conversa.count({ where: ondeEspera }),
    db.conversa.findMany({
      where: ondeSumiu,
      orderBy: { ultimaEm: "asc" },
      take: LIMITE,
      include: incluirConversa,
    }),
    db.conversa.count({ where: ondeSumiu }),
    db.negocio.findMany({
      where: ondeParado,
      orderBy: { etapaDesde: "asc" },
      take: LIMITE,
      include: {
        cliente: { select: { id: true, nome: true } },
        etapa: { select: { nome: true, cor: true, followupDias: true } },
        responsavel: { select: { nome: true } },
      },
    }),
    db.negocio.count({ where: ondeParado }),
  ]);

  return (
    <div className="space-y-6">
      <form action="/radar" className="flex flex-wrap items-end gap-3 text-sm">
        {(Object.keys(OPCOES) as Chave[]).map((chave) => {
          const o = OPCOES[chave];
          const atual = { espera, sumiu, parado }[chave];
          return (
            <div key={chave}>
              <label className="rotulo" htmlFor={chave}>
                {o.rotulo}
              </label>
              <select
                id={chave}
                name={chave}
                defaultValue={atual}
                className="campo w-auto"
              >
                {o.valores.map((v) => (
                  <option key={v} value={v}>
                    {v} {o.unidade === "h" ? "h" : v === 1 ? "dia" : "dias"}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
        <button className="botao-secundario">Atualizar</button>
      </form>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="cartao p-4">
          <h2 className="mb-1 flex items-center gap-2 font-semibold">
            Esperando resposta da equipe{" "}
            <Etiqueta cor="#dc2626">{totalEsperando}</Etiqueta>
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            A última mensagem é do cliente e ninguém respondeu há mais de{" "}
            {espera} h.
          </p>
          <ListaConversas
            agora={agora}
            itens={esperando}
            vazio="Ninguém esperando. 👏"
          />
          <Mais total={totalEsperando} mostrados={esperando.length} />
        </section>

        <section className="cartao p-4">
          <h2 className="mb-1 flex items-center gap-2 font-semibold">
            Cliente parou de responder{" "}
            <Etiqueta cor="#ca8a04">{totalSumidos}</Etiqueta>
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            A última mensagem é nossa, há mais de {sumiu} dia(s), e a conversa
            segue aberta. Bom momento para um follow-up.
          </p>
          <ListaConversas
            agora={agora}
            itens={sumidos}
            vazio="Nenhuma conversa esfriando."
          />
          <Mais total={totalSumidos} mostrados={sumidos.length} />
        </section>
      </div>

      <section className="cartao p-4">
        <h2 className="mb-1 flex items-center gap-2 font-semibold">
          Negócios parados <Etiqueta cor="#7c3aed">{totalParados}</Etiqueta>
        </h2>
        <p className="mb-3 text-xs text-slate-500">
          Na mesma etapa aberta do funil há mais de {parado} dias. O follow-up
          automático por etapa se configura em{" "}
          <Link href="/automacao" className="underline">
            Automação
          </Link>
          .
        </p>
        {parados.length === 0 ? (
          <Vazio>Nenhum negócio parado.</Vazio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-3 font-medium">Negócio</th>
                  <th className="py-2 pr-3 font-medium">Etapa</th>
                  <th className="py-2 pr-3 font-medium">Parado</th>
                  <th className="py-2 pr-3 font-medium">Responsável</th>
                  <th className="py-2 pr-3 text-right font-medium">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parados.map((n) => {
                  const followupFeito =
                    n.followupEm != null && n.followupEm >= n.etapaDesde;
                  return (
                    <tr key={n.id}>
                      <td className="py-2 pr-3">
                        <div className="font-medium">{n.titulo}</div>
                        <Link
                          href={`/clientes/${n.cliente.id}`}
                          className="text-xs text-marca-700 hover:underline"
                        >
                          {n.cliente.nome}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">
                        <Etiqueta cor={n.etapa.cor}>{n.etapa.nome}</Etiqueta>
                        {followupFeito && (
                          <div className="mt-1 text-xs text-slate-500">
                            follow-up automático já foi para a fila
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 font-medium text-amber-700">
                        {ha(n.etapaDesde, agora)}
                      </td>
                      <td className="py-2 pr-3">
                        {n.responsavel?.nome.split(" ")[0] ?? "—"}
                      </td>
                      <td className="py-2 pr-3 text-right">{moeda(n.valor)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Mais total={totalParados} mostrados={parados.length} />
      </section>
    </div>
  );
}

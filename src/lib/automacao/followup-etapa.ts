import "server-only";
// Follow-up por etapa do funil: quando um negócio fica parado numa etapa aberta por
// `followupDias` dias, e a conversa do cliente também está quieta há esse tempo, o
// texto da etapa vai para a fila de mensagens agendadas (quem envia é o relógio, com
// todas as proteções de lá: empresa liberada, limite diário e "cancelar se responder").
//
// Sai no máximo UMA vez por entrada na etapa: `Negocio.followupEm` marca o envio e só
// vale se for depois de `Negocio.etapaDesde`. Mudou de etapa, conta de novo.
// Não sai para quem pediu para sair (Descadastro) nem para conversa que já tem
// mensagem esperando na fila (uma sequência, por exemplo).
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ondeLiberada } from "@/lib/empresas/situacao";
import { ESPERA_TRAVA } from "@/lib/trava";
import { passouDoTeto } from "./agendar";
import { obterAutomacao } from "./config";
import { proximaAbertura } from "./horario";

const POR_RODADA = 200;
const DIA = 86_400_000;

export async function processarFollowupEtapas(agora = new Date(), { apenas }: { apenas?: string[] } = {}) {
  const candidatos = await db.$queryRaw<{ id: string }[]>`
    SELECT n.id FROM "Negocio" n JOIN "EtapaFunil" e ON e.id = n."etapaId"
    WHERE e.tipo = 'ABERTA' AND e."followupDias" > 0 AND coalesce(btrim(e."followupTexto"), '') <> ''
      AND n."etapaDesde" <= ${agora.toISOString()}::timestamp - make_interval(days => e."followupDias")
      AND (n."followupEm" IS NULL OR n."followupEm" < n."etapaDesde")
      AND (${apenas ?? null}::text[] IS NULL OR n."organizacaoId" = ANY(${apenas ?? null}::text[]))
    ORDER BY n."etapaDesde" LIMIT ${POR_RODADA}`;
  if (candidatos.length === 0) return { agendados: 0, vistos: 0 };

  const negocios = await db.negocio.findMany({
    where: { id: { in: candidatos.map((c) => c.id) }, organizacao: ondeLiberada(agora) },
    include: { etapa: true },
  });
  let agendados = 0;
  for (const n of negocios) {
    try {
      if (await agendarFollowup(n, agora)) agendados++;
    } catch (e) {
      console.error(`[follow-up por etapa] falha no negócio ${n.id}:`, e); // o próximo continua
    }
  }
  return { agendados, vistos: negocios.length };
}

type NegocioComEtapa = Prisma.NegocioGetPayload<{ include: { etapa: true } }>;

async function agendarFollowup(n: NegocioComEtapa, agora: Date) {
  const dias = n.etapa.followupDias!;
  const marcar = () => db.negocio.update({ where: { id: n.id }, data: { followupEm: agora } });

  // A conversa do contato do negócio; sem contato, a mais recente do cliente.
  const conversa = await db.conversa.findFirst({
    where: { organizacaoId: n.organizacaoId, ...(n.contatoId ? { OR: [{ contatoId: n.contatoId }, { clienteId: n.clienteId }] } : { clienteId: n.clienteId }) },
    orderBy: { ultimaEm: "desc" },
  });
  // Sem WhatsApp para falar: não há o que mandar nesta etapa.
  if (!conversa) return void (await marcar());
  if (await db.descadastro.findFirst({ where: { organizacaoId: n.organizacaoId, chave: conversa.chave } })) return void (await marcar());
  // Ainda estão conversando: espera a conversa ficar quieta pelo mesmo tempo.
  if (conversa.ultimaEm.getTime() > agora.getTime() - dias * DIA) return false;
  // Já tem algo esperando para sair nesta conversa: não empilha.
  if (await db.mensagemAgendada.count({ where: { conversaId: conversa.id, status: { in: ["PENDENTE", "ENVIANDO"] } } })) return false;

  const config = await obterAutomacao(n.organizacaoId);
  return db.$transaction(async (tx) => {
    if (await passouDoTeto(tx, n.organizacaoId, 1)) return false; // fila cheia: tenta na próxima rodada
    // Reserva: se o negócio mudou de etapa ou outro processo já agendou, não faz nada.
    const reservou = await tx.negocio.updateMany({
      where: { id: n.id, etapaId: n.etapaId, etapaDesde: n.etapaDesde, OR: [{ followupEm: null }, { followupEm: { lt: n.etapaDesde } }] },
      data: { followupEm: agora },
    });
    if (!reservou.count) return false;
    await tx.mensagemAgendada.create({
      data: {
        organizacaoId: n.organizacaoId,
        conversaId: conversa.id,
        usuarioId: n.responsavelId,
        origem: `follow-up: ${n.etapa.nome}`.slice(0, 120),
        texto: n.etapa.followupTexto!.trim(),
        enviarEm: config.horarioAtivo ? proximaAbertura(config.horarios, agora) : agora,
        cancelarSeResponder: true,
      },
    });
    return true;
  }, ESPERA_TRAVA);
}

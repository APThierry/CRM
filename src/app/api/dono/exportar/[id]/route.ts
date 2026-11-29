// Exporta TODOS os dados de uma empresa em JSON (painel do dono, Fase F4).
// GET /api/dono/exportar/<id da empresa>
//
// Para a empresa que vai sair do CRM levar os dados, ou para guardar antes de apagar.
// Ficam de fora os segredos: senhas, códigos de acesso, segredos de webhook e chaves.
// As fotos, áudios e documentos não vão no JSON (ficam na pasta de arquivos da empresa).
// O proxy não protege /api: aqui conferimos a sessão e se é o dono.
import { connection } from "next/server";
import { db } from "@/lib/db";
import { ehDono, registrarAcaoDoDono } from "@/lib/dono";
import { lerSessao } from "@/lib/sessao";

export async function GET(_request: Request, ctx: RouteContext<"/api/dono/exportar/[id]">) {
  await connection();
  const sessao = await lerSessao();
  // Quem não é dono recebe 404, como se o endereço não existisse.
  if (!sessao || !ehDono(sessao.usuario.email)) return new Response("Não encontrado.", { status: 404 });
  const { id } = await ctx.params;
  const org = await db.organizacao.findUnique({ where: { id } });
  if (!org) return new Response("Não encontrado.", { status: 404 });

  const o = { organizacaoId: id };
  const [
    usuarios, clientes, contatos, etapas, negocios, servicos, turmas, participantes, matriculas, atividades, conversas, mensagens,
    etiquetas, respostas, automacao, opcoesBot, sequencias, agendadas, campanhas, descadastros, webhooks, whatsapp,
  ] = await Promise.all([
    db.usuario.findMany({
      where: o,
      select: { id: true, nome: true, email: true, papel: true, ativo: true, assinaturaWhatsapp: true, emailConfirmadoEm: true, ultimoAcesso: true, criadoEm: true },
    }),
    db.cliente.findMany({ where: o }),
    db.contato.findMany({ where: o }),
    db.etapaFunil.findMany({ where: o }),
    db.negocio.findMany({ where: o }),
    db.servico.findMany({ where: o }),
    db.turma.findMany({ where: o }),
    db.participante.findMany({ where: o }),
    db.matricula.findMany({ where: { turma: o } }),
    db.atividade.findMany({ where: o }),
    db.conversa.findMany({ where: o, include: { etiquetas: { select: { id: true } } } }),
    db.mensagemWhatsapp.findMany({ where: o }),
    db.etiqueta.findMany({ where: o }),
    db.respostaRapida.findMany({ where: o }),
    db.configuracaoAutomacao.findUnique({ where: o }),
    db.opcaoBot.findMany({ where: o }),
    db.sequencia.findMany({ where: o, include: { passos: true } }),
    db.mensagemAgendada.findMany({ where: o }),
    db.campanha.findMany({ where: o, include: { destinatarios: true } }),
    db.descadastro.findMany({ where: o }),
    db.webhook.findMany({ where: o, select: { id: true, nome: true, url: true, eventos: true, ativo: true, criadoEm: true } }),
    db.configuracaoWhatsapp.findUnique({ where: o, select: { provedor: true, instancia: true, ativo: true } }),
  ]);

  const dados = {
    exportadoEm: new Date().toISOString(),
    observacao: "Senhas, códigos de acesso, segredos de webhook e chaves ficam de fora. Fotos, áudios e documentos não vão neste arquivo.",
    empresa: org,
    usuarios, clientes, contatos, etapas, negocios, servicos, turmas, participantes, matriculas, atividades, conversas, mensagens,
    etiquetas, respostas, automacao, opcoesBot, sequencias, agendadas, campanhas, descadastros, webhooks, whatsapp,
  };
  await registrarAcaoDoDono(sessao.usuario, org, "exportou os dados", `${clientes.length} cliente(s), ${mensagens.length} mensagem(ns)`);

  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  return new Response(JSON.stringify(dados, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${org.slug}-${hoje}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}

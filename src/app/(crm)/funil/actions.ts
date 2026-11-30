"use server";
import { refresh } from "next/cache";
import { db } from "@/lib/db";
import { getUsuarioAtual } from "@/lib/auth";
import { getOrganizacaoAtual } from "@/lib/org";
import { inteiro, lerValor, umaLinha } from "@/lib/validar";
import { dadosNegocio, dispararComDados } from "@/lib/webhooks/disparar";

/** Move um negócio para outra etapa (chamado ao arrastar o cartão no Kanban). */
export async function moverNegocio(negocioId: string, etapaId: string) {
  const org = await getOrganizacaoAtual();
  const [negocio, etapa] = await Promise.all([
    db.negocio.findFirst({ where: { id: negocioId, organizacaoId: org.id }, include: { etapa: { select: { tipo: true } } } }),
    db.etapaFunil.findFirst({ where: { id: etapaId, organizacaoId: org.id } }),
  ]);
  if (!negocio || !etapa) throw new Error("Negócio ou etapa não encontrados.");

  await db.negocio.update({
    where: { id: negocioId },
    data: {
      etapaId,
      // Mudou de etapa: o relógio do Radar e do follow-up por etapa recomeça.
      ...(negocio.etapaId !== etapaId ? { etapaDesde: new Date() } : {}),
      // Ao entrar em "Fechado" ou "Perdido" registramos a data; ao reabrir, limpamos.
      fechadoEm: etapa.tipo === "ABERTA" ? null : negocio.fechadoEm ?? new Date(),
    },
  });
  // Webhooks: avisa a mudança de etapa e, se for o caso, a venda ganha ou perdida.
  if (negocio.etapaId !== etapaId) {
    await dispararComDados(org.id, "negocio.etapa", () => dadosNegocio(negocioId));
    if (etapa.tipo === "GANHO" && negocio.etapa.tipo !== "GANHO") await dispararComDados(org.id, "negocio.ganho", () => dadosNegocio(negocioId));
    if (etapa.tipo === "PERDIDO" && negocio.etapa.tipo !== "PERDIDO") await dispararComDados(org.id, "negocio.perdido", () => dadosNegocio(negocioId));
  }
  refresh();
}

/** Mesma coisa, a partir de um <select> (celular e Central de atendimento). */
export async function moverNegocioPeloFormulario(negocioId: string, formData: FormData) {
  await moverNegocio(negocioId, String(formData.get("etapaId") ?? ""));
}

export async function criarNegocio(formData: FormData) {
  const eu = await getUsuarioAtual();
  const org = eu.organizacao;
  const clienteId = String(formData.get("clienteId") ?? "");
  const servicoId = String(formData.get("servicoId") ?? "") || null;

  const [cliente, primeiraEtapa, servico] = await Promise.all([
    db.cliente.findFirst({ where: { id: clienteId, organizacaoId: org.id } }),
    db.etapaFunil.findFirst({ where: { organizacaoId: org.id, tipo: "ABERTA" }, orderBy: { ordem: "asc" } }),
    servicoId ? db.servico.findFirst({ where: { id: servicoId, organizacaoId: org.id } }) : null,
  ]);
  if (!cliente || !primeiraEtapa) throw new Error("Cliente ou funil não encontrados.");

  const alunos = inteiro(formData.get("quantidadeAlunos"), 1, 1_000_000);
  const valor = lerValor(formData.get("valor"));
  const titulo = umaLinha(formData.get("titulo"), 200) || `${servico?.nome ?? "Treinamento"} - ${cliente.nome}`;

  const negocio = await db.negocio.create({
    data: {
      organizacaoId: org.id,
      titulo,
      clienteId: cliente.id,
      servicoId: servico?.id ?? null,
      etapaId: primeiraEtapa.id,
      responsavelId: eu.id,
      valor,
      quantidadeAlunos: alunos,
    },
  });
  await dispararComDados(org.id, "negocio.criado", () => dadosNegocio(negocio.id));
  refresh();
}

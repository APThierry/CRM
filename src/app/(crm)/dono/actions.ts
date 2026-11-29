"use server";
// Ações do painel do dono do sistema (Fase F4). Só quem está em DONO_EMAILS.
// Cada ação confere o dono de novo (pode ser chamada direto por POST) e fica registrada.
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { apagarArquivosDaEmpresa } from "@/lib/arquivos";
import { db } from "@/lib/db";
import { exigirDono, registrarAcaoDoDono } from "@/lib/dono";
import { apagarInstancia } from "@/lib/whatsapp/evolution";

export type Resultado = { erro?: string; ok?: string } | null;
const DIA = 86_400_000;

async function empresa(id: string) {
  const dono = await exigirDono();
  const org = await db.organizacao.findUnique({ where: { id } });
  if (!org) throw new Error("Empresa não encontrada.");
  return { dono, org, propria: org.id === dono.organizacao.id };
}

export async function ativarEmpresa(id: string) {
  const { dono, org } = await empresa(id);
  await db.organizacao.update({ where: { id }, data: { situacao: "ATIVA" } });
  await registrarAcaoDoDono(dono, org, "ativou", `antes: ${org.situacao}`);
  refresh();
}

export async function suspenderEmpresa(id: string) {
  const { dono, org, propria } = await empresa(id);
  // Suspender a própria empresa tiraria o dono do sistema (e do painel) na hora.
  if (propria) throw new Error("Você não pode suspender a sua própria empresa.");
  await db.organizacao.update({ where: { id }, data: { situacao: "SUSPENSA" } });
  await registrarAcaoDoDono(dono, org, "suspendeu", `antes: ${org.situacao}`);
  refresh();
}

/** Mais dias de teste, contados a partir de hoje ou do fim atual (o que for mais tarde). */
export async function prorrogarTeste(id: string, formData: FormData) {
  const { dono, org } = await empresa(id);
  const dias = Number(formData.get("dias"));
  if (!Number.isInteger(dias) || dias < 1 || dias > 365) throw new Error("Prorrogue de 1 a 365 dias.");
  const base = Math.max(Date.now(), org.testeAte?.getTime() ?? 0);
  const testeAte = new Date(base + dias * DIA);
  await db.organizacao.update({ where: { id }, data: { situacao: "EM_TESTE", testeAte } });
  await registrarAcaoDoDono(dono, org, "prorrogou o teste", `+${dias} dia(s), até ${testeAte.toISOString().slice(0, 10)}`);
  refresh();
}

export async function definirCampanhas(id: string, liberar: boolean) {
  const { dono, org } = await empresa(id);
  await db.organizacao.update({ where: { id }, data: { campanhasLiberadas: liberar } });
  await registrarAcaoDoDono(dono, org, liberar ? "liberou as campanhas" : "bloqueou as campanhas");
  refresh();
}

/**
 * Apaga a empresa e TUDO dela: banco, arquivos de mídia e a conexão na Evolution API.
 * Não tem volta. Exige digitar o identificador (slug) da empresa.
 */
export async function apagarEmpresa(id: string, _estado: Resultado, formData: FormData): Promise<Resultado> {
  const { dono, org, propria } = await empresa(id);
  if (propria) return { erro: "Você não pode apagar a sua própria empresa." };
  if (String(formData.get("confirmacao") ?? "").trim() !== org.slug) return { erro: `Para apagar, digite exatamente: ${org.slug}` };

  const zap = await db.configuracaoWhatsapp.findUnique({ where: { organizacaoId: id }, select: { instancia: true } });
  // Negócios e turmas primeiro: eles prendem etapas e cursos (o resto apaga junto).
  await db.$transaction([
    db.negocio.deleteMany({ where: { organizacaoId: id } }),
    db.turma.deleteMany({ where: { organizacaoId: id } }),
    db.organizacao.delete({ where: { id } }),
  ]);
  // Depois do banco: se algo abaixo falhar, a empresa já não existe e o resto vira aviso no registro.
  const avisos: string[] = [];
  await apagarArquivosDaEmpresa(id).catch((e) => avisos.push(`arquivos: ${e instanceof Error ? e.message : "erro"}`));
  if (zap?.instancia) await apagarInstancia(zap.instancia).catch(() => avisos.push(`WhatsApp: não apaguei a instância ${zap.instancia} na Evolution API`));
  await registrarAcaoDoDono(dono, org, "apagou", [`slug ${org.slug}`, ...avisos].join("; "));
  redirect("/dono?apagada=1");
}

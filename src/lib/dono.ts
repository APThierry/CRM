import "server-only";
// Dono do sistema (Fase F4): quem administra TODAS as empresas no painel /dono.
//
// Quem é dono fica no servidor, nunca numa tela: DONO_EMAILS no .env, com os
// e-mails de login separados por vírgula. A pessoa entra normalmente (com a conta
// dela, de uma das empresas) e o painel aparece se o e-mail estiver na lista.
// Toda ação do painel fica registrada (RegistroDono).
import { notFound } from "next/navigation";
import { getUsuarioAtual, type UsuarioAtual } from "@/lib/auth";
import { db } from "@/lib/db";
import { normalizarEmail } from "@/lib/validar";

export function emailsDosDonos() {
  return new Set(
    (process.env.DONO_EMAILS ?? "")
      .split(",")
      .map((e) => normalizarEmail(e))
      .filter(Boolean),
  );
}

export const ehDono = (email: string) => emailsDosDonos().has(normalizarEmail(email));

/**
 * Exige o dono. Para quem não é, a página simplesmente não existe (404): não
 * revelamos que há um painel.
 */
export async function exigirDono(): Promise<UsuarioAtual> {
  const eu = await getUsuarioAtual();
  if (!ehDono(eu.email)) notFound();
  return eu;
}

export async function registrarAcaoDoDono(
  dono: Pick<UsuarioAtual, "email">,
  org: { id: string; nome: string } | null,
  acao: string,
  detalhe?: string,
) {
  await db.registroDono.create({
    data: { donoEmail: dono.email, organizacaoId: org?.id ?? null, organizacaoNome: org?.nome ?? null, acao, detalhe: detalhe ?? null },
  });
  console.log(`[dono] ${dono.email} ${acao}${org ? `: ${org.nome}` : ""}${detalhe ? ` (${detalhe})` : ""}`);
}

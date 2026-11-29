import "server-only";
// Camada de acesso: quem está logado e o que pode fazer.
// Toda página e Server Action passa por aqui (via getOrganizacaoAtual ou
// getUsuarioAtual), então nenhuma gravação acontece sem login.
import { redirect } from "next/navigation";
import type { Papel } from "@/generated/prisma/client";
import { lerSessao } from "@/lib/sessao";

export type UsuarioAtual = {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  assinaturaWhatsapp: boolean;
  /** moduloTurmas: Turmas e certificados ligado nesta empresa (Fase F3). */
  organizacao: { id: string; nome: string; slug: string; moduloTurmas: boolean };
};

/** Usuário logado. Sem login, manda para a tela de entrada. */
export async function getUsuarioAtual(): Promise<UsuarioAtual> {
  const sessao = await lerSessao();
  if (!sessao) redirect("/login");
  const { usuario } = sessao;
  return {
    id: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papel: usuario.papel,
    assinaturaWhatsapp: usuario.assinaturaWhatsapp,
    organizacao: {
      id: usuario.organizacao.id,
      nome: usuario.organizacao.nome,
      slug: usuario.organizacao.slug,
      moduloTurmas: usuario.organizacao.moduloTurmas,
    },
  };
}

export const nomesPapel: Record<Papel, string> = {
  ADMIN: "Administrador",
  GESTOR: "Gestor",
  VENDEDOR: "Vendedor / Atendente",
  INSTRUTOR: "Instrutor",
};

/** Exige um dos papéis. Use no começo de páginas e Server Actions restritas. */
export async function exigirPapel(...papeis: Papel[]) {
  const usuario = await getUsuarioAtual();
  if (!papeis.includes(usuario.papel)) redirect("/?sem-permissao=1");
  return usuario;
}

export const podeGerenciarUsuarios = (papel: Papel) => papel === "ADMIN";

/** Conectar, reconfigurar e desconectar o número de WhatsApp da empresa. */
export const podeConectarWhatsapp = (papel: Papel) => papel === "ADMIN" || papel === "GESTOR";

/** Criar e alterar turmas, inscrições, presença, resultado e certificados. */
export const podeCuidarDeTurmas = (papel: Papel) => papel === "ADMIN" || papel === "GESTOR" || papel === "INSTRUTOR";
export async function exigirCuidadoDeTurmas() {
  const usuario = await exigirPapel("ADMIN", "GESTOR", "INSTRUTOR");
  exigirModuloTurmas(usuario);
  return usuario;
}

/**
 * Para as telas de turmas e certificados: true quando o módulo está desligado. A tela
 * então não carrega nada (o layout mostra o aviso). Só o layout não basta: a página é
 * carregada junto com ele e os dados iriam para o navegador.
 */
export async function semModuloTurmas() {
  return !(await getUsuarioAtual()).organizacao.moduloTurmas;
}

export const AVISO_MODULO_TURMAS = "O módulo Turmas e certificados está desligado nesta empresa. O administrador liga em Empresa.";

/** Barra gravações de turmas e certificados quando o módulo está desligado (Fase F3). */
export function exigirModuloTurmas(usuario: UsuarioAtual) {
  if (!usuario.organizacao.moduloTurmas) throw new Error(AVISO_MODULO_TURMAS);
}

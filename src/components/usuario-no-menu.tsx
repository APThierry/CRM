// Rodapé do menu: quem está logado, links de perfil/usuários e botão Sair.
import Link from "next/link";
import { connection } from "next/server";
import { sair } from "@/app/(publico)/login/actions";
import { getUsuarioAtual, nomesPapel, podeGerenciarUsuarios } from "@/lib/auth";
import { conversasVisiveis } from "@/lib/atendimento";
import { db } from "@/lib/db";
import { ehDono } from "@/lib/dono";

export async function UsuarioNoMenu() {
  await connection();
  const usuario = await getUsuarioAtual();
  const iniciais = usuario.nome
    .split(" ")
    .filter((p) => /^[A-Za-zÀ-ÿ]/.test(p))
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-sm font-semibold">
          {iniciais}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-white">{usuario.nome}</div>
          <div className="truncate text-xs text-marca-100/70">{nomesPapel[usuario.papel]}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <Link href="/perfil" className="text-marca-100/80 hover:text-white">Meu perfil</Link>
        {podeGerenciarUsuarios(usuario.papel) && (
          <>
            <Link href="/usuarios" className="text-marca-100/80 hover:text-white">Usuários</Link>
            <Link href="/empresa" className="text-marca-100/80 hover:text-white">Empresa</Link>
          </>
        )}
        {ehDono(usuario.email) && (
          <Link href="/dono" className="font-medium text-white hover:underline">Painel do dono</Link>
        )}
        <form action={sair}>
          <button className="text-marca-100/80 hover:text-white">Sair</button>
        </form>
      </div>
    </div>
  );
}

/** Bolinha verde ao lado de "Atendimento": conversas com mensagens não lidas que a pessoa pode ver. */
export async function ContadorAtendimento() {
  await connection();
  const eu = await getUsuarioAtual();
  const n = await db.conversa.count({ where: { AND: [conversasVisiveis(eu), { naoLidas: { gt: 0 } }] } });
  if (n === 0) return null;
  return (
    <span className="ml-auto rounded-full bg-green-500 px-1.5 text-[11px] font-bold text-white" aria-label={`${n} conversa(s) não lida(s)`}>
      {n}
    </span>
  );
}

/** Nome da empresa no topo do menu. */
export async function NomeEmpresa() {
  await connection();
  return (await getUsuarioAtual()).organizacao.nome;
}

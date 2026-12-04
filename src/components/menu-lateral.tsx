"use client";
// Menu da esquerda. É um Client Component porque usa `usePathname` para
// destacar a página atual e guarda se o menu do celular está aberto.
//
// No computador (md: 768px ou mais) é uma coluna fixa à esquerda. No celular
// vira uma barra no topo com o botão "Menu", que abre a lista por cima.
//
// Nesta versão do Next.js, `usePathname` só fica disponível quando a requisição
// chega. Por isso a parte que usa o hook fica dentro de <Suspense>: enquanto ela
// não carrega, mostramos o mesmo menu sem destaque.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";

const itens = [
  { href: "/", rotulo: "Painel", icone: "▦" },
  { href: "/atendimento", rotulo: "Atendimento", icone: "✉" },
  { href: "/radar", rotulo: "Radar", icone: "◎" },
  { href: "/clientes", rotulo: "Clientes", icone: "◉" },
  { href: "/funil", rotulo: "Funil de vendas", icone: "▤" },
  { href: "/turmas", rotulo: "Turmas", icone: "◷", modulo: "turmas" },
  { href: "/certificados", rotulo: "Certificados", icone: "✎", modulo: "turmas" },
  // Sem o módulo de turmas, "Cursos" vira "Produtos e serviços" (Fase F3).
  { href: "/cursos", rotulo: "Cursos", rotuloSemTurmas: "Produtos e serviços", icone: "✚" },
  { href: "/campanhas", rotulo: "Campanhas", icone: "📣" },
  { href: "/relatorios", rotulo: "Relatórios", icone: "▥" },
  { href: "/automacao", rotulo: "Automação", icone: "⚙" },
  { href: "/whatsapp", rotulo: "WhatsApp", icone: "✆" },
  { href: "/integracoes", rotulo: "Integrações", icone: "⇄" },
] as { href: string; rotulo: string; icone: string; modulo?: "turmas"; rotuloSemTurmas?: string }[];

// `usuario` e `contador` chegam prontos do servidor (Server Components dentro de Suspense).
// `contador` é o número de conversas com mensagens não lidas, ao lado de "Atendimento".
// `turmas`: módulo Turmas e certificados ligado na empresa (Fase F3). Mostra ou esconde os itens dele.
export function MenuLateral({ empresa, app, usuario, contador, turmas = true }: { empresa?: React.ReactNode; app: string; usuario?: React.ReactNode; contador?: React.ReactNode; turmas?: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (
    <aside className="sticky top-0 z-30 flex shrink-0 flex-col bg-marca-900 text-marca-50 print:hidden! md:h-screen md:w-56">
      <div className="flex items-center justify-between px-5 py-3 md:py-5">
        <div>
          {/* Nome da empresa de quem está logado (cada empresa vê o seu). */}
          <div className="max-w-40 truncate text-lg font-bold tracking-tight">{empresa}</div>
          <div className="flex items-center gap-1 text-xs text-marca-100/70">
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático da marca */}
            <img src="/marca/path-icone-escuro.svg" alt="" width={14} height={14} />
            {app}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAberto((a) => !a)}
          aria-expanded={aberto}
          aria-controls="menu-principal"
          className="rounded-md px-3 py-2 text-sm hover:bg-white/10 md:hidden"
        >
          {aberto ? "✕ Fechar" : "☰ Menu"}
        </button>
      </div>
      {/* Fecha o menu do celular ao tocar em qualquer link dele. */}
      <div
        id="menu-principal"
        className={`${aberto ? "flex" : "hidden"} max-h-[calc(100vh-4rem)] flex-col overflow-y-auto pb-2 md:flex md:max-h-none md:flex-1 md:pb-0`}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setAberto(false);
        }}
      >
        <nav className="flex flex-col gap-1 px-3">
          <Suspense fallback={<Itens caminho={null} contador={contador} turmas={turmas} />}>
            <ItensComDestaque contador={contador} turmas={turmas} />
          </Suspense>
        </nav>
        {usuario && <div className="mt-4 border-t border-white/10 px-5 py-4 md:mt-auto">{usuario}</div>}
      </div>
    </aside>
  );
}

function ItensComDestaque({ contador, turmas }: { contador?: React.ReactNode; turmas: boolean }) {
  return <Itens caminho={usePathname()} contador={contador} turmas={turmas} />;
}

function Itens({ caminho, contador, turmas }: { caminho: string | null; contador?: React.ReactNode; turmas: boolean }) {
  const ativo = (href: string) => caminho !== null && (href === "/" ? caminho === "/" : caminho.startsWith(href));
  return itens.filter((item) => turmas || item.modulo !== "turmas").map((item) => (
    <Link
      key={item.href}
      href={item.href}
      className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm ${
        ativo(item.href) ? "bg-white/15 font-medium text-white" : "text-marca-100/80 hover:bg-white/10"
      }`}
    >
      <span aria-hidden className="w-4 text-center">{item.icone}</span>
      {!turmas && item.rotuloSemTurmas ? item.rotuloSemTurmas : item.rotulo}
      {item.href === "/atendimento" && contador}
    </Link>
  ));
}

// Layout das telas públicas (sem login): entrar, criar conta, confirmar e-mail,
// nova senha e termos. Mostra o nome do produto (APP_NOME), não o de uma empresa.
import { nomeDoApp } from "@/lib/url";

export default function LayoutPublico({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-marca-900 px-4 py-10">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl sm:p-8">
        <div className="mb-6 text-center">
          {/* Logo da marca (public/marca). O nome vem de APP_NOME, para quem rodar com outro nome. */}
          <div className="flex items-center justify-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático da marca */}
            <img src="/marca/path-icone.svg" alt="" width={40} height={40} />
            <span className="text-3xl font-bold tracking-[0.12em] text-marca-900">{nomeDoApp()}</span>
          </div>
          <div className="mt-1 text-sm text-marca-700">nenhum cliente fora do caminho</div>
        </div>
        {children}
      </div>
    </div>
  );
}

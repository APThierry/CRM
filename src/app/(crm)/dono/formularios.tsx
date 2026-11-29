"use client";
// Formulário de apagar empresa (mostra o erro sem recarregar).
import { useActionState } from "react";
import { apagarEmpresa } from "./actions";

export function FormApagar({ id, slug }: { id: string; slug: string }) {
  const [estado, acao, enviando] = useActionState(apagarEmpresa.bind(null, id), null);
  return (
    <form action={acao} className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm">
      <p className="text-red-900">
        Apaga a empresa e <strong>tudo</strong> dela: usuários, clientes, conversas, negócios, turmas, arquivos e a conexão do WhatsApp.{" "}
        <strong>Não tem volta.</strong> Exporte os dados antes, se precisar.
      </p>
      <label className="rotulo" htmlFor={`confirmar-${id}`}>
        Para confirmar, digite <code className="font-semibold">{slug}</code>
      </label>
      <div className="flex flex-wrap gap-2">
        <input id={`confirmar-${id}`} name="confirmacao" autoComplete="off" className="campo w-60" />
        <button className="botao bg-red-700 hover:bg-red-800" disabled={enviando}>
          {enviando ? "Apagando…" : "Apagar empresa"}
        </button>
      </div>
      {estado?.erro && <p className="text-red-700">{estado.erro}</p>}
    </form>
  );
}

// O que cada ramo recebe ao nascer (Fase F3): funil, etiquetas, respostas rápidas,
// opções do menu automático e se o módulo Turmas e certificados começa ligado.
// Depois a empresa muda tudo nas próprias telas (e liga ou desliga o módulo em Empresa).
//
// Sem "server-only" e sem banco: dados puros, usados pelo cadastro, pelo seed e pelos testes.
import { OPCOES_BOT_PADRAO } from "../automacao/padroes";
import { ETIQUETAS_PADRAO, RESPOSTAS_PADRAO } from "../padroes-atendimento";

export type EtapaInicial = { nome: string; cor: string; tipo?: "ABERTA" | "GANHO" | "PERDIDO" };
export type OpcaoBotInicial = { rotulo: string; resposta: string; etiqueta: string | null };
export type Perfil = {
  /** Turmas, certificados e reciclagem. */
  turmas: boolean;
  etapas: EtapaInicial[];
  etiquetas: { nome: string; cor: string }[];
  respostas: { atalho: string; texto: string }[];
  opcoesBot: OpcaoBotInicial[];
};

const CINZA = "#64748b";
const AZUL = "#0ea5e9";
const AMARELO = "#f59e0b";
const LARANJA = "#f97316";
const ROXO = "#8b5cf6";
const GANHO = { cor: "#16a34a", tipo: "GANHO" } as const;
const PERDIDO = { cor: "#dc2626", tipo: "PERDIDO" } as const;

/** Escolas de treinamento (o jeito da Brigada MG). */
const TREINAMENTO: Perfil = {
  turmas: true,
  etapas: [
    { nome: "Novo contato", cor: CINZA },
    { nome: "Qualificação", cor: AZUL },
    { nome: "Proposta enviada", cor: AMARELO },
    { nome: "Negociação", cor: LARANJA },
    { nome: "Fechado", ...GANHO },
    { nome: "Perdido", ...PERDIDO },
  ],
  etiquetas: ETIQUETAS_PADRAO,
  respostas: RESPOSTAS_PADRAO,
  opcoesBot: OPCOES_BOT_PADRAO,
};

// --- Textos para quem não é escola de treinamento ----------------------------------

const ETIQUETAS_GERAIS = [
  { nome: "Orçamento", cor: "#2563eb" },
  { nome: "Proposta enviada", cor: "#7c3aed" },
  { nome: "Pós-venda", cor: "#ca8a04" },
  { nome: "Fechado", cor: "#16a34a" },
  { nome: "Urgente", cor: "#dc2626" },
];

const RESPOSTAS_GERAIS = [
  { atalho: "ola", texto: "Olá {primeiro_nome}! Aqui é {atendente}, da {empresa}. Como posso ajudar?" },
  {
    atalho: "orcamento",
    texto: "Para preparar o orçamento, me conte por favor:\n1. O que você precisa\n2. Quantidade ou tamanho\n3. Cidade\n4. Para quando",
  },
  { atalho: "retorno", texto: "Olá {primeiro_nome}! Passando para saber se ficou alguma dúvida sobre a nossa proposta. Posso ajudar?" },
  { atalho: "obrigado", texto: "Obrigado pelo contato, {primeiro_nome}! Qualquer dúvida é só chamar aqui. 🙂" },
];

const BOT_GERAL: OpcaoBotInicial[] = [
  { rotulo: "Orçamento", resposta: "Ótimo! Já vou te passar para um atendente. Para adiantar, conte o que você precisa e em qual cidade.", etiqueta: "Orçamento" },
  { rotulo: "Já sou cliente", resposta: "Certo! Me diga o seu nome completo e o assunto, que um atendente já continua com você.", etiqueta: "Pós-venda" },
  { rotulo: "Falar com um atendente", resposta: "Já te passo para um atendente. Só um instante! 🙂", etiqueta: null },
];

const ETAPAS_GERAIS: EtapaInicial[] = [
  { nome: "Novo contato", cor: CINZA },
  { nome: "Qualificação", cor: AZUL },
  { nome: "Proposta enviada", cor: AMARELO },
  { nome: "Negociação", cor: LARANJA },
  { nome: "Ganho", ...GANHO },
  { nome: "Perdido", ...PERDIDO },
];

const geral = (etapas: EtapaInicial[] = ETAPAS_GERAIS, extra: Partial<Perfil> = {}): Perfil => ({
  turmas: false,
  etapas,
  etiquetas: ETIQUETAS_GERAIS,
  respostas: RESPOSTAS_GERAIS,
  opcoesBot: BOT_GERAL,
  ...extra,
});

/** Perfil de cada ramo do cadastro (src/lib/cadastro.ts). Ramo desconhecido = geral. */
const PERFIS: Record<string, Perfil> = {
  "Treinamento e segurança do trabalho": TREINAMENTO,
  "Educação (escola, cursos)": geral(
    [
      { nome: "Interessado", cor: CINZA },
      { nome: "Visita ou aula experimental", cor: AZUL },
      { nome: "Proposta de matrícula", cor: AMARELO },
      { nome: "Matriculado", ...GANHO },
      { nome: "Desistiu", ...PERDIDO },
    ],
    // Cursos com turma e certificado de conclusão.
    { turmas: true },
  ),
  "Saúde (clínica, consultório)": geral([
    { nome: "Novo contato", cor: CINZA },
    { nome: "Agendamento", cor: AZUL },
    { nome: "Orçamento de tratamento", cor: AMARELO },
    { nome: "Em tratamento", ...GANHO },
    { nome: "Não fechou", ...PERDIDO },
  ]),
  Imobiliária: geral([
    { nome: "Novo contato", cor: CINZA },
    { nome: "Visita agendada", cor: AZUL },
    { nome: "Proposta", cor: AMARELO },
    { nome: "Documentação", cor: ROXO },
    { nome: "Negócio fechado", ...GANHO },
    { nome: "Perdido", ...PERDIDO },
  ]),
};

export function perfilDoRamo(ramo: string | null | undefined): Perfil {
  return (ramo && PERFIS[ramo]) || geral();
}

/** O jeito da Brigada MG (usado pelo seed). */
export const PERFIL_TREINAMENTO = TREINAMENTO;

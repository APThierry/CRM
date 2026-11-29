// Teste da Fase F3 (módulos por empresa e perfil por ramo).
//
// Num banco descartável (criado e apagado aqui; não toca no banco do CRM), cria uma
// empresa com o módulo Turmas e certificados ligado e outra com ele desligado, liga o
// CRM compilado numa porta livre e confere pelo servidor de verdade:
// - o perfil de cada ramo (funil, respostas, menu automático, módulo);
// - com o módulo desligado: menu, telas, painel, relatórios, campanhas, planilha,
//   webhooks e agenda sem turmas e certificados, e as gravações barradas;
// - com o módulo ligado: tudo aparece (controle positivo);
// - só o administrador liga e desliga, e desligar não apaga nada.
//
// Uso (com o banco local ligado e o build atual):
//   npm run build
//   npx tsx --conditions=react-server scripts/testar-modulos.mts
import "dotenv/config";
import { conferirBuild, cookieDe, criarChamador, form, ligarEmail, ligarServidor, ok, pagina, prepararBanco, titulo, totalPassou } from "./apoio/ambiente-teste.mjs";

conferirBuild();
process.env.WHATSAPP_SIMULAR_ENVIO = "1";
process.env.AUTOMACAO_DESLIGADA = "1";

const banco = await prepararBanco();
const { dadosCompletos, db, empresa, usuario } = await import("./apoio/dados.mjs");
const { perfilDoRamo } = await import("../src/lib/empresas/perfis");
const { RAMOS } = await import("../src/lib/cadastro");
const { criarEmpresa } = await import("../src/lib/empresas/criar");
const { eventosDoUsuario } = await import("../src/lib/agenda");

const email = await ligarEmail();
let servidor: Awaited<ReturnType<typeof ligarServidor>> | undefined;
const texto = (html: string) => html.replace(/<!-- -->/g, "");

try {
  titulo("Perfil por ramo");
  for (const ramo of RAMOS) {
    const p = perfilDoRamo(ramo);
    const tipos = p.etapas.map((e) => e.tipo ?? "ABERTA");
    if (tipos.filter((t) => t === "GANHO").length !== 1 || tipos.filter((t) => t === "PERDIDO").length !== 1 || !tipos.includes("ABERTA")) {
      throw new Error(`funil do ramo ${ramo} sem uma etapa de ganho, uma de perda e alguma aberta`);
    }
    const etiquetas = new Set(p.etiquetas.map((e) => e.nome));
    if (p.opcoesBot.some((o) => o.etiqueta && !etiquetas.has(o.etiqueta))) throw new Error(`menu do ramo ${ramo} usa etiqueta que não existe`);
  }
  ok("todo ramo tem funil com uma etapa de ganho e uma de perda, e o menu só usa etiquetas que existem", true);
  ok("treinamento e educação ligam o módulo; os outros não", perfilDoRamo("Treinamento e segurança do trabalho").turmas && perfilDoRamo("Educação (escola, cursos)").turmas && !perfilDoRamo("Saúde (clínica, consultório)").turmas && !perfilDoRamo("Comércio e loja").turmas && !perfilDoRamo(null).turmas);
  const semTreino = RAMOS.filter((r) => !perfilDoRamo(r).turmas).flatMap((r) => [...perfilDoRamo(r).respostas.map((x) => x.texto), ...perfilDoRamo(r).opcoesBot.map((x) => `${x.rotulo} ${x.resposta}`)]);
  ok("ramos sem turmas não falam de treinamento, NR, reciclagem nem certificado", semTreino.every((t) => !/treinamento|NR \d|reciclagem|certificad/i.test(t)));

  titulo("Empresa nova recebe o perfil do ramo");
  const clinica = await criarEmpresa({ nome: "Clínica Ramo", ramo: "Saúde (clínica, consultório)", admin: { nome: "Admin Clínica", email: "admin@clinica-ramo.test" } });
  const escola = await criarEmpresa({ nome: "Escola Ramo", ramo: "Treinamento e segurança do trabalho", admin: { nome: "Admin Escola", email: "admin@escola-ramo.test" } });
  const [etapasClinica, respostasClinica, botClinica, respostasEscola] = await Promise.all([
    db.etapaFunil.findMany({ where: { organizacaoId: clinica.org.id }, orderBy: { ordem: "asc" } }),
    db.respostaRapida.findMany({ where: { organizacaoId: clinica.org.id } }),
    db.opcaoBot.findMany({ where: { organizacaoId: clinica.org.id }, include: { etiqueta: true } }),
    db.respostaRapida.findMany({ where: { organizacaoId: escola.org.id } }),
  ]);
  ok("clínica: módulo desligado e funil de clínica", !clinica.org.moduloTurmas && etapasClinica.map((e) => e.nome).join() === perfilDoRamo("Saúde (clínica, consultório)").etapas.map((e) => e.nome).join());
  ok("clínica: respostas e menu automático sem treinamento, com etiquetas ligadas", respostasClinica.every((r) => !/NR \d|treinamento/i.test(r.texto)) && botClinica.length > 0 && botClinica.some((o) => o.etiqueta));
  ok("escola de treinamento: módulo ligado e respostas de treinamento", escola.org.moduloTurmas && respostasEscola.some((r) => /NR 35/.test(r.texto)));
  const viaScript = await criarEmpresa({ nome: "Sem Ramo", admin: { nome: "Admin Sem Ramo", email: "admin@sem-ramo.test" } });
  ok("sem ramo (script): o módulo fica ligado, como antes", viaScript.org.moduloTurmas);

  titulo("Servidor: módulo ligado x desligado");
  const { org: orgL, admin: adminL } = await empresa("Empresa Ligada");
  const { org: orgD, admin: adminD } = await empresa("Empresa Desligada");
  await db.organizacao.update({ where: { id: orgD.id }, data: { moduloTurmas: false } });
  const L = await dadosCompletos(orgL.id, "LIGADA");
  const D = await dadosCompletos(orgD.id, "DESLIGADA");
  const instrutorD = await usuario(orgD.id, "INSTRUTOR");
  const gestorD = await usuario(orgD.id, "GESTOR");

  servidor = await ligarServidor(email.env);
  const { base } = servidor;
  const { chamar } = criarChamador(base);
  const cookieL = await cookieDe(db, adminL.id);
  const cookieD = await cookieDe(db, adminD.id);
  const cookieInstrutorD = await cookieDe(db, instrutorD.id);
  const cookieGestorD = await cookieDe(db, gestorD.id);
  const abrir = async (caminho: string, cookie: string) => {
    const r = await pagina(base, caminho, cookie);
    if (r.status !== 200) throw new Error(`${caminho}: status ${r.status}`);
    return texto(r.html);
  };

  // Menu (todas as telas têm): o link de Turmas e o rótulo de Cursos.
  const painelL = await abrir("/", cookieL);
  const painelD = await abrir("/", cookieD);
  ok("menu: com o módulo, Turmas e Certificados aparecem", painelL.includes('href="/turmas"') && painelL.includes('href="/certificados"') && />Cursos</.test(painelL));
  ok("menu: sem o módulo, somem e Cursos vira Produtos e serviços", !painelD.includes('href="/turmas"') && !painelD.includes('href="/certificados"') && painelD.includes("Produtos e serviços"));
  ok("painel: com o módulo, próximas turmas e reciclagens", painelL.includes("Próximas turmas") && painelL.includes("Reciclagens a oferecer"));
  ok("painel: sem o módulo, nada de turmas e reciclagem", !painelD.includes("Próximas turmas") && !painelD.includes("Reciclagens a oferecer") && painelD.includes("Tarefas para hoje") && painelD.includes("Tarefa DESLIGADA"));

  for (const caminho of ["/turmas", "/turmas/nova", `/turmas/${D.turma.id}`, `/turmas/${D.turma.id}/editar`, "/certificados", `/certificados/${D.certificado.id}`]) {
    const html = await abrir(caminho, cookieD);
    if (!html.includes("Módulo desligado") || html.includes("Aluno DESLIGADA") || html.includes("Formado DESLIGADA")) throw new Error(`${caminho} abriu sem o módulo`);
  }
  ok("telas de turmas e certificados mostram o aviso, sem os dados (6 telas)", true);
  ok("a mesma tela abre com o módulo ligado (controle)", (await abrir(`/turmas/${L.turma.id}`, cookieL)).includes("Aluno LIGADA") && !(await abrir("/turmas", cookieL)).includes("Módulo desligado"));
  ok("aviso de módulo desligado: só o administrador vê o botão de ligar", (await abrir("/turmas", cookieD)).includes('href="/empresa"') && !(await abrir("/turmas", cookieGestorD)).includes('href="/empresa"'));

  const cursosD = await abrir("/cursos", cookieD);
  const cursosL = await abrir("/cursos", cookieL);
  ok("Produtos e serviços: sem carga horária, validade e turmas", cursosD.includes("Produtos e serviços") && cursosD.includes("Curso DESLIGADA") && !cursosD.includes("Carga horária") && !cursosD.includes("Validade"));
  ok("Cursos (com o módulo): com carga horária e validade", cursosL.includes("Carga horária") && cursosL.includes("Validade"));

  const relD = await abrir("/relatorios?aba=turmas", cookieD);
  ok("relatórios: sem a aba de turmas nem a planilha de certificados (e ?aba=turmas cai na primeira aba)", !relD.includes("Turmas e certificados") && !relD.includes("certificados.csv") && relD.includes("Tempo de resposta"));
  ok("relatórios: com o módulo, a aba aparece", (await abrir("/relatorios?aba=turmas", cookieL)).includes("Certificados emitidos"));
  ok("planilha de certificados: 404 sem o módulo, 200 com ele", (await pagina(base, "/api/exportar/certificados.csv", cookieD)).status === 404 && (await pagina(base, "/api/exportar/certificados.csv", cookieL)).status === 200);

  const campD = await abrir("/campanhas", cookieD);
  ok("campanhas: sem a seção de reciclagem", !campD.includes("Configurar reciclagem") && (await abrir("/campanhas", cookieL)).includes("Configurar reciclagem"));
  const integD = await abrir("/integracoes", cookieD);
  ok("webhooks: sem o evento Certificado emitido", !integD.includes("certificado.emitido") && (await abrir("/integracoes", cookieL)).includes("certificado.emitido"));
  const fichaD = await abrir(`/clientes/${D.cliente.id}`, cookieD);
  ok("ficha do cliente: sem a seção Certificados nem Agendar turma", !fichaD.includes(">Certificados<") && !fichaD.includes("Agendar turma") && (await abrir(`/clientes/${L.cliente.id}`, cookieL)).includes("Agendar turma"));

  const agendaD = await eventosDoUsuario({ id: adminD.id, papel: "ADMIN", organizacaoId: orgD.id, organizacao: { moduloTurmas: false } }, base);
  const agendaL = await eventosDoUsuario({ id: adminL.id, papel: "ADMIN", organizacaoId: orgL.id, organizacao: { moduloTurmas: true } }, base);
  ok("agenda: sem turmas quando o módulo está desligado", !agendaD.some((e) => e.uid.startsWith("turma-")) && agendaL.some((e) => e.uid.startsWith("turma-")));

  titulo("Gravações barradas sem o módulo");
  const antes = await db.turma.findUniqueOrThrow({ where: { id: D.turma.id } });
  const matAntes = await db.matricula.findUniqueOrThrow({ where: { id: D.matricula.id } });
  const tentativas = [
    await chamar("turmas.alterarStatusTurma", [D.turma.id, "CANCELADA"], { cookie: cookieInstrutorD }),
    await chamar("turmas.marcarPresenca", [D.matricula.id, !matAntes.presente], { cookie: cookieD }),
    await chamar("turmas.definirResultado", [D.matricula.id, false], { cookie: cookieD }),
    await chamar("turmas.concluirTurma", [D.turma.id], { cookie: cookieD }),
    await chamar("campanhas.prepararCampanhaReciclagem", [], { cookie: cookieD }),
  ];
  const depois = await db.turma.findUniqueOrThrow({ where: { id: D.turma.id } });
  const matDepois = await db.matricula.findUniqueOrThrow({ where: { id: D.matricula.id } });
  ok("turmas, presença, resultado, conclusão e reciclagem: nada muda", tentativas.every((t) => t.falhou) && depois.status === antes.status && matDepois.presente === matAntes.presente && matDepois.aprovado === matAntes.aprovado && (await db.campanha.count({ where: { organizacaoId: orgD.id, tipo: "RECICLAGEM" } })) === 0);
  const salvar = await chamar("campanhas.salvarReciclagem", [null, form({ reciclagemDias: "30", reciclagemTexto: "x" })], { cookie: cookieD });
  ok("configurar reciclagem: recusado com aviso", (salvar.valor as { erro?: string })?.erro?.includes("desligado"));
  const controle = await chamar("turmas.marcarPresenca", [L.matricula.id, true], { cookie: cookieL });
  ok("a mesma gravação funciona com o módulo ligado (controle)", !controle.falhou && (await db.matricula.findUniqueOrThrow({ where: { id: L.matricula.id } })).presente === true);

  titulo("Ligar e desligar (tela Empresa)");
  ok("tela Empresa: o administrador vê o botão de ligar", (await abrir("/empresa", cookieD)).includes("Ligar o módulo"));
  const doGestor = await chamar("empresa.definirModuloTurmas", [true], { cookie: cookieGestorD });
  ok("gestor não liga o módulo", (doGestor.redirecionou ?? "").includes("sem-permissao") && !(await db.organizacao.findUniqueOrThrow({ where: { id: orgD.id } })).moduloTurmas);
  const contagem = async () => [await db.turma.count({ where: { organizacaoId: orgD.id } }), await db.matricula.count({ where: { turma: { organizacaoId: orgD.id } } })].join();
  const antesDeLigar = await contagem();
  await chamar("empresa.definirModuloTurmas", [true], { cookie: cookieD });
  ok("o administrador liga, e as turmas guardadas voltam a aparecer", (await abrir("/turmas", cookieD)).includes("Curso DESLIGADA") && (await contagem()) === antesDeLigar);
  await chamar("empresa.definirModuloTurmas", [false], { cookie: cookieD });
  ok("desligar de novo não apaga nada", (await contagem()) === antesDeLigar && !(await db.organizacao.findUniqueOrThrow({ where: { id: orgD.id } })).moduloTurmas);

  console.log(`\n${totalPassou()} verificações passaram.`);
} finally {
  await servidor?.desligar();
  await email.fechar();
  await db.$disconnect();
  await banco.apagar();
  console.log("Servidor desligado e banco de teste apagado.");
}

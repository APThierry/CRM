// Teste da Fase F4 (painel do dono do sistema).
//
// Num banco descartável (criado e apagado aqui; não toca no banco do CRM), liga o CRM
// compilado com DONO_EMAILS e uma Evolution API de mentira, e confere pelo servidor:
// - só o dono vê o painel, o link e a exportação (para os outros: 404);
// - nenhuma ação funciona para quem não é dono, nem para um administrador;
// - suspender, ativar, prorrogar o teste e liberar campanhas mudam a empresa certa,
//   e ficam registradas;
// - a exportação traz os dados da empresa e nenhum segredo;
// - apagar exige o identificador, nunca apaga a própria empresa, e apaga banco,
//   arquivos e a instância do WhatsApp só da empresa escolhida.
//
// Uso (com o banco local ligado e o build atual):
//   npm run build
//   npx tsx --conditions=react-server scripts/testar-dono.mts
import "dotenv/config";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { conferirBuild, cookieDe, criarChamador, form, ligarEmail, ligarEvolution, ligarServidor, ok, pagina, prepararBanco, titulo, totalPassou } from "./apoio/ambiente-teste.mjs";

conferirBuild();
process.env.WHATSAPP_SIMULAR_ENVIO = "1";
process.env.AUTOMACAO_DESLIGADA = "1";

const banco = await prepararBanco();
const { dadosCompletos, db, empresa, usuario } = await import("./apoio/dados.mjs");

const email = await ligarEmail();
const evolution = await ligarEvolution();
let servidor: Awaited<ReturnType<typeof ligarServidor>> | undefined;
const texto = (html: string) => html.replace(/<!-- -->/g, "");

try {
  const { org: casa, admin: dono } = await empresa("Empresa do Dono");
  const { org: alvo, admin: adminAlvo } = await empresa("Empresa Alvo", { aprovada: false });
  const { org: vizinha, admin: adminVizinha } = await empresa("Empresa Vizinha");
  const dadosAlvo = await dadosCompletos(alvo.id, "ALVO");
  const dadosVizinha = await dadosCompletos(vizinha.id, "VIZINHA");
  const gestorCasa = await usuario(casa.id, "GESTOR");
  // Instâncias do WhatsApp na Evolution de mentira.
  const instancia = async (id: string) => (await db.configuracaoWhatsapp.findUniqueOrThrow({ where: { organizacaoId: id } })).instancia!;
  for (const o of [alvo, vizinha]) evolution.instancias.set(await instancia(o.id), { estado: "open" });

  servidor = await ligarServidor({ ...email.env, DONO_EMAILS: ` ${dono.email.toUpperCase()} , outra-pessoa@x.test`, EVOLUTION_API_URL: evolution.url, EVOLUTION_API_KEY: "chave-de-teste" });
  const { base, pasta } = servidor;
  // Arquivos de mídia das duas empresas (o apagar só pode levar os da alvo).
  for (const o of [alvo, vizinha]) {
    mkdirSync(join(pasta, o.id, "2026-11"), { recursive: true });
    writeFileSync(join(pasta, o.id, "2026-11", "foto.jpg"), "x");
  }
  const { chamar } = criarChamador(base);
  const cookieDono = await cookieDe(db, dono.id);
  const cookieAdminAlvo = await cookieDe(db, adminAlvo.id);
  const cookieGestorCasa = await cookieDe(db, gestorCasa.id);
  const cookieAdminVizinha = await cookieDe(db, adminVizinha.id);
  const ler = (id: string) => db.organizacao.findUnique({ where: { id } });

  titulo("Quem vê o painel");
  const painel = await pagina(base, "/dono", cookieDono);
  const html = texto(painel.html);
  ok("o dono abre o painel e vê todas as empresas (e-mail na lista sem diferença de maiúsculas e espaços)", painel.status === 200 && ["Empresa do Dono", "Empresa Alvo", "Empresa Vizinha"].every((n) => html.includes(n)));
  ok("o painel mostra o uso de cada empresa", html.includes("Mensagens no mês") && html.includes("Usuários ativos") && html.includes("campanhas bloqueadas"));
  ok("o dono tem o link no menu", texto((await pagina(base, "/", cookieDono)).html).includes("Painel do dono"));
  for (const [nome, cookie] of [["administrador de outra empresa", cookieAdminAlvo], ["gestor da empresa do dono", cookieGestorCasa]] as const) {
    const r = await pagina(base, "/dono", cookie);
    ok(`${nome}: o painel não existe e não aparece no menu`, !texto(r.html).includes("Empresa Vizinha") && !texto(r.html).includes("Registro das ações") && !texto((await pagina(base, "/", cookie)).html).includes("Painel do dono"));
  }
  ok("sem login: vai para a tela de entrada", (await pagina(base, "/dono")).status === 307);
  ok("exportação: 404 para quem não é dono e sem login", (await pagina(base, `/api/dono/exportar/${alvo.id}`, cookieAdminAlvo)).status === 404 && (await pagina(base, `/api/dono/exportar/${alvo.id}`)).status === 404);

  titulo("Ações barradas para quem não é dono");
  const antes = JSON.stringify(await ler(alvo.id));
  const tentativas = [
    await chamar("dono.suspenderEmpresa", [alvo.id], { cookie: cookieAdminAlvo }),
    await chamar("dono.ativarEmpresa", [alvo.id], { cookie: cookieAdminVizinha }),
    await chamar("dono.definirCampanhas", [alvo.id, true], { cookie: cookieAdminAlvo }),
    await chamar("dono.prorrogarTeste", [alvo.id, form({ dias: "300" })], { cookie: cookieGestorCasa }),
    await chamar("dono.apagarEmpresa", [alvo.id, null, form({ confirmacao: alvo.slug })], { cookie: cookieAdminVizinha }),
  ];
  ok("suspender, ativar, campanhas, prorrogar e apagar: nada muda (5 tentativas)", tentativas.every((t) => t.falhou || t.status === 404) && JSON.stringify(await ler(alvo.id)) === antes && (await db.registroDono.count()) === 0);

  titulo("Ações do dono");
  await chamar("dono.definirCampanhas", [alvo.id, true], { cookie: cookieDono });
  ok("libera as campanhas", (await ler(alvo.id))!.campanhasLiberadas);
  const testeAntes = (await ler(alvo.id))!.testeAte!.getTime();
  await chamar("dono.prorrogarTeste", [alvo.id, form({ dias: "10" })], { cookie: cookieDono });
  const prorrogada = (await ler(alvo.id))!;
  ok("prorroga o teste a partir do fim atual", prorrogada.situacao === "EM_TESTE" && Math.round((prorrogada.testeAte!.getTime() - testeAntes) / 86_400_000) === 10);
  ok("prorrogar com dias inválidos não muda nada", (await chamar("dono.prorrogarTeste", [alvo.id, form({ dias: "0" })], { cookie: cookieDono })).falhou && (await ler(alvo.id))!.testeAte!.getTime() === prorrogada.testeAte!.getTime());
  await chamar("dono.suspenderEmpresa", [alvo.id], { cookie: cookieDono });
  ok("suspende: a empresa sai do ar na hora", (await ler(alvo.id))!.situacao === "SUSPENSA" && (await pagina(base, "/api/exportar/clientes.csv", cookieAdminAlvo)).status === 401);
  ok("não suspende a própria empresa", (await chamar("dono.suspenderEmpresa", [casa.id], { cookie: cookieDono })).falhou && (await ler(casa.id))!.situacao === "ATIVA");
  await chamar("dono.ativarEmpresa", [alvo.id], { cookie: cookieDono });
  ok("ativa: volta a entrar", (await ler(alvo.id))!.situacao === "ATIVA" && (await pagina(base, "/api/exportar/clientes.csv", cookieAdminAlvo)).status === 200);
  ok("a vizinha não foi tocada", (await ler(vizinha.id))!.situacao === "ATIVA" && (await ler(vizinha.id))!.campanhasLiberadas);
  const registros = await db.registroDono.findMany({ orderBy: { criadoEm: "asc" } });
  ok("cada ação ficou registrada com quem fez", registros.map((r) => r.acao).join() === "liberou as campanhas,prorrogou o teste,suspendeu,ativou" && registros.every((r) => r.donoEmail === dono.email && r.organizacaoId === alvo.id));

  titulo("Exportar");
  const exp = await pagina(base, `/api/dono/exportar/${alvo.id}`, cookieDono);
  const json = JSON.parse(exp.html);
  ok("traz os dados da empresa", exp.status === 200 && json.empresa.id === alvo.id && json.clientes.some((c: { nome: string }) => c.nome === "Cliente ALVO") && json.mensagens.length > 0 && json.matriculas.length > 0);
  ok("nada da vizinha", !exp.html.includes("VIZINHA") && !exp.html.includes(vizinha.id));
  ok("sem segredos (senha, códigos, segredo do webhook)", !/senhaHash|tokenHash|agendaTokenHash|segredo-ALVO|apiToken/.test(exp.html) && json.usuarios.every((u: Record<string, unknown>) => !("senhaHash" in u)));
  ok("a exportação ficou registrada", (await db.registroDono.findFirst({ where: { acao: "exportou os dados", organizacaoId: alvo.id } })) !== null);

  titulo("Apagar");
  const errado = await chamar("dono.apagarEmpresa", [alvo.id, null, form({ confirmacao: "outra-coisa" })], { cookie: cookieDono });
  ok("sem digitar o identificador certo, não apaga", (errado.valor as { erro?: string })?.erro?.includes(alvo.slug) && (await ler(alvo.id)) !== null);
  const propria = await chamar("dono.apagarEmpresa", [casa.id, null, form({ confirmacao: casa.slug })], { cookie: cookieDono });
  ok("nunca apaga a própria empresa", (propria.valor as { erro?: string })?.erro?.includes("própria") && (await ler(casa.id)) !== null);
  const instAlvo = await instancia(alvo.id);
  const instVizinha = await instancia(vizinha.id);
  const apagou = await chamar("dono.apagarEmpresa", [alvo.id, null, form({ confirmacao: alvo.slug })], { cookie: cookieDono });
  ok("apaga a empresa e tudo dela no banco", apagou.redirecionou?.startsWith("/dono") && (await ler(alvo.id)) === null && (await db.cliente.count({ where: { organizacaoId: alvo.id } })) === 0 && (await db.usuario.count({ where: { organizacaoId: alvo.id } })) === 0 && (await db.matricula.count({ where: { id: dadosAlvo.matricula.id } })) === 0);
  ok("apaga a pasta de arquivos dela, e só a dela", !existsSync(join(pasta, alvo.id)) && existsSync(join(pasta, vizinha.id, "2026-11", "foto.jpg")));
  ok("apaga a instância dela na Evolution, e só a dela", evolution.pedidos.some((p) => p.metodo === "DELETE" && p.caminho === `/instance/delete/${instAlvo}`) && !evolution.pedidos.some((p) => p.caminho.includes(instVizinha) && p.metodo === "DELETE"));
  ok("a vizinha continua inteira", (await db.cliente.count({ where: { id: dadosVizinha.cliente.id } })) === 1 && (await ler(vizinha.id)) !== null);
  const ultimo = await db.registroDono.findFirst({ where: { acao: "apagou" } });
  ok("o registro sobrevive à empresa apagada", ultimo?.organizacaoNome === "Empresa Alvo" && texto((await pagina(base, "/dono", cookieDono)).html).includes("apagou"));

  console.log(`\n${totalPassou()} verificações passaram.`);
} finally {
  await servidor?.desligar();
  await evolution.fechar();
  await email.fechar();
  await db.$disconnect();
  await banco.apagar();
  console.log("Servidor desligado e banco de teste apagado.");
}

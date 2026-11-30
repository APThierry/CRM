// Teste do Radar e do follow-up por etapa do funil.
//
// Num banco descartável (criado e apagado aqui; não toca no banco do CRM):
// - o motor (src/lib/automacao/followup-etapa.ts) só põe o follow-up na fila quando o
//   negócio está parado na etapa E a conversa está quieta, uma vez por entrada na etapa,
//   respeitando quem pediu para sair, a fila da conversa, empresa suspensa, etapas
//   ganhas/perdidas, o horário de atendimento e as outras empresas;
// - o relógio envia a mensagem com as variáveis preenchidas;
// - pelo servidor compilado: a tela Radar mostra o certo para cada um, só gestor muda o
//   follow-up de uma etapa (e só das etapas da própria empresa), e mover o negócio
//   recomeça a contagem.
//
// Uso (com o banco local ligado e o build atual):
//   npm run build
//   npx tsx --conditions=react-server scripts/testar-radar.mts
import "dotenv/config";
import { conferirBuild, cookieDe, criarChamador, form, ligarServidor, ok, pagina, prepararBanco, titulo, totalPassou } from "./apoio/ambiente-teste.mjs";

conferirBuild();
process.env.WHATSAPP_SIMULAR_ENVIO = "1";
process.env.AUTOMACAO_DESLIGADA = "1";

const banco = await prepararBanco();
const { conversa, dadosCompletos, db, empresa, usuario } = await import("./apoio/dados.mjs");
const { processarFollowupEtapas } = await import("../src/lib/automacao/followup-etapa");
const { processarAgendadas } = await import("../src/lib/automacao/relogio");

let servidor: Awaited<ReturnType<typeof ligarServidor>> | undefined;
const DIA = 86_400_000;
const atras = (ms: number) => new Date(Date.now() - ms);
const texto = (html: string) => html.replace(/<!-- -->/g, "");

try {
  const { org: a, admin: adminA } = await empresa("Empresa Radar A");
  const { org: b } = await empresa("Empresa Radar B");
  const dA = await dadosCompletos(a.id, "RADAR-A");
  const dB = await dadosCompletos(b.id, "RADAR-B");
  const orgs = [a.id, b.id];
  // A agendada de exemplo de dadosCompletos seguraria o follow-up: tira.
  await db.mensagemAgendada.deleteMany({ where: { organizacaoId: { in: orgs } } });
  const vendedor = await usuario(a.id, "VENDEDOR", "Vera Vendedora");
  await db.negocio.update({ where: { id: dA.negocio.id }, data: { responsavelId: vendedor.id, contatoId: dA.contato.id } });

  const etapaA = dA.etapas[0];
  const rodar = () => processarFollowupEtapas(new Date(), { apenas: orgs });
  const fila = (org: string) => db.mensagemAgendada.findMany({ where: { organizacaoId: org } });
  const negA = () => db.negocio.findUniqueOrThrow({ where: { id: dA.negocio.id } });

  titulo("Follow-up por etapa: quando sai");
  await db.negocio.update({ where: { id: dA.negocio.id }, data: { etapaDesde: atras(10 * DIA) } });
  await db.conversa.update({ where: { id: dA.conversa.id }, data: { ultimaEm: atras(10 * DIA), ultimaDirecao: "SAIDA" } });
  await rodar();
  ok("etapa sem follow-up configurado: nada", (await fila(a.id)).length === 0);

  await db.etapaFunil.update({ where: { id: etapaA.id }, data: { followupDias: 3, followupTexto: "Oi{, primeiro_nome}! Aqui é {atendente}, da {empresa}. Conseguiu ver a proposta?" } });
  await db.negocio.update({ where: { id: dA.negocio.id }, data: { etapaDesde: atras(1 * DIA) } });
  await rodar();
  ok("negócio na etapa há menos dias que o configurado: nada", (await fila(a.id)).length === 0);

  await db.negocio.update({ where: { id: dA.negocio.id }, data: { etapaDesde: atras(5 * DIA) } });
  await db.conversa.update({ where: { id: dA.conversa.id }, data: { ultimaEm: atras(3600_000) } });
  await rodar();
  ok("conversa ativa (mensagem há 1 h): espera, sem marcar o negócio", (await fila(a.id)).length === 0 && (await negA()).followupEm === null);

  await db.mensagemAgendada.create({ data: { organizacaoId: a.id, conversaId: dA.conversa.id, texto: "outra", enviarEm: new Date(Date.now() + DIA) } });
  await db.conversa.update({ where: { id: dA.conversa.id }, data: { ultimaEm: atras(5 * DIA) } });
  await rodar();
  ok("conversa com mensagem já esperando na fila: não empilha", (await fila(a.id)).length === 1 && (await negA()).followupEm === null);
  await db.mensagemAgendada.deleteMany({ where: { organizacaoId: a.id } });

  await db.organizacao.update({ where: { id: a.id }, data: { situacao: "SUSPENSA" } });
  await rodar();
  ok("empresa suspensa: nada", (await fila(a.id)).length === 0);
  await db.organizacao.update({ where: { id: a.id }, data: { situacao: "ATIVA" } });

  const r = await rodar();
  const [ag] = await fila(a.id);
  ok("parado há 5 dias e conversa quieta há 5 dias: vai para a fila", r.agendados === 1 && ag?.conversaId === dA.conversa.id && ag.status === "PENDENTE");
  ok("a mensagem leva a origem, o responsável e cancela se o cliente responder", ag?.origem === `follow-up: ${etapaA.nome}` && ag.usuarioId === vendedor.id && ag.cancelarSeResponder);
  ok("o negócio fica marcado", (await negA()).followupEm !== null);
  await rodar();
  ok("rodar de novo não repete", (await fila(a.id)).length === 1);
  ok("a outra empresa (sem follow-up configurado) não recebe nada", (await fila(b.id)).length === 0);

  await processarAgendadas(new Date(), { apenas: orgs, pausaMs: 0 });
  const enviada = await db.mensagemAgendada.findUniqueOrThrow({ where: { id: ag.id } });
  const saida = await db.mensagemWhatsapp.findFirst({ where: { conversaId: dA.conversa.id, direcao: "SAIDA" }, orderBy: { criadoEm: "desc" } });
  ok("o relógio envia, com as variáveis preenchidas", enviada.status === "ENVIADA" && saida?.conteudo.includes("Oi, Contato! Aqui é Vera, da Empresa Radar A.") === true);

  titulo("Follow-up por etapa: o que não sai");
  // Volta para a etapa (nova entrada): pode sair de novo, uma vez.
  await db.mensagemAgendada.deleteMany({ where: { organizacaoId: a.id } });
  await db.conversa.update({ where: { id: dA.conversa.id }, data: { ultimaEm: atras(5 * DIA) } });
  // O follow-up anterior foi na entrada passada (há 6 dias); entrou de novo há 4.
  await db.negocio.update({ where: { id: dA.negocio.id }, data: { followupEm: atras(6 * DIA), etapaDesde: atras(4 * DIA) } });
  await rodar();
  ok("entrou de novo na etapa: sai mais uma vez", (await fila(a.id)).length === 1);

  await db.mensagemAgendada.deleteMany({ where: { organizacaoId: a.id } });
  await db.negocio.update({ where: { id: dA.negocio.id }, data: { etapaDesde: atras(4 * DIA), followupEm: null } });
  await db.descadastro.create({ data: { organizacaoId: a.id, chave: dA.conversa.chave, telefone: dA.conversa.telefone, origem: "respondeu SAIR" } });
  await rodar();
  ok("quem pediu para sair não recebe (e o negócio fica marcado)", (await fila(a.id)).length === 0 && (await negA()).followupEm !== null);
  await db.descadastro.deleteMany({ where: { organizacaoId: a.id } });

  const ganho = dB.etapas.find((e) => e.tipo === "GANHO")!;
  await db.etapaFunil.update({ where: { id: ganho.id }, data: { followupDias: 1, followupTexto: "não pode sair" } });
  await db.negocio.update({ where: { id: dB.negocio.id }, data: { etapaId: ganho.id, etapaDesde: atras(5 * DIA) } });
  await db.conversa.update({ where: { id: dB.conversa.id }, data: { ultimaEm: atras(5 * DIA) } });
  await rodar();
  ok("etapa ganha (ou perdida): nunca", (await fila(b.id)).length === 0);

  // Horário de atendimento ligado e a empresa fechada agora: sai na próxima abertura.
  const fechado = Array.from({ length: 7 }, () => ({ aberto: false, inicio: "08:00", fim: "18:00" }));
  const hoje = new Date().getDay();
  fechado[(hoje + 2) % 7] = { aberto: true, inicio: "08:00", fim: "18:00" };
  await db.configuracaoAutomacao.update({ where: { organizacaoId: b.id }, data: { horarioAtivo: true, horarios: fechado } });
  const etapaB = dB.etapas[0];
  await db.etapaFunil.update({ where: { id: etapaB.id }, data: { followupDias: 2, followupTexto: "Oi" } });
  await db.negocio.update({ where: { id: dB.negocio.id }, data: { etapaId: etapaB.id, etapaDesde: atras(5 * DIA) } });
  await rodar();
  const [agB] = await fila(b.id);
  ok("empresa fechada: o follow-up é marcado para a próxima abertura", agB != null && agB.enviarEm.getTime() > Date.now() + DIA);

  titulo("Radar e configuração pelo servidor");
  // Conversas da A para o Radar.
  const esperando = await conversa(a.id, "Esperando Resposta");
  await db.conversa.update({ where: { id: esperando.id }, data: { ultimaDirecao: "ENTRADA", ultimaEm: atras(6 * 3600_000), ultimaTexto: "Alguém aí?" } });
  const sumido = await conversa(a.id, "Sumido Silva");
  await db.conversa.update({ where: { id: sumido.id }, data: { ultimaDirecao: "SAIDA", ultimaEm: atras(5 * DIA), atendenteId: vendedor.id } });
  const deOutro = await conversa(a.id, "Conversa De Outro");
  await db.conversa.update({ where: { id: deOutro.id }, data: { ultimaDirecao: "ENTRADA", ultimaEm: atras(6 * 3600_000), atendenteId: adminA.id } });
  const recente = await conversa(a.id, "Recente Agora");
  await db.conversa.update({ where: { id: recente.id }, data: { ultimaDirecao: "ENTRADA", ultimaEm: new Date() } });
  const daB = await conversa(b.id, "Cliente Da B");
  await db.conversa.update({ where: { id: daB.id }, data: { ultimaDirecao: "ENTRADA", ultimaEm: atras(6 * 3600_000) } });
  await db.negocio.update({ where: { id: dA.negocio.id }, data: { etapaDesde: atras(20 * DIA) } });

  servidor = await ligarServidor();
  const { base } = servidor;
  const { chamar } = criarChamador(base);
  const cookieAdmin = await cookieDe(db, adminA.id);
  const cookieVendedor = await cookieDe(db, vendedor.id);

  const radarAdmin = texto((await pagina(base, "/radar", cookieAdmin)).html);
  ok("admin: vê quem espera, quem sumiu e o negócio parado", ["Esperando Resposta", "Sumido Silva", "Conversa De Outro", "Negócio RADAR-A"].every((n) => radarAdmin.includes(n)));
  ok("conversa recente e conversa de outra empresa não aparecem", !radarAdmin.includes("Recente Agora") && !radarAdmin.includes("Cliente Da B") && !radarAdmin.includes("Negócio RADAR-B"));
  const radarVend = texto((await pagina(base, "/radar", cookieVendedor)).html);
  ok("vendedor: vê a fila e as dele, não a conversa de outro atendente", radarVend.includes("Esperando Resposta") && radarVend.includes("Sumido Silva") && !radarVend.includes("Conversa De Outro"));
  ok("filtro: só quem espera há mais de 24 h (ninguém)", !texto((await pagina(base, "/radar?espera=24", cookieAdmin)).html).includes("Esperando Resposta"));
  ok("o Radar está no menu", radarAdmin.includes('href="/radar"'));

  const etapa2 = dA.etapas[1];
  const doVendedor = await chamar("automacao.salvarFollowupEtapa", [etapa2.id, null, form({ dias: "4", texto: "x" })], { cookie: cookieVendedor });
  ok("vendedor não muda o follow-up", doVendedor.falhou && (await db.etapaFunil.findUniqueOrThrow({ where: { id: etapa2.id } })).followupDias === null);
  const salvou = await chamar("automacao.salvarFollowupEtapa", [etapa2.id, null, form({ dias: "4", texto: "Oi {primeiro_nome}" })], { cookie: cookieAdmin });
  const e2 = await db.etapaFunil.findUniqueOrThrow({ where: { id: etapa2.id } });
  ok("admin liga o follow-up da etapa", (salvou.valor as { ok?: string })?.ok !== undefined && e2.followupDias === 4 && e2.followupTexto === "Oi {primeiro_nome}");
  const semTexto = await chamar("automacao.salvarFollowupEtapa", [etapa2.id, null, form({ dias: "4", texto: "" })], { cookie: cookieAdmin });
  ok("dias sem mensagem: recusa", (semTexto.valor as { erro?: string })?.erro !== undefined);
  await chamar("automacao.salvarFollowupEtapa", [etapa2.id, null, form({ dias: "", texto: "" })], { cookie: cookieAdmin });
  ok("dias vazio desliga", (await db.etapaFunil.findUniqueOrThrow({ where: { id: etapa2.id } })).followupDias === null);
  const antesB = JSON.stringify(await db.etapaFunil.findUniqueOrThrow({ where: { id: etapaB.id } }));
  const outra = await chamar("automacao.salvarFollowupEtapa", [etapaB.id, null, form({ dias: "9", texto: "invasão" })], { cookie: cookieAdmin });
  ok("etapa de outra empresa: recusa e nada muda", (outra.valor as { erro?: string })?.erro !== undefined && JSON.stringify(await db.etapaFunil.findUniqueOrThrow({ where: { id: etapaB.id } })) === antesB);
  ok("a tela Automação mostra a seção", texto((await pagina(base, "/automacao", cookieAdmin)).html).includes("Follow-up por etapa do funil"));

  const antesMover = (await negA()).etapaDesde.getTime();
  await chamar("funil.moverNegocio", [dA.negocio.id, etapaA.id], { cookie: cookieAdmin });
  ok("mover para a mesma etapa não recomeça a contagem", (await negA()).etapaDesde.getTime() === antesMover);
  await chamar("funil.moverNegocio", [dA.negocio.id, etapa2.id], { cookie: cookieAdmin });
  ok("mudar de etapa recomeça a contagem", Date.now() - (await negA()).etapaDesde.getTime() < 60_000);

  console.log(`\n${totalPassou()} verificações passaram.`);
} finally {
  await servidor?.desligar();
  await db.$disconnect();
  await banco.apagar();
  console.log("Servidor desligado e banco de teste apagado.");
}

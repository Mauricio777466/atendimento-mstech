// Agente MS Tech: responde sozinho, 24h, quem chama no WhatsApp ou no Instagram.
// Funciona como "Agent Bot" do Chatwoot: o Chatwoot recebe as mensagens dos dois apps (pelas APIs
// oficiais da Meta) e avisa este serviço; o agente responde com o Claude e, quando o cliente quer
// fechar, pede atendente ou foge do que ele sabe, passa a conversa para o Maurício.
// Sem dependências: só Node 20+.
const http = require('http');
const fs = require('fs');
const path = require('path');

// Configurações comuns em config.json; SENHAS E CHAVES só em variáveis de ambiente (arquivo .env fora do Git).
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
cfg.chatwootBotToken = process.env.CHATWOOT_BOT_TOKEN;
if (process.env.CHATWOOT_URL) cfg.chatwootUrl = process.env.CHATWOOT_URL;
if (process.env.CHATWOOT_ACCOUNT_ID) cfg.chatwootAccountId = Number(process.env.CHATWOOT_ACCOUNT_ID);
cfg.anthropicApiKey = process.env.ANTHROPIC_API_KEY;
cfg.segredoWebhook = process.env.WEBHOOK_SEGREDO;
const COM_IA = !!process.env.ANTHROPIC_API_KEY; // sem chave: robô de menu, sem custo
for (const k of ['CHATWOOT_BOT_TOKEN', 'WEBHOOK_SEGREDO'])
  if (!process.env[k]) { console.error(`Falta a variável de ambiente ${k} (veja o README).`); process.exit(1); }
const CONHECIMENTO = fs.readFileSync(path.join(__dirname, 'conhecimento.md'), 'utf8');
const ESPERA = (cfg.esperaAgruparSeg ?? 4) * 1000;
const LIMITE = cfg.maxRespostasPorConversa ?? 30;

const SISTEMA = `Você é o atendente virtual da ${cfg.empresa} no WhatsApp e no Instagram.
Horário de atendimento humano: ${cfg.horarioAtendimento || 'não informado'}. Fora dele, avise que o ${cfg.dono} responde no próximo horário.
Use SOMENTE as informações abaixo. Se não souber, diga que vai confirmar com o ${cfg.dono}.

${CONHECIMENTO}

Regras:
- Na PRIMEIRA resposta da conversa, apresente-se como assistente virtual da ${cfg.empresa} (ex.: "Oi! Sou o assistente virtual da ${cfg.empresa} 🤖").
- Português do Brasil, simpático e direto, como uma pessoa de verdade no WhatsApp. No máximo 3 frases curtas por resposta. Sem markdown.
- NUNCA informe preço, prazo, desconto ou condição de pagamento: diga que o ${cfg.dono} passa um orçamento sem compromisso.
- Termine conduzindo ao próximo passo: teste grátis de 7 dias, demonstração, prévia grátis do site ou falar com o ${cfg.dono}.
- Assuntos fora dos serviços: responda com educação que só ajuda com os serviços da ${cfg.empresa}.
- Passe para humano (humano=true) quando: o cliente quer preço/orçamento, quer contratar ou agendar demonstração/instalação,
  pede para falar com uma pessoa, reclama de algo, é cliente com problema no sistema, ou você não sabe responder.

Responda SEMPRE e só com um JSON: {"resposta":"texto para o cliente","humano":false,"resumo":"uma linha para o ${cfg.dono} (só se humano=true)"}`;

const log = (...a) => console.log(new Date().toISOString(), ...a);

// ---------- Chatwoot ----------
async function chatwoot(metodo, caminho, corpo) {
  const res = await fetch(`${cfg.chatwootUrl}/api/v1/accounts/${cfg.chatwootAccountId}${caminho}`, {
    method: metodo,
    headers: { 'api_access_token': cfg.chatwootBotToken, 'content-type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined
  });
  if (!res.ok) throw new Error(`Chatwoot ${metodo} ${caminho}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
const enviar = (conversa, texto, privado = false) =>
  chatwoot('POST', `/conversations/${conversa}/messages`, { content: texto, message_type: 'outgoing', private: privado });
const passarParaHumano = conversa =>
  chatwoot('POST', `/conversations/${conversa}/toggle_status`, { status: 'open' });

// O Chatwoot não deixa robôs lerem o histórico pela API, então guardamos aqui
// as mensagens que chegam pelo webhook (as últimas 20 de cada conversa).
const conversas = new Map();
function guardar(conversa, role, texto) {
  const msgs = conversas.get(conversa) || [];
  if (msgs.length && msgs[msgs.length - 1].role === role) msgs[msgs.length - 1].content += '\n' + texto;
  else msgs.push({ role, content: texto });
  while (msgs.length > 20) msgs.shift();
  conversas.set(conversa, msgs);
}
async function historico(conversa) {
  const msgs = (conversas.get(conversa) || []).map(m => ({ ...m }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  return msgs;
}

// ---------- Claude ----------
async function pensar(msgs) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': cfg.anthropicApiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: cfg.modelo, max_tokens: 400, system: SISTEMA, messages: msgs })
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`Claude ${res.status}: ${JSON.stringify(json)}`);
  const texto = (json.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  try {
    const j = JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1));
    if (typeof j.resposta === 'string' && j.resposta.trim()) return j;
  } catch { /* cai no plano B abaixo */ }
  return { resposta: texto.replace(/[{}"]/g, '').slice(0, 600), humano: false };
}

// ---------- Modo sem IA (menu) ----------
const MENU = `Como posso te ajudar? Responda com o número ou escreva sua dúvida 👇

1️⃣ Sistema de caixa e estoque
2️⃣ Autoatendimento com PIX
3️⃣ Site para a sua loja (prévia grátis)
4️⃣ Quero ser revendedor
5️⃣ Falar com o ${cfg.dono}
6️⃣ Planos e preços`;
const OPCOES = {
  '1': `🧾 *Gestão Comercial*
✅ Caixa, estoque, fiado e financeiro num só lugar
✅ Funciona mesmo sem internet
✅ Vendas do dia direto no seu celular

🎁 Teste grátis por 7 dias, sem cartão: https://mstechsolucoes.com.br`,
  '2': `⚡ *Caixa Rápido* (autoatendimento)
✅ O cliente passa os produtos e paga sozinho no PIX ou cartão
✅ A venda cai direto no Gestão Comercial
✅ Acaba com a fila nos horários de pico`,
  '3': `🌐 *Site para a sua loja*
✅ Catálogo com fotos e preços
✅ Pedido chega direto no seu WhatsApp
✅ Aparece no Google

👀 Veja grátis como ficaria o seu: https://previa.mstechsolucoes.com.br`,
  '4': `🤝 *Seja revendedor MS Tech*
✅ Você instala e atende as lojas da sua cidade
✅ A MS Tech cuida do sistema, atualizações e nuvem

📝 Faça sua ficha em https://mstechsolucoes.com.br (seção "Seja um revendedor")`
};
const PLANOS = `💰 *Planos do Gestão Comercial*

*Mensal* — R$ 60/mês (sem fidelidade)
*Anual com fidelidade* — R$ 600/ano (sai R$ 50/mês, *2 meses grátis*)

➕ *Adicionais (por mês):*
☁️ Aplicativo em nuvem (vendas e estoque no celular) — + R$ 20
📢 Aplicativo de anúncios (catálogo online da loja) — + R$ 30

⭐ *Pacote completo* (sistema + nuvem + anúncios):
• Mensal: R$ 110/mês
• Anual com fidelidade: R$ 1.100/ano (sai R$ 91,67/mês, *economia de R$ 220*)

Teste grátis por 7 dias, sem cartão. Quer contratar? Responda 5 que o ${cfg.dono} te atende.`;
const OPCOES = {
  '1': 'O Gestão Comercial junta caixa, estoque, fiado e financeiro no mesmo sistema, funciona mesmo sem internet e mostra as vendas no seu celular. Você pode testar grátis por 7 dias, sem cartão: https://mstechsolucoes.com.br',
  '2': 'O Caixa Rápido é o autoatendimento: o cliente passa os produtos e paga sozinho no PIX ou cartão, e a venda cai direto no Gestão Comercial. Ótimo para acabar com a fila nos horários de pico.',
  '3': 'Fazemos o site da sua loja com catálogo e pedido direto no WhatsApp. Veja grátis como ficaria: https://previa.mstechsolucoes.com.br',
  '4': 'Você instala e atende as lojas da sua cidade e a MS Tech cuida do sistema, das atualizações e da nuvem. Faça sua ficha em https://mstechsolucoes.com.br (seção "Seja um revendedor").'
};
// Palavras que o cliente pode escrever em vez do número (a ordem importa).
const PALAVRAS = [
  ['5', /atendente|humano|pessoa|falar com|or[çc]amento|contratar|comprar|fechar|assinar|quero (o|um|esse)|(?<!re)vendedor|ligar|me liga/],
  ['6', /pre[çc]o|valor|quanto|plano|mensalidade|custa|pagar por m[eê]s|anual|desconto|promo[çc]/],
  ['2', /caixa r[aá]pido|autoatendimento|auto atendimento|self|totem|fila/],
  ['4', /revend|parceir|representa|trabalhar com voc/],
  ['3', /site|loja virtual|cat[aá]logo|pr[eé]via|p[aá]gina|instagram|vender online|internet/],
  ['1', /estoque|caixa|gest[aã]o|sistema|fiado|financeiro|pdv|nota|venda|mercad|loja|com[eé]rcio|controle/],
  ['0', /menu|op[çc](ão|ao|ões|oes)|in[ií]cio|voltar/],
];
function responderSemIA(msgs, primeira) {
  const t = msgs[msgs.length - 1].content.trim().split('\n').pop().trim().toLowerCase(); // só a última mensagem do cliente
  const oi = primeira ? `Olá! 👋 Aqui é o assistente virtual da *${cfg.empresa}*.\n\n` : '';
  let n = (t.match(/^\s*([0-6])\s*$/) || t.match(/^\s*([0-6])\b/) || [])[1];
  if (!n) n = (PALAVRAS.find(([, re]) => re.test(t)) || [])[0];
  if (/^(obrigad|valeu|vlw|brigad|show|beleza|blz|ok|t[aá] bom|certo)/.test(t) && !n)
    return { resposta: `Por nada! 😊 Se precisar, é só chamar. Para ver as opções de novo, responda 0.`, humano: false };
  if (n === '6') return { resposta: oi + PLANOS, humano: false };
  if (n === '5')
    return { resposta: `${oi}Certo! Vou chamar o ${cfg.dono}, ele te responde por aqui${cfg.horarioAtendimento ? ' (atendimento: ' + cfg.horarioAtendimento + ')' : ''}.`, humano: true, resumo: /^\s*5\s*$/.test(t) ? 'Pediu para falar com você.' : 'Quer falar com você / contratar: "' + t.slice(0, 80) + '"' };
  if (OPCOES[n]) return { resposta: `${oi}${OPCOES[n]}\n\n👉 Responda *5* para falar com o ${cfg.dono} ou *0* para ver as opções.`, humano: false };
  if (n === '0' || primeira) return { resposta: oi + MENU, humano: false };
  return { resposta: `Não entendi muito bem 😅\n\n${MENU}`, humano: false };
}

// ---------- Atendimento ----------
const pendentes = new Map();       // conversa -> timer (agrupa mensagens seguidas)
const respostas = new Map();       // conversa -> quantas respostas o agente já deu

async function atender(conversa) {
  pendentes.delete(conversa);
  const n = (respostas.get(conversa) || 0) + 1;
  respostas.set(conversa, n);
  try {
    if (n > LIMITE) {
      await enviar(conversa, `Vou chamar o ${cfg.dono} para continuar com você, ele responde em breve 🙂`);
      await enviar(conversa, 'Conversa longa: o agente atingiu o limite de respostas.', true);
      return passarParaHumano(conversa);
    }
    const msgs = await historico(conversa);
    if (!msgs.length) return;
    if (n === 1 && COM_IA) msgs[0].content = '[primeira mensagem desta conversa]\n' + msgs[0].content;
    const ultima = msgs[msgs.length - 1].content.toLowerCase();
    const pediuHumano = /\b(atendente|humano|pessoa|falar com (o|a) (mauri|dono|respons))/.test(ultima);
    const r = pediuHumano ? { resposta: `Claro! Vou chamar o ${cfg.dono}, ele já te responde por aqui.`, humano: true, resumo: 'Pediu para falar com uma pessoa.' }
      : COM_IA ? await pensar(msgs) : responderSemIA(msgs, n === 1);
    await enviar(conversa, r.resposta);
    if (r.humano) {
      await enviar(conversa, `🔥 Para o ${cfg.dono}: ${r.resumo || 'cliente quer falar com você'}`, true);
      await passarParaHumano(conversa);
      log('conversa', conversa, '→ humano:', r.resumo);
    }
  } catch (e) {
    log('erro na conversa', conversa, e.message);
    try { await passarParaHumano(conversa); } catch { /* sem o que fazer */ }
  }
}

function aoReceber(evento) {
  if (evento.event !== 'message_created' || evento.private) return;
  const conversa = evento.conversation?.id;
  if (conversa && evento.content) guardar(conversa, evento.message_type === 'incoming' ? 'user' : 'assistant', evento.content);
  // Só responde mensagens do cliente, em conversas que ainda estão com o robô ("pending").
  if (evento.message_type !== 'incoming') return;
  if (!conversa || evento.conversation?.status !== 'pending') return;
  clearTimeout(pendentes.get(conversa));
  pendentes.set(conversa, setTimeout(() => atender(conversa), ESPERA));
}

// ---------- Servidor ----------
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/saude') { res.end('ok'); return; }
  if (req.method !== 'POST' || url.pathname !== `/webhook/${cfg.segredoWebhook}`) { res.statusCode = 404; res.end(); return; }
  let corpo = '';
  req.on('data', c => { corpo += c; if (corpo.length > 1e6) req.destroy(); });
  req.on('end', () => {
    res.end('ok');
    try { aoReceber(JSON.parse(corpo)); } catch (e) { log('webhook inválido:', e.message); }
  });
}).listen(cfg.porta, cfg.escuta || '0.0.0.0', () => log(`Agente MS Tech ouvindo na porta ${cfg.porta} · modo ${COM_IA ? 'IA (Claude)' : 'menu, sem IA'}`));

module.exports = { aoReceber, pensar, SISTEMA }; // para testes

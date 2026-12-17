/* Painel do Barómetro do Leitor.
   Lê as respostas do Google Forms através do Apps Script (ver codigo-apps-script.gs),
   calcula os indicadores e escreve a "edição" do dia. */
(function () {
  "use strict";

  var CFG = window.BAROMETRO_CONFIG || {};
  var G = window.Graficos;
  var esc = G.esc;
  var nf0 = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 0 });
  var nf1 = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var CHAVE_GUARDADA = "barometro-chave";
  var MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  var DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

  var estado = {
    dados: null,
    demo: false,
    chave: null,
    papeis: {},
    filtros: { periodo: "todos", provincia: "", idade: "", frequencia: "" },
    seccao: "primeira",
    pesquisa: "",
    tipoVoz: "todas",
    fraseIndice: 0,
    temporizador: null,
    actualizadoEm: null
  };

  /* Cada análise procura a sua pergunta pelo título. Se mudar um título no Forms,
     mantenha estas palavras ou acrescente outras aqui. */
  var PAPEIS = {
    idade: ["idade"],
    sexo: ["sexo"],
    provincia: ["provincia"],
    profissao: ["situacao profissional"],
    frequencia: ["frequencia"],
    formatos: ["como costuma ler"],
    satisfacao: ["grau de satisfacao"],
    aspectos: ["seguintes aspectos"],
    nps: ["0 a 10", "recomendar"],
    concordancia: ["concorda"],
    temas: ["temas preferidos"],
    gosta: ["mais gosta"],
    lidos: ["jornais de economia costuma"],
    avaliacao: ["avalia cada um destes jornais"],
    preferido: ["so pudesse ler"],
    sugestoes: ["sugest"]
  };

  /* ---------------------------------------------------------------
     Utilitários
     --------------------------------------------------------------- */
  function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function pct(n, base) { return base ? Math.round((n / base) * 100) : 0; }
  function sinal(v) { return v > 0 ? "+" + v : v < 0 ? "\u2212" + Math.abs(v) : "0"; }
  function capital(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function minusc(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function juntar(partes) {
    if (partes.length <= 1) return partes.join("");
    return partes.slice(0, -1).join(", ") + " e " + partes[partes.length - 1];
  }
  function ePergunta(it) { return ["SECTION_HEADER", "PAGE_BREAK", "IMAGE", "VIDEO"].indexOf(it.type) < 0; }
  function eEF(rotulo) { var n = norm(rotulo); return n.indexOf("economia & financas") >= 0 || n.indexOf("economia e financas") >= 0; }
  function dataLonga(d) { return DIAS[d.getDay()] + ", " + d.getDate() + " de " + MESES[d.getMonth()] + " de " + d.getFullYear(); }
  function hora(d) { return String(d.getHours()).padStart(2, "0") + "h" + String(d.getMinutes()).padStart(2, "0"); }
  function relativo(t) {
    var s = (Date.now() - Date.parse(t)) / 1000;
    if (s < 60) return "agora mesmo";
    var m = Math.round(s / 60); if (m < 60) return "há " + m + " min";
    var h = Math.round(m / 60); if (h < 24) return "há " + h + " h";
    var d = Math.round(h / 24); return d === 1 ? "ontem" : "há " + d + " dias";
  }
  function valorDe(r, papel) { var it = estado.papeis[papel]; return it ? r.a[it.id] : undefined; }

  /* ---------------------------------------------------------------
     Dados: Apps Script ou demonstração
     --------------------------------------------------------------- */
  function pedirDados(chave) {
    return fetch(CFG.apiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "data", key: chave })
    }).then(function (res) {
      if (!res.ok) throw new Error("O servidor respondeu com o código " + res.status + ".");
      return res.json();
    }).then(function (json) {
      if (!json || json.ok === false) {
        var erro = new Error((json && json.error) || "Resposta inválida do servidor.");
        erro.chaveErrada = true;
        throw erro;
      }
      return json;
    });
  }

  function receber(dados) {
    estado.dados = dados;
    estado.papeis = {};
    Object.keys(PAPEIS).forEach(function (k) {
      estado.papeis[k] = dados.items.find(function (it) {
        return ePergunta(it) && PAPEIS[k].some(function (c) { return norm(it.title).indexOf(c) >= 0; });
      }) || null;
    });
    estado.actualizadoEm = new Date();
    desenharTudo();
  }

  function actualizar(silencioso) {
    if (estado.demo) { juntarRespostaDemo(); receber(estado.dados); return Promise.resolve(); }
    var btn = document.getElementById("btn-actualizar");
    if (!silencioso && btn) { btn.disabled = true; btn.textContent = "A actualizar..."; }
    return pedirDados(estado.chave).then(receber).catch(function (e) {
      if (e.chaveErrada) { sair(); mostrarPorta(e.message); return; }
      var el = document.getElementById("estado");
      if (el) { el.textContent = "Sem ligação: " + e.message; el.classList.add("parado"); }
    }).then(function () {
      if (btn) { btn.disabled = false; btn.textContent = "Actualizar"; }
    });
  }

  /* ---------------------------------------------------------------
     Demonstração (dados fictícios, sempre assinalados)
     --------------------------------------------------------------- */
  function aleatorio(semente) {
    return function () {
      semente |= 0; semente = (semente + 0x6D2B79F5) | 0;
      var t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rnd = aleatorio(20261218);
  function sortear(opcoes, pesos) {
    var total = pesos.reduce(function (s, p) { return s + p; }, 0), x = rnd() * total;
    for (var i = 0; i < opcoes.length; i++) { x -= pesos[i]; if (x <= 0) return opcoes[i]; }
    return opcoes[opcoes.length - 1];
  }
  function nota(media, desvio, lo, hi) {
    var v = media + (rnd() + rnd() + rnd() - 1.5) * desvio * 1.4;
    return Math.max(lo, Math.min(hi, Math.round(v)));
  }

  var PROVINCIAS = ["Bengo", "Benguela", "Bié", "Cabinda", "Cuando", "Cubango", "Cuanza Norte", "Cuanza Sul", "Cunene", "Huambo", "Huíla", "Icolo e Bengo", "Luanda", "Lunda Norte", "Lunda Sul", "Malanje", "Moxico", "Moxico Leste", "Namibe", "Uíge", "Zaire", "Fora de Angola"];
  var PESOS_PROV = [1, 10, 2, 4, 0.5, 0.5, 1.5, 3, 1, 6, 7, 2, 52, 1, 0.8, 2.5, 1, 0.4, 2, 2, 1.5, 2];
  var JORNAIS = ["Jornal de Economia & Finanças", "Expansão", "Valor Económico", "Mercado", "O Telegrama"];
  var TEMAS = ["Grande Plano", "Macroeconomia e OGE", "Banca e finanças", "Petróleo, gás e minas", "Agricultura e produção nacional", "Empresas e negócios", "Indicadores e câmbios", "Entrevistas", "Opinião", "Economia internacional"];
  var ASPECTOS = ["Rigor da informação", "Actualidade das notícias", "Profundidade da análise", "Clareza da linguagem", "Aspecto gráfico", "Preço", "Facilidade em encontrar o jornal"];
  var FREQ = ["Todas ou quase todas as edições", "Algumas vezes por mês", "Raramente", "Nunca li"];
  var COMENTARIOS_GOSTA = [
    "Gosto dos indicadores económicos, mas o jornal chega tarde às bancas da minha zona.",
    "O Grande Plano é a melhor parte. Podiam aprofundar mais os números.",
    "Gosto da cobertura do OGE. Falta análise mais crítica das políticas.",
    "Linguagem clara. A edição digital podia ser mais fácil de navegar.",
    "Aprecio as entrevistas com empresários. Gostaria de ver mais gráficos.",
    "Bom acompanhamento da banca. É difícil encontrar o jornal fora de Luanda.",
    "Gosto das notícias das províncias; a paginação às vezes é confusa.",
    "A informação é rigorosa, mas por vezes chega depois de já ser notícia noutros sítios."
  ];
  var COMENTARIOS_SUGESTAO = [
    "Criem um resumo semanal por WhatsApp com os principais números.",
    "Mais conteúdos sobre finanças pessoais e poupança.",
    "Guias práticos sobre impostos para pequenas empresas.",
    "Um podcast curto com o resumo da semana.",
    "Mais reportagens sobre agricultura e produção nacional nas províncias.",
    "Melhorar a distribuição nas províncias do interior.",
    "Uma página sobre a BODIVA com explicações para principiantes.",
    "Mais opinião de economistas independentes."
  ];

  function itensDemo() {
    return [
      { id: "s1", type: "SECTION_HEADER", title: "I. Perfil do leitor" },
      { id: "q1", type: "MULTIPLE_CHOICE", title: "Qual é a sua idade?", choices: ["Menos de 25", "25–34", "35–44", "45–54", "55 ou mais"] },
      { id: "q2", type: "MULTIPLE_CHOICE", title: "Sexo", choices: ["Masculino", "Feminino", "Prefiro não responder"] },
      { id: "q3", type: "LIST", title: "Em que província reside?", choices: PROVINCIAS },
      { id: "q4", type: "MULTIPLE_CHOICE", title: "Qual é a sua situação profissional?", choices: ["Sector público", "Sector privado", "Empresário / por conta própria", "Estudante", "Outra"] },
      { id: "p2", type: "PAGE_BREAK", title: "II. Hábitos de leitura" },
      { id: "q5", type: "MULTIPLE_CHOICE", title: "Com que frequência lê o Jornal de Economia & Finanças?", choices: FREQ },
      { id: "p3", type: "PAGE_BREAK", title: "III. Leitura e satisfação" },
      { id: "q6", type: "CHECKBOX", title: "Como costuma ler o jornal? (pode escolher várias opções)", choices: ["Em papel", "No site economiaefinancas.ao", "No PressReader", "Nas redes sociais", "Por WhatsApp"] },
      { id: "q7", type: "SCALE", title: "De forma geral, qual é o seu grau de satisfação com o jornal?", low: 1, high: 5, lowLabel: "Muito insatisfeito", highLabel: "Muito satisfeito" },
      { id: "q8", type: "GRID", title: "Como avalia o jornal nos seguintes aspectos? (1 = Muito mau; 5 = Muito bom)", rows: ASPECTOS, columns: ["1", "2", "3", "4", "5"] },
      { id: "q9", type: "SCALE", title: "Numa escala de 0 a 10, qual é a probabilidade de recomendar o jornal a um colega ou amigo?", low: 0, high: 10, lowLabel: "Nada provável", highLabel: "Extremamente provável" },
      { id: "p4", type: "PAGE_BREAK", title: "IV. Percepção e conteúdos" },
      { id: "q10", type: "GRID", title: "Até que ponto concorda com as seguintes afirmações sobre o jornal? (1 = Discordo totalmente; 5 = Concordo totalmente)", rows: ["É uma fonte credível", "Trata os temas com independência", "Explica bem os temas económicos", "É útil para as minhas decisões"], columns: ["1", "2", "3", "4", "5"] },
      { id: "q11", type: "CHECKBOX", title: "Quais são os seus três temas preferidos? (escolha no máximo três)", choices: TEMAS },
      { id: "q12", type: "PARAGRAPH_TEXT", title: "O que mais gosta no jornal e o que mais precisa de melhorar?" },
      { id: "p5", type: "PAGE_BREAK", title: "V. Comparação com outros jornais" },
      { id: "q13", type: "CHECKBOX", title: "Que jornais de economia costuma ler? (pode escolher várias opções)", choices: JORNAIS, other: true },
      { id: "q14", type: "GRID", title: "Como avalia cada um destes jornais? (1 = Muito mau; 5 = Muito bom)", rows: JORNAIS, columns: ["1", "2", "3", "4", "5", "Não conheço"] },
      { id: "q15", type: "MULTIPLE_CHOICE", title: "Se só pudesse ler um jornal de economia, qual escolheria?", choices: JORNAIS, other: true },
      { id: "q16", type: "PARAGRAPH_TEXT", title: "Que sugestões deixa à equipa do jornal?" }
    ];
  }

  function respostaDemo(t) {
    var a = {};
    a.q1 = sortear(["Menos de 25", "25–34", "35–44", "45–54", "55 ou mais"], [18, 32, 26, 15, 9]);
    a.q2 = sortear(["Masculino", "Feminino", "Prefiro não responder"], [58, 39, 3]);
    a.q3 = sortear(PROVINCIAS, PESOS_PROV);
    a.q4 = sortear(["Sector público", "Sector privado", "Empresário / por conta própria", "Estudante", "Outra"], [30, 38, 14, 13, 5]);
    a.q5 = sortear(FREQ, [34, 33, 21, 12]);
    var leitor = a.q5 !== "Nunca li";
    var sat = 3.6;
    if (leitor) {
      var formatos = ["Em papel", "No site economiaefinancas.ao", "No PressReader", "Nas redes sociais", "Por WhatsApp"].filter(function (f, i) { return rnd() < [0.5, 0.45, 0.22, 0.38, 0.41][i]; });
      a.q6 = formatos.length ? formatos : ["Em papel"];
      var base = { "Todas ou quase todas as edições": 4.1, "Algumas vezes por mês": 3.7, "Raramente": 3.1 }[a.q5];
      sat = nota(base, 0.8, 1, 5);
      a.q7 = String(sat);
      var medias = [4.1, 3.6, 3.3, 3.9, 3.7, 4.2, 2.8];
      a.q8 = medias.map(function (m) { return String(nota(m + (sat - 3.6) * 0.45, 0.7, 1, 5)); });
      a.q9 = String(nota(sat * 2.05 + 0.1, 1.1, 0, 10));
      var conc = [3.9, 3.0, 3.7, 3.5];
      a.q10 = conc.map(function (m) { return String(nota(m + (sat - 3.6) * 0.5, 0.8, 1, 5)); });
      var pesosTemas = [30, 45, 50, 35, 25, 40, 38, 20, 18, 22], escolhidos = [];
      var quantos = sortear([1, 2, 3], [15, 30, 55]);
      while (escolhidos.length < quantos) { var tema = sortear(TEMAS, pesosTemas); if (escolhidos.indexOf(tema) < 0) escolhidos.push(tema); }
      a.q11 = escolhidos;
      if (rnd() < 0.45) a.q12 = COMENTARIOS_GOSTA[Math.floor(rnd() * COMENTARIOS_GOSTA.length)];
    }
    var lidos = JORNAIS.filter(function (j, i) { return rnd() < [leitor ? 0.9 : 0.1, 0.62, 0.41, 0.22, 0.18][i]; });
    if (rnd() < 0.05) lidos.push("Novo Jornal");
    a.q13 = lidos.length ? lidos : ["Expansão"];
    var basesJornais = [3.7 + (sat - 3.6) * 0.6, 3.8, 3.5, 3.3, 3.1];
    a.q14 = JORNAIS.map(function (j, i) {
      var le = a.q13.indexOf(j) >= 0;
      if (!le && rnd() < 0.7) return "Não conheço";
      return String(nota(basesJornais[i] - (le ? 0 : 0.3), 0.8, 1, 5));
    });
    a.q15 = sortear(JORNAIS.concat(["Novo Jornal"]), a.q5 === "Todas ou quase todas as edições" ? [55, 25, 10, 4, 4, 2] : [20, 40, 20, 9, 8, 3]);
    if (rnd() < 0.35) a.q16 = COMENTARIOS_SUGESTAO[Math.floor(rnd() * COMENTARIOS_SUGESTAO.length)];
    return { t: t.toISOString(), a: a, exemplo: true };
  }

  function dadosDemo() {
    var respostas = [], agora = Date.now();
    for (var i = 0; i < 186; i++) {
      var diasAtras = Math.floor(Math.pow(rnd(), 1.25) * 21);
      var t = new Date(agora - diasAtras * 864e5 - Math.floor(rnd() * 14 * 3600e3) - 5 * 60e3);
      respostas.push(respostaDemo(t));
    }
    respostas.sort(function (a, b) { return Date.parse(a.t) - Date.parse(b.t); });
    return { ok: true, title: "Inquérito de Satisfação dos Leitores", generatedAt: new Date().toISOString(), items: itensDemo(), responses: respostas };
  }
  function juntarRespostaDemo() { if (estado.dados) estado.dados.responses.push(respostaDemo(new Date())); }

  /* ---------------------------------------------------------------
     Filtros e cálculos
     --------------------------------------------------------------- */
  function filtradas() {
    var d = estado.dados; if (!d) return [];
    var f = estado.filtros, agora = new Date();
    var inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
    return d.responses.filter(function (r) {
      var t = Date.parse(r.t);
      if (f.periodo === "hoje" && t < inicioHoje) return false;
      if (f.periodo === "7" && t < agora.getTime() - 7 * 864e5) return false;
      if (f.periodo === "30" && t < agora.getTime() - 30 * 864e5) return false;
      if (f.provincia && valorDe(r, "provincia") !== f.provincia) return false;
      if (f.idade && valorDe(r, "idade") !== f.idade) return false;
      if (f.frequencia && valorDe(r, "frequencia") !== f.frequencia) return false;
      return true;
    });
  }

  function contar(item, resps) {
    if (!item) return { base: 0, itens: [] };
    var mapa = {}, outros = 0, base = 0, opcoes = item.choices || [];
    opcoes.forEach(function (o) { mapa[o] = 0; });
    resps.forEach(function (r) {
      var v = r.a[item.id];
      if (v == null || v === "" || (Array.isArray(v) && !v.length)) return;
      base++;
      (Array.isArray(v) ? v : [v]).forEach(function (x) {
        if (Object.prototype.hasOwnProperty.call(mapa, x)) mapa[x]++; else outros++;
      });
    });
    var itens = opcoes.map(function (o) { return { rotulo: o, n: mapa[o] }; });
    if (outros) itens.push({ rotulo: "Outro", n: outros });
    return { base: base, itens: itens };
  }

  function escala(item, resps) {
    if (!item) return null;
    var lo = item.low != null ? item.low : 1, hi = item.high != null ? item.high : 5, dist = [], soma = 0, n = 0;
    for (var i = lo; i <= hi; i++) dist.push(0);
    resps.forEach(function (r) {
      var v = parseFloat(r.a[item.id]);
      if (isFinite(v) && v >= lo && v <= hi) { dist[Math.round(v) - lo]++; soma += v; n++; }
    });
    return { lo: lo, hi: hi, dist: dist, n: n, media: n ? soma / n : null };
  }

  function nps(item, resps) {
    var e = escala(item, resps);
    if (!e || !e.n) return null;
    var p = 0, pa = 0, d = 0;
    e.dist.forEach(function (c, i) { var v = e.lo + i; if (v >= 9) p += c; else if (v >= 7) pa += c; else d += c; });
    return { n: e.n, promotores: p, passivos: pa, detractores: d, valor: Math.round(((p - d) / e.n) * 100), escala: e };
  }

  function grelha(item, resps) {
    if (!item) return null;
    var cols = item.columns || [];
    var linhas = (item.rows || []).map(function (l) {
      return { rotulo: l, dist: cols.map(function () { return 0; }), soma: 0, n: 0, nc: 0, total: 0, media: null };
    });
    resps.forEach(function (r) {
      var v = r.a[item.id];
      if (!Array.isArray(v)) return;
      v.forEach(function (x, i) {
        var L = linhas[i];
        if (!L || x == null || x === "") return;
        (Array.isArray(x) ? x : [x]).forEach(function (y) {
          L.total++;
          var ci = cols.indexOf(y); if (ci >= 0) L.dist[ci]++;
          var num = parseFloat(y);
          if (isFinite(num)) { L.soma += num; L.n++; } else L.nc++;
        });
      });
    });
    linhas.forEach(function (L) { L.media = L.n ? L.soma / L.n : null; });
    return { cols: cols, linhas: linhas };
  }

  function textosAbertos(resps) {
    var lista = [];
    resps.forEach(function (r) {
      [["gosta", "Gosta e melhorar"], ["sugestoes", "Sugestão"]].forEach(function (par) {
        var v = valorDe(r, par[0]);
        if (typeof v === "string" && v.trim()) lista.push({ texto: v.trim(), tipo: par[1], t: r.t, r: r });
      });
    });
    lista.sort(function (a, b) { return Date.parse(b.t) - Date.parse(a.t); });
    return lista;
  }

  function autor(r) {
    var partes = [];
    var prov = valorDe(r, "provincia"), idade = valorDe(r, "idade");
    var txt = "Leitor(a)";
    if (prov) txt += prov === "Fora de Angola" ? " fora de Angola" : " de " + prov;
    if (idade) partes.push(minusc(idade) + " anos");
    return txt + (partes.length ? ", " + partes.join(", ") : "");
  }

  function calcular(resps) {
    var P = estado.papeis;
    return {
      n: resps.length,
      sat: escala(P.satisfacao, resps),
      nps: nps(P.nps, resps),
      aspectos: grelha(P.aspectos, resps),
      conc: grelha(P.concordancia, resps),
      temas: contar(P.temas, resps),
      freq: contar(P.frequencia, resps),
      formatos: contar(P.formatos, resps),
      lidos: contar(P.lidos, resps),
      aval: grelha(P.avaliacao, resps),
      pref: contar(P.preferido, resps)
    };
  }

  function aspectosOrdenados(g) {
    if (!g) return [];
    return g.linhas.filter(function (l) { return l.media != null; }).sort(function (a, b) { return b.media - a.media; });
  }
  function jornaisOrdenados(g, minimo) {
    if (!g) return [];
    return g.linhas.filter(function (l) { return l.media != null && l.n >= (minimo || 1); }).sort(function (a, b) { return b.media - a.media; });
  }

  /* A "redacção automática": transforma os números em frases. */
  function interpretar(c, resps) {
    var r = { titulo: "", entrada: "", pontos: [] };
    if (!c.n) {
      r.titulo = "À espera das primeiras respostas";
      r.entrada = "Assim que os leitores começarem a responder, esta página escreve-se com os resultados.";
      return r;
    }
    var v = c.nps ? c.nps.valor : null;
    if (v == null || c.n < 10) r.titulo = "Chegam as primeiras respostas dos leitores";
    else if (v >= 50) r.titulo = "Leitores tornam-se embaixadores do jornal";
    else if (v >= 30) r.titulo = "A maioria dos leitores recomendaria o jornal";
    else if (v >= 0) r.titulo = "Leitores recomendam o jornal, mas sem entusiasmo";
    else r.titulo = "Há mais críticos do que promotores entre os leitores";

    var partes = [];
    if (c.sat && c.sat.media != null) partes.push("a satisfação média é de " + nf1.format(c.sat.media) + " em 5");
    if (v != null) partes.push("o índice de recomendação (NPS) está em " + sinal(v));
    r.entrada = "Com " + nf0.format(c.n) + (c.n === 1 ? " resposta" : " respostas") + (partes.length ? ", " + juntar(partes) : "") + ".";
    var asp = aspectosOrdenados(c.aspectos);
    if (asp.length >= 2) {
      var forte = asp[0], fraco = asp[asp.length - 1];
      r.entrada += " " + capital(forte.rotulo) + " é o aspecto mais bem avaliado (" + nf1.format(forte.media) + "); " +
        minusc(fraco.rotulo) + " é o que mais precisa de atenção (" + nf1.format(fraco.media) + ").";
    }

    var temas = c.temas.itens.slice().sort(function (a, b) { return b.n - a.n; });
    if (temas.length && temas[0].n) {
      r.pontos.push("O tema preferido é «" + temas[0].rotulo + "», escolhido por " + pct(temas[0].n, c.temas.base) + "% de quem respondeu" +
        (temas[1] && temas[1].n ? ", seguido de «" + temas[1].rotulo + "» (" + pct(temas[1].n, c.temas.base) + "%)." : "."));
    }

    var P = estado.papeis;
    if (P.frequencia && P.satisfacao && P.frequencia.choices) {
      var regular = P.frequencia.choices[0];
      var g1 = escala(P.satisfacao, resps.filter(function (x) { return x.a[P.frequencia.id] === regular; }));
      var g2 = escala(P.satisfacao, resps.filter(function (x) { var f = x.a[P.frequencia.id]; return f && f !== regular; }));
      if (g1 && g2 && g1.n >= 5 && g2.n >= 5) {
        r.pontos.push("Quem lê " + minusc(regular) + " dá " + nf1.format(g1.media) + " à satisfação; os leitores menos frequentes dão " + nf1.format(g2.media) + ".");
      }
    }

    var jornais = jornaisOrdenados(c.aval, 5);
    var ef = jornais.findIndex(function (j) { return eEF(j.rotulo); });
    var empatado = ef > 0 && nf1.format(jornais[ef].media) === nf1.format(jornais[0].media);
    if (ef >= 0 && jornais.length > 1) {
      if (empatado) {
        r.pontos.push("Na avaliação dos jornais, o Economia & Finanças está empatado na liderança com o " + jornais[0].rotulo + " (" + nf1.format(jornais[ef].media) + " em 5).");
      } else if (ef === 0) {
        r.pontos.push("O Economia & Finanças é o jornal mais bem avaliado (" + nf1.format(jornais[0].media) + " em 5), à frente do " + jornais[1].rotulo + " (" + nf1.format(jornais[1].media) + ").");
      } else {
        r.pontos.push("Na avaliação dos jornais, o Economia & Finanças fica em " + (ef + 1) + ".º lugar entre " + jornais.length + " (" + nf1.format(jornais[ef].media) + " em 5). Lidera o " + jornais[0].rotulo + " (" + nf1.format(jornais[0].media) + ").");
      }
    }

    var prefEF = c.pref.itens.find(function (i) { return eEF(i.rotulo); });
    if (prefEF && c.pref.base) {
      r.pontos.push("Se só pudessem ler um jornal de economia, " + pct(prefEF.n, c.pref.base) + "% escolheriam o Economia & Finanças.");
    }

    if (P.formatos && c.formatos.base) {
      var digital = 0, papel = 0;
      resps.forEach(function (x) {
        var f = x.a[P.formatos.id];
        if (!Array.isArray(f) || !f.length) return;
        if (f.some(function (o) { return norm(o).indexOf("papel") < 0; })) digital++;
        if (f.some(function (o) { return norm(o).indexOf("papel") >= 0; })) papel++;
      });
      r.pontos.push(pct(digital, c.formatos.base) + "% lêem o jornal em formato digital (site, PressReader, redes sociais ou WhatsApp) e " + pct(papel, c.formatos.base) + "% em papel.");
    }

    if (c.n < 30) r.pontos.push("A amostra ainda é pequena (" + c.n + (c.n === 1 ? " resposta" : " respostas") + "): leia as percentagens com cautela.");
    return r;
  }

  /* ---------------------------------------------------------------
     Desenho: cabeçalho, filtros, secções
     --------------------------------------------------------------- */
  var fila = [];
  var contadorCartao = 0;
  function cartao(titulo, nota, desenhar, tabelaHtml, classe) {
    var id = "cartao-" + (++contadorCartao);
    fila.push([id, desenhar, tabelaHtml]);
    return '<section class="cartao ' + (classe || "") + '" id="' + id + '">' +
      '<header class="cartao-cab"><h3>' + esc(titulo) + '</h3>' +
      (tabelaHtml ? '<button type="button" class="ver-tabela" aria-pressed="false">Ver tabela</button>' : "") +
      (nota ? '<p class="cartao-nota">' + esc(nota) + "</p>" : "") + "</header>" +
      '<div class="cartao-grafico"></div><div class="cartao-tabela" hidden></div></section>';
  }
  function despejarFila() {
    fila.forEach(function (f) {
      if (f[0].indexOf("__") === 0) { f[1](); return; }
      var el = document.getElementById(f[0]); if (!el) return;
      f[1](el.querySelector(".cartao-grafico"));
      el.querySelector(".cartao-tabela").innerHTML = f[2] || "";
    });
    fila = [];
  }

  function desenharTudo() {
    desenharCabecalho();
    desenharFiltros();
    desenharTicker();
    desenharSeccao();
  }

  function desenharCabecalho() {
    var agora = estado.actualizadoEm || new Date();
    document.getElementById("edicao").textContent = "Edição de " + dataLonga(agora) + ", actualizada às " + hora(agora);
    var el = document.getElementById("estado");
    el.classList.toggle("parado", estado.demo);
    el.textContent = estado.demo ? "Demonstração" : "Ao vivo, actualiza a cada " + (CFG.actualizarCadaSegundos || 60) + " s";
  }

  function desenharTicker() {
    var faixa = document.getElementById("ticker-faixa");
    var ultimas = estado.dados.responses.slice(-12).reverse();
    if (!ultimas.length) { faixa.innerHTML = "<span>Ainda sem respostas.</span>"; return; }
    var itens = ultimas.map(function (r) {
      var partes = [];
      var sat = valorDe(r, "satisfacao"), rec = valorDe(r, "nps"), freq = valorDe(r, "frequencia");
      if (sat) partes.push("satisfação " + sat + "/5");
      if (rec) partes.push("nota " + rec + " de recomendação");
      if (!sat && freq) partes.push(norm(freq).indexOf("nunca") >= 0 ? "ainda não lê o jornal" : "lê " + minusc(freq));
      var prov = valorDe(r, "provincia");
      return "<span><b>" + esc(capital(relativo(r.t))) + (prov ? ", " + esc(prov) : "") + ":</b> " + esc(partes.join(", ") || "nova resposta") + "</span>";
    }).join("");
    faixa.innerHTML = itens + itens;
  }

  function opcoesSelect(item, actual, todas) {
    var html = '<option value="">' + todas + "</option>";
    if (item && item.choices) item.choices.forEach(function (o) {
      html += '<option value="' + esc(o) + '"' + (o === actual ? " selected" : "") + ">" + esc(o) + "</option>";
    });
    return html;
  }
  function desenharFiltros() {
    var f = estado.filtros, P = estado.papeis;
    var periodos = [["todos", "Todo o período"], ["hoje", "Hoje"], ["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"]];
    document.getElementById("f-periodo").innerHTML = periodos.map(function (p) {
      return '<option value="' + p[0] + '"' + (p[0] === f.periodo ? " selected" : "") + ">" + p[1] + "</option>";
    }).join("");
    document.getElementById("f-provincia").innerHTML = opcoesSelect(P.provincia, f.provincia, "Todas");
    document.getElementById("f-idade").innerHTML = opcoesSelect(P.idade, f.idade, "Todas");
    document.getElementById("f-frequencia").innerHTML = opcoesSelect(P.frequencia, f.frequencia, "Todas");
    var n = filtradas().length, total = estado.dados.responses.length;
    document.getElementById("resumo-filtro").textContent = n === total
      ? total + (total === 1 ? " resposta" : " respostas")
      : "A mostrar " + n + " de " + total + " respostas";
  }

  function desenharSeccao() {
    document.querySelectorAll(".seccoes button").forEach(function (b) {
      b.setAttribute("aria-selected", b.getAttribute("data-seccao") === estado.seccao ? "true" : "false");
    });
    var resps = filtradas();
    var mapa = { primeira: secPrimeira, satisfacao: secSatisfacao, leitores: secLeitores, conteudos: secConteudos, concorrencia: secConcorrencia, vozes: secVozes, todas: secTodas };
    var html = (mapa[estado.seccao] || secPrimeira)(resps);
    var alvo = document.getElementById("conteudo");
    alvo.innerHTML = html;
    despejarFila();
    if (estado.seccao === "vozes") ligarVozes(resps);
    if (estado.seccao === "primeira") ligarFrase(resps);
  }

  /* --- auxiliares de gráficos --- */
  function barrasContagem(contagem, opcoes) {
    opcoes = opcoes || {};
    var itens = contagem.itens.slice();
    if (opcoes.ordenar) itens.sort(function (a, b) { return b.n - a.n; });
    return function (el) {
      G.barrasH(el, itens.map(function (i) {
        var p = pct(i.n, contagem.base);
        var destaque = opcoes.destacar ? opcoes.destacar(i.rotulo) : true;
        return {
          rotulo: i.rotulo, valor: opcoes.emPercentagem ? p : i.n,
          texto: opcoes.emPercentagem ? p + "%" : nf0.format(i.n) + " <small>(" + p + "%)</small>",
          cor: destaque ? "var(--bordeaux)" : "var(--contexto)",
          dica: i.rotulo + ": " + nf0.format(i.n) + " (" + p + "% de " + contagem.base + ")"
        };
      }), { max: opcoes.emPercentagem ? 100 : undefined });
    };
  }
  function tabelaContagem(contagem) {
    return G.tabela(["Opção", "Respostas", "%"], contagem.itens.map(function (i) {
      return [i.rotulo, nf0.format(i.n), pct(i.n, contagem.base) + "%"];
    }), [1, 2]);
  }
  function colunasEscala(e, rotular) {
    return function (el) {
      G.colunas(el, e.dist.map(function (n, i) {
        var v = e.lo + i;
        return { rotulo: String(v), eixo: String(v), valor: n, dica: (rotular ? rotular(v) : "Nota " + v) + ": " + n + " (" + pct(n, e.n) + "%)" };
      }), { rotularMax: true, altura: 160 });
    };
  }
  function tabelaEscala(e) {
    return G.tabela(["Nota", "Respostas", "%"], e.dist.map(function (n, i) { return [String(e.lo + i), nf0.format(n), pct(n, e.n) + "%"]; }), [1, 2]);
  }
  function semDados(msg) { return '<p class="vazio">' + esc(msg || "Ainda sem respostas para esta pergunta.") + "</p>"; }
  function npsPartes(n) {
    return [
      { rotulo: "Detractores (0 a 6)", valor: n.detractores, texto: pct(n.detractores, n.n) + "%", cor: "var(--d1)", tintaClara: true },
      { rotulo: "Passivos (7 e 8)", valor: n.passivos, texto: pct(n.passivos, n.n) + "%", cor: "var(--d3)" },
      { rotulo: "Promotores (9 e 10)", valor: n.promotores, texto: pct(n.promotores, n.n) + "%", cor: "var(--d5)", tintaClara: true }
    ];
  }
  function barrasJornais(g, minimo) {
    var lista = jornaisOrdenados(g, minimo || 1);
    return {
      desenhar: function (el) {
        G.barrasH(el, lista.map(function (l) {
          return { rotulo: l.rotulo, valor: l.media, texto: nf1.format(l.media) + " <small>(" + l.n + ")</small>",
            cor: eEF(l.rotulo) ? "var(--bordeaux)" : "var(--contexto)",
            dica: l.rotulo + ": média " + nf1.format(l.media) + " em 5, " + l.n + " avaliações" };
        }), { max: 5 });
      },
      tabela: G.tabela(["Jornal", "Média (1 a 5)", "Avaliações", "Não conhece"], (g ? g.linhas : []).map(function (l) {
        return [l.rotulo, l.media != null ? nf1.format(l.media) : "-", nf0.format(l.n), nf0.format(l.nc)];
      }), [1, 2, 3])
    };
  }

  /* --- Primeira página --- */
  function secPrimeira(resps) {
    var c = calcular(resps), txt = interpretar(c, resps);
    var hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var nHoje = resps.filter(function (r) { return Date.parse(r.t) >= hoje.getTime(); }).length;
    var satisfeitos = c.sat && c.sat.n ? pct(c.sat.dist[c.sat.dist.length - 1] + c.sat.dist[c.sat.dist.length - 2], c.sat.n) : null;
    var regulares = c.freq.base && c.freq.itens[0] ? pct(c.freq.itens[0].n, c.freq.base) : null;
    var prefEF = c.pref.itens.find(function (i) { return eEF(i.rotulo); });

    var numeros = [
      numero("Respostas recebidas", nf0.format(c.n), nHoje ? "+" + nHoje + " hoje" : "Nenhuma hoje"),
      numero("Satisfação média", c.sat && c.sat.media != null ? nf1.format(c.sat.media) + " <small>em 5</small>" : "-", satisfeitos != null ? satisfeitos + "% deram 4 ou 5" : ""),
      numero("Lêem todas as edições", regulares != null ? regulares + "%" : "-", c.freq.base ? "de " + c.freq.base + " leitores" : ""),
      numero("Escolheriam o E&F", prefEF && c.pref.base ? pct(prefEF.n, c.pref.base) + "%" : "-", "se só pudessem ler um jornal")
    ].join("");

    var grande = c.nps
      ? '<div class="heroi"><span class="heroi-valor">' + sinal(c.nps.valor) + '</span><span class="heroi-rotulo">índice de recomendação (NPS), numa escala de \u2212100 a +100</span></div><div id="nps-barra"></div>'
      : semDados("O índice de recomendação aparece com as primeiras respostas.");

    var ritmo = ritmoDiario(resps);
    var jornais = barrasJornais(c.aval, 1);

    var html =
      '<article class="manchete"><h1>' + esc(txt.titulo) + '</h1><p class="entrada">' + esc(txt.entrada) + "</p></article>" +
      '<div class="grelha">' +
        '<section class="c3"><h2 class="bloco-titulo">Os Números do Dia</h2><div class="numeros">' + numeros + "</div></section>" +
        '<section class="c5"><h2 class="bloco-titulo">Grande Plano</h2>' + grande +
          (txt.pontos.length ? '<ul class="leitura">' + txt.pontos.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>" : "") + "</section>" +
        '<section class="c4"><h2 class="bloco-titulo">Frase do Dia</h2><div id="frase"></div></section>' +
        '<div class="c7">' + cartao("Ritmo de respostas", "Respostas por dia, nos últimos " + ritmo.length + " dias.", function (el) {
          G.colunas(el, ritmo, { rotularMax: true });
        }, G.tabela(["Dia", "Respostas"], ritmo.map(function (d) { return [d.rotulo, String(d.valor)]; }), [1])) + "</div>" +
        '<div class="c5">' + cartao("Concorrência num relance", "Nota média de cada jornal, entre quem o conhece. Entre parêntesis, o número de avaliações.", jornais.desenhar, jornais.tabela) + "</div>" +
      "</div>";

    if (c.nps) fila.push(["__nps", function () {
      var el = document.getElementById("nps-barra");
      if (el) G.segmentada(el, npsPartes(c.nps));
    }]);
    return html;
  }
  function numero(rotulo, valor, delta) {
    return '<div class="numero"><p class="numero-rotulo">' + esc(rotulo) + '</p><p class="numero-valor">' + valor + "</p>" +
      (delta ? '<p class="numero-delta">' + esc(delta) + "</p>" : "") + "</div>";
  }
  function ritmoDiario(resps) {
    var dias = 14, hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    var lista = [];
    for (var i = dias - 1; i >= 0; i--) {
      var d = new Date(hoje.getTime() - i * 864e5);
      lista.push({ inicio: d.getTime(), fim: d.getTime() + 864e5, valor: 0, data: d });
    }
    resps.forEach(function (r) {
      var t = Date.parse(r.t);
      for (var j = 0; j < lista.length; j++) if (t >= lista[j].inicio && t < lista[j].fim) { lista[j].valor++; break; }
    });
    return lista.map(function (d, i) {
      var rot = String(d.data.getDate()).padStart(2, "0") + "/" + String(d.data.getMonth() + 1).padStart(2, "0");
      return { rotulo: rot, eixo: (i % 2 === (dias - 1) % 2) ? rot : "", valor: d.valor, dica: DIAS[d.data.getDay()] + ", " + rot + ": " + d.valor + (d.valor === 1 ? " resposta" : " respostas") };
    });
  }
  function ligarFrase(resps) {
    var el = document.getElementById("frase");
    if (!el) return;
    var lista = textosAbertos(resps).filter(function (t) { return t.texto.length >= 30; });
    if (!lista.length) { el.innerHTML = semDados("As frases dos leitores aparecem aqui quando responderem às perguntas abertas."); return; }
    var item = lista[estado.fraseIndice % lista.length];
    el.innerHTML = '<figure class="frase"><blockquote>' + esc(item.texto) + "</blockquote><figcaption>" + esc(autor(item.r)) + ", " + esc(relativo(item.t)) +
      (item.r.exemplo ? " (exemplo)" : "") + "</figcaption></figure>" +
      (lista.length > 1 ? '<p class="frase-accoes"><button type="button" class="ligacao" id="outra-frase">Ler outra frase</button></p>' : "");
    var b = document.getElementById("outra-frase");
    if (b) b.addEventListener("click", function () { estado.fraseIndice++; ligarFrase(resps); });
  }

  /* --- Satisfação --- */
  function secSatisfacao(resps) {
    var c = calcular(resps), P = estado.papeis, html = '<div class="grelha">';
    if (c.sat && c.sat.n) {
      var nota = "Média de " + nf1.format(c.sat.media) + " em 5, com " + c.sat.n + " respostas. 1 = muito insatisfeito, 5 = muito satisfeito.";
      html += '<div class="c6">' + cartao("Satisfação global", nota, colunasEscala(c.sat), tabelaEscala(c.sat)) + "</div>";
    } else html += '<div class="c6">' + cartao("Satisfação global", "", function (el) { el.innerHTML = semDados(); }) + "</div>";

    if (c.nps) {
      html += '<div class="c6">' + cartao("Recomendação (NPS " + sinal(c.nps.valor) + ")", "Percentagem de promotores menos percentagem de detractores, com " + c.nps.n + " respostas.", function (el) {
        el.innerHTML = '<div class="nps-seg"></div><div class="nps-col" style="margin-top:24px"></div>';
        G.segmentada(el.querySelector(".nps-seg"), npsPartes(c.nps));
        colunasEscala(c.nps.escala)(el.querySelector(".nps-col"));
      }, tabelaEscala(c.nps.escala)) + "</div>";
    }

    var asp = aspectosOrdenados(c.aspectos);
    if (asp.length) {
      html += '<div class="c6">' + cartao("Avaliação por aspecto", "Nota média de 1 (muito mau) a 5 (muito bom), do mais bem avaliado para o menos.", function (el) {
        G.barrasH(el, asp.map(function (l) {
          return { rotulo: l.rotulo, valor: l.media, texto: nf1.format(l.media), dica: l.rotulo + ": " + nf1.format(l.media) + " em 5 (" + l.n + " respostas)" };
        }), { max: 5 });
      }, G.tabela(["Aspecto", "Média", "Respostas"], asp.map(function (l) { return [l.rotulo, nf1.format(l.media), String(l.n)]; }), [1, 2])) + "</div>";
    }

    if (P.satisfacao) {
      var seg = segmentos(resps, "frequencia").concat(segmentos(resps, "idade"));
      if (seg.length) {
        html += '<div class="c6">' + cartao("Satisfação por tipo de leitor", "Média de satisfação em cada grupo (só grupos com pelo menos 3 respostas).", function (el) {
          G.barrasH(el, seg.map(function (s) {
            return { rotulo: s.rotulo, valor: s.media, texto: nf1.format(s.media) + " <small>(" + s.n + ")</small>", dica: s.rotulo + ": " + nf1.format(s.media) + " em 5, " + s.n + " respostas" };
          }), { max: 5 });
        }, G.tabela(["Grupo", "Média", "Respostas"], seg.map(function (s) { return [s.rotulo, nf1.format(s.media), String(s.n)]; }), [1, 2])) + "</div>";
      }
    }
    return html + "</div>";
  }
  function segmentos(resps, papel) {
    var P = estado.papeis, it = P[papel];
    if (!it || !it.choices || !P.satisfacao) return [];
    return it.choices.map(function (o) {
      var e = escala(P.satisfacao, resps.filter(function (r) { return r.a[it.id] === o; }));
      return { rotulo: (papel === "idade" ? "Idade: " : "") + o, media: e.media, n: e.n };
    }).filter(function (s) { return s.n >= 3; });
  }

  /* --- Leitores --- */
  function secLeitores(resps) {
    var P = estado.papeis, html = '<div class="grelha">';
    [["idade", "Idade", {}], ["sexo", "Sexo", {}], ["frequencia", "Frequência de leitura", {}], ["profissao", "Situação profissional", {}]].forEach(function (x) {
      if (!P[x[0]]) return;
      var cont = contar(P[x[0]], resps);
      html += '<div class="c6">' + cartao(x[1], cont.base + " respostas.", barrasContagem(cont, x[2]), tabelaContagem(cont)) + "</div>";
    });
    if (P.formatos) {
      var f = contar(P.formatos, resps);
      html += '<div class="c6">' + cartao("Como lêem o jornal", "Percentagem de leitores que usa cada formato (podiam escolher vários).", barrasContagem(f, { emPercentagem: true, ordenar: true }), tabelaContagem(f)) + "</div>";
    }
    if (P.provincia) {
      var p = contar(P.provincia, resps);
      p.itens = p.itens.filter(function (i) { return i.n > 0; });
      html += '<div class="c6">' + cartao("Província de residência", "Só aparecem as províncias com respostas.", barrasContagem(p, { ordenar: true }), tabelaContagem(p)) + "</div>";
    }
    return html + "</div>";
  }

  /* --- Conteúdos --- */
  function secConteudos(resps) {
    var c = calcular(resps), P = estado.papeis, html = '<div class="grelha">';
    if (P.temas) {
      html += '<div class="c6">' + cartao("Temas preferidos", "Percentagem de leitores que escolheu cada tema entre os seus três preferidos.", barrasContagem(c.temas, { emPercentagem: true, ordenar: true }), tabelaContagem(c.temas)) + "</div>";
    }
    if (c.conc) {
      var linhas = c.conc.linhas.map(function (l) { return { rotulo: l.rotulo, dist: l.dist.slice(0, 5), n: l.dist.slice(0, 5).reduce(function (s, v) { return s + v; }, 0) }; });
      html += '<div class="c6">' + cartao("Imagem do jornal", "Grau de concordância com cada afirmação. À direita, a percentagem que concorda (4 ou 5).", function (el) {
        G.likert(el, linhas, { nomes: ["1 Discordo totalmente", "2", "3", "4", "5 Concordo totalmente"] });
      }, G.tabela(["Afirmação", "1", "2", "3", "4", "5", "Concordam"], linhas.map(function (l) {
        return [l.rotulo].concat(l.dist.map(String)).concat([pct(l.dist[3] + l.dist[4], l.n) + "%"]);
      }), [1, 2, 3, 4, 5, 6])) + "</div>";
    }
    return html + "</div>";
  }

  /* --- Concorrência --- */
  function secConcorrencia(resps) {
    var c = calcular(resps), html = '<div class="grelha">';
    var destacar = function (r) { return eEF(r); };
    if (c.lidos.base) {
      html += '<div class="c6">' + cartao("Que jornais lêem", "Percentagem de quem respondeu que costuma ler cada jornal.", barrasContagem(c.lidos, { emPercentagem: true, ordenar: true, destacar: destacar }), tabelaContagem(c.lidos)) + "</div>";
    }
    if (c.aval) {
      var j = barrasJornais(c.aval, 1);
      html += '<div class="c6">' + cartao("Nota média de cada jornal", "Média de 1 a 5, só entre quem conhece o jornal. Entre parêntesis, o número de avaliações.", j.desenhar, j.tabela) + "</div>";
      var notoriedade = c.aval.linhas.map(function (l) { return { rotulo: l.rotulo, n: l.n, base: l.total }; });
      html += '<div class="c6">' + cartao("Notoriedade", "Percentagem de quem respondeu que conhece cada jornal o suficiente para o avaliar.", function (el) {
        G.barrasH(el, notoriedade.slice().sort(function (a, b) { return pct(b.n, b.base) - pct(a.n, a.base); }).map(function (x) {
          var p = pct(x.n, x.base);
          return { rotulo: x.rotulo, valor: p, texto: p + "%", cor: eEF(x.rotulo) ? "var(--bordeaux)" : "var(--contexto)", dica: x.rotulo + ": conhecido por " + p + "% (" + x.n + " de " + x.base + ")" };
        }), { max: 100 });
      }, G.tabela(["Jornal", "Conhecem", "Responderam"], notoriedade.map(function (x) { return [x.rotulo, pct(x.n, x.base) + "%", String(x.base)]; }), [1, 2])) + "</div>";
    }
    if (c.pref.base) {
      html += '<div class="c6">' + cartao("Jornal preferido", "Se só pudessem ler um jornal de economia.", barrasContagem(c.pref, { emPercentagem: true, ordenar: true, destacar: destacar }), tabelaContagem(c.pref)) + "</div>";
    }
    if (html === '<div class="grelha">') html += '<div class="c12">' + semDados() + "</div>";
    return html + "</div>";
  }

  /* --- Vozes dos leitores --- */
  function secVozes() {
    return '<div class="vozes-filtros">' +
      '<label class="filtro-voz">Pesquisar<br><input type="search" id="voz-pesquisa" placeholder="Palavra ou expressão" value="' + esc(estado.pesquisa) + '"></label>' +
      '<label class="filtro-voz">Pergunta<br><select id="voz-tipo">' +
        '<option value="todas"' + (estado.tipoVoz === "todas" ? " selected" : "") + ">Todas as perguntas abertas</option>" +
        '<option value="Gosta e melhorar"' + (estado.tipoVoz === "Gosta e melhorar" ? " selected" : "") + ">O que gosta e o que melhorar</option>" +
        '<option value="Sugestão"' + (estado.tipoVoz === "Sugestão" ? " selected" : "") + ">Sugestões</option>" +
      "</select></label><span class=\"resumo-filtro\" id=\"voz-contagem\"></span></div><div class=\"vozes\" id=\"vozes\"></div>";
  }
  function ligarVozes(resps) {
    var todas = textosAbertos(resps);
    function pintar() {
      var q = norm(estado.pesquisa);
      var lista = todas.filter(function (t) {
        return (estado.tipoVoz === "todas" || t.tipo === estado.tipoVoz) && (!q || norm(t.texto).indexOf(q) >= 0);
      });
      document.getElementById("voz-contagem").textContent = lista.length + (lista.length === 1 ? " comentário" : " comentários");
      document.getElementById("vozes").innerHTML = lista.length ? lista.map(function (t) {
        return '<article class="voz"><p>' + esc(t.texto) + '</p><span><span class="tipo">' + esc(t.tipo) + "</span>" + esc(autor(t.r)) + ", " + esc(relativo(t.t)) + (t.r.exemplo ? " (exemplo)" : "") + "</span></article>";
      }).join("") : semDados("Nenhum comentário corresponde à pesquisa.");
    }
    document.getElementById("voz-pesquisa").addEventListener("input", function (e) { estado.pesquisa = e.target.value; pintar(); });
    document.getElementById("voz-tipo").addEventListener("change", function (e) { estado.tipoVoz = e.target.value; pintar(); });
    pintar();
  }

  /* --- Todas as perguntas (cada pergunta do formulário, automaticamente) --- */
  function secTodas(resps) {
    var html = "";
    var aberto = false;
    estado.dados.items.forEach(function (it) {
      if (it.type === "SECTION_HEADER" || it.type === "PAGE_BREAK") {
        if (aberto) html += "</div>";
        html += '<h2 class="bloco-titulo" style="margin-top:28px">' + esc(it.title || "Secção") + '</h2><div class="grelha">';
        aberto = true;
        return;
      }
      if (!ePergunta(it)) return;
      if (!aberto) { html += '<div class="grelha">'; aberto = true; }
      html += '<div class="c6">' + cartaoGenerico(it, resps) + "</div>";
    });
    if (aberto) html += "</div>";
    return html || semDados();
  }
  function cartaoGenerico(it, resps) {
    if (it.type === "MULTIPLE_CHOICE" || it.type === "LIST" || it.type === "CHECKBOX") {
      var cont = contar(it, resps);
      return cartao(it.title, cont.base + " respostas." + (it.type === "CHECKBOX" ? " Podiam escolher várias opções." : ""), barrasContagem(cont, { emPercentagem: it.type === "CHECKBOX" }), tabelaContagem(cont));
    }
    if (it.type === "SCALE") {
      var e = escala(it, resps);
      return cartao(it.title, e.n ? "Média " + nf1.format(e.media) + ", " + e.n + " respostas." : "", e.n ? colunasEscala(e) : function (el) { el.innerHTML = semDados(); }, e.n ? tabelaEscala(e) : "");
    }
    if (it.type === "GRID" || it.type === "CHECKBOX_GRID") {
      var g = grelha(it, resps);
      var numerica = g.linhas.some(function (l) { return l.n > 0; });
      return cartao(it.title, numerica ? "Nota média por linha." : "Respostas por linha.", function (el) {
        if (numerica) {
          G.barrasH(el, g.linhas.filter(function (l) { return l.media != null; }).map(function (l) {
            return { rotulo: l.rotulo, valor: l.media, texto: nf1.format(l.media) + " <small>(" + l.n + ")</small>" };
          }), { max: Math.max.apply(null, g.cols.map(parseFloat).filter(isFinite).concat([5])) });
        } else el.innerHTML = G.tabela(["Linha"].concat(g.cols), g.linhas.map(function (l) { return [l.rotulo].concat(l.dist.map(String)); }));
      }, G.tabela(["Linha"].concat(g.cols).concat(["Média"]), g.linhas.map(function (l) {
        return [l.rotulo].concat(l.dist.map(String)).concat([l.media != null ? nf1.format(l.media) : "-"]);
      })));
    }
    var textos = resps.map(function (r) { return { v: r.a[it.id], r: r }; }).filter(function (x) { return typeof x.v === "string" && x.v.trim(); });
    return cartao(it.title, textos.length + " respostas escritas.", function (el) {
      el.innerHTML = textos.length ? '<div class="vozes" style="columns:1">' + textos.slice(-5).reverse().map(function (x) {
        return '<article class="voz"><p>' + esc(x.v) + "</p><span>" + esc(relativo(x.r.t)) + (x.r.exemplo ? " (exemplo)" : "") + "</span></article>";
      }).join("") + "</div>" : semDados();
    });
  }

  /* ---------------------------------------------------------------
     Exportar CSV
     --------------------------------------------------------------- */
  function exportar() {
    var itens = estado.dados.items.filter(ePergunta);
    var cab = ["Data e hora"], colunas = [];
    itens.forEach(function (it) {
      if ((it.type === "GRID" || it.type === "CHECKBOX_GRID") && it.rows) {
        it.rows.forEach(function (row, i) { cab.push(it.title + " [" + row + "]"); colunas.push([it.id, i]); });
      } else { cab.push(it.title); colunas.push([it.id, -1]); }
    });
    var linhas = filtradas().map(function (r) {
      return [new Date(r.t).toLocaleString("pt-PT")].concat(colunas.map(function (c) {
        var v = r.a[c[0]];
        if (c[1] >= 0) v = Array.isArray(v) ? v[c[1]] : "";
        return Array.isArray(v) ? v.join("; ") : (v == null ? "" : String(v));
      }));
    });
    var csv = [cab].concat(linhas).map(function (l) {
      return l.map(function (x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(";");
    }).join("\r\n");
    var blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    var d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = "respostas-barometro-" + d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  /* ---------------------------------------------------------------
     Entrada, saída e eventos
     --------------------------------------------------------------- */
  function mostrarPorta(erro) {
    document.getElementById("app").hidden = true;
    document.getElementById("porta").hidden = false;
    document.getElementById("porta-erro").textContent = erro || "";
    document.getElementById("ver-demo").hidden = false;
    setTimeout(function () { document.getElementById("chave").focus(); }, 50);
  }
  function abrirApp() {
    document.getElementById("porta").hidden = true;
    document.getElementById("app").hidden = false;
    document.getElementById("aviso-demo").hidden = !estado.demo;
    clearInterval(estado.temporizador);
    var segundos = estado.demo ? 30 : Math.max(20, CFG.actualizarCadaSegundos || 60);
    estado.temporizador = setInterval(function () { actualizar(true); }, segundos * 1000);
  }
  function entrarDemo() {
    estado.demo = true;
    abrirApp();
    receber(dadosDemo());
  }
  function sair() {
    sessionStorage.removeItem(CHAVE_GUARDADA);
    localStorage.removeItem(CHAVE_GUARDADA);
    estado.chave = null;
    clearInterval(estado.temporizador);
  }

  function ligarEventos() {
    document.getElementById("porta-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var chave = document.getElementById("chave").value.trim();
      if (!chave) return;
      var botao = e.target.querySelector("button[type=submit]");
      botao.disabled = true; botao.textContent = "A verificar...";
      document.getElementById("porta-erro").textContent = "";
      pedirDados(chave).then(function (dados) {
        estado.chave = chave; estado.demo = false;
        (document.getElementById("lembrar").checked ? localStorage : sessionStorage).setItem(CHAVE_GUARDADA, chave);
        abrirApp(); receber(dados);
      }).catch(function (err) {
        document.getElementById("porta-erro").textContent = err.chaveErrada ? "A chave não está correcta. Confirme-a com quem gere o painel." : "Não foi possível ligar ao formulário: " + err.message;
      }).then(function () { botao.disabled = false; botao.textContent = "Entrar"; });
    });
    document.getElementById("ver-demo").addEventListener("click", entrarDemo);
    document.getElementById("btn-actualizar").addEventListener("click", function () { actualizar(false); });
    document.getElementById("btn-exportar").addEventListener("click", exportar);
    document.getElementById("btn-sair").addEventListener("click", function () {
      sair();
      if (CFG.apiUrl) { estado.demo = false; mostrarPorta(); } else { window.location.href = "index.html"; }
    });
    document.querySelector(".seccoes").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-seccao]");
      if (!b) return;
      estado.seccao = b.getAttribute("data-seccao");
      desenharSeccao();
    });
    ["periodo", "provincia", "idade", "frequencia"].forEach(function (k) {
      document.getElementById("f-" + k).addEventListener("change", function (e) {
        estado.filtros[k] = e.target.value; desenharFiltros(); desenharSeccao();
      });
    });
    document.getElementById("limpar-filtros").addEventListener("click", function () {
      estado.filtros = { periodo: "todos", provincia: "", idade: "", frequencia: "" };
      desenharFiltros(); desenharSeccao();
    });
    document.addEventListener("click", function (e) {
      var b = e.target.closest(".ver-tabela");
      if (!b) return;
      var c = b.closest(".cartao"), mostrar = b.getAttribute("aria-pressed") !== "true";
      c.querySelector(".cartao-grafico").hidden = mostrar;
      c.querySelector(".cartao-tabela").hidden = !mostrar;
      b.setAttribute("aria-pressed", mostrar ? "true" : "false");
      b.textContent = mostrar ? "Ver gráfico" : "Ver tabela";
    });
    var espera;
    window.addEventListener("resize", function () {
      clearTimeout(espera);
      espera = setTimeout(function () { if (estado.dados) desenharSeccao(); }, 250);
    });
  }

  function iniciar() {
    document.querySelectorAll("img.logo").forEach(function (img) {
      if (CFG.logotipoUrl) img.src = CFG.logotipoUrl;
    });
    ligarEventos();
    if (!CFG.apiUrl) { entrarDemo(); return; }
    var guardada = sessionStorage.getItem(CHAVE_GUARDADA) || localStorage.getItem(CHAVE_GUARDADA);
    if (!guardada) { mostrarPorta(); return; }
    estado.chave = guardada;
    pedirDados(guardada).then(function (dados) { estado.demo = false; abrirApp(); receber(dados); })
      .catch(function (e) { sair(); mostrarPorta(e.chaveErrada ? "A chave guardada deixou de ser válida. Introduza a nova chave." : "Não foi possível ligar ao formulário: " + e.message); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();

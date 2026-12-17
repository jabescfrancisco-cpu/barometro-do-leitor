/**
 * Barómetro do Leitor - ligação entre o Google Forms e o painel.
 *
 * Onde colocar: no editor do formulário, menu (três pontos) > Apps Script.
 * Apague o que lá estiver, cole este ficheiro e grave.
 *
 * Antes de implementar, defina a chave de acesso do painel:
 *   Definições do projecto (roda dentada) > Propriedades do script > Adicionar propriedade
 *   Nome: CHAVE_ACESSO    Valor: uma frase secreta longa, só para a equipa.
 *
 * Depois: Implementar > Nova implementação > Aplicação Web
 *   Executar como: Eu    Quem tem acesso: Qualquer pessoa
 * e copie o endereço que termina em /exec para o ficheiro config.js do site.
 *
 * O que o endereço devolve:
 *   - Contador público (sem chave): só o número total de respostas.
 *   - Dados completos: só com a chave certa, pedida pelo painel.
 */

// Preencha só se colar este código num projecto Apps Script separado do formulário.
// O ID é a parte do endereço do formulário entre /d/ e /edit.
var ID_DO_FORMULARIO = '';

function doGet(e) {
  var accao = (e && e.parameter && e.parameter.action) || 'count';
  if (accao === 'count') return responder_({ ok: true, total: contarRespostas_() });
  return responder_({ ok: false, error: 'Pedido inválido.' });
}

function doPost(e) {
  var corpo = {};
  try { corpo = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { corpo = {}; }

  if (corpo.action === 'count') return responder_({ ok: true, total: contarRespostas_() });

  if (corpo.action === 'data') {
    if (!chaveValida_(corpo.key)) {
      Utilities.sleep(1500); // abranda quem tenta adivinhar a chave
      return responder_({ ok: false, error: 'Chave de acesso inválida.' });
    }
    return responder_(dadosCompletos_());
  }
  return responder_({ ok: false, error: 'Pedido inválido.' });
}

/* ---------- Leitura do formulário ---------- */

function formulario_() {
  var activo = null;
  try { activo = FormApp.getActiveForm(); } catch (err) { activo = null; }
  if (activo) return activo;
  var id = ID_DO_FORMULARIO || PropertiesService.getScriptProperties().getProperty('ID_DO_FORMULARIO');
  if (!id) throw new Error('Defina ID_DO_FORMULARIO no código ou nas propriedades do script.');
  return FormApp.openById(id);
}

function contarRespostas_() {
  var cache = CacheService.getScriptCache();
  var guardado = cache.get('total');
  if (guardado !== null) return Number(guardado);
  var total = formulario_().getResponses().length;
  cache.put('total', String(total), 60);
  return total;
}

function dadosCompletos_() {
  var form = formulario_();
  var itens = form.getItems().map(descreverItem_);
  var respostas = form.getResponses().map(function (resposta) {
    var a = {};
    resposta.getItemResponses().forEach(function (ir) {
      a[String(ir.getItem().getId())] = ir.getResponse();
    });
    return { t: resposta.getTimestamp().toISOString(), a: a };
  });
  return {
    ok: true,
    title: form.getTitle(),
    generatedAt: new Date().toISOString(),
    items: itens,
    responses: respostas
  };
}

function descreverItem_(item) {
  var tipo = String(item.getType());
  var d = { id: String(item.getId()), type: tipo, title: item.getTitle() };
  var T = FormApp.ItemType;
  switch (item.getType()) {
    case T.MULTIPLE_CHOICE:
      var mc = item.asMultipleChoiceItem();
      d.choices = mc.getChoices().map(function (c) { return c.getValue(); });
      d.other = mc.hasOtherOption();
      break;
    case T.CHECKBOX:
      var cb = item.asCheckboxItem();
      d.choices = cb.getChoices().map(function (c) { return c.getValue(); });
      d.other = cb.hasOtherOption();
      break;
    case T.LIST:
      d.choices = item.asListItem().getChoices().map(function (c) { return c.getValue(); });
      break;
    case T.SCALE:
      var sc = item.asScaleItem();
      d.low = sc.getLowerBound();
      d.high = sc.getUpperBound();
      d.lowLabel = sc.getLeftLabel();
      d.highLabel = sc.getRightLabel();
      break;
    case T.GRID:
      var g = item.asGridItem();
      d.rows = g.getRows();
      d.columns = g.getColumns();
      break;
    case T.CHECKBOX_GRID:
      var cg = item.asCheckboxGridItem();
      d.rows = cg.getRows();
      d.columns = cg.getColumns();
      break;
  }
  return d;
}

/* ---------- Segurança ---------- */

function chaveValida_(chave) {
  var certa = PropertiesService.getScriptProperties().getProperty('CHAVE_ACESSO');
  if (!certa || typeof chave !== 'string' || chave.length !== certa.length) return false;
  var diferenca = 0;
  for (var i = 0; i < certa.length; i++) diferenca |= certa.charCodeAt(i) ^ chave.charCodeAt(i);
  return diferenca === 0;
}

function responder_(objecto) {
  return ContentService.createTextOutput(JSON.stringify(objecto)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- Teste ----------
   Escolha "testarLigacao" na lista de funções e carregue em Executar.
   O registo mostra quantas perguntas e respostas o script consegue ler. */
function testarLigacao() {
  var dados = dadosCompletos_();
  var perguntas = dados.items.filter(function (i) { return ['SECTION_HEADER', 'PAGE_BREAK'].indexOf(i.type) < 0; }).length;
  Logger.log('Formulário: ' + dados.title);
  Logger.log('Perguntas: ' + perguntas + ' | Respostas: ' + dados.responses.length);
  Logger.log('Chave de acesso definida: ' + (PropertiesService.getScriptProperties().getProperty('CHAVE_ACESSO') ? 'sim' : 'NÃO - defina CHAVE_ACESSO'));
}

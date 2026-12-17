/* Página pública do Barómetro do Leitor: formulário incorporado e contador de participações. */
(function () {
  "use strict";
  var CFG = window.BAROMETRO_CONFIG || {};
  var MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  var DIAS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

  var hoje = new Date();
  document.getElementById("data-hoje").textContent =
    DIAS[hoje.getDay()] + ", " + hoje.getDate() + " de " + MESES[hoje.getMonth()] + " de " + hoje.getFullYear() + ", Luanda";

  document.querySelectorAll("img.logo").forEach(function (img) { if (CFG.logotipoUrl) img.src = CFG.logotipoUrl; });

  if (CFG.formularioUrl) {
    var url = CFG.formularioUrl;
    var incorporado = url + (url.indexOf("?") >= 0 ? "&" : "?") + "embedded=true";
    document.getElementById("formulario").src = incorporado;
    document.getElementById("formulario-link").href = url;
  }

  /* Contador público: o Apps Script devolve apenas o número total de respostas. */
  function actualizarContador() {
    if (!CFG.apiUrl) return;
    fetch(CFG.apiUrl + (CFG.apiUrl.indexOf("?") >= 0 ? "&" : "?") + "action=count")
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok || typeof j.total !== "number" || j.total < 1) return;
        document.getElementById("contador-n").textContent = new Intl.NumberFormat("pt-PT").format(j.total);
        document.getElementById("contador-txt").textContent = j.total === 1 ? "leitor já respondeu" : "leitores já responderam";
        document.getElementById("contador").hidden = false;
      })
      .catch(function () { /* sem contador: a página continua a funcionar */ });
  }
  actualizarContador();
  setInterval(actualizarContador, 120000);
})();

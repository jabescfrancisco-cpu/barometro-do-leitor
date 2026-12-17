/* Gráficos do Barómetro do Leitor: barras, colunas, barra segmentada e escalas de concordância.
   Feitos em HTML simples, com dica ao passar o rato e leitura por teclado. */
(function () {
  "use strict";

  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* Barras horizontais.
     dados: [{ rotulo, valor, texto, cor, dica }] */
  function barrasH(el, dados, opcoes) {
    opcoes = opcoes || {};
    if (!dados.length) { el.innerHTML = '<p class="vazio">Ainda sem respostas para mostrar.</p>'; return; }
    var max = opcoes.max != null ? opcoes.max : Math.max.apply(null, dados.map(function (d) { return d.valor; }).concat([0]));
    if (!max) max = 1;
    el.innerHTML = '<div class="g-barras">' + dados.map(function (d) {
      var p = Math.max(0, Math.min(1, d.valor / max));
      var cor = d.cor || "var(--bordeaux)";
      var dica = d.dica || (d.rotulo + ": " + d.texto);
      return '<div class="g-linha" tabindex="0" data-dica="' + esc(dica) + '" aria-label="' + esc(dica) + '">' +
        '<span class="g-rotulo">' + esc(d.rotulo) + '</span>' +
        '<span class="g-pista"><span class="g-barra" style="width:calc((100% - 4.5rem) * ' + p.toFixed(4) + ');background:' + cor + '"></span>' +
        '<span class="g-valor">' + d.texto + '</span></span></div>';
    }).join("") + "</div>";
  }

  /* Colunas verticais (ritmo diário, distribuição de notas).
     dados: [{ rotulo, valor, dica, eixo }]; opcoes.rotularMax mostra o valor do topo. */
  function colunas(el, dados, opcoes) {
    opcoes = opcoes || {};
    if (!dados.length) { el.innerHTML = '<p class="vazio">Ainda sem respostas para mostrar.</p>'; return; }
    var max = Math.max.apply(null, dados.map(function (d) { return d.valor; }).concat([0]));
    var topo = escalaLimpa(max);
    var iMax = -1, vMax = -1;
    dados.forEach(function (d, i) { if (d.valor > vMax) { vMax = d.valor; iMax = i; } });
    var meio = topo / 2;
    el.innerHTML =
      '<div class="g-colunas">' +
        '<div class="g-col-area" style="height:' + (opcoes.altura || 180) + 'px">' +
          '<div class="g-grade" style="bottom:100%"><span>' + formatar(topo) + '</span></div>' +
          '<div class="g-grade" style="bottom:50%"><span>' + (meio % 1 === 0 ? formatar(meio) : "") + '</span></div>' +
          dados.map(function (d, i) {
            var h = topo ? (d.valor / topo) * 100 : 0;
            var dica = d.dica || (d.rotulo + ": " + d.valor);
            var rot = (opcoes.rotularMax && i === iMax && d.valor > 0)
              ? '<span class="g-col-rotulo" style="--h:' + h.toFixed(2) + '%">' + formatar(d.valor) + "</span>" : "";
            return '<div class="g-col" tabindex="0" data-dica="' + esc(dica) + '" aria-label="' + esc(dica) + '">' +
              '<span class="g-col-barra" style="height:' + h.toFixed(2) + '%"></span>' + rot + "</div>";
          }).join("") +
        "</div>" +
        '<div class="g-col-eixo">' + dados.map(function (d) { return "<span>" + esc(d.eixo == null ? d.rotulo : d.eixo) + "</span>"; }).join("") + "</div>" +
      "</div>";
  }

  /* Barra segmentada alta: um todo dividido em partes.
     partes: [{ rotulo, valor, texto, cor, tintaClara }] */
  function segmentada(el, partes, opcoes) {
    opcoes = opcoes || {};
    var total = partes.reduce(function (s, p) { return s + p.valor; }, 0);
    if (!total) { el.innerHTML = '<p class="vazio">Ainda sem respostas para mostrar.</p>'; return; }
    el.innerHTML =
      '<div class="g-seg" role="img" aria-label="' + esc(partes.map(function (p) { return p.rotulo + " " + p.texto; }).join(", ")) + '">' +
      partes.filter(function (p) { return p.valor > 0; }).map(function (p) {
        var cor = p.tintaClara ? "#fff" : "var(--tinta)";
        return '<span class="g-seg-parte" tabindex="0" data-dica="' + esc(p.rotulo + ": " + p.texto) + '" style="flex:' + p.valor + ' 1 0;background:' + p.cor + ';color:' + cor + '">' + esc(p.texto) + "</span>";
      }).join("") + "</div>" +
      (opcoes.semLegenda ? "" : legenda(partes));
    esconderTextoQueNaoCabe(el);
  }

  /* Escala de concordância (1 a 5) por afirmação.
     linhas: [{ rotulo, dist: [n1..n5], n }] */
  function likert(el, linhas, opcoes) {
    opcoes = opcoes || {};
    var cores = ["var(--d1)", "var(--d2)", "var(--d3)", "var(--d4)", "var(--d5)"];
    var claras = [true, false, false, false, true];
    var nomes = opcoes.nomes || ["1", "2", "3", "4", "5"];
    var comDados = linhas.filter(function (l) { return l.n > 0; });
    if (!comDados.length) { el.innerHTML = '<p class="vazio">Ainda sem respostas para mostrar.</p>'; return; }
    el.innerHTML = legenda(nomes.map(function (nome, i) { return { rotulo: nome, cor: cores[i] }; })) +
      '<div class="g-likert" style="margin-top:14px">' + linhas.map(function (l) {
        var positivos = l.n ? (l.dist[3] + l.dist[4]) / l.n : 0;
        var partes = l.dist.map(function (v, i) {
          var pct = l.n ? v / l.n : 0;
          return { v: v, pct: pct, cor: cores[i], clara: claras[i], nome: nomes[i] };
        });
        return '<div class="g-likert-linha">' +
          '<span class="g-rotulo">' + esc(l.rotulo) + "</span>" +
          '<div class="g-seg">' + partes.filter(function (p) { return p.v > 0; }).map(function (p) {
            var txt = Math.round(p.pct * 100) + "%";
            return '<span class="g-seg-parte" tabindex="0" data-dica="' + esc(l.rotulo + " | " + p.nome + ": " + txt + " (" + p.v + ")") + '" style="flex:' + p.v + ' 1 0;background:' + p.cor + ";color:" + (p.clara ? "#fff" : "var(--tinta)") + '">' + txt + "</span>";
          }).join("") + "</div>" +
          '<span class="g-likert-valor">' + Math.round(positivos * 100) + "%<small>" + esc(opcoes.rotuloPositivo || "concordam") + "</small></span>" +
          "</div>";
      }).join("") + "</div>";
    esconderTextoQueNaoCabe(el);
  }

  function legenda(itens) {
    return '<div class="g-legenda">' + itens.map(function (i) {
      return '<span><i style="background:' + i.cor + '"></i>' + esc(i.rotulo) + "</span>";
    }).join("") + "</div>";
  }

  function esconderTextoQueNaoCabe(el) {
    requestAnimationFrame(function () {
      el.querySelectorAll(".g-seg-parte").forEach(function (p) {
        if (p.scrollWidth > p.clientWidth + 1) p.textContent = "";
      });
    });
  }

  function tabela(cabecalho, linhas, numericas) {
    numericas = numericas || [];
    return '<table class="tabela"><thead><tr>' + cabecalho.map(function (c, i) {
      return '<th' + (numericas.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + esc(c) + "</th>";
    }).join("") + "</tr></thead><tbody>" + linhas.map(function (l) {
      return "<tr>" + l.map(function (c, i) {
        return "<td" + (numericas.indexOf(i) >= 0 ? ' class="num"' : "") + ">" + esc(c) + "</td>";
      }).join("") + "</tr>";
    }).join("") + "</tbody></table>";
  }

  function escalaLimpa(max) {
    if (max <= 0) return 1;
    var exp = Math.pow(10, Math.floor(Math.log10(max)));
    var passos = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < passos.length; i++) {
      var v = passos[i] * exp;
      if (v >= max) return v;
    }
    return 10 * exp;
  }

  var nf = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 1 });
  function formatar(n) { return nf.format(n); }

  /* Dica ao passar o rato ou ao focar com o teclado */
  var dica;
  function mostrarDica(alvo, x, y) {
    if (!dica) dica = document.getElementById("dica");
    if (!dica) return;
    dica.textContent = alvo.getAttribute("data-dica");
    dica.hidden = false;
    var r = dica.getBoundingClientRect();
    var left = Math.min(window.innerWidth - r.width - 8, x + 14);
    var top = y - r.height - 12;
    if (top < 8) top = y + 18;
    dica.style.left = Math.max(8, left) + "px";
    dica.style.top = top + "px";
  }
  function esconderDica() { if (dica) dica.hidden = true; }
  document.addEventListener("mousemove", function (e) {
    var alvo = e.target.closest && e.target.closest("[data-dica]");
    if (alvo) mostrarDica(alvo, e.clientX, e.clientY); else esconderDica();
  });
  document.addEventListener("focusin", function (e) {
    var alvo = e.target.closest && e.target.closest("[data-dica]");
    if (alvo) { var r = alvo.getBoundingClientRect(); mostrarDica(alvo, r.left + r.width / 2, r.top); }
  });
  document.addEventListener("focusout", esconderDica);
  window.addEventListener("scroll", esconderDica, { passive: true });

  window.Graficos = { barrasH: barrasH, colunas: colunas, segmentada: segmentada, likert: likert, tabela: tabela, esc: esc, formatar: formatar };
})();

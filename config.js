/*
 * Configuração do Barómetro do Leitor.
 * Edite os valores abaixo e grave (no GitHub: botão do lápis, depois "Commit changes").
 */
window.BAROMETRO_CONFIG = {
  // Ligação do formulário Google (a que os leitores abrem para responder).
  formularioUrl: "https://docs.google.com/forms/d/1BtWCXRAYvVUO-HrNhyaR1lNIA_X_1wVyV8OG3dLcqII/viewform",

  // Endereço da aplicação Web do Apps Script (termina em /exec).
  // Enquanto estiver vazio, o painel mostra dados de demonstração.
  apiUrl: "",

  // De quantos em quantos segundos o painel procura novas respostas.
  actualizarCadaSegundos: 60,

  // Logótipo do jornal.
  logotipoUrl: "https://www.economiaefinancas.ao/assets/imagens/logo_jornal_economia_e_financas_angola.svg"
};

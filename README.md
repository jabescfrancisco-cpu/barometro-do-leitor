# Barómetro do Leitor | Jornal de Economia & Finanças

Site do inquérito de satisfação dos leitores, ligado ao Google Forms. Tem duas partes:

| Página | Para quem | O que faz |
| --- | --- | --- |
| `index.html` | Leitores | Apresenta o inquérito, mostra o formulário e o número de participações. |
| `painel.html` | Equipa do jornal | Analisa as respostas à medida que chegam. Só abre com a chave de acesso. |

O painel funciona como uma edição do jornal: a primeira página escreve o título e o resumo a partir das respostas, e há secções para satisfação, perfil dos leitores, conteúdos, concorrência e comentários escritos. Pode filtrar por período, província, idade e frequência de leitura, ver cada gráfico em tabela e exportar as respostas em CSV.

Enquanto o painel não estiver ligado ao formulário, mostra **dados de demonstração**, assinalados no topo da página.

## Ligar o painel ao formulário

Faça estes passos com a conta Google que é dona do formulário, ou com uma conta que o possa editar.

1. **Publique o formulário** no Google Forms (botão *Publicar*). Sem isto, ninguém consegue responder.
2. No editor do formulário, abra o menu de três pontos e escolha **Apps Script**.
3. Apague o código que aparece, cole o conteúdo do ficheiro `codigo-apps-script.gs` e grave.
4. Abra **Definições do projecto** (roda dentada) e, em **Propriedades do script**, adicione:
   - Nome: `CHAVE_ACESSO`
   - Valor: uma frase secreta longa. É a chave que a equipa vai usar para entrar no painel.
5. Carregue em **Implementar > Nova implementação**, escolha o tipo **Aplicação Web** e defina:
   - Executar como: **Eu**
   - Quem tem acesso: **Qualquer pessoa**
6. Carregue em **Implementar** e autorize o acesso ao formulário quando o Google pedir.
7. Copie o endereço da aplicação Web (termina em `/exec`).
8. Neste repositório, abra `config.js`, carregue no lápis para editar, cole o endereço em `apiUrl` e grave com **Commit changes**.
9. Abra o painel e entre com a chave definida no passo 4.

Para confirmar que o script lê o formulário, escolha a função `testarLigacao` no editor do Apps Script e carregue em **Executar**. O registo mostra o número de perguntas e de respostas.

## Segurança

- As respostas só saem do Google quando o painel envia a chave certa. A chave não está no código do site.
- O contador da página pública recebe apenas o número total de respostas.
- Para trocar a chave, altere a propriedade `CHAVE_ACESSO`. Não é preciso voltar a implementar.
- Se alterar o código do Apps Script, crie uma nova versão em **Implementar > Gerir implementações**, para manter o mesmo endereço.

## Se mudar o formulário

A secção *Todas as perguntas* mostra automaticamente qualquer pergunta nova. As outras secções encontram as perguntas pelo título: se mudar um título, mantenha as palavras principais (por exemplo, "idade", "província", "grau de satisfação") ou acrescente as novas palavras na lista `PAPEIS`, no início de `painel.js`.

## Ficheiros

| Ficheiro | Conteúdo |
| --- | --- |
| `index.html`, `publico.js` | Página pública |
| `painel.html`, `painel.js` | Painel reservado |
| `graficos.js` | Gráficos do painel |
| `estilo.css` | Cores, tipos de letra e paginação |
| `config.js` | Endereço do formulário e do Apps Script |
| `codigo-apps-script.gs` | Código a colar no Apps Script do formulário |

O site não precisa de servidor próprio: está alojado no GitHub Pages.

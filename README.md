# Cofre Local — Extensão de Gerenciamento de Senhas

Extensão de navegador (Chrome/Edge, Manifest V3) que importa um arquivo **.csv** de
senhas exportado do LastPass e permite gerenciá-las localmente, no estilo LastPass.

> ⚠️ **PROTÓTIPO SEM CRIPTOGRAFIA.** As senhas ficam salvas em **texto claro** no
> `chrome.storage.local` deste navegador. Qualquer pessoa ou malware com acesso ao
> seu perfil do Chrome consegue lê-las. **Não use com senhas reais críticas.**
> Veja [Como deixar seguro depois](#como-deixar-seguro-depois).

## O que já faz

- 📥 **Importar CSV** no formato de exportação do LastPass
  (`url, username, password, totp, extra, name, grouping, fav`).
- 🔑 **Auto-preenchimento** ao reconhecer o site (match por domínio): detecta o
  formulário de login, preenche sozinho quando há uma única conta e mostra um
  chip "Cofre Local" para escolher entre várias.
- 🔎 **Buscar** por nome, site ou usuário.
- 👁 **Mostrar/ocultar** senha e **copiar** usuário/senha para a área de transferência.
- ➕ **Adicionar**, ✏️ **editar** e 🗑 **excluir** entradas manualmente.
- 📤 **Exportar** de volta para CSV (compatível com LastPass).
- 🖥 **Página completa** (tabela) além do popup — botão ⤢ no rodapé do popup.

### Sobre o auto-preenchimento

O `content.js` roda em **todas as páginas** (por isso a extensão pede
`host_permissions: <all_urls>`) e compara o **domínio base** do site aberto
(ex.: `accounts.google.com` → `google.com`) com o `url` salvo em cada senha.
Só preenche quando o domínio bate; nunca envia nada para fora do navegador.

- **1 conta para o site** → preenche usuário e senha automaticamente.
- **Várias contas** → mostra um chip abaixo do campo para você escolher.
- O preenchimento dispara eventos `input`/`change`, então funciona em sites
  React/Vue (campos controlados).

> ⚠️ Como o cofre é sem criptografia, o autofill leva a senha em texto claro
> para dentro da página. Mais um motivo para usar só dados de teste aqui.

## Como instalar (modo desenvolvedor)

1. Abra o Chrome/Edge e vá em `chrome://extensions` (ou `edge://extensions`).
2. Ative o **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** / **Load unpacked**.
4. Selecione a pasta `C:\Projetos\PasswordManager`.
5. Fixe a extensão na barra e clique no ícone 🔐 para abrir o popup.

## Como testar

Use o arquivo [`exemplo-lastpass.csv`](exemplo-lastpass.csv) incluído:
abra o popup → **⬆️ Importar CSV** → selecione o arquivo. Ele cobre casos difíceis
(vírgula e aspas dentro da senha, quebra de linha no campo de nota).

## Estrutura

| Arquivo | Papel |
| --- | --- |
| `manifest.json` | Configuração MV3 (permissões: `storage`, `clipboardWrite`). |
| `popup.html` / `app.js` | Popup principal (lista + importar/exportar/adicionar). |
| `manager.html` / `manager.js` | Página completa em tabela (também é a página de opções). |
| `content.js` | Auto-preenchimento: injetado em todas as páginas. |
| `styles.css` | Estilo compartilhado (tema claro/escuro automático). |
| `lib/csv.js` | Parser/serializador CSV (RFC-4180, formato LastPass). |
| `lib/store.js` | Camada de armazenamento (`chrome.storage.local`). |
| `lib/domain.js` | Match de domínio base (usado pelo autofill). |
| `gen-icons.js` | Gerador dos ícones PNG (rodar `node gen-icons.js`). |

## Versionamento automático

Um hook `PostToolUse` do Claude Code (em `~/.claude/settings.json`) roda
[`tools/bump-version.js`](tools/bump-version.js) a cada arquivo salvo dentro
desta pasta e incrementa o **patch** de `manifest.json` (`0.1.0 → 0.1.1 → …`).
O `manifest.json` e a pasta `tools/` são ignorados para não gerar bumps em loop.
Assim, toda alteração já sobe a versão — é só recarregar a extensão no Chrome.

## Como deixar seguro depois

O ponto único de mudança é o `lib/store.js`. Para transformar em cofre cifrado:

1. Peça uma **senha-mestra** ao abrir.
2. Derive uma chave com **PBKDF2** (Web Crypto: `crypto.subtle.deriveKey`).
3. Cifre/decifre o array de entradas com **AES-GCM** dentro de
   `saveEntries()` / `loadEntries()` — o resto do app não muda.

Nenhum dado sensível é enviado para fora do navegador em nenhum momento.

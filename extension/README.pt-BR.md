[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph: Extensão Local de Captura em 1 Clique

Envie qualquer vaga aberta no seu navegador (incluindo abas que exigem login e listas em painel dividido) diretamente para o seu CareerGraph local com um clique.

> **Versão Atual:** `v1.0.0` | Manifest V3 | Sem Dependências de Build | [README Principal](../README.pt-BR.md)

## Versões Recentes

| Versão | Data | Resumo |
| :--- | :--- | :--- |
| `v1.0.0` | 2026-12-31 | Disponibilidade Geral `v1.0.0` com documentação e changelogs bilíngues dedicados (`extension/README*.md`, `extension/CHANGELOG*.md`), testes independentes de paridade SemVer e compatibilidade validada com a guarda CSRF de `Origin`. |
| `v0.2.3.1` | 2026-12-31 | Adicionados reinjeção automática de `localhost_bridge.js` via `background.js`, tema Claro/Escuro persistido, troca ao vivo EN/PT-BR, pacote de ícones PNG `i5` e revisão de microcopy em linguagem natural. |
| `v0.1.0` | 2026-12-16 | Primeira versão sem build da extensão local Manifest V3 (`activeTab` e `scripting`, apenas `localhost:3000`) com campos editáveis de Cargo, Empresa e Local validados em 12 portais de vagas. |

Veja o histórico completo da extensão em [CHANGELOG.pt-BR.md](./CHANGELOG.pt-BR.md).

## Como Instalar Localmente (Extensão Sem Compactação)

Nenhum passo de build ou pacote npm é necessário.

1. Suba o CareerGraph localmente:
   ```bash
   docker compose up
   ```
2. Abra a página de extensões do seu navegador baseado em Chromium (`chrome://extensions`, `edge://extensions`, `brave://extensions` ou `arc://extensions`).
3. Ative o **Modo do desenvolvedor** (chave no canto superior direito).
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta `extension/` deste repositório (ou `extension-development/` se estiver testando o ambiente isolado de Development em `localhost:3001`).
5. Fixe **CareerGraph: 1-Click Job Capture** na barra do navegador.

## Como Usar

1. Abra qualquer vaga de emprego no navegador.
2. Clique no ícone da extensão do CareerGraph.
3. Revise ou ajuste Cargo, Empresa e Local detectados e clique em **Salvar no CareerGraph**.
4. O CareerGraph salva a vaga silenciosamente na sua fila em `/jobs`, identifica as regras do ATS e o idioma alvo do currículo, e permite que você continue navegando sem abrir abas extras.

## Como Atualizar a Extensão

Quando sair uma nova versão, o Sino de Notificações e a página `/addon` avisam automaticamente:

1. Rode `./scripts/update.sh` (macOS/Linux) ou `.\scripts\update.ps1` (Windows) para baixar os arquivos atualizados do repositório.
2. Abra `chrome://extensions` (ou a página de extensões do seu navegador) e clique no botão de recarregar em **CareerGraph: 1-Click Job Capture**.
3. O arquivo `background.js` reinjeta `localhost_bridge.js` automaticamente nas abas abertas do CareerGraph para atualizar o status em `/addon` na hora.

## Portais de Vagas Validados

Testada em LinkedIn (vaga direta e busca em painel dividido), Glassdoor (vaga direta e listas), Indeed (Brasil e Internacional, listas e páginas de empresas), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby (direto e incorporado), Lever, Greenhouse (direto e incorporado) e Google Careers / portais próprios.

Se encontrar falha de extração em outro site, abra uma [GitHub Issue](https://github.com/lucashsouza7/career-graph/issues) ou fale comigo pelo [LinkedIn](https://www.linkedin.com/in/lucashfsouza/).

## Modelo de Privacidade e Segurança

| Proteção | Comportamento |
| :--- | :--- |
| Privilégio mínimo (Manifest V3) | Solicita apenas as permissões `activeTab` e `scripting`. |
| Acesso restrito a localhost | A extensão de Produção (`extension/`) acessa apenas `http://localhost:3000/*` e `http://127.0.0.1:3000/*`; a de Development (`extension-development/`) acessa apenas `http://localhost:3001/*` e `http://127.0.0.1:3001/*`. |
| Ponte automática de versão | `background.js` reinjeta `localhost_bridge.js` nas abas abertas ao recarregar a extensão, mantendo `/addon` e o Sino sincronizados sem polling. |
| Zero credenciais ou cookies | Lê apenas o texto visível e a URL da aba ativa quando você clica no ícone (limite de 100.000 caracteres), não usa `innerHTML` e não possui URLs remotas. |

Consulte [CHANGELOG.pt-BR.md](./CHANGELOG.pt-BR.md), [LEGAL_NOTICE.pt-BR.md](../LEGAL_NOTICE.pt-BR.md) e [SECURITY.md](../SECURITY.md) para o histórico de versões, a política de privacidade completa e as fronteiras de segurança.

[English](./CHANGELOG.md) | [Português](./CHANGELOG.pt-BR.md)

# Histórico de Versões

Todas as mudanças relevantes do CareerGraph ficam registradas aqui em ordem cronológica reversa.
Este projeto segue [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [v1.2.0] - 2027-01-02

### Adicionado
- Adicionada detecção automática multi-SO de conflito de portas no host com troca automática (`+1..+20`) e reuso do próprio container nos novos scripts de Produção (`scripts/start.sh`, `scripts/start.ps1`), Desenvolvimento (`scripts/development.sh`, `scripts/development.ps1`) e Atualização (`scripts/update.sh`, `scripts/update.ps1`), usando helpers compartilhados (`scripts/_port_helper.{sh,ps1}`).
- Parametrizadas as portas do `docker-compose.development.yml` via `FRONTEND_DEV_PORT` (`3001`) e `BACKEND_DEV_PORT` (`8001`), propagando `FRONTEND_PORT` / `BACKEND_PORT` ativos para os containers de Produção e Desenvolvimento.
- Adicionados testes automatizados de regressão em `backend/tests/test_version_parity_and_governance.py` validando troca automática de porta ocupada em `scripts/_port_helper.sh`, sintaxe dos scripts e validação dinâmica de `Origin` loopback.

### Alterado
- Atualizada a guarda CSRF de `Origin` no `CorrelationIdMiddleware` (FastAPI) e no proxy Next.js `/api/backend/*` para liberar dinamicamente portas loopback resolvidas (`http://localhost:<port>` e `http://127.0.0.1:<port>`) após validação inteira estrita (`1..65535`), mantendo o bloqueio HTTP `403` para origens externas.
- Atualizadas as extensões Manifest V3 de Produção (`extension/`) e Desenvolvimento (`extension-development/`) para `v1.1.0` com autodescoberta dinâmica de porta restrita a localhost (`http://localhost/*`, `http://127.0.0.1/*`) filtrada por `environment` em `/api/backend/api/v1/health` (`production` vs. `development`), cache da última porta ativa e rodapé/badge/links dinâmicos no popup.
- Atualizados `README.md`, `README.pt-BR.md`, `extension/README*.md`, `extension-development/README.md` e `extension*/CHANGELOG*.md` para documentar `scripts/start.{sh,ps1}`, a detecção automática de portas e a autodescoberta nas extensões.

## [v1.1.0] - 2027-01-02

### Alterado
- Atualizado o stack de frontend para Next.js 16.5.3 (Turbopack), Tailwind CSS 4.3.5 (`@tailwindcss/postcss` e configuração CSS-first com `@theme` e `@custom-variant dark`), ESLint 9.39.5 Flat Config (`eslint.config.mjs`) e TypeScript 6.0.3, mantendo paridade visual completa em Claro/Escuro e EN/PT-BR (`1.190` chaves) no Desktop, Tablet e Mobile.
- Atualizados os runtimes base dos containers e os workflows de CI para `python:3.13-slim` (com sintaxe genérica PEP 695 e validação ao vivo de `fastembed`, `WeasyPrint` e `Playwright` Chromium non-root) e `node:26-alpine` Active LTS (instalando `pnpm@9.15.4` diretamente após a remoção do Corepack no Node 25+, mantendo builds multi-arch em `$BUILDPLATFORM`), com regeneração de `backend/uv.lock` e `frontend/pnpm-lock.yaml`.
- Adicionada a atribuição de `lightningcss` (`MPL-2.0`) em `THIRD_PARTY_NOTICES.md` após auditoria completa dos 481 pacotes npm instalados, sem bloqueadores copyleft.

### Adicionado
- Adicionadas regras `ignore` em `.github/dependabot.yml` para o Dependabot ignorar majors não verificados de Python (`>= 3.14.0-0`) e majors não-LTS de Node (`>= 27.0.0-0`) nos Dockerfiles.
- Adicionados testes automatizados de regressão em `backend/tests/test_docker_multiarch.py` (`test_docker_and_ci_runtime_versions_are_synced` e `test_dependabot_filters_non_lts_docker_runtimes`) para manter as versões de Dockerfile e CI sincronizadas e garantir o filtro LTS do Dependabot.

## [v1.0.1] - 2026-12-31

### Corrigido
- Substituída a emulação QEMU ARM64 em `.github/workflows/release.yml` por runners nativos do GitHub Actions (`ubuntu-latest` para `linux/amd64` e `ubuntu-24.04-arm` para `linux/arm64`) unificados com `docker buildx imagetools create`, eliminando a falha `qemu: uncaught target signal 4 (Illegal instruction)` do Playwright Chromium e publicando as imagens multi-arch de `backend` e `frontend` no GHCR com estabilidade.
- Adicionado teste automatizado de regressão em `backend/tests/test_docker_multiarch.py` (`test_release_workflow_uses_native_arm64_runners_without_qemu`) para impedir o retorno da emulação QEMU em `.github/workflows/release.yml`.

## [v1.0.0] - 2026-12-31

### Adicionado
- Publicado o primeiro lançamento público de Disponibilidade Geral (`v1.0.0`) do CareerGraph sob a [Licença MIT](./LICENSE) oficial (`Copyright (c) 2026 Lucas Souza`), acompanhado de avisos legais e de privacidade bilíngues ([LEGAL_NOTICE.pt-BR.md](./LEGAL_NOTICE.pt-BR.md) e [LEGAL_NOTICE.md](./LEGAL_NOTICE.md)), atribuições completas dos 499 pacotes open-source ([THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)) e governança Maintainer-Driven ([CONTRIBUTING.md](./CONTRIBUTING.md)).
- Publicados documentação bilíngue e changelogs independentes dedicados da extensão do navegador ([extension/README.pt-BR.md](./extension/README.pt-BR.md), [extension/README.md](./extension/README.md), [extension/CHANGELOG.pt-BR.md](./extension/CHANGELOG.pt-BR.md), [extension/CHANGELOG.md](./extension/CHANGELOG.md) e [extension-development/CHANGELOG.md](./extension-development/CHANGELOG.md)), promovendo a extensão para `v1.0.0` em trilha SemVer independente.
- Adicionada proteção CSRF de `Origin` em requisições mutantes tanto no middleware FastAPI quanto no proxy Next.js `/api/backend/*` (permitindo origens localhost e extensões do navegador e bloqueando origens externas com HTTP `403`), headers HTTP de segurança em `frontend/next.config.ts` e redação de `github_pat_` / `gh[pousr]_` nos logs.
- Adicionado `backend/tests/test_version_parity_and_governance.py` validando paridade independente de versões do App e da Extensão, arquivos legais obrigatórios, cross-links bilíngues, integridade de links Markdown, segurança XSS de SVGs, bind loopback no Compose e guarda CSRF de `Origin`.
- Versionados os lockfiles reproduzíveis (`backend/uv.lock` e `frontend/pnpm-lock.yaml`).

### Alterado
- Renomeado globalmente o ambiente isolado de desenvolvimento de `staging` para `development` (`docker-compose.development.yml`, `scripts/development.sh`, `scripts/development.ps1`, `extension-development/`, `APP_ENV=development` e badge âmbar `DEVELOPMENT` na interface).
- Vinculadas as portas do Docker Compose estritamente a `${BIND_HOST:-127.0.0.1}` por padrão em Produção e Development para impedir exposição em redes Wi-Fi ou LAN compartilhadas.
- Atualizados `README.md` e `README.pt-BR.md` com badges de status, Quick Start pull-first (`docker compose up`), tabela completa de recursos (incluindo `/chat`, Backup Criptografado e Reset Seletivo), tabela de variáveis opcionais, estrutura do projeto e rodapé legal.
- Endurecidos `.github/workflows/ci.yml` (`pull-requests: read` no `secret-scan`, `uv run --with pip-audit pip-audit` auditando todos os pacotes do backend e `pnpm build` no `frontend`), `.github/workflows/release.yml` (trava `created=true` no build Docker, `$RUNNER_TEMP`, `gh release create --target` atômico e labels OCI `MIT`) e `.github/dependabot.yml` (ecossistema `docker` e prefixos Conventional Commits).

### Removido
- Removidos 7 componentes legados inalcançáveis pré-Sprint 10 (6.381 linhas de código morto) e 513 chaves i18n sem uso, mantendo 1.190 chaves EN/PT-BR ativas verificadas.
- Apagadas 17 branches locais e 15 branches remotas já mergeadas para manter o repositório limpo no lançamento público.

## [v0.14.0] - 2026-12-31

### Adicionado
- Adicionamos `SECURITY.md` na raiz do repositório com orientações de divulgação responsável via GitHub Private Vulnerability Reporting, além de `.github/dependabot.yml` com atualizações semanais agrupadas para Python, npm e GitHub Actions.
- Adicionamos `frontend/src/lib/notification-sort.ts` (`sortUnifiedNotifications`) e uma checagem automatizada de CI em `frontend/scripts/check-i18n.mjs` (`verifyUnifiedBellNotificationSorting`) garantindo ordenação de não lidas primeiro e mais recentes no topo para todos os tipos de notificação do Sino.

### Alterado
- Revisamos todas as 1.703 chaves de interface em inglês e português do Brasil, além dos popups das extensões de Produção e Staging, removendo jargões internos (`pgvector`, `LangGraph`, `pdfplumber`, `PostgreSQL`, `HITL`, `Live SSE`) e travessões, e ajustando o espaçamento de rótulos PT-BR na extensão.
- Endurecemos o job `extension` em `.github/workflows/ci.yml` para validar privilégio mínimo Manifest V3, cabeçalhos PNG de ícones, zero URLs remotas e zero `innerHTML` tanto em `extension/` (`:3000`) quanto em `extension-staging/` (`:3001`), incluindo `background.js`.

### Corrigido
- Corrigimos 9 defeitos visuais, de layout e responsividade encontrados em inspeção ao vivo (Claro/Escuro e EN/PT-BR) em Desktop (`1280px`), Tablet (`768px`) e Mobile (`375px`): sobreposição da pílula `STAGING` na barra mobile, corte à esquerda no Sino de Notificações no mobile, truncamento dos passos em `/setup`, overflow horizontal das tabelas em `/jobs` e `/status` no tablet, compositor mobile e landmark `<main>` em `/chat`, pílula de rota truncada e badge de saúde em `/settings`, quebra de layout em `/addon` e overflow horizontal mobile em `/analysis/[runId]`.
- Corrigimos a ordenação do Sino de Notificações para que notificações não lidas de qualquer origem (Versão do App, Extensão ou Coach de Perfil) apareçam sempre antes das lidas, ordenadas do timestamp mais recente para o mais antigo, com suporte unificado a Selecionar Todas, Ler Todas e Exclusão em Massa.

## [v0.13.1] - 2026-12-31

### Corrigido
- Atualizamos o `frontend/Dockerfile` para executar os estágios `deps` e `builder` nativamente em `--platform=$BUILDPLATFORM`, mantendo o estágio `runner` na arquitetura alvo (`linux/amd64` e `linux/arm64`) e eliminando falhas `SIGILL` do compilador SWC do Next.js 15 sob emulação QEMU ARM64 nas releases multi-arch do GHCR.
- Adicionamos testes automatizados de regressão em `backend/tests/test_docker_multiarch.py` para manter os estágios de build em `$BUILDPLATFORM`, preservar o `runner` na arquitetura alvo e alertar sobre módulos nativos em runtime no `frontend/package.json`.

## [v0.13.0] - 2026-12-30

### Adicionado
- Construído o **Assistente de Carreira** unificado (`/chat`) com dois espaços ancorados no seu Currículo Base real e na memória local `pgvector`:
  - **Recrutadores e Vagas:** Chat livre com detecção automática de intenção, colagem direta de prints (`Cmd/Ctrl+V`), anexos de imagens e documentos (PNG, JPEG, WebP, PDF, DOCX, MD, TXT), detecção estrita do idioma da mensagem enviada, citações verificadas da memória RAG, resposta otimista com estado de pensamento e botão de 1 clique **Iniciar Adaptação de CV** ao detectar uma vaga.
  - **Coach de Perfil:** Otimização aberta de perfil para qualquer plataforma (LinkedIn, Gupy, Workday, Indeed, portfólio ou site próprio usando apenas arquivos, prints ou texto enviados por você, sem scraping), acompanhada da sub-aba **Meu Perfil Consolidado** (preenchida automaticamente no envio do Currículo Base em `/setup` e sincronizada via extração por IA em Título, Resumo, Experiências com datas, Formação, Certificações, Competências e Idiomas com cópia em 1 clique por seção) e alertas padronizados no Sino de Notificações que abrem uma nova conversa no Coach.
- Adicionado **Backup e Restauração Completa do Workspace** no drawer de Perfil para migração de computador, exportando Currículo Base, Perfil Consolidado, fatos RAG, vagas, execuções, conversas, sugestões, telemetria de IA e, opcionalmente, chaves de API e roteamento **criptografados com senha via Argon2id + AES-256-GCM** (com botão de exibir/ocultar senha, envio via `Enter` e recarregamento automático após importar).
- Adicionado **Reset Seletivo e Hard Reset Completo** na Zona de Perigo do drawer de Perfil (`POST /api/v1/system/reset`) com contagens ao vivo em 7 categorias individuais, opção Selecionar Tudo, atalho para backup e confirmação explícita digitando `RESET`.
- Adicionado o modal **Visualizar CV** (`GET /api/v1/rag/base-cv`) na Etapa 3 de `/setup` e em `/memory` para consultar e copiar o texto exato extraído do Currículo Base salvo localmente.
- Recriados todos os 10 diagramas de arquitetura e fluxo em `README.md`, `README.pt-BR.md` e `docs/architecture/*.md` como SVGs no padrão Archify em `docs/assets/`, validados por lint de layout e inspeção visual em PNG.
- Adicionados o guia **Desenvolvimento Local, Staging Isolado e Como Contribuir** e o widget automático de **Contribuidores** (`contrib.rocks`) nos READMEs, tags Docker isoladas (`careergraph-backend:staging`, `careergraph-frontend:staging`) em `docker-compose.staging.yml` e `extension-staging/` (`localhost:3001`) versionada no Git com testes automatizados de segurança de manifesto.

### Alterado
- Atualizadas as tabelas bilíngues de Stack Técnica e revisados todos os 10 documentos do projeto (`PRODUCT.md`, `ARCHITECTURE.md`, `DESIGN.md`, `SECURITY.md`, `BACKLOG.md`, `extension/README.md` e `docs/architecture/*.md`), removendo referências aposentadas a Arize Phoenix, `next/font/google` e `shadcn/ui`.
- Reordenado `docs/ai-context/LESSONS_LEARNED.md` do mais recente para o mais antigo e ampliada a cobertura bilíngue da interface para `1.703` chaves verificadas em EN e PT-BR.

## [v0.12.0] - 2026-12-30

### Adicionado
- Construído o **ATS Orchestrator** determinístico no LangGraph (`ats_orchestrator`) com roteamento condicional (`StateGraph.add_conditional_edges`) para 7 pares de especialistas em LangChain `ChatPromptTemplate` (`gupy`, `workday`, `greenhouse`, `lever`, `ashby`, `linkedin` e `generic`) na escrita (`writer_*`) e auditoria ATS (`auditor_*`), com checagens determinísticas por plataforma e 24 evals automatizados (`backend/tests/evals/test_eval_ats_specialists.py`) sem adicionar latência extra de LLM.
- Adicionada publicação automática de imagens Docker multiarquitetura (`linux/amd64` e `linux/arm64`) no GitHub Container Registry (`ghcr.io`) via `.github/workflows/release.yml`, atualizando `docker-compose.yml` e `scripts/update.{sh,ps1}` para baixar imagens prontas em ~15 segundos com fallback automático para build local.
- Atualizada a documentação bilíngue de arquitetura (`docs/architecture/agents-and-ingestion-flow.md` e `agents-and-ingestion-flow.pt-BR.md`) detalhando o ATS Orchestrator e os subagentes especialistas no LangGraph.

### Alterado
- Auditoria completa dos Agentes 0 a 4 no backend: Agente 0 unificado em `run_structured_agent_call`, proteção `escape_xml_delimiters` aplicada nos 5 agentes, piso de similaridade RAG (`0.25` com garantia mínima top-3) no Agente 1, rubrica de plataforma no Agente 3 e migração do resumo de `GET /api/v1/telemetry/events` para agregações SQL (`COUNT`/`SUM`/`AVG`/`GROUP BY`) com paginação `OFFSET`/`LIMIT`.
- Modal **Atualizar o CareerGraph** redesenhado para remover o download de scripts pelo navegador (`update-careergraph-vX.Y.Z`) e destacar a cópia em 1 clique do comando por sistema operacional (`./scripts/update.sh` no macOS/Linux e `.\scripts\update.ps1` no Windows) com seletor de SO em EN e PT-BR (`1.497` chaves), eliminando alertas do macOS Gatekeeper e Windows SmartScreen.
- Todos os IDs `CG-XXX` do backlog foram alinhados ao número exato da Sprint (`CG-009a`..`CG-015b`) nos arquivos do repositório e nos títulos de PRs anteriores no GitHub, com a coluna `Sprint` posicionada antes de `ID` em `BACKLOG.md`.

## [v0.11.1] - 2026-12-29

### Corrigido
- Substituímos os downloads em tempo de build do `next/font/google` em `frontend/src/app/layout.tsx` por stacks de fonte CSS locais e offline-safe (`--font-display`, `--font-sans`, `--font-mono`) em `frontend/src/app/globals.css`, garantindo que `docker compose up --build` nunca falhe por oscilações do Google Fonts.
- Adicionada verificação automática de regressão em `frontend/scripts/check-i18n.mjs` impedindo novas importações de `next/font/google` no CI.

## [v0.11.0] - 2026-12-29

### Adicionado
- Telemetria Nativa de IA no PostgreSQL (`llm_telemetry_events`, `GET/DELETE /api/v1/telemetry/events`) registrando provedor, modelo, contagem de tokens, latência, fallback e classe de erro em 100% das chamadas de LLM (agentes, cartas/mensagens, tradução e testes de chave/Ollama), sem salvar prompts ou dados pessoais.
- Paginação no servidor (`20`, `50` ou `100` linhas por página) e limpeza automática de registros com mais de 7 dias (na inicialização do Docker, a cada 6 horas em segundo plano e sob consulta) no painel de Telemetria de IA em `/status#telemetry` e por execução em `/analysis/[runId]`.
- Exclusão em lote com confirmação (`POST /api/v1/jobs/bulk-delete`) na barra contextual de seleção para todas as 6 fases de `/jobs` (Kanban e Tabela).
- Ambiente isolado de Staging para desenvolvimento (`docker-compose.staging.yml`, portas `3001/8001`, volumes `careergraph-staging` separados, badge âmbar `STAGING` e gerador local `./scripts/staging.{sh,ps1} extension` fora do Git), mantendo a extensão pública `extension/` 100% exclusiva para Produção (`localhost:3000`).
- Barra de progresso com cronômetro em tempo real no envio do Currículo Base na Etapa 3 de `/setup`.
- Notas de versão bilíngues padronizadas (`CHANGELOG.md`, `CHANGELOG.pt-BR.md`), `.github/workflows/release.yml` atualizado para publicar GitHub Releases bilíngues automaticamente e lista de entregas concluídas no `BACKLOG.md` ordenada da mais recente para a mais antiga com a data de merge de cada PR.

### Alterado
- Container do Arize Phoenix aposentado e 5 dependências Python do OpenTelemetry/OpenInference removidas, reduzindo o consumo de memória local e eliminando quebras com o LangChain v1.x.
- Rótulos técnicos de saúde em `/setup`, `/status` e `/memory` substituídos por nomes amigáveis ao usuário final (`Motor do CareerGraph`, `Armazenamento Local`, `Busca Inteligente de Memória`, `Monitor de Atividade de IA`), com `CareerGraph v0.11.0` exibido claramente como versão da aplicação inteira.
- Inclusão de chaves de API cloud simplificada para um único campo Bulk Paste (1 ou várias chaves por linha) em `/setup` e `/settings`, e aba Roteamento de Modelos unificada em um único botão `Salvar Roteamento` sem o card redundante de URL Base do Ollama.
- Identificadores de backlog migrados globalmente de `BL-` para `CG-` nos arquivos do repositório e nos títulos dos PRs já mergeados no GitHub.

### Corrigido
- Modo de raciocínio oculto (`reasoning=False`) desabilitado automaticamente em modelos locais *thinking* do Ollama (`qwen3`, `deepseek-r1`, `qwq`), timeout local ajustado para `180s`, fim de double-timeout no fallback e retorno limpo `HTTP 504` (`llm_timeout`) em caso de timeout na análise do CV.
- Gravação de telemetria executada em sessão independente do banco para que chamadas com erro ou timeout não desapareçam no rollback da requisição.

## [v0.10.0] - 2026-12-29

### Adicionado
- Nova interface Web no layout `v5 Split Workbench` com temas Claro e Escuro persistidos, marca `i5`, painel lateral de Perfil e Regras Padrão, sininho de notificações e 1.463 chaves de tradução EN/PT-BR.
- Central unificada de Vagas (`/jobs`) reunindo captura em lote de até 100 URLs, deduplicação canônica, processamento linear, exportação ZIP em massa, visualizações Kanban e Tabela agrupada estilo Asana, arrastar e soltar, setas de prioridade e Inspetor da Vaga em 50% da tela.
- Tradução bilíngue da memória RAG (`/memory` com modal de progresso `1/N`), Setup Guiado em 6 etapas (`/setup`), `/settings` em 4 abas, `/status` e `/addon`.
- Verificador somente leitura de novas versões no GitHub e da extensão (`/VERSION`, `GET /api/v1/health/version`, `.github/workflows/release.yml` e `scripts/update.{sh,ps1}`).
- Motor Humanizer em tempo de execução (`backend/app/agents/humanizer.py`) que remove travessões e clichês de IA em novas cartas de apresentação e mensagens ao recrutador.

### Alterado
- Dependências do backend atualizadas para `langchain-*` v1.x, `langgraph` v1.x, `langgraph-checkpoint-postgres` v3.x, `cryptography` 51.x e `pytest` 9.x.
- Extensão Manifest V3 atualizada para `v0.2.3.1` com reinjeção automática via `background.js` e sincronização ao vivo da versão com abas abertas do CareerGraph.
- Documentação de arquitetura reorganizada em guias bilíngues humanizados (EN e PT-BR) em `docs/architecture/`.

## [v0.9.0] - 2026-12-17

### Adicionado
- Rastreador de Candidaturas (`/tracker`, `GET/PATCH /api/v1/tracker`) com visualizações em Tabela e Kanban de 4 colunas, status e notas persistidos, data automática de envio e downloads diretos.
- Alternância bilíngue completa EN e PT-BR em todas as rotas da interface Web, validada por verificação automática de paridade de chaves (`frontend/scripts/check-i18n.mjs`).
- Suíte automatizada de avaliações em dois níveis (`pytest -m eval` offline no CI para RAG multilíngue, anti-alucinação, validação ATS com `pdfplumber` e regressão E2E do rastreador, além de juiz local opcional com Ollama / `DeepEval`).

## [v0.8.0] - 2026-12-17

### Adicionado
- Gestor de Memória RAG (`/memory`) para listar, filtrar, buscar (por palavra-chave e semântica multilíngue), adicionar, editar com re-embedding automático e remover fatos de carreira.
- Exportação e importação de backup JSON sem segredos (modos `merge` e `replace` com limite de 10 MB e validação estrita de esquema).
- Painel ao vivo de Saúde das Chaves em `/settings` com teste individual, reset de cooldown e horários no fuso local.

## [v0.7.0] - 2026-12-17

### Adicionado
- Painel de Entrega (`/delivery/[runId]`) com Scorecard do Recrutador, diff determinístico O Que Mudou e Por Quê, prévia lado a lado do PDF versus texto cru extraído pelo `pdfplumber` e geração sob demanda de Carta de Apresentação e Mensagem ao Recrutador.
- Exportação em lote em ZIP com 1 clique (`GET /api/v1/batches/{id}/export.zip`) reunindo currículos finalizados e rascunhos de contato com nomes de arquivo sanitizados.

## [v0.6.0] - 2026-12-17

### Adicionado
- Fila linear sequencial de lotes (`/batches`, de 1 a 25 vagas) com reset automático do pool de chaves e barra de progresso em tempo real via W3C SSE.
- Cards inline Human-in-the-Loop para colagem manual da vaga, perguntas inéditas salvas no RAG para vagas seguintes e resolução de conflitos de memória, com controles de Pular e Cancelar.

## [v0.5.0] - 2026-12-16

### Adicionado
- Pipeline LangGraph de 4 agentes (Analista, Redator Ancorado, Avaliador Recrutador com ciclo limitado de revisões e Auditor de Parser) com checkpoints no PostgreSQL.
- Exportação de currículos em PDF (WeasyPrint), DOCX e Markdown com validação de ida e volta no `pdfplumber` e nomes padronizados.
- Extensão local Manifest V3 (`extension/`) para captura de vagas em 1 clique em 12 portais usando apenas permissões `activeTab` e `scripting`.

## [v0.4.0] - 2026-12-16

### Adicionado
- Pipeline ético de ingestão de URLs em 3 camadas com redirecionamentos protegidos contra SSRF, adaptadores de APIs públicas de ATS e Playwright Chromium via proxy loopback com pinning de IP.
- 12 perfis de regras ATS, detecção de idioma alvo do currículo, fallback ético para colagem manual em telas de login e interface `/jobs`.

## [v0.3.0] - 2026-12-16

### Adicionado
- Assistente de Onboarding em 4 etapas (`/onboarding`) com upload seguro de Currículo Base (`.pdf`, `.docx`, `.md`, `.txt`), embeddings locais multilíngues via `fastembed` ONNX no `pgvector`, entrevista de lacunas do Agente 0 e resolução de conflitos.
- Fallback opcional de nuvem para Ollama local no `KeyPoolManager` e em `/settings`.

## [v0.2.0] - 2026-12-16

### Adicionado
- Cofre local criptografado com AES-256-GCM, opção de senha mestra via Argon2id e rotação de chaves somente escrita.
- Fábrica Multi-LLM (Gemini, OpenAI, Claude, GitHub Models, Azure OpenAI e Ollama local), failover por `(chave, modelo)` e tela `/settings`.

## [v0.1.0] - 2026-12-16

### Adicionado
- Stack inicial em Docker Compose multi-arquitetura (`pgvector:pg16`, backend FastAPI, frontend Next.js) com migração base do Alembic, endpoints de saúde e prontidão e logs JSON estruturados sanitizados com `correlation_id`.

[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

![Versão](https://img.shields.io/badge/version-1.2.0-0F172A)
![Licença: MIT](https://img.shields.io/badge/License-MIT-15803D)
[![CI: CareerGraph](https://github.com/lucashsouza7/career-graph/actions/workflows/ci.yml/badge.svg)](https://github.com/lucashsouza7/career-graph/actions/workflows/ci.yml)
![Docker: Multi-Arch](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2563EB)
![Privacidade: 100% Local-First](https://img.shields.io/badge/Privacy-100%25%20Local--First-0E7490)

O CareerGraph é uma aplicação open-source, 100% local, baseada em múltiplos agentes de IA que adapta currículos, cartas de apresentação e mensagens a recrutadores para cada vaga e valida cada arquivo exportado em um parser de PDF real.

> **Versão Atual:** Aplicação `v1.2.0` | Extensão do Navegador `v1.1.0` | 100% Local-First e Open-Source

## Versões Recentes
| Versão | Data | Resumo |
| :--- | :--- | :--- |
| `v1.2.0` | 2027-01-02 | Adicionada detecção automática multi-SO de conflito de portas com fallback `+1..+20` e reuso do próprio container (`scripts/start.{sh,ps1}`, `scripts/development.{sh,ps1}`, `scripts/update.{sh,ps1}`), guarda CSRF de `Origin` loopback dinâmica e extensões `v1.1.0` (`extension/` e `extension-development/`) com autodescoberta de porta isolada por ambiente. |
| `v1.1.0` | 2027-01-02 | Atualizado o frontend para Next.js 16.5.3 (Turbopack), Tailwind CSS 4.3.5, ESLint 9.39.5 flat config e TypeScript 6.0.3 com paridade visual Claro/Escuro e EN/PT-BR; atualizados os runtimes Docker e o CI para `python:3.13-slim` e `node:26-alpine` Active LTS; e adicionadas regras `ignore` no `.github/dependabot.yml` para ignorar tags Python não verificadas e Node não-LTS. |
| `v1.0.1` | 2026-12-31 | Corrigido o build multi-arch do backend no GHCR migrando `.github/workflows/release.yml` da emulação QEMU ARM64 para runners nativos do GitHub Actions (`ubuntu-latest` e `ubuntu-24.04-arm`) unificados via `docker buildx imagetools create`, eliminando falhas `SIGILL` do Playwright. |

Veja o histórico completo em [CHANGELOG.pt-BR.md](./CHANGELOG.pt-BR.md).

## Como o CareerGraph Funciona

![Como o CareerGraph Funciona](./docs/assets/how-careergraph-works-pt-br.svg)

O CareerGraph executa cinco agentes especializados no LangGraph diretamente na sua máquina, combinados com um ATS Orchestrator determinístico que roteia para 7 pares de especialistas por plataforma (`Gupy`, `Workday`, `Greenhouse`, `Lever`, `Ashby`, `LinkedIn` e `Genérico`):

| Agente | Função |
| :--- | :--- |
| Agente 0 (Curador de Perfil) | Conduz a entrevista inicial no Setup Guiado para preencher métricas ausentes e resolve conflitos de fatos antes de sobrescrever a memória. |
| Agente 1 (Analista de Vaga) | Extrai requisitos, detecta o idioma alvo do currículo e consulta o RAG multilíngue em `pgvector` (`fastembed` ONNX) antes de gerar novas perguntas. |
| Agente 2 (Redator de CV ATS) | Reescreve o currículo usando apenas fatos verificados do Currículo Base e da memória RAG seguindo o guia do ATS alvo, sem inventar habilidades ou números. |
| Agente 3 (Recrutador e Avaliador) | Avalia aderência à vaga, bloqueia afirmações sem lastro e solicita revisões limitadas quando necessário. |
| Agente 4 (Auditor de Parser) | Gera PDF (`WeasyPrint`), DOCX (`python-docx`) e Markdown no padrão ATS-safe e valida a leitura real com `pdfplumber`. |

## Principais Recursos

| Área | O que faz |
| :--- | :--- |
| Captura em 1 Clique e Deduplicação | Capture vagas de qualquer aba aberta com a extensão local Manifest V3 (`extension/`), ou cole até 100 links públicos direto em `/jobs` com deduplicação canônica de URL. Quando um portal exige login ou bloqueia robôs, o sistema orienta o uso da extensão sem burlar proteções. |
| Central Unificada de Vagas e Lotes | Processe vagas individuais ou lotes sequenciais de até 25 vagas em `/jobs` com Kanban e Tabela agrupada estilo Asana em 6 fases, progresso ao vivo via SSE, cards interativos de perguntas (*Human-in-the-Loop*), ações individuais de Pular ou Cancelar, exclusão em lote confirmada e exportação em massa em ZIP. |
| Assistente de Carreira e Coach (`/chat`) | Converse com seu Currículo Base e memória verificada em duas abas ancoradas em RAG: **Recrutadores e Vagas** (colagem de prints `Cmd/Ctrl+V`, anexos de arquivos e botão de 1 clique para iniciar adaptação de CV) e **Coach de Perfil** (revisão multiplataforma sem scraping, **Meu Perfil Consolidado** com cópia em 1 clique por seção e alertas no Sino). |
| Análise Explicável do CV (`/analysis/[runId]`) | Revise o Scorecard do Recrutador, diff estruturado "O Que Mudou e Por Quê", comparação lado a lado "Humano vs. Máquina" (PDF vs. `pdfplumber`), telemetria de IA por execução e geração humanizada de Carta de Apresentação (PDF/TXT/MD + Copiar) e Mensagem ao Recrutador (Copiar). |
| Memória Multilíngue e Migração Criptografada | Pergunte uma vez e reaproveite fatos em vagas em português e inglês em `/memory` (`pgvector` + `fastembed` ONNX local). Migre de computador com segurança usando **Backup e Restauração Completa** (chaves LLM opcionais criptografadas com Argon2id + AES-256-GCM) e **Reset Seletivo e Hard Reset** em 7 categorias. |
| Roteamento Multi-LLM e Cofre Local | Conecte Google Gemini, OpenAI, Anthropic Claude, GitHub Models, Azure OpenAI e Ollama local com listagem ao vivo de modelos, failover por `(chave, modelo)`, Fluxo de Prioridade de Consulta e cofre AES-256-GCM (com senha Argon2id opcional). |
| Telemetria Nativa, Atualizações e Qualidade | Acompanhe a telemetria nativa de execução de IA no PostgreSQL (`/status#telemetry`), receba avisos de novas versões da aplicação e da extensão no Sino de Notificações e valide RAG, grounding, fidelidade ATS e paridade i18n via `pytest -m eval` e `pnpm test`. |

## Execução Rápida (Zero `.env`)
Exige apenas Docker Desktop (macOS/Windows) ou Docker Engine + Compose (Linux). Imagens multi-arquitetura prontas (`linux/amd64`, `linux/arm64`) são baixadas automaticamente do GHCR em segundos.

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph

# Recomendado: verifica se as portas 3000 / 8000 estão livres e troca automaticamente se ocupadas
# macOS / Linux
./scripts/start.sh

# Windows PowerShell
.\scripts\start.ps1
```

*(Você também pode rodar `docker compose up` diretamente se preferir portas fixas, ou `./scripts/start.sh up --build` / `.\scripts\start.ps1 -Build` para compilar as imagens localmente em vez de baixar do GHCR.)*

### Detecção Automática de Conflito de Portas
Antes de subir os containers, os scripts `scripts/start.{sh,ps1}`, `scripts/update.{sh,ps1}` e `scripts/development.{sh,ps1}` verificam se as portas necessárias já estão ocupadas no seu computador:

| Comportamento | Como Funciona |
| :--- | :--- |
| Portas padrão | Produção usa `3000` (interface Web) e `8000` (API); Desenvolvimento usa `3001` (interface Web) e `8001` (API). |
| Reuso do próprio container | Se o próprio CareerGraph já estiver rodando na porta alvo, o script reconhece o container do projeto e mantém a mesma porta em vez de pular para outra. |
| Troca automática (`+1..+20`) | Se outra aplicação estiver usando a porta, o script exibe um aviso, escolhe automaticamente a próxima porta livre, libera essa porta loopback na validação anti-CSRF de `Origin` dentro dos containers e imprime as URLs exatas prontas para abrir. |
| Autodescoberta na extensão | Tanto a extensão de Produção (`extension/`) quanto a de Desenvolvimento (`extension-development/`) escaneiam a faixa local em `localhost` e conectam apenas ao ambiente correspondente (`production` vs. `development`), sem configuração manual. |

Abra a URL exibida no terminal (padrão `http://localhost:3000`). Na primeira execução, o sistema leva você ao Setup Guiado (`/setup`); após concluir o setup, `/` abre diretamente na tela de Vagas (`/jobs`). Por padrão, o Docker vincula as portas estritamente em `127.0.0.1` para que seus dados locais nunca fiquem expostos em redes Wi-Fi ou LAN compartilhadas.

| Tela / Endpoint | Endereço Local |
| :--- | :--- |
| Setup Guiado (assistente em 6 etapas) | `http://localhost:3000/setup` |
| Central de Vagas (Captura, Lotes, Kanban e Tabela) | `http://localhost:3000/jobs` |
| Assistente de Carreira (Chat Recrutador e Profile Coach) | `http://localhost:3000/chat` |
| Análise do CV e Mensagens (por execução) | `http://localhost:3000/analysis/<runId>` |
| Memória RAG Bilíngue e Backup JSON | `http://localhost:3000/memory` |
| Configurações de IA, Cofre e Roteamento | `http://localhost:3000/settings` |
| Status do Sistema, Telemetria de IA e Atualizações | `http://localhost:3000/status` |
| Extensão do Navegador / Add-on | `http://localhost:3000/addon` |
| API de Prontidão (Readiness) | `http://localhost:8000/api/v1/health/ready` |

Comandos úteis no dia a dia:
```bash
# Acompanhar logs JSON do backend e frontend em tempo real
docker compose logs -f backend frontend

# Rodar evals offline de RAG, grounding e leitura ATS
docker compose exec backend pytest -m eval -v

# Atualizar Produção para a última versão (macOS / Linux)
./scripts/update.sh

# Atualizar Produção para a última versão (Windows PowerShell)
.\scripts\update.ps1
```

## Variáveis Opcionais de Configuração
Nenhum arquivo `.env` é necessário. Todos os ajustes abaixo são opcionais:

| Variável | Padrão | Finalidade |
| :--- | :--- | :--- |
| `BIND_HOST` | `127.0.0.1` | Interface de rede para as portas do Docker (restrita ao loopback por padrão). |
| `FRONTEND_PORT` / `BACKEND_PORT` | `3000` / `8000` | Portas locais preferenciais para interface Web e API em Produção (`scripts/start.{sh,ps1}` e `scripts/update.{sh,ps1}` trocam automaticamente se estiverem ocupadas). |
| `FRONTEND_DEV_PORT` / `BACKEND_DEV_PORT` | `3001` / `8001` | Portas locais preferenciais para o ambiente isolado de Desenvolvimento (`scripts/development.{sh,ps1}` troca automaticamente se estiverem ocupadas). |
| `UPDATE_CHECK_ENABLED` | `true` | Defina como `false` para desativar checagens somente leitura de novas versões no GitHub. |
| `OLLAMA_DEFAULT_BASE_URL` | `http://host.docker.internal:11434` | Endereço do Ollama local acessível a partir do container backend. |

## Caminho Recomendado: Extensão Local de 1 Clique
A forma mais rápida e confiável de coletar vagas é pela extensão local Manifest V3 incluída no repositório (`extension/`, versão `v1.1.0`). Como muitos portais exigem login ou usam painéis divididos, capturar direto da aba que você já está lendo traz dados mais limpos e mantém a URL canônica para evitar duplicidades.

### Como Instalar (Chrome, Edge, Brave ou Arc, Sem Build)
1. Suba o CareerGraph localmente com `./scripts/start.sh` (macOS/Linux) ou `.\scripts\start.ps1` (Windows).
2. Abra a página de extensões do navegador (`chrome://extensions`, `edge://extensions`, `brave://extensions` ou `arc://extensions`).
3. Ative o **Modo do desenvolvedor** no canto superior direito.
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta `extension/` deste repositório.
5. Fixe **CareerGraph: 1-Click Job Capture** na barra do navegador.

Clique no ícone da extensão em qualquer vaga aberta, ajuste Título, Empresa ou Localização se quiser e clique em **Salvar no CareerGraph**. Veja o guia completo em [extension/README.pt-BR.md](./extension/README.pt-BR.md) ([English](./extension/README.md)).

### Segurança da Extensão e Portais Validados
A extensão solicita apenas `activeTab` e `scripting`, restringe `host_permissions` e `content_scripts` estritamente a `http://localhost/*` e `http://127.0.0.1/*` (descobrindo automaticamente a porta ativa do CareerGraph e validando o `environment` para não misturar Produção e Desenvolvimento), nunca acessa cookies ou credenciais, não possui URLs remotas nem uso de `innerHTML`, e é verificada a cada push no CI.

Validada em 12 portais e plataformas ATS: LinkedIn (vaga direta e busca em painel dividido), Glassdoor, Indeed (Internacional e Brasil), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby, Lever, Greenhouse e portais próprios como Google Careers.

## Stack Técnica (100% Open-Source)
| Camada | Tecnologias |
| :--- | :--- |
| Backend | FastAPI (Python 3.13 / `>=3.12`), Uvicorn, SQLAlchemy (async), `asyncpg`, `psycopg` v3, Alembic, Pydantic v2, `uv` |
| IA e Multi-LLM | LangChain v1.x (`langchain-core`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama`), LangGraph v1.x (`langgraph-checkpoint-postgres` v3.x) |
| Frontend | Next.js 16 (App Router, Turbopack), React 19, TypeScript 6, Tailwind CSS v4, ESLint 9 Flat Config, Lucide Icons, `pnpm` |
| Extensão de Navegador | Vanilla JS/HTML/CSS Manifest V3 (sem dependências de build; `extension/` para Produção e `extension-development/` para Development) |
| Banco e RAG | PostgreSQL 16 + `pgvector` (HNSW 384d), `fastembed` (embeddings multilíngues locais via ONNX Runtime) |
| Ingestão e Exportação | `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| Segurança | `cryptography` (cofre criptografado AES-256-GCM), `argon2-cffi` (senha Argon2id opcional), proxy SSRF com IP pinning, guarda CSRF de `Origin` |
| Observabilidade e QA | Logs JSON estruturados (`correlation_id` + redação de segredos/PII), telemetria nativa de IA no PostgreSQL (`/status#telemetry`), `pytest`, `pytest -m eval`, `Ruff`, `DeepEval` local opcional |
| Execução e Distribuição | Docker Compose multi-arquitetura (`linux/amd64`, `linux/arm64`), imagens automatizadas no `ghcr.io` e overlay isolado de Development (`docker-compose.development.yml`) |

## Estrutura do Projeto
```text
career-graph/
├── backend/                   # API FastAPI, agentes LangGraph, cofre, pool de chaves, ingestão, exportação e evals
├── frontend/                  # Interface Next.js 16 App Router (EN/PT-BR, Claro/Escuro, v5 Split Workbench)
├── extension/                 # Extensão Manifest V3 de Produção (autodescoberta de porta Prod)
├── extension-development/     # Extensão Manifest V3 isolada de Development (autodescoberta de porta Dev)
├── scripts/                   # Scripts multi-SO de início (start.{sh,ps1}), atualização (update.{sh,ps1}) e Development (development.{sh,ps1})
├── docs/
│   ├── architecture/          # Guias bilíngues públicos de arquitetura e fluxo multiagente
│   ├── assets/                # Diagramas SVG Archify de arquitetura e fluxo
│   └── ai-context/            # Memória compacta AI-first e matriz de regressão
├── docker-compose.yml         # Stack local de Produção (loopback 127.0.0.1:3000 / :8000)
├── docker-compose.development.yml # Overlay isolado de Development (127.0.0.1:3001 / :8001)
└── .github/workflows/         # CI gratuito (ci.yml) e Release bilíngue + GHCR pós-merge (release.yml)
```

## Desenvolvimento Local e Governança
O CareerGraph é livre para uso e fork sob a [Licença MIT](./LICENSE) e segue um modelo de governança **maintainer-driven** (veja [CONTRIBUTING.md](./CONTRIBUTING.md)). Você pode testar personalizações com segurança no seu próprio fork usando o ambiente isolado de Development (`localhost:3001` / `8001`, volumes Docker separados, tags `:development` e `extension-development/`):

```bash
# macOS / Linux
./scripts/development.sh up

# Windows PowerShell
.\scripts\development.ps1 up
```

Por favor, abra uma [GitHub Issue](https://github.com/lucashsouza7/career-graph/issues) antes de investir tempo em um Pull Request voltado para a `main` oficial.

## Feedback, Bugs e Sugestões de Melhoria
Encontrou algum erro, falha de extração em um portal de vagas ou tem uma ideia de melhoria para o CareerGraph? Abra um relato diretamente na [guia de Issues do GitHub](https://github.com/lucashsouza7/career-graph/issues) ou fale comigo pelo [LinkedIn (Lucas Souza)](https://www.linkedin.com/in/lucashfsouza/).

## Governança, Privacidade e Aviso Legal
- **Licença:** Distribuído sob a [Licença MIT](./LICENSE) (`Copyright (c) 2026 Lucas Souza`).
- **Isenções e Privacidade (LGPD e GDPR):** Executa localmente sem coleta de telemetria pelo autor. Leia [LEGAL_NOTICE.pt-BR.md](./LEGAL_NOTICE.pt-BR.md) ([English version](./LEGAL_NOTICE.md)) para isenções de garantia, responsabilidade por revisão de conteúdo gerado por IA, aviso sobre provedores de LLM em nuvem e política de privacidade da extensão.
- **Segurança e Atribuições:** Consulte [SECURITY.md](./SECURITY.md) para reporte privado de vulnerabilidades, [CONTRIBUTING.md](./CONTRIBUTING.md) para governança do repositório e [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) para atribuições open-source.

## Documentação do Projeto
- [Visão Geral e Arquitetura (PT-BR)](./docs/architecture/overview-and-architecture.pt-BR.md) | [(EN)](./docs/architecture/overview-and-architecture.md)
- [Fluxo de Agentes, Ingestão e Multi-LLM (PT-BR)](./docs/architecture/agents-and-ingestion-flow.pt-BR.md) | [(EN)](./docs/architecture/agents-and-ingestion-flow.md)
- [Guia da Extensão de Navegador (PT-BR)](./extension/README.pt-BR.md) | [(EN)](./extension/README.md)
- [Fonte da Verdade do Produto (EN)](./docs/ai-context/PRODUCT.md) | [Mapa de Arquitetura (EN)](./docs/ai-context/ARCHITECTURE.md) | [Sistema de Design (EN)](./docs/ai-context/DESIGN.md) | [Baseline de Segurança (EN)](./docs/ai-context/SECURITY.md) | [Roadmap e Backlog (EN)](./docs/ai-context/BACKLOG.md)

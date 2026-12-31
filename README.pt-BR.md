[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

O CareerGraph é uma aplicação open-source, 100% local, baseada em múltiplos agentes de IA que adapta currículos para cada vaga e valida cada arquivo exportado em um parser de PDF real.

> **Versão Atual:** Aplicação `v0.13.1` | Extensão do Navegador `v0.2.3.1` | 100% Local-First e Open-Source

## Versões Recentes
| Versão | Data | Resumo |
| :--- | :--- | :--- |
| `v0.13.1` | 2026-12-31 | Corrigido o build Docker multi-arch (`linux/amd64` e `linux/arm64`) do frontend no GHCR executando `deps` e `builder` nativamente em `$BUILDPLATFORM` para eliminar falhas QEMU `SIGILL`, com testes automatizados de regressão. |
| `v0.13.0` | 2026-12-30 | Assistente de Carreira RAG unificado (`/chat` com chat multimodal Recrutadores e Vagas + Coach de Perfil e Perfil Consolidado), Backup e Restauração com chaves criptografadas Argon2id + AES-256-GCM, Reset Seletivo e Hard Reset em 7 categorias, Visualizar CV, 10 diagramas Archify em SVG, Stack e docs atualizados e Staging comunitário (`extension-staging/`). |
| `v0.12.0` | 2026-12-30 | ATS Orchestrator no LangGraph + 7 pares de especialistas em LangChain (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn e Genérico), auditoria dos Agentes 0 a 4 e agregação SQL de telemetria, modal de atualização sem Gatekeeper, imagens Docker multi-arch no GHCR (`ghcr.io`) e IDs `CG-XXX` alinhados por Sprint. |

Veja o histórico completo em [CHANGELOG.pt-BR.md](./CHANGELOG.pt-BR.md).

## Últimas Atualizações (`v0.13.0`, Sprint 13)
- Adicionamos o **Assistente de Carreira** unificado (`/chat`) com duas abas ancoradas no RAG: **Recrutadores e Vagas** (chat multimodal com prints/arquivos, detecção estrita do idioma da mensagem, citações verificadas e Adaptação de CV em 1 clique) e **Coach de Perfil** (otimização multiplataforma sem scraping, **Meu Perfil Consolidado** extraído por IA já no upload do CV Base e alertas padronizados no Sino).
- Adicionamos **Backup e Restauração Completa** (com telemetria e opção de chaves/roteamento criptografados com Argon2id + AES-256-GCM e recarregamento automático no import), **Reset Seletivo e Hard Reset em 7 categorias** no drawer de Perfil e o modal **Visualizar CV** em `/setup` e `/memory`.
- Recriamos todos os 10 diagramas em `README*.md` e `docs/architecture/*.md` como SVGs no padrão Archify em `docs/assets/`, atualizamos a Stack Técnica e todos os 10 documentos, isolamos as tags Docker de Staging (`careergraph-*:staging`), versionamos `extension-staging/` no Git e incluímos o guia de contribuição e o widget de Contribuidores.

## Como o CareerGraph Funciona

![Como o CareerGraph Funciona](./docs/assets/how-careergraph-works-pt-br.svg)

O CareerGraph executa cinco agentes especializados no LangGraph diretamente na sua máquina:

| Agente | Função |
| :--- | :--- |
| Agente 0 (Curador de Perfil) | Conduz a entrevista inicial no Setup Guiado para preencher métricas ausentes e resolve conflitos de fatos antes de sobrescrever a memória. |
| Agente 1 (Analista de Vaga) | Extrai requisitos, detecta o idioma alvo do currículo e consulta o RAG multilíngue em `pgvector` (`fastembed` ONNX) antes de gerar novas perguntas. |
| Agente 2 (Redator de CV ATS) | Reescreve o currículo usando apenas fatos verificados do Currículo Base e da memória RAG, sem inventar habilidades ou números. |
| Agente 3 (Recrutador e Avaliador) | Avalia aderência à vaga, bloqueia afirmações sem lastro e solicita revisões limitadas quando necessário. |
| Agente 4 (Auditor de Parser) | Gera PDF (`WeasyPrint`), DOCX (`python-docx`) e Markdown no padrão ATS-safe e valida a leitura real com `pdfplumber`. |

## Principais Recursos
- Capture vagas em 1 clique usando a extensão local Manifest V3 (`extension/`), ou cole até 100 links públicos direto em `/jobs` com bloqueio automático de duplicidades. Quando um portal exige login ou bloqueia robôs, o sistema orienta o uso da extensão sem burlar proteções.
- Pergunte uma vez e aproveite em todas as vagas com a memória local `pgvector` (`/memory`), tradução automática entre português e inglês, busca semântica e backup JSON sem segredos.
- Conecte vários provedores de LLM (Google Gemini, OpenAI, Anthropic Claude, GitHub Models, Azure OpenAI e Ollama local) com listagem ao vivo de modelos, failover por `(chave, modelo)`, Fluxo de Prioridade de Consulta e cofre local criptografado com AES-256-GCM (e senha Argon2id opcional).
- Processe vagas individuais ou lotes sequenciais dentro de `/jobs` com progresso ao vivo via SSE, cards interativos de perguntas (*Human-in-the-Loop*), ações individuais de Pular ou Cancelar tarefa e exportação em massa em ZIP.
- Revise cada currículo em `/analysis/[runId]` com Scorecard do Recrutador, diff estruturado "O Que Mudou e Por Quê", comparação lado a lado "Humano vs. Máquina" (PDF vs. `pdfplumber`) e geração humanizada de Carta de Apresentação (PDF/TXT/MD + Copiar) e Mensagem ao Recrutador (Copiar).
- Acompanhe novas versões da aplicação e da extensão direto pelo sininho de Notificações, `/status`, `/addon` e gaveta de Perfil.
- Valide recuperação RAG, grounding, fidelidade ATS e paridade i18n automaticamente com `pytest -m eval` e `pnpm test`.

## Execução Rápida (Zero `.env`)
Exige apenas Docker Desktop (macOS/Windows) ou Docker Engine + Compose (Linux).

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```

Abra `http://localhost:3000`. Na primeira execução, o sistema leva você ao Setup Guiado (`/setup`); após concluir o setup, `/` abre diretamente na tela de Vagas (`/jobs`).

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

## Caminho Recomendado: Extensão Local de 1 Clique
A forma mais rápida e confiável de coletar vagas é pela extensão local Manifest V3 incluída no repositório (`extension/`, versão `v0.2.3.1`). Como muitos portais exigem login ou usam painéis divididos, capturar direto da aba que você já está lendo traz dados mais limpos e mantém a URL canônica para evitar duplicidades.

### Como Instalar (Chrome, Edge, Brave ou Arc, Sem Build)
1. Suba o CareerGraph localmente com `docker compose up`.
2. Abra a página de extensões do navegador (`chrome://extensions`, `edge://extensions` ou `brave://extensions`).
3. Ative o **Modo do desenvolvedor** no canto superior direito.
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta `extension/` deste repositório.
5. Fixe **CareerGraph: 1-Click Job Capture** na barra do navegador.

Clique no ícone da extensão em qualquer vaga aberta, ajuste Título, Empresa ou Localização se quiser e clique em **Salvar no CareerGraph**. A vaga entra na sua fila sem abrir abas extras para não interromper sua navegação. Veja mais detalhes em [extension/README.md](./extension/README.md).

### Segurança da Extensão e Portais Validados
A extensão solicita apenas `activeTab` e `scripting`, restringe `host_permissions` e `content_scripts` estritamente a `http://localhost:3000/*` e `http://127.0.0.1:3000/*`, nunca acessa cookies ou credenciais, não possui URLs remotas nem uso de `innerHTML`, e é verificada a cada push no CI.

Validada em 12 portais e plataformas ATS: LinkedIn (vaga direta e busca em painel dividido), Glassdoor, Indeed (Internacional e Brasil), Workday, Gupy, iCIMS, BambooHR, SmartRecruiters, Ashby, Lever, Greenhouse e portais próprios como Google Careers.

## Stack Técnica (100% Open-Source)
| Camada | Tecnologias |
| :--- | :--- |
| Backend | FastAPI (Python 3.11+), Uvicorn, SQLAlchemy (async), `asyncpg`, `psycopg` v3, Alembic, Pydantic v2, `uv` |
| IA e Multi-LLM | LangChain v1.x (`langchain-core`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama`), LangGraph v1.x (`langgraph-checkpoint-postgres` v3.x) |
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons, `pnpm` |
| Extensão de Navegador | Vanilla JS/HTML/CSS Manifest V3 (sem dependências de build; `extension/` para Produção e `extension-staging/` para Staging) |
| Banco e RAG | PostgreSQL 16 + `pgvector` (HNSW 384d), `fastembed` (embeddings multilíngues locais via ONNX Runtime) |
| Ingestão e Exportação | `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| Segurança | `cryptography` (cofre criptografado AES-256-GCM), `argon2-cffi` (senha Argon2id opcional), proxy SSRF com IP pinning |
| Observabilidade e QA | Logs JSON estruturados (`correlation_id` + redação de segredos/PII), telemetria nativa de IA no PostgreSQL (`/status#telemetry`), `pytest`, `pytest -m eval`, `Ruff`, `DeepEval` local opcional |
| Execução e Distribuição | Docker Compose multi-arquitetura (`linux/amd64`, `linux/arm64`), imagens automatizadas no `ghcr.io` e overlay isolado de Staging (`docker-compose.staging.yml`) |

## Desenvolvimento Local, Staging Isolado e Como Contribuir
O CareerGraph foi pensado para que qualquer pessoa da comunidade possa fazer fork, testar melhorias com segurança em ambiente isolado e enviar Pull Requests sem tocar nos seus dados pessoais de Produção (`localhost:3000`).

1. **Faça um Fork e Clone** o repositório no GitHub, depois crie uma branch (`git checkout -b feat/sua-melhoria`).
2. **Suba o Staging Isolado** nas portas `3001` (Web) e `8001` (API), com volumes Docker separados e imagens `:staging` isoladas:
   ```bash
   # macOS / Linux
   ./scripts/staging.sh up

   # Windows PowerShell
   .\scripts\staging.ps1 up
   ```
3. **Carregue a Extensão de Staging:** Carregue a pasta `extension-staging/` em `chrome://extensions` (*Load unpacked*) para capturar vagas direto em `http://localhost:3001`.
4. **Valide e Abra um Pull Request:** Execute `pytest`, `pytest -m eval` e `pnpm test`, envie sua branch para o seu fork e abra um Pull Request apontando para `main`. O GitHub Actions valida o PR automaticamente e todos os PRs aprovados entram na lista de Contribuidores abaixo.

## Contribuidores
[![Contribuidores](https://contrib.rocks/image?repo=lucashsouza7/career-graph)](https://github.com/lucashsouza7/career-graph/graphs/contributors)

## Feedback, Bugs e Sugestões de Melhoria
Encontrou algum erro, falha de extração em um portal de vagas ou tem uma ideia de melhoria para o CareerGraph? Abra um relato diretamente na [guia de Issues do GitHub](https://github.com/lucashsouza7/career-graph/issues) ou fale comigo pelo [LinkedIn (Lucas Souza)](https://www.linkedin.com/in/lucashfsouza/).

## Documentação do Projeto
- [Fonte da Verdade do Produto (EN)](./docs/ai-context/PRODUCT.md)
- [Mapa de Arquitetura (EN)](./docs/ai-context/ARCHITECTURE.md)
- [Sistema de Design (EN)](./docs/ai-context/DESIGN.md)
- [Baseline de Segurança (EN)](./docs/ai-context/SECURITY.md)
- [Roadmap e Backlog do Produto (EN)](./docs/ai-context/BACKLOG.md)
- [Guia da Extensão de Navegador (EN)](./extension/README.md)
- [Visão Geral e Arquitetura (PT-BR)](./docs/architecture/overview-and-architecture.pt-BR.md) | [(EN)](./docs/architecture/overview-and-architecture.md)
- [Fluxo de Agentes, Ingestão e Multi-LLM (PT-BR)](./docs/architecture/agents-and-ingestion-flow.pt-BR.md) | [(EN)](./docs/architecture/agents-and-ingestion-flow.md)

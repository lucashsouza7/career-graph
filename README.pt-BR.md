[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

O CareerGraph é uma aplicação open-source, 100% local, baseada em múltiplos agentes de IA que adapta currículos para cada vaga e valida cada arquivo exportado em um parser de PDF real.

> **Versão Atual:** Aplicação `v0.11.1` | Extensão do Navegador `v0.2.3.1` | 100% Local-First e Open-Source

## Versões Recentes
| Versão | Data | Resumo |
| :--- | :--- | :--- |
| `v0.11.1` | 2026-12-29 | Substituímos `next/font/google` por stacks de fonte CSS offline-safe para que `docker compose up --build` funcione com confiabilidade sem depender de rede externa de fontes. |
| `v0.11.0` | 2026-12-29 | Telemetria Nativa de IA no PostgreSQL (paginação e limpeza automática em 7 dias) no lugar do Arize Phoenix, Staging isolado, exclusão em lote em todas as 6 fases de `/jobs`, rótulos amigáveis de saúde, Bulk Paste único para chaves, botão único `Salvar Roteamento`, correção para modelos Ollama *thinking* e releases bilíngues. |
| `v0.10.0` | 2026-12-29 | Redesign `v5 Split Workbench`, central unificada `/jobs`, tradução bilíngue em `/memory`, verificador de versões no GitHub, motor Humanizer e atualização de dependências Python. |

Veja o histórico completo em [CHANGELOG.pt-BR.md](./CHANGELOG.pt-BR.md).

## Últimas Atualizações (`v0.11.0`, Sprint 11)
- Substituímos o container do Arize Phoenix e 5 pacotes OpenTelemetry/OpenInference pela **Telemetria Nativa de IA no PostgreSQL** (`/status#telemetry` e `/analysis/[runId]`), acompanhando provedor, modelo, tokens, latência e status em 100% das chamadas LLM com paginação (`20/50/100`) e limpeza automática após 7 dias.
- Adicionamos **Exclusão em Lote** com confirmação (`POST /api/v1/jobs/bulk-delete`) na barra contextual de seleção para todas as 6 fases em `/jobs` (Kanban e Tabela).
- Simplificamos o cadastro de chaves de API cloud para um único campo **Bulk Paste** em `/setup` e `/settings`, unificamos o Roteamento de Modelos em um único botão **`Salvar Roteamento`**, trocamos jargões técnicos por rótulos amigáveis (`Motor do CareerGraph`, `Armazenamento Local`, `Busca Inteligente de Memória`, `Monitor de Atividade de IA`) e adicionamos barra de progresso com cronômetro no upload do Currículo Base.
- Corrigimos modelos locais *thinking* do Ollama (`qwen3`, `deepseek-r1`, `qwq`) desabilitando loops `<think>` ocultos (`reasoning=False`) e ampliando o timeout local para `180s`.
- Adicionamos suporte isolado de Staging local (`docker-compose.staging.yml` + `scripts/staging.{sh,ps1}`) para desenvolvimento, mantendo a extensão pública do navegador 100% exclusiva para Produção (`localhost:3000`).

## Como o CareerGraph Funciona

```mermaid
flowchart LR
    EXT["Extensão do Navegador / URLs"] --> HUB["Central de Vagas (/jobs)"]
    CV["Currículo Base + RAG Bilíngue (pgvector)"] --> A1["Agente 1: Analista de Vaga"]
    HUB --> A1
    A1 --> A2["Agente 2: Redator de CV ATS"]
    A2 --> A3["Agente 3: Recrutador e Antialucinação"]
    A3 -->|Ciclo de revisão| A2
    A3 --> A4["Agente 4: Auditor de Parser (WeasyPrint + pdfplumber)"]
    A4 --> OUT["Análise do CV (/analysis) + PDF/DOCX/MD/ZIP"]
```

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
| Backend | FastAPI (Python 3.11+), LangChain v1.x, LangGraph v1.x (`langgraph-checkpoint-postgres` v3.x), SQLAlchemy (async), Alembic |
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS, Lucide Icons, `pnpm` |
| Extensão de Navegador | Vanilla JS/HTML/CSS Manifest V3 (sem dependências de build) |
| Banco e RAG | PostgreSQL 16 + `pgvector`, `fastembed` (embeddings multilíngues locais via ONNX Runtime) |
| Ingestão e Exportação | `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| Observabilidade | Logs estruturados em JSON (`stdout`/`stderr` com `correlation_id` e redação de segredos/PII) + telemetria nativa de IA no PostgreSQL (`/status#telemetry` e `/analysis/[runId]`) |
| Execução | Docker Compose multi-arquitetura (`linux/amd64` e `linux/arm64` para macOS, Windows e Linux) |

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

[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

O CareerGraph é uma aplicação open-source, 100% local, baseada em múltiplos agentes de IA que adapta currículos para cada vaga e testa a leitura real de parsers ATS.

> **Status do Projeto:** Sprint 04 concluída (`BL-001` a `BL-004`). A stack Docker Compose, healthchecks de PostgreSQL + `pgvector`, logs estruturados em JSON, cofre local criptografado AES-256-GCM / Argon2id, Multi-LLM Provider Factory, failover do Key Pool com fallback opcional para Ollama local, tela `/settings`, wizard `/onboarding` em 4 passos (upload de CV Base, indexação RAG multilíngue local, entrevista do Agente 0 e resolução de conflitos) e a tela `/jobs` de Ingestão Ética de Vagas em 3 Camadas e Detector de ATS já estão funcionando. Próximo passo: Pipeline LangGraph (Agentes 1–4) & Exportação ATS-Safe (`BL-005`) + Extensão Local de 1 Clique (`BL-005b`).

## O que o projeto faz
- **Lê links de vagas de forma ética:** Resolve redirecionamentos externos, consulta APIs públicas de ATS ou renderiza páginas JS, identifica a plataforma ATS (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn) e o idioma alvo do currículo. Quando o site exige login ou bloqueia bots, pausa a vaga para você colar o texto manualmente.
- **Pergunta uma vez e lembra nas próximas vagas:** Salva fatos atômicos da sua carreira em uma base RAG multilíngue local com `pgvector` e embeddings ONNX gratuitos (`fastembed` / `paraphrase-multilingual-MiniLM-L12-v2`). Lacunas inéditas abrem perguntas interativas (*Human-in-the-Loop*) e informações conflitantes pedem confirmação antes de sobrescrever a memória.
- **Orquestra cinco agentes especializados no LangGraph:**
  1. **Agente 0 — Curador de Perfil:** Conduz uma entrevista inicial no onboarding e mantém a consistência dos fatos no RAG.
  2. **Agente 1 — Analista de Vaga:** Extrai requisitos, detecta o idioma alvo e consulta o RAG antes de fazer novas perguntas.
  3. **Agente 2 — Redator de CV:** Gera o currículo estruturado usando apenas fatos verificados.
  4. **Agente 3 — Recrutador e Avaliador ATS:** Dá nota por critério, bloqueia qualquer informação inventada e pede revisões quando necessário.
  5. **Agente 4 — Auditor AI-First:** Executa extração real com `pdfplumber` no arquivo final para comparar o PDF visual com o texto cru lido por máquinas.
- **Funciona com vários provedores de LLM e pool de chaves:** Suporta Google Gemini, OpenAI, Anthropic Claude, GitHub Models / Azure OpenAI e Ollama local. Múltiplas chaves por provedor alternam automaticamente por `(chave, modelo)` em caso de limite de taxa ou cota, podem acionar fallback automático para o Ollama local quando todas as chaves em nuvem esgotarem e resetam a cada novo lote.
- **Roda localmente sem arquivo `.env`:** As chaves de API são configuradas pelo navegador e criptografadas em repouso com AES-256-GCM em um volume local do Docker (com opção de senha mestra via Argon2id). Currículos, memória RAG e chaves permanecem na sua máquina.

## Stack Técnica (100% Open-Source)
- **Backend:** FastAPI (Python 3.11+), LangChain, LangGraph, SQLAlchemy (async), Alembic, SSE
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui (EN / PT-BR)
- **Banco e RAG:** PostgreSQL 16 + `pgvector`, `fastembed` (embeddings multilíngues locais em ONNX Runtime)
- **Ingestão e Exportação:** `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `python-docx`, `pdfplumber`
- **Observabilidade:** Logs estruturados em JSON (`stdout`/`stderr` com `correlation_id` e redação de segredos/PII) + Arize Phoenix (traces via OpenTelemetry)
- **Execução:** Docker Compose multi-arquitetura (`linux/amd64` e `linux/arm64` para macOS, Windows e Linux)

## Execução Rápida (Zero `.env`)
Exige apenas Docker Desktop (macOS/Windows) ou Docker Engine + Compose (Linux).

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```
- Interface Web (System Status): `http://localhost:3000`
- Onboarding Wizard (CV Base & Agente 0): `http://localhost:3000/onboarding`
- Ingestão de Vagas & Detector de ATS: `http://localhost:3000/jobs`
- Configurações de LLM & Cofre: `http://localhost:3000/settings`
- API de Prontidão (Readiness): `http://localhost:8000/api/v1/health/ready`
- Traces no Arize Phoenix: `http://localhost:6006`
- Logs da aplicação em tempo real: `docker compose logs -f backend frontend`

## Documentação do Projeto
- [Fonte da Verdade do Produto (EN)](./docs/ai-context/PRODUCT.md)
- [Mapa de Arquitetura (EN)](./docs/ai-context/ARCHITECTURE.md)
- [Baseline de Segurança (EN)](./docs/ai-context/SECURITY.md)
- [Backlog do Produto (EN)](./docs/ai-context/BACKLOG.md)
- [Especificação Fundacional — Visão Geral e Arquitetura](./docs/01-visao-geral-e-arquitetura.md)
- [Especificação Fundacional — Fluxo de Agentes, Extração e Multi-LLM](./docs/02-fluxo-agentes-e-extracao-vagas.md)

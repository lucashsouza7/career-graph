[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

O CareerGraph é uma aplicação open-source, 100% local, baseada em múltiplos agentes de IA que adapta currículos para cada vaga e testa a leitura real de parsers ATS.

> **Status do Projeto:** Sprint 01 concluída (`BL-001`). A stack Docker Compose em 1 comando, healthchecks de PostgreSQL + `pgvector`, logs estruturados em JSON (`correlation_id`), tela de System Status e traces no Arize Phoenix já estão funcionando. Próximo passo: Cofre Local Criptografado & Pool Multi-LLM (`BL-002`).

## O que o projeto faz
- **Lê links de vagas de forma ética:** Resolve redirecionamentos externos, consulta APIs públicas de ATS ou renderiza páginas JS, identifica a plataforma ATS (Gupy, Workday, Greenhouse, Lever, Ashby, LinkedIn) e o idioma alvo do currículo. Quando o site exige login ou bloqueia bots, pausa a vaga para você colar o texto manualmente.
- **Pergunta uma vez e lembra nas próximas vagas:** Salva fatos atômicos da sua carreira em uma base RAG multilíngue local com `pgvector` e embeddings gratuitos (`intfloat/multilingual-e5-base` ou `BAAI/bge-m3`). Lacunas inéditas abrem perguntas interativas (*Human-in-the-Loop*) e informações conflitantes pedem confirmação antes de sobrescrever a memória.
- **Orquestra cinco agentes especializados no LangGraph:**
  1. **Agente 0 — Curador de Perfil:** Conduz uma entrevista inicial no onboarding e mantém a consistência dos fatos no RAG.
  2. **Agente 1 — Analista de Vaga:** Extrai requisitos, detecta o idioma alvo e consulta o RAG antes de fazer novas perguntas.
  3. **Agente 2 — Redator de CV:** Gera o currículo estruturado usando apenas fatos verificados.
  4. **Agente 3 — Recrutador e Avaliador ATS:** Dá nota por critério, bloqueia qualquer informação inventada e pede revisões quando necessário.
  5. **Agente 4 — Auditor AI-First:** Executa extração real com `pdfplumber` no arquivo final para comparar o PDF visual com o texto cru lido por máquinas.
- **Funciona com vários provedores de LLM e pool de chaves:** Suporta Google Gemini, OpenAI, Anthropic Claude, GitHub Models / Azure OpenAI e Ollama local. Múltiplas chaves por provedor alternam automaticamente por `(chave, modelo)` em caso de limite de taxa ou cota, com reset automático a cada novo lote.
- **Roda localmente sem arquivo `.env`:** As chaves de API são configuradas pelo navegador e criptografadas em repouso com AES-256-GCM em um volume local do Docker (com opção de senha mestra via Argon2id). Currículos, memória RAG e chaves permanecem na sua máquina.

## Stack Técnica (100% Open-Source)
- **Backend:** FastAPI (Python 3.11+), LangChain, LangGraph, SQLAlchemy (async), Alembic, SSE
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui (EN / PT-BR)
- **Banco e RAG:** PostgreSQL 16 + `pgvector`, `sentence-transformers`
- **Ingestão e Exportação:** `httpx`, `trafilatura`, `crawl4ai`, `playwright`, `WeasyPrint`, `python-docx`, `pdfplumber`
- **Observabilidade:** Logs estruturados em JSON (`stdout`/`stderr` com `correlation_id` e redação de segredos/PII) + Arize Phoenix (traces via OpenTelemetry)
- **Execução:** Docker Compose multi-arquitetura (`linux/amd64` e `linux/arm64` para macOS, Windows e Linux)

## Execução Rápida (Zero `.env`)
Exige apenas Docker Desktop (macOS/Windows) ou Docker Engine + Compose (Linux).

```bash
git clone https://github.com/<seu-usuario>/career-graph.git
cd career-graph
docker compose up --build
```
- Interface Web (System Status): `http://localhost:3000`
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

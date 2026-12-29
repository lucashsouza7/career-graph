# CareerGraph: Visão Geral e Arquitetura do Sistema

> [English](./overview-and-architecture.md) | [Português (Brasil)](./overview-and-architecture.pt-BR.md)
> Relacionado: [Fluxo de Agentes, Ingestão de Vagas e Multi-LLM](./agents-and-ingestion-flow.pt-BR.md) | [README do Projeto](../../README.pt-BR.md)

O CareerGraph é uma aplicação full-stack open-source e auto-hospedada que adapta currículos, cartas de apresentação e mensagens ao recrutador para vagas específicas, mantendo cada afirmação baseada na sua experiência real. Tudo roda localmente na sua máquina com um comando do Docker Compose e sem precisar criar arquivos `.env`.

---

## 1. Problema e Solução

Processos seletivos combinam sistemas automáticos de triagem (ATS) com revisões rápidas feitas por recrutadores. Bons candidatos perdem oportunidades por quatro motivos práticos:

1. Experiências relevantes ficam escondidas sob termos diferentes dos exigidos na descrição da vaga.
2. Incompatibilidade de idioma quando uma vaga publicada em português pede currículo em inglês, ou o contrário.
3. Layouts com várias colunas, tabelas ou ícones quebram leitores automáticos de ATS.
4. Adaptar currículo, carta e mensagem ao recrutador manualmente para cada vaga consome horas.

O CareerGraph resolve esse fluxo com um pipeline multiagente local construído com FastAPI, LangGraph, PostgreSQL com `pgvector` e Next.js:

1. Captura vagas pela extensão local do navegador em 1 clique (`extension/`, Manifest V3) ou por URLs públicas (até 100 links de uma vez), com bloqueio automático de duplicatas e detecção de 12 plataformas ATS.
2. Identifica automaticamente o idioma da vaga e exigências explícitas de idioma para o currículo final.
3. Consulta sua memória de carreira bilíngue (`pgvector` RAG) antes de fazer apenas perguntas inéditas sobre lacunas reais.
4. Executa cinco agentes especializados (Agente 0 Curador e Agentes 1 a 4 para análise, redação, avaliação de recrutador e auditoria ATS) usando os provedores de LLM configurados por você (Google Gemini, OpenAI, Anthropic Claude, GitHub Models, Azure OpenAI ou Ollama local).
5. Entrega currículos em coluna única prontos para ATS (PDF, DOCX e Markdown), pacotes ZIP em lote, diff explicável, prévia real de extração via `pdfplumber` e cartas e mensagens humanizadas.

---

## 2. Decisões Arquiteturais Consolidadas

| Dimensão | Arquitetura Implementada | Justificativa Técnica |
| :--- | :--- | :--- |
| **Stack da Aplicação** | FastAPI (Python 3.11+) + Next.js App Router (React, TypeScript, Tailwind CSS) | Backend assíncrono com streaming W3C SSE nativo integrado a uma interface responsiva com temas Light/Dark e alternância EN/PT-BR. |
| **Orquestração de Agentes** | LangChain + LangGraph (`StateGraph` com checkpointer `AsyncPostgresSaver`) | Permite ciclos controlados de revisão, pausas Human-in-the-Loop (HITL) retomáveis e persistência completa de estado entre reinicializações. |
| **Multi-LLM e Resiliência** | Provider Factory + `KeyPoolManager` por `(chave, modelo)` + fallback local opcional via Ollama | Evita dependência de fornecedor, lista modelos ao vivo por provedor, rotaciona chaves saudáveis em falhas de cota ou taxa e reseta bloqueios transitórios a cada novo lote. |
| **Cofre Local (Zero `.env`)** | Criptografia AES-256-GCM com senha mestra Argon2id opcional e chave mestre no volume `/data/secrets/master.key` | Todas as chaves de API ficam criptografadas no disco local, nunca aparecem em logs ou respostas REST e dispensam arquivos `.env` manuais no macOS, Windows e Linux. |
| **Banco de Dados e RAG** | Container único PostgreSQL 16 + `pgvector` (índice `HNSW` por cosseno) | Armazena tabelas relacionais, vetores RAG de 384 dimensões, saúde das chaves, fases das candidaturas e checkpoints do LangGraph em um só serviço. |
| **Embeddings Locais Gratuitos** | ONNX local via `fastembed` (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`) | Busca semântica multilíngue (PT-BR e EN) rápida em CPU, sem custo de API de embeddings e sem inflar a imagem Docker com PyTorch. |
| **Captura de Vagas** | Extensão Manifest V3 (`activeTab` + `scripting`, restrita a localhost) + pipeline por URL em 3 camadas protegido contra SSRF (`httpx`, `trafilatura`, Playwright Chromium com `SsrfValidatingProxy`) | Coleta vagas em portais com login como o LinkedIn de forma ética sem ler cookies ou senhas, além de resolver redirecionamentos e APIs públicas de ATS em links abertos. |
| **Geração e Auditoria de CV** | WeasyPrint (HTML/CSS para PDF com `url_fetcher` externo bloqueado) + `python-docx` + validação real via `pdfplumber` | Garante PDFs de texto selecionável em coluna única e exibe exatamente o texto cru lido por um parser automático. |
| **Motor Humanizer de Textos** | Linter determinístico EN/PT-BR/ES + reescrita curta ancorada nos fatos + rede de segurança de pontuação | Elimina travessões e clichês típicos de IA em novas cartas de apresentação e mensagens ao recrutador sem inventar experiências. |
| **Observabilidade** | Logs JSON estruturados com `correlation_id` + telemetria nativa de IA no PostgreSQL (`llm_telemetry_events`) | Mantém os logs sanitizados e fáceis de consultar via `docker compose logs`, registrando modelo, tokens, latência e status direto em `/status` e `/analysis/[runId]` sem container extra. |
| **Controle de Versões** | Verificação somente leitura com cache no GitHub + ponte SemVer da extensão (`background.js` + `localhost_bridge.js`) | Alerta no sininho da barra superior quando há atualização do CareerGraph ou da extensão, sem telemetria e com sincronização imediata entre abas. |

---

## 3. Arquitetura de Sistema

```mermaid
flowchart TB
    subgraph Client["Máquina do Usuário (Navegador)"]
        EXT["Extensão do Navegador (MV3)<br/>Captura em 1 Clique + Ponte Localhost"]
        UI["Interface Web Next.js (v5 Split Workbench)<br/>Setup, Vagas, Análise do CV, Memória, Configurações, Status, Add-on"]
    end

    subgraph API["Container Backend (FastAPI + Python 3.11)"]
        REST["REST API + SSE W3C Nativo<br/>/api/v1/*"]
        INGEST["Ingestão de Vagas + Deduplicação<br/>Detector ATS + Proxy SSRF Playwright"]
        BATCH["Orquestrador Linear de Lotes<br/>Cancelamento por Item + HITL"]
        GRAPH["Pipeline LangGraph<br/>Agentes 0 a 4 + Humanizer"]
        POOL["LLM Factory e Pool de Chaves<br/>Cofre AES-256-GCM + Modelos ao Vivo"]
        EXPORT["Motor de Exportação e Auditoria<br/>WeasyPrint PDF, DOCX, MD, ZIP, pdfplumber"]
    end

    subgraph Data["Infraestrutura Local (Docker Compose)"]
        PG[("PostgreSQL 16 + pgvector<br/>Tabelas, Vetores RAG, Telemetria, Checkpoints")]
        EMB["FastEmbed ONNX<br/>Embeddings Multilíngues Locais"]
    end

    EXT -->|"POST Localhost + Versão"| UI
    UI <-->|"HTTP + SSE via /api/backend"| REST
    REST --> INGEST
    REST <--> BATCH
    BATCH <--> GRAPH
    GRAPH --> POOL
    GRAPH <--> EMB
    GRAPH <--> EXPORT
    INGEST & BATCH & GRAPH & POOL <--> PG
```

---

## 4. Mapa de Telas da Aplicação

A interface Web segue o design system `v5 Split Workbench`, com temas Light e Dark, alternância instantânea entre inglês e português (`EN` / `PT-BR`), sininho global de notificações e painel lateral de Perfil e Regras Padrão.

| Rota | Função |
| :--- | :--- |
| `/` | Roteamento inteligente: direciona novos usuários para `/setup` até que o LLM e o Currículo Base estejam prontos e, depois disso, abre `/jobs` como tela inicial. |
| `/setup` | Setup guiado em 6 etapas: verificação de serviços locais, chaves de IA ou assistente do Ollama local, envio do Currículo Base, entrevista bilíngue de aprofundamento do perfil, guia da extensão do navegador e resumo final. |
| `/jobs` | Central unificada de Vagas reunindo captura (até 100 URLs ou extensão), processamento linear em lote com cards HITL inline, exportação ZIP em massa, reordenação de prioridade, visualizações Kanban e Tabela agrupada por fase estilo Asana (`Na Fila`, `CV Pronto`, `Inscrito`, `Entrevista`, `Aprovado`, `Recusado`) e Inspetor da Vaga em 50% da tela com gerador de Carta de Apresentação e Mensagem ao Recrutador. |
| `/analysis/[runId]` | Tela completa de Análise do CV com Scorecard do Recrutador, diff explicável O Que Mudou e Por Quê, comparador lado a lado Humano vs. Máquina (`pdfplumber`) e estúdio de Carta e Mensagem ao Recrutador. |
| `/memory` | Gestor da Memória de Carreira bilíngue em `pgvector`, com busca por palavra-chave e semântica multilíngue, CRUD manual, tradução automática EN/PT-BR com barra de progresso e backup/restauração JSON sem segredos. |
| `/settings` | Configurações de LLM e Cofre: chaves de provedores com colagem em lote e validação em tempo real, Fluxo de Prioridade de Consulta, monitor de Saúde das Chaves e bloqueio opcional do cofre com Argon2id. |
| `/status` | Checagem ao vivo de PostgreSQL, `pgvector`, API Backend e Telemetria Nativa de IA, além de status de versão e scripts de atualização. |
| `/addon` | Detecção ao vivo da versão instalada da extensão, alertas de atualização e manual passo a passo para Chrome, Edge, Brave e Arc. |

---

## 5. Segurança, Privacidade (LGPD) e Portabilidade Cross-Platform

| Proteção | Como Funciona |
| :--- | :--- |
| Dados 100% locais | Seu Currículo Base, fatos da memória RAG, currículos gerados, notas das candidaturas e chaves criptografadas ficam salvos exclusivamente nos volumes Docker da sua máquina. Os prompts vão apenas para o provedor de IA escolhido ou ficam 100% offline com Ollama. |
| Cofre criptografado | As chaves de API são criptografadas com AES-256-GCM antes de gravar no PostgreSQL. Por padrão, uma chave mestre com permissão `0600` é criada no volume `/data/secrets/master.key`, com opção de senha mestra Argon2id em `/settings`. |
| Proteção contra SSRF e injeção | Links públicos passam por resolução DNS e bloqueio de IPs privados antes de qualquer requisição HTTP ou abertura no Playwright (via proxy local com pinning de IP). O WeasyPrint bloqueia downloads externos ao gerar PDFs, e textos de currículos ou vagas são isolados em tags XML como dados não confiáveis. |
| Extensão de menor privilégio | A extensão pede apenas `activeTab` e `scripting`, limita permissões de host a `http://localhost:3000/*` e `http://127.0.0.1:3000/*`, não lê cookies nem credenciais, não usa `innerHTML` e avisa automaticamente as abas abertas do CareerGraph ao ser recarregada. |
| Execução cross-platform | Containers multi-arquitetura (`linux/amd64` e `linux/arm64`) empacotam WeasyPrint, Playwright Chromium, FastEmbed ONNX e PostgreSQL 16 sem exigir nenhuma dependência nativa no macOS, Windows ou Linux. |

---

## 6. Inventário da Stack Open-Source

| Camada | Bibliotecas e Serviços |
| :--- | :--- |
| **Backend e API** | `FastAPI`, `Uvicorn`, `SQLAlchemy` (async), `Alembic`, `Pydantic v2`, `uv` |
| **IA e Agentes** | `langchain-core`, `langgraph`, `langgraph-checkpoint-postgres`, `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama` |
| **RAG e Embeddings** | `PostgreSQL 16`, `pgvector`, `fastembed` (`paraphrase-multilingual-MiniLM-L12-v2`) |
| **Ingestão e Exportação** | `httpx`, `trafilatura`, `beautifulsoup4`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber` |
| **Segurança e Observabilidade** | `cryptography`, `argon2-cffi`, logs JSON estruturados (`correlation_id`), telemetria nativa de IA no PostgreSQL (`llm_telemetry_events`) |
| **Frontend e Extensão** | `Next.js 15`, `React 19`, `TypeScript`, `Tailwind CSS`, `Lucide Icons`, `pnpm`, Manifest V3 Vanilla JS |
| **Testes e Qualidade** | `pytest`, `pytest-asyncio`, `Ruff`, `pip-audit`, avaliações offline (`pytest -m eval`), `check-i18n.mjs`, `humanizer_lint.py` |

---

## 7. Próximo Documento

Leia [Fluxo de Agentes, Ingestão de Vagas e Multi-LLM](./agents-and-ingestion-flow.pt-BR.md) para ver em detalhes o grafo multiagente, a captura de vagas em 3 camadas, os perfis de ATS e o failover do pool de chaves.

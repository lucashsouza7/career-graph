# 01 — CareerGraph (`career-graph`): Visão Geral e Arquitetura Base

> **Repositório:** `career-graph` (**CareerGraph**)  
> **Status:** Base Arquitetural Consolidada (v4)  
> **Escopo:** Documentação fundacional (sem código) para orientar a construção da base do projeto.

---

## 1. Visão Geral e Proposta de Valor

### O Problema
Processos seletivos modernos combinam **ATS (Applicant Tracking Systems)** e pipelines de triagem por IA. Candidatos qualificados perdem oportunidades por:
1. Desalinhamento de palavras-chave e contexto com a vaga específica.
2. Idioma inadequado (ex.: vaga em português que exige currículo em inglês, ou vice-versa).
3. Formatações que quebram parsers automatizados específicos de cada plataforma ATS.
4. Alto esforço manual para adaptar o currículo a cada nova candidatura.

### A Solução
Uma aplicação **Full-Stack open-source** orientada a **sistemas multiagente (LangChain + LangGraph)** que:
1. Recebe o **link da vaga** (com fallback inteligente para texto colado), coleta a descrição e **identifica a plataforma ATS** (ex.: Gupy, Greenhouse, Lever, Workday, Ashby, LinkedIn).
2. Detecta automaticamente o **idioma alvo do currículo** (pelo idioma da vaga ou por exigência explícita no anúncio).
3. Consulta a **Base de Conhecimento Evolutiva (RAG)** do candidato antes de fazer perguntas inéditas via *Human-in-the-Loop*.
4. Orquestra 4 agentes especializados (Análise, Redação, Recrutamento/Crítica e Auditoria AI-First) com suporte **Multi-Provider de LLMs** (Gemini, OpenAI/ChatGPT, Claude, GitHub Models/Azure OpenAI e Ollama local).
5. Entrega o currículo otimizado (PDF ATS-safe, DOCX e Markdown) junto com um relatório completo de aderência, simulação de leitura por parser e rastreamento completo (*observability*).

---

## 2. Decisões Arquiteturais Consolidadas

| Dimensão | Decisão Definida | Justificativa (Portfólio & UX) |
| :--- | :--- | :--- |
| **Arquitetura da Aplicação** | **Full-Stack:** FastAPI (Python) + Next.js/React (TypeScript) | Demonstra domínio ponta a ponta: backend assíncrono de IA + interface rica com streaming em tempo real (SSE). |
| **Orquestração Multiagente** | **LangChain + LangGraph** (`StateGraph` + *Checkpointer*) | Padrão *Orchestrator/Supervisor* com comunicação centralizada, ciclos de revisão e pausa/retomada *Human-in-the-Loop*. |
| **Multi-LLM / Multi-Cloud** | **Provider Factory + Pool de Múltiplas Chaves por Provedor** (Gemini, OpenAI, Claude, GitHub Models / Azure OpenAI, Ollama) | Independência de fornecedor, roteamento de modelos por agente e **failover automático com Circuit Breaker por `(chave, modelo)`**. |
| **Compatibilidade de SO** | **Cross-Platform:** macOS (Apple Silicon & Intel), Windows (Docker Desktop / WSL2) e Linux | Execução idêntica em qualquer sistema operacional via Docker Compose multi-arch (`amd64`/`arm64`), sem dependências nativas no host. |
| **Padrão de Engenharia** | **Código 100% em Inglês** (código, variáveis, tabelas, endpoints, comentários, commits e logs) | Padrão internacional de portfólio open-source no GitHub; a interface web (UI) pode suportar **EN / PT-BR** via i18n. |
| **Modo de Execução** | **Fila Linear/Sequencial (1 vaga por vez, em lotes de N vagas)** | Processa Vaga 1 → Vaga 2 → ... → Vaga N em sequência para evitar *rate limits* por rajada, garantir que o RAG aprendido na Vaga 1 já ajude a Vaga 2 e manter o *Key Pool* determinístico (resetado a cada novo lote). |
| **Curadoria de Memória (RAG)** | **Agente 0 (*Knowledge Curator*)** no Onboarding + **Detector de Divergências** | Entrevista o candidato no setup inicial para enriquecer o RAG desde o Dia 1 e confronta fatos divergentes via HITL antes de atualizar a base. |
| **Idioma & Internacionalização** | **Detecção automática de idioma alvo** + RAG multilíngue | Suporta vagas em PT/EN/ES/etc. e respeita instruções explícitas na vaga (ex.: *"enviar CV em inglês"*). |
| **Ingestão de Vagas** | **Pipeline por URL em 3 camadas** + Detector de Plataforma ATS + Fallback ético na UI | Coleta limpa para sites abertos/JS e fallback transparente quando há login ou proteção anti-bot. |
| **Persistência & RAG** | **PostgreSQL + `pgvector`** (único banco para dados relacionais, vetores RAG e *checkpointer* do LangGraph) | Arquitetura de nível de produção em um único container, eliminando sincronização complexa entre múltiplos bancos. |
| **Embeddings (Custo Zero)** | Modelo open-source multilíngue local (`intfloat/multilingual-e5-base` ou `BAAI/bge-m3`) | Zero custo de API para indexação e busca no RAG, com busca cross-lingual (fatos em PT recuperados para vagas em EN). |
| **Execução Fácil (LinkedIn)** | **Docker Compose em 1 comando (Zero `.env`)** + *Onboarding Wizard* na UI | Qualquer pessoa clona o repo e roda `docker compose up` — sem criar `.env` e sem instalar Python/Node/Postgres. |
| **Segurança & Credenciais** | **Cofre Local Criptografado via UI** (AES-256 / Fernet + derivação de chave) | Todas as API keys e configs são salvas pela interface web, criptografadas em repouso localmente na máquina do usuário, nunca expostas em logs ou retornadas em texto puro. |
| **Observabilidade (Avançado)** | **Arize Phoenix** (self-hosted, 1 container leve, OpenTelemetry nativo para LangChain/LangGraph) | Mostra traces detalhados de cada agente, latência, consumo de tokens, prompts e buscas RAG — 100% open-source e gratuito. |

> **Nota sobre "Copilot" como provedor de LLM:** O *GitHub Copilot* comercial (assinatura de IDE) não oferece uma API oficial aberta para consumo por aplicações de terceiros. Para cobrir o ecossistema Microsoft/GitHub de forma oficial e sem gambiarras, a arquitetura suportará **GitHub Models** (API oficial do GitHub com camada gratuita para testes) e **Azure OpenAI**, mantendo a mesma experiência plug-and-play junto com **Gemini**, **OpenAI (ChatGPT)**, **Anthropic (Claude)** e **Ollama**.

---

## 3. Arquitetura de Sistema (Visão Macro)

```mermaid
flowchart TB
    subgraph Frontend["Frontend — Next.js + React (Tailwind)"]
        UI_Onboard[Onboarding Wizard<br/>Setup LLM + CV Base]
        UI_Job[Submissão de Vaga<br/>URL / Fallback Texto]
        UI_Stream[Painel Live dos Agentes<br/>Streaming SSE + HITL]
        UI_Diff[Comparador ATS<br/>PDF vs Texto Extraído]
        UI_RAG[Gestor de Memória RAG<br/>Ver / Editar Fatos]
    end

    subgraph Backend["Backend — FastAPI (Python 3.11+)"]
        API[REST API + SSE Stream]
        Ingest[Módulo de Ingestão de Vagas<br/>URL Scraper + Detector ATS]
        Factory[Multi-LLM Provider Factory<br/>Gemini / OpenAI / Claude / GitHub / Ollama]
        Orch[Orquestrador LangGraph<br/>StateGraph + Checkpointer]
        Export[Motor de Exportação<br/>WeasyPrint PDF / DOCX / MD + pdfplumber]
    end

    subgraph Agents["Agentes Especializados (LangChain)"]
        A0[Agente 0: Curador de Perfil<br/>Onboarding & Consistência RAG]
        A1[Agente 1: Analista de Vaga<br/>& Detector de Lacunas]
        A2[Agente 2: Redator de CV<br/>Tailoring & Idioma]
        A3[Agente 3: Recrutador<br/>& Avaliador ATS]
        A4[Agente 4: Especialista AI-First<br/>& Auditor de Parser]
    end

    subgraph Infra["Infraestrutura 100% Open-Source (Docker Compose)"]
        PG[(PostgreSQL + pgvector<br/>Relacional + RAG + Checkpoints)]
        Emb[Embeddings Locais<br/>Multilíngue Free]
        Obs[Arize Phoenix<br/>Tracing & Observabilidade]
    end

    Frontend <-->|HTTP / SSE| API
    API --> Ingest
    API <--> Orch
    Ingest --> Orch
    Orch <--> A0 & A1 & A2 & A3 & A4
    A0 & A1 & A2 & A3 & A4 --> Factory
    A0 & A1 <--> PG
    A0 & A1 & A2 --> Emb
    Orch <--> PG
    A4 <--> Export
    Orch -.->|OpenTelemetry Traces| Obs
```

---

## 4. Fluxo dos Agentes via Orquestrador (Onboarding + Fila Linear de Vagas)

### 4.1 Fase de Onboarding & Curadoria Contínua (Agente 0)
- **No Setup Inicial:** Após o upload do CV base, o **Agente 0 (*Profile Architect & Knowledge Curator*)** faz uma leitura aprofundada do currículo, identifica pontos vagos, falta de métricas de impacto ou lacunas técnicas e conduz uma entrevista inicial (*HITL*) para construir a base RAG estruturada desde o primeiro dia.
- **Detecção de Divergências (Self-Healing RAG):** Sempre que novas informações são fornecidas (no onboarding ou em vagas futuras), o Agente 0 compara os fatos novos com os fatos semanticamente próximos já armazenados no `pgvector`. Se detectar contradição (ex.: ontem o candidato informou *B* e hoje informou *C*), o sistema pausa via **HITL**, mostra o fato antigo vs. o novo lado a lado e pede confirmação (*manter antigo, substituir pelo novo ou manter ambos com contexto distinto*).

### 4.2 Fluxo Linear por Vaga (Orquestrador LangGraph)

```mermaid
flowchart TD
    Start([Lote de N Vagas — Execução Linear<br/>Vaga 1 -> Vaga 2 -> ... -> Vaga N]) --> Ingest[Ingestão da Vaga +<br/>Redirecionamento + Perfil ATS]
    Ingest --> Orch{Orquestrador LangGraph}

    Orch -->|1. Analisar vaga, idioma e lacunas| A1[Agente 1: Analista de Vaga]
    A1 <-->|Busca semântica cross-lingual| RAG[(PostgreSQL + pgvector)]
    A1 -->|Requisitos + Idioma Alvo + Dúvidas Inéditas| Orch

    Orch -->|Há dúvidas inéditas?| HITL[Pausa Human-in-the-Loop<br/>UI exibe perguntas ao usuário]
    HITL -->|Valida consistência e conflitos| A0[Agente 0: Curador RAG<br/>Checa divergências B vs C]
    A0 -->|Salva/Atualiza fatos atômicos| RAG
    A0 -->|Retoma grafo do checkpoint| Orch

    Orch -->|2. Redigir/Refinar CV no idioma alvo| A2[Agente 2: Redator de CV]
    A2 -->|CV Estruturado JSON/MD + Diff| Orch

    Orch -->|3. Avaliar como Recrutador + Regras do ATS| A3[Agente 3: Recrutador]
    A3 -->|Score + Aprovado / Lista de Correções| Orch

    Orch -.->|Se REVISAR e iteração < limite| A2

    Orch -->|4. Auditar AI-First + Round-Trip Parser| A4[Agente 4: Especialista AI-First]
    A4 -->|Valida PDF/DOCX via pdfplumber| Orch

    Orch -.->|Se falhar extração ou estrutura| A2
    Orch -->|Concluída Vaga K -> Avança para Vaga K+1| End([Entrega Final: PDF/DOCX/MD +<br/>Diff Explicável + Scorecard + Cover Letter])
```

---

## 5. Segurança Local Sem `.env`, Pool de Chaves e Compatibilidade Multiplataforma

### 5.1 Cofre Local Criptografado via UI (Zero `.env`)
Para maximizar a facilidade de uso (zero arquivos `.env` manuais) sem abrir mão de segurança de nível de produção:

1. **Zero `.env` para o usuário:** Toda configuração de provedores, múltiplas chaves de API e preferências dos agentes é feita exclusivamente pela **interface web** (Onboarding Wizard e tela de Configurações).
2. **Criptografia Autenticada em Repouso (Local-Only):**
   - Todas as chaves de API são criptografadas no backend antes de serem persistidas no PostgreSQL usando **AES-256-GCM** (ou `cryptography.fernet`).
   - **Proteção da Chave Mestra (*Master Key*):**
     - **Modo Padrão (Zero Fricção):** No primeiro boot, o backend gera automaticamente uma chave criptográfica forte em um **volume nomeado do Docker** (`/data/secrets/master.key`, permissão `0600`), separada do banco de dados e compatível com macOS, Windows e Linux.
     - **Modo Cofre Reforçado (Opcional na UI):** O usuário pode definir uma *Passphrase* (senha mestra) para derivar a chave com **Argon2id**, garantindo que nem mesmo quem tenha acesso ao disco/banco consiga descriptografar as API keys sem a senha.
3. **Mascaramento e Higiene de Dados:**
   - Após salva, nenhuma API key retorna completa pela API REST (a UI exibe apenas a máscara, ex.: `AIza••••••••9f2K`).
   - **Redação em Logs e Tracing:** Middleware de sanitização garante que chaves nunca vazem nos logs nem no **Arize Phoenix**.
   - **Painel de Transparência na UI:** Exibe claramente ao usuário que currículo, memória RAG e chaves ficam **100% locais na máquina dele**.

### 5.2 Pool de Múltiplas Chaves por Provedor & Circuit Breaker por `(Chave, Modelo)`
Para garantir alta disponibilidade e resiliência contra limites de cota/taxa (`429 Rate Limit`, `RESOURCE_EXHAUSTED`, falta de saldo):

- **Múltiplas chaves por provedor:** Na UI, o usuário pode cadastrar uma lista de chaves para cada provedor (ex.: várias chaves Gemini, OpenAI ou Claude), com suporte a inserção em lote (*bulk import*), rótulos e ordem de prioridade.
- **Failover Automático com Memória Compartilhada:** Se uma chave falhar por falta de saldo/cota ou *rate limit* ao chamar um modelo específico (ex.: `gemini-2.5-pro`), o **Key Pool Manager** tenta automaticamente a próxima chave disponível daquele provedor até encontrar uma funcional.
- **Rastreamento Granular por `(key_id, model_name)`:**
  - O estado de saúde de cada chave é armazenado **por modelo** no banco de dados (ex.: `ACTIVE`, `COOLDOWN_RATE_LIMIT`, `EXHAUSTED_QUOTA`, `INVALID_KEY`, com `cooldown_until`).
  - **Compartilhamento entre todos os agentes e etapas:** Se o Agente 1 descobriu que as chaves `#1` a `#5` estão sem cota para `gemini-2.5-pro`, quando o Agente 2, 3 ou 4 (ou uma nova vaga logo em seguida) chamar `gemini-2.5-pro`, o gerenciador **pula imediatamente** as chaves já marcadas como esgotadas para aquele modelo e vai direto para a chave `#6` — evitando retentativas desnecessárias e latência.
  - **Isolamento por modelo:** Uma chave marcada como esgotada em `gemini-2.5-pro` continua disponível para outro modelo do mesmo provedor (ex.: `gemini-2.5-flash`), caso outro agente utilize esse modelo.
- **Ciclo de Vida por Lote (*Batch Reset*):**
  - Durante um **Lote de Execução** (ex.: gerar CVs para 10 vagas de uma só vez), o estado de chaves já testadas/esgotadas por `(key_id, model_name)` é mantido e compartilhado entre todas as vagas e todos os agentes daquele lote.
  - **Ao iniciar um novo Lote/Execução** (ex.: no dia seguinte, para mais 10 vagas), o gerenciador **zera automaticamente a contagem e o status transitório das chaves**, retornando ao início da fila e retestando todo o pool do zero.
- **Controle na UI:** Painel visual para acompanhar a saúde das chaves durante o lote e botão manual para resetar/testar quando desejado.
- *Nota de boas práticas:* A funcionalidade foi projetada para resiliência e gestão de múltiplas contas/projetos autorizados; cada usuário é responsável por respeitar os Termos de Uso do provedor de LLM escolhido.

### 5.3 Garantias Cross-Platform (macOS, Windows e Linux)
Para que o `CareerGraph` rode de forma idêntica em **macOS (Apple Silicon M1–M4 e Intel)**, **Windows (Docker Desktop / WSL2)** e **Linux**:

- **Zero dependências nativas no host:** `WeasyPrint` (Cairo/Pango), `Playwright/Chromium`, `sentence-transformers` e `PostgreSQL + pgvector` rodam 100% dentro dos containers Linux — eliminando erros de compilação no Windows e macOS.
- **Imagens Multi-Arquitetura:** Dockerfiles compatíveis com `linux/amd64` (Windows/Linux/Mac Intel) e `linux/arm64` (Mac Apple Silicon e servidores ARM).
- **Volumes Nomeados para Segredos e Banco:** Uso de *named volumes* do Docker (em vez de *bind mounts* de arquivos sensíveis) para evitar problemas de permissão (`chmod 0600`) no Windows NTFS e no macOS.
- **Padronização de Repositório:** `.gitattributes` garantindo quebras de linha `LF` em scripts e uso exclusivo de `pathlib` no backend Python.

---

## 6. Inventário Completo de Skills & Ferramentas Open-Source

Este mapa consolida todo o ecossistema técnico necessário no projeto — **100% gratuito e open-source** (exceto o consumo opcional de APIs pagas de LLM).

### 6.1 Ferramentas & Bibliotecas Open-Source por Camada

| Camada | Ferramentas / Bibliotecas (100% Open-Source) | Papel no Projeto |
| :--- | :--- | :--- |
| **Orquestração & Agentes IA** | `langchain-core`, `langgraph`, `langgraph-checkpoint-postgres`, `pydantic` (v2) | Grafo multiagente com estado, ciclos de revisão, *Human-in-the-Loop*, *structured outputs* e persistência de checkpoints. |
| **Integrações Multi-LLM** | `langchain-google-genai`, `langchain-openai`, `langchain-anthropic`, `langchain-ollama` | Suporte plugável a Gemini, OpenAI (ChatGPT), Claude, GitHub Models / Azure OpenAI e Ollama local. |
| **RAG & Embeddings Locais** | `PostgreSQL 16` + `pgvector`, `sentence-transformers` (`intfloat/multilingual-e5-base` ou `BAAI/bge-m3`), `pgvector-python` | Busca vetorial + relacional no mesmo banco com embeddings multilíngues (PT/EN) a custo zero. |
| **Ingestão de Vagas (URL)** | `httpx`, `trafilatura`, `beautifulsoup4`, `crawl4ai` + `playwright` | Pipeline em 3 camadas: conectores rápidos HTTP/API, renderização JS para SPAs (Gupy/Workday) e conversão limpa em Markdown. |
| **Backend & Tempo Real** | `FastAPI`, `Uvicorn`, `SQLAlchemy` (async) + `Alembic`, `sse-starlette` | API REST assíncrona, migrações versionadas de banco e *Server-Sent Events* (SSE) para streaming ao vivo dos agentes. |
| **Segurança & Criptografia** | `cryptography` (AES-256-GCM / Fernet), `argon2-cffi` | Cofre local criptografado de API keys sem `.env`, derivação de chave e redação de segredos em logs. |
| **Geração & Auditoria de CV** | `WeasyPrint` (HTML/CSS → PDF), `Jinja2`, `python-docx`, `pdfplumber` / `pypdf` | Geração de PDF/DOCX/MD ATS-safe e teste real *round-trip* de extração no Agente 4. |
| **Frontend Full-Stack** | `Next.js` (App Router), `React`, `TypeScript`, `Tailwind CSS`, `shadcn/ui`, `Lucide Icons` | Onboarding Wizard, timeline live dos agentes, comparador "Humano vs. Máquina" e gestão visual do RAG. |
| **Observabilidade & Evals** | `Arize Phoenix` + `OpenInference / OpenTelemetry`, `pytest`, `Ruff`, `DeepEval` ou `RAGAS` | Tracing completo dos agentes (prompts, latência, tokens), lint/testes automatizados e avaliação de qualidade de RAG/LLM. |
| **Infraestrutura & DX** | `Docker` + `Docker Compose`, `uv` (gerenciador Python ultrarrápido), `pnpm` | Setup reproduzível em 1 comando para qualquer pessoa que baixar do GitHub/LinkedIn. |

### 6.2 Skills & Conceitos de Engenharia Demonstrados

- **Engenharia de IA / Agentes:** Orquestração multiagente baseada em grafos (LangGraph), padrão *Supervisor/Orchestrator*, *Reflection/Critique Loop*, *Human-in-the-Loop* assíncrono com *checkpointing*, *Structured Outputs* com Pydantic, *Model Routing* (custo vs. qualidade por agente) e técnicas anti-alucinação (*grounding*).
- **Engenharia de RAG:** Extração de fatos atômicos, busca híbrida (semântica + filtros/metadados), recuperação *cross-lingual* (PT ↔ EN), deduplicação de memória e sincronização relacional + vetorial (`pgvector`).
- **Engenharia de Backend & Dados:** Arquitetura limpa assíncrona (FastAPI), streaming em tempo real (SSE), *web scraping* ético em camadas (HTTP → Headless Browser → Fallback), modelagem relacional + vetorial e migrações (Alembic).
- **Segurança Aplicada (AppSec):** Criptografia autenticada em repouso (AES-256-GCM), gerenciamento seguro de segredos locais sem `.env`, derivação de chaves (Argon2id) e sanitização de logs/telemetria.
- **Engenharia de Frontend (Full-Stack):** React/Next.js moderno, consumo de streams SSE em tempo real, UX de onboarding *zero-friction* e visualização de diffs/scorecards.
- **LLMOps & DevOps:** Observabilidade com OpenTelemetry (Arize Phoenix), containerização multi-serviço (Docker Compose), avaliação automatizada de agentes (*LLM-as-a-Judge*) e boas práticas de projeto open-source.

---

## 7. Benchmark de Mercado vs. CareerGraph

Estudo comparativo frente a soluções comerciais líderes (**JobStep.io**, **Teal**, **Jobscan**, **Rezi** e **Kickresume**) para validar lacunas de produto e destacar os diferenciais de portfólio do **CareerGraph**:

| Capacidade | JobStep.io / Jobscan / Rezi / Teal / Kickresume (SaaS Pagos) | **CareerGraph** (Open-Source / Portfólio) |
| :--- | :--- | :--- |
| **Score ATS & Otimização por Vaga** | Sim (core do produto, geralmente limitado no plano gratuito). | **Sim** — Agente 3 (Recrutador) com nota por critério + loop de revisão automático com o Agente 2. |
| **Adaptação por Plataforma ATS** | Jobscan faz checagem por ATS específico (Workday/Greenhouse). | **Sim** — Detector automático de ATS pela URL (com resolução genérica de redirecionamentos externos a partir de qualquer agregador/portal) + perfis dedicados (Gupy, Workday, Greenhouse, Lever, Ashby). |
| **Entrevista de Lacunas + Memória Evolutiva (RAG)** | Jobscan tem "AI Coach" pontual, mas sem RAG persistente cross-lingual. | **Diferencial exclusivo:** Pergunta apenas lacunas inéditas (*Human-in-the-Loop*) e grava fatos atômicos no RAG bilíngue (PT ↔ EN) para nunca repetir a mesma pergunta em vagas futuras. |
| **Validação Real de Extração AI-First** | Templates limpos, mas raramente exibem o output real de um parser sobre o PDF final. | **Diferencial exclusivo:** Agente 4 executa *round-trip parsing* real (`pdfplumber`) e mostra visão lado a lado **"Humano vs. Máquina"**. |
| **Processamento em Lote (N vagas)** | Quase sempre 1 vaga por vez manualmente. | **Diferencial exclusivo:** Modo *Batch Campaign* (ex.: 10 vagas de uma vez), com RAG evoluindo entre vagas e exportação organizada. |
| **Multi-LLM + Pool de Chaves + Zero Lock-in** | Caixa preta em servidor de terceiros com assinatura mensal (\$29–\$49/mês). | **Diferencial exclusivo:** 100% self-hosted, criptografado localmente sem `.env`, suporte a Gemini/OpenAI/Claude/GitHub Models/Ollama + failover de chaves com reset por lote. |
| **Transparência & Observabilidade** | Kickresume mostra *"What We Changed"*; nenhuma expõe traces dos agentes. | **Diferencial exclusivo:** Relatório *"O que mudou e por quê"* + traces completos de cada agente no **Arize Phoenix**. |
| **Extras de Produto Incorporados** | **Cover Letter** (JobStep/Teal), **Application Tracker** (Teal), **Diff Explicável** (Kickresume). | **Todos incorporados na base do CareerGraph:** Relatório *"O que mudou e por quê"* (*Explainable Diff*), **Mini Application Tracker**, **Cover Letter / Mensagem ao Recrutador** (1 clique), **Nível de Adaptação Configurável** (Conservador/Equilibrado/Agressivo — sempre 100% verdadeiro), **Export/Import da Base Pessoal (JSON)** e **Nomeação Padronizada de Arquivos** (`Nome_Cargo_Empresa_Ano.pdf`). |

---

## 8. Documentação Complementar

- **[02 — Fluxo de Agentes, Extração de Vagas e Multi-LLM](./02-fluxo-agentes-e-extracao-vagas.md):** Detalhamento técnico da captura de vagas por link (incluindo redirecionamento externo do LinkedIn), perfis de plataformas ATS, arquitetura Multi-LLM com pool de chaves em lote, contratos conceituais do `StateGraph` e experiência do usuário.

---

## 9. Roadmap de Evolução

1. **Fase 1 — Documentação & Contratos (Atual):** Consolidar arquitetura, fluxo de ingestão de URLs, contratos de dados dos agentes e estrutura do monorepo.
2. **Fase 2 — Infraestrutura & Multi-LLM:** Docker Compose (`postgres/pgvector`, `phoenix`), Provider Factory e módulo de ingestão de vagas + detector de ATS.
3. **Fase 3 — Core Multiagente (LangGraph) + RAG:** Implementação do `StateGraph`, os 4 agentes, *Human-in-the-Loop*, memória evolutiva e exportação ATS-safe com teste *round-trip*.
4. **Fase 4 — Frontend Full-Stack (Next.js):** Onboarding Wizard, acompanhamento em tempo real dos agentes via SSE, comparador visual ATS e gestor de memória RAG.
5. **Fase 5 — Avaliação, Testes & Vitrine LinkedIn:** Suíte de testes e avaliações de qualidade (LLM-as-a-Judge), README bilíngue com diagramas, GIF/vídeo demo e guia de contribuição.

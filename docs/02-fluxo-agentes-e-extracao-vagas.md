# 02 — CareerGraph: Extração de Vagas por Link, Multi-LLM, Estado do Grafo e UX

> **Repositório:** `career-graph` (**CareerGraph**)  
> **Objetivo:** Detalhar os pilares operacionais da base do projeto — ingestão de vagas por link com perfis de ATS, arquitetura Multi-LLM com pool de chaves e circuit breaker por `(chave, modelo)`, contratos conceituais do `LangGraph` e experiência cross-platform sem `.env`.

---

## 1. Ingestão de Vagas por Link & Inteligência de Plataforma ATS

Receber apenas o **link da vaga** oferece ótima experiência ao usuário, mas exige engenharia sólida porque portais de vagas variam muito (HTML estático, SPAs em React/Angular, APIs públicas de ATS e sites com login/proteção anti-bot).

Para resolver isso de forma confiável — **100% open-source e sem burlar barreiras éticas ou CAPTCHAs** — usamos uma **arquitetura de ingestão em 3 camadas**:

```mermaid
flowchart TD
    URL([Usuário informa URL da Vaga]) --> Detect[1. Detector de Plataforma ATS<br/>Análise de Domínio + Padrão de URL]
    Detect --> Profile[Carrega Perfil do ATS<br/>Ex: Gupy, Greenhouse, Workday, Lever]

    Detect --> L1{Camada 1: Conector Rápido<br/>API Pública ATS / httpx + Trafilatura}
    L1 -->|Sucesso: texto completo| Clean[Normalização para Markdown Limpo]
    L1 -->|Página SPA / JS vazio| L2{Camada 2: Browser Headless<br/>Crawl4AI / Playwright}
    L2 -->|Sucesso: DOM renderizado| Clean
    L2 -->|Exige Login ou Bloqueio Anti-Bot| L3[Camada 3: Fallback Elegante na UI<br/>Mantém Perfil ATS detectado e<br/>pede ao usuário colar o texto da vaga]
    L3 --> Clean

    Clean --> Agent1[Segue para Orquestrador -> Agente 1]
    Profile --> Agent1
```

### 1.1 Como funciona cada camada
- **Camada 0 — Resolução Genérica de Redirecionamento Externo (Qualquer Portal → ATS Real):**
  - Diversos agregadores e portais de vagas (como **LinkedIn, Indeed, Glassdoor, Catho, InfoJobs, portais corporativos ou links encurtados**) redirecionam a candidatura para um ATS externo (ex.: Gupy, Greenhouse, Workday, Lever, Ashby).
  - Antes de classificar a vaga pelo domínio inicial, o extrator acompanha redirecionamentos HTTP (`301/302/307/308`), inspeciona metadados públicos (`JSON-LD JobPosting`, `canonical`, atributos de botão externo como `applyUrl`) e decodifica parâmetros de redirect (`?url=...`) para descobrir a **URL real do ATS de destino**.
  - **Vantagem dupla:** identifica o perfil de ATS correto em qualquer plataforma e permite coletar a vaga direto na fonte externa (frequentemente aberta e sem parede de login).
- **Camada 1 — Conectores Diretos & HTTP Leve (rápido e barato):**
  - ATS modernos (como **Greenhouse**, **Lever** e **Ashby**) expõem endpoints JSON públicos para vagas abertas ou HTML limpo.
  - Para páginas padrão, `httpx` + `trafilatura` (open-source) extrai apenas o corpo principal da vaga, removendo menus, rodapés e ruído.
- **Camada 2 — Renderização JavaScript (Open-Source):**
  - Quando a página é uma SPA (ex.: **Gupy**, **Workday**, **Solides**, portais corporativos), o sistema aciona **Crawl4AI** (ou **Playwright** headless) para aguardar o carregamento do DOM e converter o conteúdo diretamente em **Markdown limpo** para o LLM.
- **Camada 3 — Fallback HITL Ético e Seguro (Para Qualquer Plataforma que Exija Login):**
  - Qualquer portal ou plataforma que exija sessão autenticada ou apresente bloqueio anti-bot (como **LinkedIn, Indeed, Glassdoor, portais fechados ou intranets de recrutamento**) é tratado de forma uniforme.
  - **Decisão de Segurança & Compliance:** Por segurança (2FA, risco de bloqueio de contas pessoais e Termos de Uso das plataformas — fator crítico em um portfólio público), o **CareerGraph NÃO solicita, não armazena e não automatiza login com credenciais de terceiros**.
  - **Experiência HITL sem atrito:** Quando o extrator detecta parede de login ou bloqueio em qualquer site, ele pausa apenas aquela vaga via **HITL** com um card amigável: botão *"Abrir vaga no meu navegador"* + campo para colar o texto da vaga (ou o link externo do ATS) e continuar imediatamente.
  - **Evolução planejada (v2):** Uma extensão leve de navegador (Chrome/Edge, estilo Teal) que funciona em **qualquer site de vagas** onde o usuário já esteja logado, enviando o texto visível da aba ativa direto para o `CareerGraph` local — zero senhas armazenadas e UX em 1 clique.

### 1.2 Perfis de Plataformas ATS (Diferencial de Domínio)
Quando o detector reconhece a plataforma pela URL (ou pelo HTML), ele injeta diretrizes específicas no estado do grafo para orientar os **Agentes 2, 3 e 4**:

| Plataforma ATS | Características Relevantes para o CV | Ajustes Aplicados pelos Agentes |
| :--- | :--- | :--- |
| **Gupy** | Muito popular no Brasil; forte peso em correspondência de palavras-chave, competências cadastradas e afinidade semântica em PT-BR. | Prioriza correspondência exata de termos da vaga nas seções de Habilidades e Experiência; estrutura linear sem abreviações obscuras. |
| **Workday** | Parser historicamente rígido para datas, cargos e empresas; extrai campos automaticamente para formulários. | Exige formato rigoroso de datas (`MM/AAAA – MM/AAAA`), cabeçalhos padronizados (`Experiência Profissional`, `Formação Acadêmica`) e zero layout em colunas. |
| **Greenhouse / Lever / Ashby** | Muito usados por empresas de tecnologia globais; combinam busca por palavras-chave com revisão humana intensa. | Equilibra palavras-chave técnicas com *bullet points* de alto impacto mensurável (métricas, escala, arquitetura) e concisão (1–2 páginas). |
| **LinkedIn Easy Apply / Genérico** | Mistura triagem automatizada e leitura rápida de recrutadores. | Foco em resumo executivo forte no topo, stack técnica agrupada de forma escaneável e PDF 100% selecionável. |

---

## 2. Arquitetura Multi-LLM / Multi-Cloud & Pool de Chaves

Para permitir que qualquer usuário escolha seu provedor preferido (e combine modelos por agente), o backend implementará um **LLM Provider Factory** baseado nas interfaces padrão do LangChain (`BaseChatModel`), acoplado a um **Key Pool Manager**.

### 2.1 Provedores Suportados na Base

| Provedor | Pacote LangChain | Tipo de Custo | Observações |
| :--- | :--- | :--- | :--- |
| **Google Gemini** *(padrão do exemplo)* | `langchain-google-genai` | API Key (tier gratuito + pago) | Excelente janela de contexto e custo-benefício. |
| **OpenAI (ChatGPT)** | `langchain-openai` | API Key (pago por uso) | Ótimo suporte a *Structured Outputs* nativos. |
| **Anthropic (Claude)** | `langchain-anthropic` | API Key (pago por uso) | Excelente qualidade de redação e revisão crítica (Agentes 2 e 3). |
| **GitHub Models / Azure OpenAI** *(ecossistema Microsoft/Copilot)* | `langchain-openai` (com `base_url` ou `AzureChatOpenAI`) | GitHub Models tem camada gratuita via PAT; Azure é pago | Alternativa oficial ao Copilot de IDE (que não possui API pública para apps externos). |
| **Ollama (Bônus Local)** | `langchain-ollama` | **100% Gratuito (local)** | Permite testar o projeto inteiro sem custo algum de API. |

### 2.2 Model Routing por Agente (Diferencial Avançado)
Além de escolher um modelo global, a configuração permitirá **roteamento opcional por agente** para otimizar custo e qualidade:
- **Agente 1 (Análise) e Agente 4 (Auditoria):** Podem usar modelos mais rápidos e econômicos (ex.: `gemini-2.5-flash` / `gpt-4o-mini` / `claude-haiku`).
- **Agente 2 (Redação) e Agente 3 (Recrutador):** Podem usar modelos mais robustos de raciocínio e escrita (ex.: `gemini-2.5-pro` / `gpt-4o` / `claude-sonnet`).

### 2.3 Failover com Pool de Chaves e Memória por `(Chave, Modelo)`

```mermaid
flowchart TD
    Call([Agente solicita chamada:<br/>provider + model]) --> Pool[Key Pool Manager<br/>Consulta chaves saudáveis para esse modelo]
    Pool --> HasKey{Existe chave saudável<br/>no pool?}
    HasKey -->|Não| Exhausted([Retorna erro claro na UI:<br/>Todas as chaves esgotadas para este modelo])
    HasKey -->|Sim| Try[Executa chamada LLM<br/>com a próxima chave elegível]
    Try -->|Sucesso| Done([Retorna resposta +<br/>registra uso da chave])
    Try -->|429 / Quota / Sem Saldo| MarkModel[Marca apenas o par<br/>chave + modelo como indisponível/cooldown]
    Try -->|401 / 403 Inválida| MarkInvalid[Marca chave como INVALID_KEY<br/>globalmente no provedor]
    MarkModel --> Pool
    MarkInvalid --> Pool
```

Regras fundamentais do **Key Pool Manager**:
1. **Cadastro em Lista pela UI:** O usuário pode adicionar múltiplas chaves por provedor (inclusive colando em lote), todas criptografadas em repouso no PostgreSQL.
2. **Memória Compartilhada Dentro do Lote (Batch Run):** O status de cada chave é persistido por par **`(key_id, model_name)`** durante toda a execução do lote (ex.: 10 vagas seguidas). Se o Agente 1 esgotou as chaves `#1`..`#N` em `gemini-2.5-pro` na vaga 1, os Agentes 2, 3 e 4 e as vagas 2..10 **pulam diretamente** essas chaves sem desperdiçar tempo ou chamadas.
3. **Reset Automático a Cada Novo Lote:** Quando o usuário inicia uma **nova execução / novo lote** (ex.: no dia seguinte para mais 10 vagas), a contagem e o status de uso das chaves são **zerados automaticamente**, reiniciando os testes a partir da primeira chave do pool.
4. **Isolamento por Modelo:** Uma chave sem cota em `gemini-2.5-pro` continua elegível para `gemini-2.5-flash` se outro agente utilizar o modelo Flash.
5. **Controle na UI:** Painel visual para acompanhar o status de cada chave em tempo real durante o lote e botão manual de reset/teste.

---

## 3. Contratos Conceituais do Orquestrador (`LangGraph State`)

No LangGraph, toda a comunicação entre o Orquestrador e os 4 agentes ocorre através de um **estado tipado** (Pydantic / TypedDict) persistido no PostgreSQL a cada passo (*checkpoint*).

### Principais Blocos do Estado (`CVGenerationState`)
1. **Contexto da Vaga:** `job_url`, `raw_job_text`, `ats_platform`, `ats_guidelines`, `target_language`, `language_reason` (ex.: *"Vaga em PT, mas solicita explicitamente CV em EN"*).
2. **Análise & Lacunas (Agente 1):** `extracted_requirements` (obrigatórios/desejáveis/keywords), `rag_retrieved_facts`, `pending_questions`, `user_answers`.
3. **Produção do CV (Agente 2):** `structured_cv` (JSON tipado com seções, experiências, projetos, skills), `rendered_markdown`, `revision_count`.
4. **Avaliação do Recrutador (Agente 3):** `recruiter_score` (0–100), `score_breakdown` (keywords, senioridade, impacto, aderência ATS), `recruiter_status` (`APPROVED` | `NEEDS_REVISION`), `requested_changes`.
5. **Auditoria AI-First (Agente 4):** `ai_first_status` (`PASS` | `FAIL`), `generated_files` (caminhos PDF/DOCX/MD), `extracted_parser_text` (saída real do `pdfplumber`), `extraction_fidelity_score`, `audit_warnings`.
6. **Telemetria & Controle:** `current_step`, `max_revisions` (padrão: `2`), `token_usage_by_agent`.

### Regra Anti-Alucinação
O Agente 3 (Recrutador) recebe explicitamente as fontes verdadeiras (**CV Base + Fatos do RAG + Respostas do Usuário**). Se o Agente 2 inventar uma tecnologia, métrica ou experiência sem lastro nessas fontes, o Agente 3 reprova automaticamente a versão e exige correção.

---

## 4. Experiência do Usuário & Execução Cross-Platform (macOS, Windows e Linux)

### 4.1 Setup em 1 Comando (Zero Fricção e Zero `.env`)
```text
1. git clone https://github.com/<seu-usuario>/career-graph.git
2. cd career-graph
3. docker compose up --build
4. Abrir http://localhost:3000 e concluir o Onboarding Wizard no navegador
```
- **Compatível com macOS (Apple Silicon & Intel), Windows (Docker Desktop/WSL2) e Linux:** todas as dependências nativas (`WeasyPrint`, `Playwright/Chromium`, `sentence-transformers`, `PostgreSQL + pgvector`) rodam dentro de containers Linux multi-arquitetura (`amd64`/`arm64`), com segredos em *named volumes*.
- **Containers incluídos no `docker-compose.yml`:**
  - `frontend` (Next.js)
  - `backend` (FastAPI + LangGraph + Crawl4AI/Playwright + WeasyPrint)
  - `db` (`pgvector/pgvector:pg16` — 1 único banco para relacional, RAG, pool de chaves e checkpoints)
  - `phoenix` (`arizephoenix/phoenix` — painel de observabilidade em `http://localhost:6006`)

### 4.2 Telas Principais da Aplicação (Next.js)
1. **Onboarding Wizard (Primeiro Acesso + Agente 0):**
   - Escolha do provedor de LLM (Gemini, OpenAI, Claude, GitHub Models, Ollama), cadastro de **uma ou múltiplas chaves de API** (salvas com criptografia local) e teste de conexão com 1 clique.
   - Upload do CV Base (PDF, DOCX ou Markdown) → o **Agente 0 (*Knowledge Curator*)** analisa o currículo em profundidade e conduz uma entrevista inicial de lacunas/métricas para já popular o RAG desde o Dia 1.
2. **Campanha / Lote Linear de Vagas (Painel de Progresso Ao Vivo):**
   - Campo para adicionar **1 ou N links de vagas** (ex.: 10 vagas) + seletor de **Nível de Adaptação** (*Conservador / Equilibrado / Agressivo em Keywords*, sempre 100% verdadeiro).
   - **Execução estritamente linear:** Vaga 1 → Vaga 2 → ... → Vaga N, evitando rajadas de API (*rate limit*) e aproveitando na Vaga 2 o que o RAG acabou de aprender na Vaga 1.
   - **Barra de Progresso Global do Lote** (ex.: `3 de 10 concluídas — 30%`) + **Barra de Progresso Individual por Vaga** mostrando em tempo real via SSE a etapa exata (`Na Fila`, `Extraindo`, `Agente 1`, `Aguardando Você`, `Agente 2`, `Agente 3`, `Agente 4`, `Concluída`).
   - **Cards Interativos HITL:** Para responder dúvidas inéditas do Agente 1, resolver **divergências detectadas pelo Agente 0** (fato antigo vs. novo no RAG) ou fornecer texto manual quando uma vaga exigir login.
3. **Painel de Entrega, Diff Explicável & Comparador ATS:**
   - **Scorecard do Recrutador:** Nota detalhada por critério e palavras-chave cobertas.
   - **Relatório "O que mudou e por quê" (*Explainable Diff*):** Mostra exatamente o que foi alterado do CV base para o CV gerado e qual requisito da vaga justificou cada ajuste.
   - **Visão Lado a Lado ("Humano vs. Máquina"):** Preview do PDF final limpo vs. texto cru extraído pelo simulador ATS (`pdfplumber`).
   - **Ações de Exportação:** Downloads com nomeação profissional padronizada (`Nome_Cargo_Empresa_Ano.pdf`, `.docx`, `.md`) + botão de 1 clique para gerar **Cover Letter / Mensagem para Recrutador**.
4. **Mini Application Tracker (Histórico de Lotes & Candidaturas):**
   - Visão Kanban/Tabela ligando cada **Lote → Vaga → ATS → CV Gerado → Score → Status** (`Gerado`, `Aplicado`, `Entrevista`, `Recusado`).
5. **Minha Memória (Gestão do RAG), Portabilidade & Saúde do Pool de Chaves:**
   - Visualização/edição dos fatos aprendidos no RAG + **Exportar / Importar Backup (JSON)** do Perfil e da Memória RAG.
   - Painel de status das chaves cadastradas por provedor e modelo (`Ativa`, `Cooldown`, `Sem cota`, `Inválida`) com reset automático por lote e reset manual.
6. **Link Direto para Observabilidade:**
   - Botão *"Inspecionar Traces dos Agentes (Phoenix)"* abrindo a execução no Arize Phoenix.

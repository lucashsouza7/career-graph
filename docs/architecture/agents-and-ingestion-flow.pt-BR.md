# CareerGraph: Fluxo de Agentes, Ingestão de Vagas e Multi-LLM

> [English](./agents-and-ingestion-flow.md) | [Português (Brasil)](./agents-and-ingestion-flow.pt-BR.md)
> Relacionado: [Visão Geral e Arquitetura do Sistema](./overview-and-architecture.pt-BR.md) | [README do Projeto](../../README.pt-BR.md)

Este documento detalha como o CareerGraph captura vagas, gerencia múltiplos provedores e chaves de LLM, orquestra o pipeline de cinco agentes no LangGraph e valida a leitura por sistemas ATS antes de entregar seus arquivos finais.

---

## 1. Captura de Vagas, Deduplicação e Detecção de ATS

Portais de emprego variam entre APIs públicas de ATS, páginas HTML estáticas, aplicações JavaScript (SPA) e portais fechados por login. O CareerGraph trata todos esses cenários de forma ética, sem automatizar logins, ler cookies ou burlar CAPTCHAs.

```mermaid
flowchart TD
    SRC["Entrada da Vaga<br/>Extensão do Navegador (1 Clique) ou URLs em Lote (até 100)"] --> NORM["Normalização de URL e Deduplicação<br/>Remove parâmetros de rastreio + checa banco"]
    NORM -->|Duplicata encontrada| DUP["Ignora Duplicata (409 / Alerta)<br/>Direciona para a vaga já salva"]
    NORM -->|Nova vaga| PATH{"Origem da Captura"}

    PATH -->|Extensão do Navegador| EXT_TEXT["Texto Visível da Aba + Metadados<br/>Extratores Universais + 12 Portais"]
    PATH -->|URL Pública| L1["Camada 1: Redirecionamento Seguro contra SSRF<br/>APIs Públicas de ATS / httpx + Trafilatura"]
    L1 -->|Texto completo extraído| ATS["Detector de Plataforma ATS<br/>12 Perfis de Regras + Trava de Idioma"]
    L1 -->|SPA / JS vazio| L2["Camada 2: Chromium Headless<br/>Playwright via SsrfValidatingProxy"]
    L2 -->|DOM renderizado extraído| ATS
    L2 -->|Parede de login ou bloqueio| USE_EXT["Orienta Usar a Extensão do Navegador<br/>Nenhum card vazio é salvo"]
    EXT_TEXT --> ATS
    ATS --> QUEUE["Salva em Vagas: Fase Na Fila<br/>Pronta para Adaptação Individual ou em Lote"]
```

### 1.1 Caminhos de Captura e Controle de Duplicatas

| Mecanismo | Comportamento |
| :--- | :--- |
| Extensão do Navegador (Recomendado) | Clique no ícone do CareerGraph com qualquer vaga aberta no navegador (LinkedIn, Indeed, Glassdoor, Gupy, Workday, Greenhouse, Lever, Ashby, SmartRecruiters, BambooHR, iCIMS ou portais próprios). O popup extrai cargo, empresa, local e descrição visível (incluindo detecção de iframes ATS incorporados) e envia direto para `http://localhost:3000/api/backend/api/v1/jobs/ingest`. |
| Importação de URLs em Lote (`POST /api/v1/jobs/ingest-bulk`) | Cole de 1 a 100 links públicos na guia **Vagas**. Cada link passa por resolução de redirecionamentos, extração HTTP/JSON (Camada 1) e renderização Playwright (Camada 2) quando necessário. Links bloqueados por login nunca geram cards quebrados; a interface exibe alerta orientando a captura pela extensão. |
| Deduplicação Canônica por URL | As URLs são normalizadas antes de salvar (domínio em minúsculas, remoção de barra final, `#fragment` e parâmetros de rastreio como `utm_*`, `gh_src`, `trk`, `ref`, `fbclid` e `gclid`). Vagas repetidas retornam `409 Conflict` na captura individual ou pela extensão e são ignoradas no lote, evitando gasto duplicado de tokens. |
| Trava de Idioma Alvo | O sistema detecta tanto o idioma da descrição quanto instruções explícitas no anúncio (como uma vaga em português que pede currículo em inglês) e define `target_cv_language` automaticamente. |

### 1.2 Perfis de Plataformas ATS (12 Sistemas Suportados)

| Plataforma ATS | Comportamento do Leitor / Triagem | Diretrizes Aplicadas pelos Agentes |
| :--- | :--- | :--- |
| **Gupy** | Dá alto peso à correspondência exata de palavras-chave técnicas e datas cronológicas limpas (`MM/AAAA`). | Espelha termos essenciais nas seções de Habilidades e Experiência em layout estrito de coluna única. |
| **Workday** | Preenche campos do cadastro automaticamente a partir do currículo; tabelas embaralham o histórico. | Garante coluna única com ordem consistente de Empresa, Cargo e Datas. |
| **Greenhouse** | A leitura humana do PDF é prioridade; recrutadores analisam títulos e scorecards rapidamente. | Destaca hierarquia clara, resultados mensuráveis e texto 100% selecionável. |
| **Lever e Ashby** | Indexam texto puro para busca enquanto exibem o PDF original aos gestores da vaga. | Equilibra palavras-chave técnicas com tópicos curtos focados em impacto real. |
| **LinkedIn, Indeed e Glassdoor** | Combinam o currículo enviado com filtros de triagem ou redirecionam para ATS parceiros. | Aplica estrutura universal de coluna única e consistência em cargos, datas e habilidades. |
| **SmartRecruiters, BambooHR, iCIMS e Genérico** | Extraem campos estruturados de texto simples; leitores legados quebram com caixas flutuantes ou colunas. | Evita tabelas, gráficos, cabeçalhos/rodapés complexos e barras visuais de habilidades. |

---

## 2. Fluxo Multiagente no LangGraph

Ao capturar uma ou várias vagas, todas entram na fase **Na Fila** sem gastar tokens nem exibir perguntas antecipadas. A adaptação e as perguntas Human-in-the-Loop (HITL) só rodam quando você clica em **Adaptar CV** (vaga única) ou **Adaptar Selecionadas** (lote de até 25 vagas). Ambos usam o mesmo `BatchOrchestrator`, garantindo progresso ao vivo, perguntas e cancelamento idênticos.

```mermaid
flowchart TD
    START["Adaptar CV / Adaptar Selecionadas<br/>Fila Linear (1 Vaga por Vez)"] --> A1["Agente 1: Analista de Vaga<br/>Busca Semântica Cross-Lingual no pgvector"]
    A1 --> GAP{"Faltam Requisitos<br/>Prioritários no Perfil?"}

    GAP -->|Sim| HITL["Card HITL Inline em /jobs<br/>Perguntas Bilíngues EN/PT-BR"]
    HITL -->|Usuário responde| A0["Agente 0: Curador de Memória<br/>Extrai Fatos Bilíngues + Checa Conflitos"]
    A0 --> RAG[("PostgreSQL + pgvector<br/>Disponível Imediatamente para a Próxima Vaga")]
    RAG --> A2["Agente 2: Redator de CV ATS<br/>Adaptação Ancorada + Idioma Alvo"]
    HITL -->|Usuário clica em Pular Perguntas| A2
    GAP -->|Não| A2

    A2 --> A3["Agente 3: Auditor Recrutador<br/>Nota (0 a 100) + Checagem Antialucinação"]
    A3 -->|Precisa revisão dentro do limite| A2
    A3 -->|Aprovado| RENDER["WeasyPrint PDF + DOCX + Markdown<br/>Extração Round-Trip com pdfplumber"]

    RENDER --> A4["Agente 4: Auditor AI-First<br/>Valida Texto Selecionável e Estrutura"]
    A4 -->|Falha de leitura dentro do limite| A2
    A4 -->|Aprovado| DONE["Move para CV Pronto<br/>Disponível no Inspetor e na Análise do CV"]
```

### 2.1 Papel de Cada Agente

| Componente | Módulo Fonte | Responsabilidade |
| :--- | :--- | :--- |
| **Agente 0 (Curador de Memória)** | `backend/app/agents/agent0_curator.py` | Extrai fatos atômicos de carreira e até 5 perguntas bilíngues do Currículo Base durante o `/setup`, converte respostas para inglês canônico e português natural (`content` e `content_pt`) e detecta contradições antes de salvar. |
| **Agente 1 (Analista de Vaga)** | `backend/app/agents/agent1_analyst.py` | Faz busca semântica cross-lingual no `pgvector`, mapeia requisitos e palavras-chave prioritárias de ATS e emite no máximo 2 perguntas bilíngues (`novel_questions`) quando um requisito importante não aparece no Currículo Base nem na Memória RAG. |
| **Agente 2 (Redator de CV ATS)** | `backend/app/agents/agent2_writer.py` | Redige um currículo estruturado em coluna única (`TailoredCv`) seguindo o nível escolhido (`Conservador`, `Equilibrado` ou `Agressivo`), o idioma alvo e as regras do ATS, mantendo 100% de fidelidade aos fatos reais. |
| **Agente 3 (Auditor Recrutador)** | `backend/app/agents/agent3_recruiter.py` | Calcula a nota de aderência (`0` a `100`), valida cada afirmação contra o Currículo Base, a memória RAG e suas respostas e dispara um ciclo limitado de revisão com o Agente 2 quando há lacunas ou desvios. |
| **Agente 4 (Auditor de Parser)** | `backend/app/agents/agent4_auditor.py` | Renderiza o PDF via WeasyPrint, extrai o texto cru com `pdfplumber` e audita a legibilidade para comparação lado a lado em `/analysis/[runId]`. |
| **Carta, Mensagem e Humanizer** | `backend/app/agents/outreach_writer.py`, `humanizer.py` | Gera Cartas de Apresentação (PDF, TXT, MD) e Mensagens ao Recrutador para qualquer canal (TXT, MD), passando todo novo rascunho pelo linter determinístico EN/PT-BR/ES e reescrita de segurança sem travessões ou clichês de IA. |

### 2.2 Execução Linear em Lote e Cancelamento por Item

A fila processa uma vaga por vez para evitar limites de taxa (`429`) e garantir que fatos respondidos na Vaga 1 já estejam indexados no `pgvector` quando a Vaga 2 começar. Itens na fila podem ser marcados como **Vaga pulada** (amarelo), enquanto o item em execução pode ser interrompido por **Cancelar** (vermelho), abortando sua `asyncio.Task` em andamento e avançando direto para a próxima vaga. O progresso e os cards HITL fluem via SSE W3C nativo do FastAPI (`/api/v1/batches/{id}/events`), movendo cada vaga concluída para **CV Pronto** automaticamente.

---

## 3. Multi-LLM Provider Factory e Failover do Pool de Chaves

O CareerGraph integra seis provedores de IA sob uma única fábrica LangChain (`backend/app/llm/providers.py`):

| Provedor | Pacote de Integração | Descoberta de Modelos e Observações |
| :--- | :--- | :--- |
| **Google Gemini** | `langchain-google-genai` | Aceita chaves gratuitas e pagas; lista modelos disponíveis ao vivo pela API do Gemini. |
| **OpenAI** | `langchain-openai` | Chaves pagas por uso com listagem dinâmica de modelos. |
| **Anthropic Claude** | `langchain-anthropic` | Chaves pagas por uso com listagem dinâmica de modelos. |
| **GitHub Models** | `langchain-openai` (`base_url` dedicado) | API oficial de inferência do GitHub com camada gratuita via Personal Access Token. |
| **Azure OpenAI** | `langchain-openai` (`AzureChatOpenAI`) | Endpoint corporativo e versão da API configuráveis em `/settings`. |
| **Ollama Local** | `langchain-ollama` | 100% gratuito e offline; inclui detecção de hardware e recomendação de modelo em `/setup` e `/settings`. |

### 3.1 Circuit Breaker por `(Chave, Modelo)`

```mermaid
flowchart TD
    REQ["Chamada do Agente<br/>(provedor, modelo)"] --> POOL["KeyPoolManager<br/>Busca chaves saudáveis para (provedor, modelo)"]
    POOL --> CHECK{"Existe chave<br/>elegível?"}
    CHECK -->|Sim| CALL["Executa LLM (max_retries=0)<br/>Timeout explícito"]
    CALL -->|Sucesso| OK["Marca ACTIVE e Retorna Resposta"]
    CALL -->|429 / Cota Esgotada| MARK_MODEL["Marca apenas (key_id, model_name) em Cooldown ou Esgotada<br/>Outros modelos da mesma chave continuam ativos"]
    CALL -->|401 / 403 Inválida| MARK_KEY["Marca chave como INVALID_KEY no provedor"]
    MARK_MODEL --> POOL
    MARK_KEY --> POOL
    CHECK -->|Não| OLLAMA{"Ollama Local está no<br/>Fluxo de Prioridade?"}
    OLLAMA -->|Sim| LOCAL["Executa Localmente no Ollama"]
    OLLAMA -->|Não| ERR["Retorna Erro Claro na Interface"]
```

Garantias operacionais do pool:

- Chaves duplicadas coladas dentro do mesmo provedor são removidas automaticamente antes da validação sequencial ao vivo.
- Uma chave que atinge limite de cota em um modelo continua elegível para outros modelos do mesmo provedor.
- Iniciar um novo lote de adaptação limpa automaticamente os bloqueios transitórios de taxa e cota para retestar o pool.
- Você define a ordem dos provedores validados no Fluxo de Prioridade de Consulta em `/setup` ou `/settings`; quando o Ollama local fica abaixo dos provedores em nuvem, atua automaticamente como fallback offline de último recurso.

---

## 4. Execução Local e Verificação

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```

Abra `http://localhost:3000` para concluir o Setup Guiado em 6 etapas, acompanhe a saúde dos serviços em `http://localhost:3000/status` e inspecione traces locais de IA em `http://localhost:6006`.

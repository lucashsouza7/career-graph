[English](./README.md) | [Português](./README.pt-BR.md)

# CareerGraph

O CareerGraph é uma aplicação open-source, 100% local, baseada em múltiplos agentes de IA que adapta currículos para cada vaga e valida os arquivos exportados em um parser de PDF real.

> **Status do Projeto:** Sprint 09 concluída (`BL-001` a `BL-010`). A stack Docker Compose, cofre local criptografado AES-256-GCM / Argon2id, Multi-LLM Provider Factory com failover do Key Pool e fallback opcional para Ollama local, wizard `/onboarding` em 4 passos (upload de CV Base, RAG multilíngue local em `pgvector`, entrevista do Agente 0 e resolução de conflitos), tela `/jobs` com Ingestão Ética em 3 Camadas e Detector de ATS, pipeline LangGraph de 4 agentes com exportação ATS-safe (PDF/DOCX/Markdown auditados com `pdfplumber`), a extensão local de navegador de 1 clique (`extension/`), a Fila de Lote Linear `/batches` com timeline SSE ao vivo, cards HITL inline e exportação em ZIP, o Painel de Entrega unificado `/delivery/[runId]`, o Gerenciador de Memória RAG & Backup JSON (`/memory`), o Painel Vivo de Saúde das Chaves & Arize Phoenix (`/settings`), o **Mini Rastreador de Candidaturas (`/tracker`, Tabela e Kanban)**, a **Interface Bilíngue completa (`EN` / `PT-BR`)** e os **Evals Automatizados em 2 Camadas (`pytest -m eval` + LLM-as-a-Judge local opcional)** já estão funcionando. Próximo passo: Redesign Visual da Web UI e Extensão + Logo (`BL-011`).

## O que o projeto faz
- **Captura vagas em 1 clique (caminho recomendado) ou por URL:** Use a extensão local de navegador (`extension/`) para enviar qualquer vaga aberta — inclusive em portais que exigem login como LinkedIn, Indeed ou Glassdoor — direto para o seu CareerGraph local. Você também pode colar qualquer URL pública em `/jobs`; quando um site bloqueia bots ou exige login, o sistema pausa de forma transparente para colagem manual, sem tentar burlar proteções.
- **Pergunta uma vez e lembra nas próximas vagas:** Salva fatos atômicos da sua carreira em uma base RAG multilíngue local com `pgvector` e embeddings ONNX gratuitos (`fastembed` / `paraphrase-multilingual-MiniLM-L12-v2`). Lacunas inéditas abrem perguntas interativas (*Human-in-the-Loop*) e informações conflitantes pedem confirmação antes de sobrescrever a memória.
- **Orquestra cinco agentes especializados no LangGraph:**
  1. **Agente 0 — Curador de Perfil:** Conduz uma entrevista inicial no onboarding e mantém a consistência dos fatos no RAG.
  2. **Agente 1 — Analista de Vaga:** Extrai requisitos, detecta o idioma alvo do currículo e consulta o RAG multilíngue antes de fazer novas perguntas.
  3. **Agente 2 — Redator de CV:** Adapta o currículo usando apenas fatos verificados do CV Base e da memória RAG.
  4. **Agente 3 — Recrutador e Avaliador ATS:** Dá nota por critério, bloqueia qualquer informação inventada e solicita revisões limitadas quando necessário.
  5. **Agente 4 — Auditor AI-First:** Gera PDF (`WeasyPrint`), DOCX (`python-docx`) e Markdown no padrão ATS-safe e executa leitura real com `pdfplumber` para validar o texto extraído por máquinas.
- **Funciona com vários provedores de LLM e pool de chaves:** Suporta Google Gemini, OpenAI, Anthropic Claude, GitHub Models / Azure OpenAI e Ollama local. Múltiplas chaves por provedor alternam automaticamente por `(chave, modelo)` em caso de limite de taxa ou cota, atualizam o status de saúde em tempo real a cada chamada dos agentes, podem acionar fallback automático para o Ollama local quando todas as chaves em nuvem esgotarem e resetam a cada novo lote.
- **Processa de 1 a 25 vagas em fila sequencial ao vivo (`/batches`):** Cole vários links de vagas ou anexe vagas já capturadas pela extensão. O processamento roda estritamente uma vaga por vez com barras de progresso global e por vaga via SSE, resetando automaticamente estados transitórios do Key Pool no início do lote. Se uma vaga pedir login, gerar uma pergunta nova ou conflitar com a memória RAG, um card HITL inline pausa apenas aquela vaga — e cada resposta salva já alimenta o `pgvector` para a vaga seguinte da fila. Lotes finalizados também oferecem download em 1 clique de todos os arquivos em um único `.zip`.
- **Inspeciona cada currículo no Painel de Entrega unificado (`/delivery/[runId]`):** Abra qualquer execução concluída em `/jobs` ou `/batches` para ver o Recruiter Scorecard, ler o diff estruturado **"What Changed & Why"** em relação ao seu CV Base, comparar lado a lado o PDF renderizado com o texto cru extraído pelo `pdfplumber` (**"Human vs. Machine"**), baixar PDF/DOCX/Markdown e gerar sob demanda uma **Cover Letter** (com download em PDF/TXT/MD e copiar) ou **Recruiter Message** (copiar) no idioma que você escolher.
- **Dá controle total sobre a memória RAG, backups e saúde das chaves (`/memory` e `/settings`):** Navegue, filtre, busque (por palavra-chave ou busca semântica multilíngue), adicione, edite (com re-embedding local automático) ou exclua fatos RAG; exporte e importe seu perfil de CV Base e fatos RAG em JSON sem nenhum segredo (`Merge` ou `Replace`); acompanhe a saúde ao vivo por `(provedor, chave, modelo)` com ações manuais de **Test** e **Reset**; e abra os traces do Arize Phoenix em 1 clique.
- **Acompanha cada candidatura em Tabela ou Kanban com interface bilíngue `EN` / `PT-BR` (`/tracker`):** Gerencie cada currículo gerado entre `Gerado`, `Aplicado`, `Entrevista` e `Rejeitado`, filtre por status, plataforma ATS, lote ou texto, salve anotações pessoais, abra `/delivery/[runId]` ou baixe PDF/DOCX/MD direto da lista e alterne toda a interface Web entre inglês e português pelo seletor no topo.
- **Valida a qualidade do RAG e dos agentes automaticamente (`pytest -m eval`):** Roda evals determinísticos offline no CI (sem chaves de API) verificando recuperação cross-lingual (`Recall@3`/`MRR`), grounding/anti-alucinação, leitura `pdfplumber` em EN/PT-BR e regressão E2E do rastreador — além de um modo opcional com LLM-as-a-Judge local via Ollama ou `DeepEval` (`python -m app.evals.runner --mode llm`, com telemetria desativada).
- **Roda localmente sem arquivo `.env`:** As chaves de API são configuradas pelo navegador e criptografadas em repouso com AES-256-GCM em um volume local do Docker (com opção de senha mestra via Argon2id). Currículos, memória RAG e chaves permanecem na sua máquina.

## Execução Rápida (Zero `.env`)
Exige apenas Docker Desktop (macOS/Windows) ou Docker Engine + Compose (Linux).

```bash
git clone https://github.com/lucashsouza7/career-graph.git
cd career-graph
docker compose up --build
```
- Interface Web (System Status): `http://localhost:3000`
- Onboarding Wizard (CV Base & Agente 0): `http://localhost:3000/onboarding`
- Ingestão de Vagas, Detector de ATS & Tailor CV: `http://localhost:3000/jobs`
- Fila de Lote Linear, Timeline SSE & Exportação em ZIP: `http://localhost:3000/batches`
- Painel de Entrega (aberto a partir de qualquer execução concluída em `/jobs`, `/batches` ou `/tracker`): `http://localhost:3000/delivery/<runId>`
- Mini Rastreador de Candidaturas (Tabela e Kanban): `http://localhost:3000/tracker`
- Gerenciador de Memória RAG & Backup JSON: `http://localhost:3000/memory`
- Saúde das Chaves, Configurações de LLM & Cofre: `http://localhost:3000/settings`
- API de Prontidão (Readiness): `http://localhost:8000/api/v1/health/ready`
- Traces no Arize Phoenix: `http://localhost:6006`
- Logs da aplicação em tempo real: `docker compose logs -f backend frontend`
- Evals offline de RAG, grounding e ATS: `docker compose exec backend pytest -m eval -v` (ou `python -m app.evals.runner --mode offline`)

## Caminho Recomendado: Extensão Local de 1 Clique
A forma mais rápida e confiável de usar o CareerGraph no dia a dia é pela extensão local de navegador incluída no repositório (`extension/`). Como muitos portais exigem login, exibem vagas em painéis divididos ou bloqueiam scrapers automáticos, capturar diretamente da aba que você já está lendo traz dados mais limpos e mantém o link original da vaga salvo para a candidatura.

### Como Instalar (Chrome, Edge ou Brave — Sem Build)
1. Suba o CareerGraph localmente (`docker compose up`).
2. Abra a página de extensões do navegador (`chrome://extensions`, `edge://extensions` ou `brave://extensions`).
3. Ative o **Modo do desenvolvedor** (chave no canto superior direito).
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta `extension/` deste repositório.
5. Fixe **CareerGraph — 1-Click Job Capture** na barra de ferramentas.

Ao abrir qualquer vaga, clique no ícone da extensão, confira ou ajuste Título, Empresa e Localização se quiser, e clique em **Save to CareerGraph**. A vaga abre automaticamente em `/jobs?jobId=<id>`, pronta para rodar **Tailor CV (Agents 1–4)**. Veja detalhes completos em [extension/README.md](./extension/README.md).

### Regras de Segurança e Privacidade da Extensão
- **Manifest V3 com menor privilégio:** Usa apenas as permissões `activeTab` e `scripting` — sem `tabs`, sem `cookies` e sem execução em segundo plano.
- **Rede travada em localhost:** `host_permissions` aceita apenas `http://localhost:3000/*` e `http://127.0.0.1:3000/*`. Zero servidores remotos, analytics ou telemetria.
- **Ação 100% sob demanda:** Só executa quando você clica no ícone da extensão, lendo apenas o texto visível e a URL da aba atual (limite de 100.000 caracteres).
- **Validado no CI:** Testes automatizados verificam as permissões do manifesto e garantem que não existe nenhuma URL remota no código da extensão.

### Portais de Vagas Validados
Tanto a extensão quanto o motor de ingestão por URL foram testados nos 12 portais e plataformas ATS abaixo:
- **LinkedIn** (`linkedin.com/jobs/...` — tanto `/jobs/view/` quanto listas em painel dividido `/jobs/search-results/?currentJobId=...`)
- **Glassdoor** (`glassdoor.com` / `glassdoor.com.br` — vagas individuais e listas em painel dividido)
- **Indeed** (`indeed.com` / `br.indeed.com` — vagas individuais, listas de busca e páginas de empresas)
- **Workday** (`*.myworkdayjobs.com` / `*.myworkdaysite.com`)
- **Gupy** (`*.gupy.io` / `portal.gupy.io`)
- **iCIMS** (`*.icims.com`)
- **BambooHR** (`*.bamboohr.com/careers` — páginas diretas e quadros de vagas incorporados)
- **SmartRecruiters** (`jobs.smartrecruiters.com`)
- **Ashby** (`jobs.ashbyhq.com` — API JSON pública e páginas incorporadas)
- **Lever** (`jobs.lever.co` — API JSON pública)
- **Greenhouse** (`boards.greenhouse.io` / `job-boards.greenhouse.io` — API JSON pública e quadros incorporados)
- **Google Careers e Portais Próprios de Empresas** (`google.com/about/careers`, `amazon.jobs`, `metacareers.com` e páginas similares)

### Encontrou Erro em Algum Outro Site?
Portais de vagas mudam o HTML com frequência. Se você encontrar qualquer erro de extração em outro site — ou quiser trocar uma ideia sobre o projeto — pode abrir uma Issue aqui no GitHub ou falar comigo diretamente pelo [LinkedIn (Lucas Souza)](https://www.linkedin.com/in/lucashfsouza/). Vai ser um prazer ajudar e ajustar a solução.

## Stack Técnica (100% Open-Source)
- **Backend:** FastAPI (Python 3.11+), LangChain, LangGraph (`langgraph-checkpoint-postgres`), SQLAlchemy (async), Alembic
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui
- **Extensão de Navegador:** Vanilla JS/HTML/CSS Manifest V3 (sem dependências de build)
- **Banco e RAG:** PostgreSQL 16 + `pgvector`, `fastembed` (embeddings multilíngues locais em ONNX Runtime)
- **Ingestão e Exportação:** `httpx`, `beautifulsoup4`, `trafilatura`, `playwright`, `langdetect`, `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber`
- **Observabilidade:** Logs estruturados em JSON (`stdout`/`stderr` com `correlation_id` e redação de segredos/PII) + Arize Phoenix (traces via OpenTelemetry)
- **Execução:** Docker Compose multi-arquitetura (`linux/amd64` e `linux/arm64` para macOS, Windows e Linux)

## Documentação do Projeto
- [Fonte da Verdade do Produto (EN)](./docs/ai-context/PRODUCT.md)
- [Mapa de Arquitetura (EN)](./docs/ai-context/ARCHITECTURE.md)
- [Baseline de Segurança (EN)](./docs/ai-context/SECURITY.md)
- [Backlog do Produto (EN)](./docs/ai-context/BACKLOG.md)
- [Guia da Extensão de Navegador (EN)](./extension/README.md)
- [Especificação Fundacional — Visão Geral e Arquitetura](./docs/01-visao-geral-e-arquitetura.md)
- [Especificação Fundacional — Fluxo de Agentes, Extração e Multi-LLM](./docs/02-fluxo-agentes-e-extracao-vagas.md)

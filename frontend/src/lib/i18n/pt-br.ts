import type { TranslationKey } from "./en";

export const ptBr: Record<TranslationKey, string> = {
  // Common
  "common.refresh": "Atualizar",
  "common.refreshing": "Atualizando...",
  "common.save": "Salvar",
  "common.saving": "Salvando...",
  "common.cancel": "Cancelar",
  "common.edit": "Editar",
  "common.delete": "Excluir",
  "common.deleting": "Excluindo...",
  "common.confirm": "Confirmar",
  "common.clear": "Limpar",
  "common.retry": "Tentar novamente",
  "common.loading": "Carregando...",
  "common.checking": "Verificando...",
  "common.search": "Buscar",
  "common.searching": "Buscando...",
  "common.copy": "Copiar",
  "common.copied": "Copiado!",
  "common.close": "Fechar",
  "common.disabled": "Desativado",
  "common.enable": "Ativar",
  "common.disable": "Desativar",
  "common.unknown": "Desconhecido",
  "common.auto": "Automático",
  "common.footerPrivacy":
    "Privacidade local-first: currículos, memória RAG e chaves de API ficam na sua máquina.",
  "common.backendUnreachable":
    "Não foi possível conectar à API do backend. Verifique se o container backend está em execução.",
  "common.downloadPdf": "Baixar PDF",
  "common.downloadDocx": "Baixar DOCX",
  "common.downloadMd": "Baixar Markdown",
  "common.openLlmVault": "Abrir LLM e Cofre",
  "common.level.conservative": "Conservador",
  "common.level.balanced": "Equilibrado",
  "common.level.aggressive": "Agressivo",
  "common.lang.en": "Inglês",
  "common.lang.pt": "Português (PT-BR)",
  "common.lang.es": "Espanhol",
  "common.ats.generic": "ATS Genérico",

  // Top Navigation
  "nav.primaryAria": "Navegação principal",
  "nav.status": "Status do Sistema",
  "nav.addon": "Extensão",
  "nav.setup": "Início",
  "nav.jobs": "Vagas",
  "nav.assistant": "Assistente",
  "nav.memory": "Memória",
  "nav.settings": "LLM e Cofre",
  "nav.languageSwitcherAria": "Alternar idioma da interface",

  // Environment Banner / Development Badge
  "shell.developmentBadge": "DEVELOPMENT",
  "shell.developmentTooltip":
    "Ambiente Development isolado (portas 3001/8001). Os dados são totalmente separados da Produção.",
  "shell.developmentAria": "Ambiente Development isolado ativo",

  // System Status Dashboard (/)
  "status.title": "Status do Sistema",
  "status.badge.ok": "OK",
  "status.badge.degraded": "Degradado",
  "status.badge.unavailable": "Indisponível",
  "status.badge.error": "Erro",
  "status.badge.offline": "Offline",
  "status.badge.loading": "Verificando...",
  "status.appVersionBadge": "CareerGraph v{version}",
  "status.backendApi": "Motor do CareerGraph",
  "status.backendApiDesc": "Serviço local da aplicação operando normalmente",
  "status.waitingApi": "Aguardando resposta do serviço local",
  "status.postgres": "Armazenamento Local",
  "status.postgresDesc":
    "Salva seus currículos, vagas e preferências no seu computador",
  "status.pgvector": "Busca Inteligente de Memória",
  "status.pgvectorDesc": "Pesquisa semântica pronta para suas experiências",
  "status.telemetry": "Monitor de Atividade de IA",
  "status.telemetryDesc": "Acompanha modelos, uso de tokens e tempo de resposta",
  "status.viewTelemetry": "Ver logs",

  // Native AI Execution Telemetry (/status#telemetry & /analysis/[runId])
  "telemetry.sectionTitle": "Telemetria de Execução de IA",
  "telemetry.sectionSubtitle":
    "Registro local de chamadas de IA, uso de tokens, latência e fallbacks. Nenhum prompt ou dado pessoal é salvo.",
  "telemetry.retentionNotice":
    "Registros com mais de 7 dias são excluídos automaticamente sempre que o Docker inicia e periodicamente em segundo plano.",
  "telemetry.pagination.perPage": "Por página:",
  "telemetry.pagination.showing": "Exibindo {start}-{end} de {total}",
  "telemetry.pagination.pageOf": "Página {page} de {total}",
  "telemetry.pagination.prev": "Anterior",
  "telemetry.pagination.next": "Próxima",
  "telemetry.clearHistory": "Limpar Histórico",
  "telemetry.clearing": "Limpando...",
  "telemetry.clearedSuccess": "{count} registros de telemetria removidos.",
  "telemetry.errLoad": "Não foi possível carregar os eventos de telemetria de IA.",
  "telemetry.errClear": "Não foi possível limpar o histórico de telemetria.",
  "telemetry.emptyTitle": "Nenhuma chamada LLM registrada ainda",
  "telemetry.emptyDesc":
    "Execute um teste de chave, etapa de onboarding ou adaptação de currículo para acompanhar latência, uso de tokens e roteamento de provedores aqui.",
  "telemetry.metric.totalCalls": "Total de Chamadas",
  "telemetry.metric.totalTokens": "Total de Tokens",
  "telemetry.metric.avgLatency": "Latência Média",
  "telemetry.metric.successRate": "Taxa de Sucesso",
  "telemetry.col.time": "Horário",
  "telemetry.col.agent": "Agente",
  "telemetry.col.providerModel": "Provedor / Modelo",
  "telemetry.col.tokens": "Tokens",
  "telemetry.col.latency": "Latência",
  "telemetry.col.status": "Status",
  "telemetry.status.ok": "OK",
  "telemetry.status.error": "Erro",
  "telemetry.status.fallback": "Fallback",
  "telemetry.runTitle": "Telemetria de Execução LLM",
  "telemetry.runSubtitle":
    "{calls} chamadas · {tokens} tokens · {latency} ms méd.",
  "telemetry.tokensInOut": "{input} ent. / {output} saída",
  "telemetry.ollamaBadge": "Ollama",
  "status.backendDownPrefix":
    "A API do backend não está respondendo. Verifique os logs com",
  "status.backendDownSuffix": "e clique em Atualizar.",
  "status.correlationId": "ID de Correlação:",
  "status.lastChecked": "Última verificação:",

  // Application Tracker (/tracker)

  // Onboarding Wizard (/onboarding)
  "onboarding.unsupportedFormat":
    "Formato não suportado. Escolha um arquivo .pdf, .docx, .md ou .txt.",
  "onboarding.emptyFile":
    "O arquivo selecionado está vazio. Escolha um currículo válido.",
  "onboarding.fileTooLarge":
    "O arquivo excede o limite de 10 MB. Envie um arquivo menor.",
  "onboarding.selectFileFirst":
    "Selecione um arquivo de currículo (.pdf, .docx, .md ou .txt) antes de enviar.",
  "onboarding.uploadFailed": "Não foi possível enviar e indexar o currículo.",
  "onboarding.uploadSuccess":
    "{factsCount} fatos atômicos indexados de {filename} e {questionsCount} perguntas geradas.",
  "onboarding.selectedFile": "Selecionado:",
  "onboarding.uploadAndIndex": "Enviar e Indexar Currículo",
  "onboarding.activeBaseCv": "Currículo Base Ativo",
  "onboarding.filename": "Arquivo",
  "onboarding.detectedLanguage": "Idioma Detectado",
  "onboarding.fileSize": "Tamanho",
  "onboarding.uploadedAt": "Enviado em",
  "onboarding.extractedFactsTitle": "Fatos Atômicos Extraídos ({count})",
  "onboarding.completedProgress": "{done} / {total} concluídas",
  "onboarding.enterAnswerOrSkip":
    "Digite uma resposta ou clique em Pular Pergunta.",
  "onboarding.saveAnswerFailed": "Não foi possível salvar sua resposta.",
  "onboarding.questionSkipped": "Pergunta pulada.",
  "onboarding.answerSaved": "Resposta salva: {count} novo(s) fato(s) indexado(s).",
  "onboarding.answerSavedWithConflicts":
    "Resposta salva: {count} novo(s) fato(s) indexado(s), {conflicts} conflito(s) marcado(s) para revisão.",
  "onboarding.newlyExtractedFacts": "Novos fatos extraídos ({count}):",
  "onboarding.qShort": "P{num}",
  "onboarding.answeredTag": "(Respondida)",
  "onboarding.skippedTag": "(Pulada)",
  "onboarding.questionOf": "Pergunta {current} de {total}",
  "onboarding.yourAnswer": "Sua Resposta",
  "onboarding.answerPlaceholder":
    "Compartilhe números concretos, ferramentas, tamanho do time ou resultados...",
  "onboarding.updateAnswer": "Atualizar Resposta",
  "onboarding.saveAnswer": "Salvar Resposta",
  "onboarding.skipQuestion": "Pular Pergunta",
  "onboarding.refreshConflicts": "Atualizar Conflitos",
  "onboarding.resolveFailed": "Não foi possível resolver o conflito.",
  "onboarding.resolvedKeepOld": "Fato existente mantido.",
  "onboarding.resolvedReplace": "Fato existente substituído pelo novo.",
  "onboarding.resolvedKeepBoth": "Ambos os fatos mantidos na memória RAG.",
  "onboarding.existingFact": "Fato Existente",
  "onboarding.newCandidateFact": "Novo Fato Candidato",
  "onboarding.contextNoteLabel": "Nota de Contexto Opcional (para Manter Ambos)",
  "onboarding.contextNotePlaceholder": 'ex.: "Cargo de 2022 vs cargo de 2024"',
  "onboarding.keepExisting": "Manter Existente",
  "onboarding.replaceWithNew": "Substituir pelo Novo",
  "onboarding.keepBoth": "Manter Ambos",
  "onboarding.matchBadge": "{pct} compatível",

  // Job Ingestion (/jobs)
  "jobs.atsPrefix": "ATS: {ats}",

  // Tailor Panel (inside /jobs)
  "tailor.targetPill": "Alvo: {lang}",
  "tailor.status.completed": "Concluído",
  "tailor.status.failed": "Falhou",
  "tailor.status.running": "Em execução",
  "tailor.recruiterScore": "Nota do Recrutador",
  "tailor.antiHallucination": "Antialucinação",
  "tailor.passedZeroIssues": "APROVADO (0 alertas)",
  "tailor.flaggedIssues": "ALERTA ({count} pendência(s))",
  "tailor.groundedSubtext": "Baseado no Currículo Base e na memória RAG",
  "tailor.reviewFlaggedSubtext": "Revise os pontos sinalizados abaixo",
  "tailor.passed": "APROVADO",
  "tailor.needsReview": "REVISAR",
  "tailor.pagesWords": "{pages} página(s) · {words} palavras",
  "tailor.noneListed": "Nenhuma listada.",
  "tailor.missingGaps": "Lacunas Não Cobertas",
  "tailor.recruiterFeedback": "Feedback do Recrutador",
  "tailor.agentExecution": "Execução dos Agentes",
  "tailor.ollamaFallback": "Fallback Ollama",
  "tailor.agent.agent_1": "Agente 1 (Analista)",
  "tailor.agent.agent_2": "Agente 2 (Redator)",
  "tailor.agent.agent_3": "Agente 3 (Recrutador)",
  "tailor.agent.agent_4": "Agente 4 (Auditor)",

  // Batch Queue (/batches)

  // Inline HITL Card (inside /batches)

  // Delivery Panel (/delivery/[runId])
  "delivery.backToJobs": "Voltar para Vagas",
  "delivery.unableTitle": "Não foi possível abrir o Painel de Entrega",
  "delivery.unavailableFallback": "Os dados desta adaptação não estão disponíveis.",
  "delivery.summaryAria": "Resumo da entrega",
  "delivery.untitledRole": "Cargo sem título",
  "delivery.unknownCompany": "Empresa não informada",
  "delivery.exportFileBase": "Nome base do arquivo:",
  "delivery.tabsAria": "Seções do painel de entrega",
  "delivery.tab.scorecard": "Scorecard do Recrutador",
  "delivery.tab.diff": "O Que Mudou e Por Quê",
  "delivery.tab.preview": "Humano vs. Máquina",
  "delivery.tab.outreach": "Carta e Mensagem ao Recrutador",
  "delivery.overallAlignment": "Aderência geral à vaga",
  "delivery.atsParserAudit": "Auditoria do Parser ATS",
  "delivery.revisionsTitle": "Revisões",
  "delivery.revisionCycle": "Ciclo(s) de revisão",
  "delivery.hallucinationIssues": "Alertas de Antialucinação ({count})",
  "delivery.parserAuditIssues": "Alertas da Auditoria ATS ({count})",
  "delivery.matchedKeywordsCount": "Palavras-Chave Atendidas ({count})",
  "delivery.noMatchedKeywords": "Nenhuma palavra-chave registrada.",
  "delivery.missingGapsCount": "Lacunas Não Cobertas ({count})",
  "delivery.noMissingGaps": "Nenhuma lacuna detectada.",
  "delivery.requiredSkillsCount": "Requisitos Obrigatórios ({count})",
  "delivery.noRequiredSkills": "Nenhum requisito obrigatório extraído.",
  "delivery.preferredSkillsCount": "Requisitos Desejáveis ({count})",
  "delivery.noPreferredSkills": "Nenhum requisito desejável extraído.",
  "delivery.matchedFactsCount": "Fatos RAG Utilizados ({count})",
  "delivery.noMatchedFacts": "Nenhum fato RAG adicional foi utilizado nesta execução.",
  "delivery.noRecruiterFeedback": "Nenhum feedback do recrutador registrado.",
  "delivery.tailoringStrategy": "Estratégia de Adaptação",
  "delivery.noStrategySummary": "Nenhum resumo de estratégia registrado.",
  "delivery.baseCvWords": "Palavras do CV Base",
  "delivery.baseCvUnavailable": "Currículo Base indisponível",
  "delivery.tailoredCvWords": "Palavras do CV Adaptado",
  "delivery.tailoredMdOutput": "Saída em Markdown adaptado",
  "delivery.keywordsMatched": "Palavras-Chave",
  "delivery.alignedWithJob": "Alinhadas com a vaga",
  "delivery.notInvented": "Não inventadas nem fabricadas",
  "delivery.explainedChanges": "Alterações Explicadas ({count})",
  "delivery.whyPrefix": "Por quê:",
  "delivery.noChangeNotes": "Nenhuma nota estruturada de alteração registrada.",
  "delivery.changeType.added": "Adicionado",
  "delivery.changeType.rewritten": "Reescrito",
  "delivery.changeType.reordered": "Reordenado",
  "delivery.changeType.highlighted": "Destacado",
  "delivery.highlightedAdded": "Destacadas / Adicionadas ({count})",
  "delivery.noneHighlighted": "Nenhuma destacada.",
  "delivery.retained": "Mantidas ({count})",
  "delivery.missingFromCv": "Ausentes no CV ({count})",
  "delivery.noMissingFlagged": "Nenhuma competência ausente sinalizada.",
  "delivery.lineDiffSummary":
    "Diff Linha a Linha (Currículo Base vs. Markdown Adaptado) · {count} bloco(s)",
  "delivery.baseCvGone":
    "O texto original do Currículo Base não está mais disponível para comparação.",
  "delivery.noLineDiffs": "Nenhuma diferença linha a linha foi gerada.",
  "delivery.humanViewTitle": "Visão Humana (PDF Renderizado)",
  "delivery.humanViewDesc":
    "Layout visual exatamente como visto por um recrutador ou gestor.",
  "delivery.openPdfNewTab": "Abrir PDF em Nova Aba",
  "delivery.pdfPreviewTitle": "Prévia do PDF ATS renderizado",
  "delivery.pdfUnavailable": "A prévia em PDF não está disponível para esta execução.",
  "delivery.machineViewTitle": "Visão da Máquina (Texto Extraído pelo ATS)",
  "delivery.machineViewDesc":
    "Texto puro extraído do PDF exportado por um parser ATS.",
  "delivery.copyRawText": "Copiar Texto Bruto",
  "delivery.parserPassed": "Auditoria do Parser: Aprovada",
  "delivery.parserNeedsReview": "Auditoria do Parser: Revisar",
  "delivery.wordsCount": "Palavras: {count}",
  "delivery.pagesCount": "Páginas: {count}",
  "delivery.parserWarnings": "Avisos do Parser",
  "delivery.noRawParserText": "Nenhum texto bruto do parser foi capturado.",
  "delivery.outreachTitle": "Rascunhos Opcionais de Contato",
  "delivery.outreachDesc":
    "Escolha o idioma de cada rascunho de forma independente antes de clicar em Gerar. Os textos usam apenas seu currículo adaptado e fatos verificados.",
  "delivery.jobLanguageTag": "Idioma da vaga: {lang}",
  "delivery.targetCvTag": "CV alvo: {lang}",
  "delivery.outreachPending":
    "Os rascunhos de contato ficam disponíveis após a conclusão da adaptação.",
  "delivery.coverLetterTitle": "Carta de Apresentação",
  "delivery.coverLetterDesc":
    "Carta estruturada ou e-mail alinhado diretamente aos requisitos da vaga.",
  "delivery.recruiterMsgTitle": "Mensagem ao Recrutador",
  "delivery.recruiterMsgDesc":
    "Mensagem curta e direta para recrutadores ou gestores da vaga.",
  "delivery.outreachLangAria": "Idioma de {title}",
  "delivery.generating": "Gerando...",
  "delivery.regenerate": "Gerar Novamente",
  "delivery.generate": "Gerar",
  "delivery.downloadTxt": "Baixar .txt",
  "delivery.downloadMdShort": "Baixar .md",
  "delivery.outreachEmptyHint":
    "Selecione um idioma acima e clique em Gerar quando precisar de {kind}.",
  "delivery.errNotFound": "Esta execução de adaptação não foi encontrada.",
  "delivery.errVaultLocked":
    "Seu cofre de chaves de API está bloqueado. Desbloqueie em LLM e Cofre antes de gerar rascunhos.",
  "delivery.errNotCompleted":
    "Rascunhos de contato só podem ser gerados após a conclusão da adaptação.",
  "delivery.errKeysExhausted":
    "Todas as chaves LLM configuradas estão esgotadas ou indisponíveis. Verifique LLM e Cofre ou inicie o Ollama local.",
  "delivery.errUpstream":
    "O provedor LLM retornou um erro externo. Tente novamente ou verifique suas configurações.",
  "delivery.errLoadDelivery": "Não foi possível carregar os detalhes da entrega (status {status}).",
  "delivery.errGenerateDraft": "Não foi possível gerar o rascunho (status {status}).",

  // Memory (/memory)
  "memory.summaryAria": "Resumo da Memória",
  "memory.title": "Memória",
  "memory.subtitle":
    "Sua memória local de carreira. Consulte, busque, edite e faça backup dos seus fatos verificados.",
  "memory.backupBtn": "Backup e Importar",
  "memory.backupModalTitle": "Backup e Restauração (JSON)",
  "memory.backupModalDesc":
    "Exporte ou restaure seus fatos de carreira e o texto opcional do Currículo Base. Chaves de API nunca são incluídas.",
  "memory.exportSectionTitle": "Exportar Backup (Baixar .json)",
  "memory.exportSectionDesc":
    "Baixa todos os fatos ativos e o texto do Currículo Base em um arquivo JSON portável. Segredos do Cofre ficam fora.",
  "memory.exporting": "Exportando...",
  "memory.exportJson": "Baixar Backup (.json)",
  "memory.activeBaseCv": "Currículo Base Ativo:",
  "memory.uploadedAt": "Enviado em {ts}",
  "memory.storedFactsCount": "{count} fato(s) salvo(s)",
  "memory.noActiveCv":
    "Nenhum Currículo Base ativo ainda. Envie um no Setup ou restaure de um backup JSON.",
  "memory.importTitle": "Importar / Restaurar Backup (Enviar .json)",
  "memory.importDesc":
    "Restaura fatos e opcionalmente o texto do Currículo Base. Os embeddings são recalculados localmente. Máx. 10 MB.",
  "memory.backupFileLabel": "Arquivo de Backup (.json)",
  "memory.importDropzoneTitle":
    "Arraste e solte um arquivo .json de backup aqui, ou clique para escolher",
  "memory.importDropzoneHint":
    "Aceita backups .json sem segredos do CareerGraph (até 10 MB)",
  "memory.fileReady": "Pronto: {name} ({size})",
  "memory.importMode": "Modo de Importação",
  "memory.modeMerge": "Mesclar (ignorar duplicados)",
  "memory.modeReplace": "Substituir (sobrescrever fatos atuais)",
  "memory.restoreProfile": "Restaurar perfil do Currículo Base se incluído no backup",
  "memory.importComplete":
    "Importado(s) {added} fato(s) ({mode}: {skipped} ignorado(s), {replaced} substituído(s)). {profileMsg} Total de fatos ativos: {total}.",
  "memory.profileRestored": "Perfil do Currículo Base restaurado.",
  "memory.profileUnchanged": "Perfil do Currículo Base mantido.",
  "memory.importing": "Importando e Indexando...",
  "memory.runImport": "Importar Backup",
  "memory.searchSectionAria": "Buscar e Filtrar Fatos",
  "memory.keywordPlaceholder": "Filtrar fatos por palavra-chave...",
  "memory.semanticPlaceholder": "Buscar por significado em inglês ou português...",
  "memory.searchAria": "Buscar fatos",
  "memory.searchModeAria": "Modo de busca",
  "memory.modeKeyword": "Palavra-chave",
  "memory.modeSemantic": "Semântica (PT / EN)",
  "memory.filterCategoryAria": "Filtrar por categoria",
  "memory.allCategories": "Todas",
  "memory.cat.experience": "Experiência",
  "memory.cat.skill": "Habilidade",
  "memory.cat.metric": "Métrica",
  "memory.cat.project": "Projeto",
  "memory.cat.education": "Formação",
  "memory.cat.certification": "Certificação",
  "memory.cat.language": "Idioma",
  "memory.cat.other": "Outro",
  "memory.source.base_cv": "Currículo Base",
  "memory.source.interview": "Entrevista",
  "memory.source.manual": "Manual",
  "memory.source.batch_hitl": "Perguntas da Vaga",
  "memory.source.hitl": "Perguntas da Vaga",
  "memory.filterSourceAria": "Filtrar por origem",
  "memory.allSources": "Todas as Origens",
  "memory.addFactBtn": "Adicionar Fato",
  "memory.addFactTitle": "Adicionar Fato Manual",
  "memory.editFactTitle": "Editar Fato de Carreira",
  "memory.editFactSubtitle":
    "As alterações são reindexadas automaticamente na sua Memória de Carreira local.",
  "memory.categoryLabel": "Categoria",
  "memory.factContentLabel": "Conteúdo do Fato ({count}/4000)",
  "memory.factContentPlaceholder":
    "Exemplo: Reduzi a latência p99 da API em 42% ao migrar consultas PostgreSQL para índices compostos.",
  "memory.contextNoteLabel": "Nota de Contexto (opcional)",
  "memory.contextNotePlaceholder": "Exemplo: Engenheiro Backend Staff na Acme (2024)",
  "memory.savingEmbedding": "Salvando e Indexando...",
  "memory.saveFact": "Salvar Fato",
  "memory.storedFactsAria": "Fatos Armazenados",
  "memory.semanticMatches": 'Exibindo {count} resultado(s) semântico(s) para "{query}"',
  "memory.emptyAll":
    "Nenhum fato de carreira salvo ainda. Envie um Currículo Base no Setup, adicione um fato manualmente ou restaure um backup JSON.",
  "memory.emptyFiltered": "Nenhum fato corresponde à busca ou filtro atual.",
  "memory.clearFilters": "Limpar filtros",
  "memory.loadMore": "Carregar mais ({remaining} restantes)",
  "memory.showingCount": "Exibindo {shown} de {total} fatos",
  "memory.contentCounter": "Conteúdo ({count}/4000)",
  "memory.saveChanges": "Salvar Alterações",
  "memory.contextPrefix": "Contexto: {note}",
  "memory.deleteConfirm": "Excluir este fato?",
  "memory.errLoadFacts": "Não foi possível carregar os fatos RAG.",
  "memory.errSemanticEmpty":
    "Digite uma consulta em inglês ou português para a busca semântica.",
  "memory.errSemanticFailed": "A busca semântica falhou.",
  "memory.errCategoryContentRequired":
    "Informe a categoria e o conteúdo do fato.",
  "memory.errSaveFact": "Não foi possível salvar o fato.",
  "memory.errEditEmpty": "A categoria e o conteúdo do fato não podem ficar vazios.",
  "memory.errUpdateFact": "Não foi possível atualizar o fato.",
  "memory.errDeleteFact": "Não foi possível excluir o fato.",
  "memory.factDeleted": "Fato removido da memória.",
  "memory.translatingTitle": "Traduzindo Memórias de Carreira",
  "memory.translatingDesc":
    "Mantendo inglês (para busca RAG) e português (PT-BR) sincronizados automaticamente.",
  "memory.translatingProgress": "Traduzindo memória {current} de {total}",
  "memory.translatingLatest": "Última memória traduzida",
  "memory.translatingStop": "Parar",
  "memory.translatingDone": "{count} memória(s) traduzida(s) em EN e PT-BR.",
  "memory.translatingPartial":
    "{done} de {total} memória(s) traduzida(s) ({failed} ignorada(s)).",
  "memory.translatingUnavailable":
    "A tradução automática foi ignorada porque nenhum LLM ativo está configurado.",
  "memory.exportFailed": "A exportação falhou com status {status}.",
  "memory.exportSuccess": 'Backup "{filename}" baixado. Chaves de API foram excluídas.',
  "memory.exportUnreachable": "Não foi possível acessar o backend para exportar o backup.",
  "memory.errInvalidJsonExt": "Selecione um arquivo de backup .json válido.",
  "memory.errBackupTooLarge":
    "O arquivo tem {size}. O tamanho máximo permitido é 10 MB.",
  "memory.errBackupNotObject":
    "O arquivo de backup deve conter um objeto JSON na raiz.",
  "memory.errBackupParse":
    "Não foi possível ler o JSON. Verifique se o arquivo não está corrompido.",
  "memory.errChooseBackup": "Escolha um arquivo de backup .json válido primeiro.",
  "memory.errImportFailed": "A importação do backup falhou.",

  // Key Health Panel (inside /settings)
  "keyHealth.sectionAria": "Saúde das Chaves e Observabilidade",
  "keyHealth.title": "Saúde das Chaves e Observabilidade",
  "keyHealth.subtitle":
    "Estado de failover por modelo nas chaves configuradas e telemetria local de execução de IA.",
  "keyHealth.telemetryStatus": "Telemetria IA: {status}",
  "keyHealth.telemetryCalls": "{count} chamadas",
  "keyHealth.openTelemetry": "Telemetria IA",
  "keyHealth.online": "Online",
  "keyHealth.unreachable": "Indisponível",
  "keyHealth.totalKeys": "Total de Chaves: {count}",
  "keyHealth.active": "Ativas: {count}",
  "keyHealth.cooldown": "Em pausa: {count}",
  "keyHealth.exhausted": "Esgotadas: {count}",
  "keyHealth.invalid": "Inválidas: {count}",
  "keyHealth.untested": "Não testadas: {count}",
  "keyHealth.filterProviderAria": "Filtrar saúde das chaves por provedor",
  "keyHealth.allProviders": "Todos os Provedores",
  "keyHealth.resetCooldowns": "Resetar Cooldowns",
  "keyHealth.resetAll": "Resetar Tudo",
  "keyHealth.emptyMatrix":
    "Nenhuma chave configurada para este filtro. Adicione chaves na aba Chaves de API e Provedores para acompanhar a saúde por modelo.",
  "keyHealth.col.provider": "Provedor",
  "keyHealth.col.key": "Chave",
  "keyHealth.col.model": "Modelo",
  "keyHealth.col.status": "Status",
  "keyHealth.col.cooldownChecked": "Cooldown / Verificado",
  "keyHealth.col.lastError": "Último Erro",
  "keyHealth.col.actions": "Ações",
  "keyHealth.untilPrefix": "Até:",
  "keyHealth.notTested": "Não testada",
  "keyHealth.test": "Testar",
  "keyHealth.reset": "Resetar",
  "keyHealth.errLoad": "Não foi possível carregar a saúde das chaves.",
  "keyHealth.errResetPool": "Não foi possível resetar as entradas do pool.",
  "keyHealth.resetPoolSuccess": "{count} entrada(s) de saúde resetada(s) para ACTIVE.",
  "keyHealth.errTestEntry": "O teste falhou para a chave {key} ({model}).",
  "keyHealth.testEntrySuccess": "Chave {key} ({model}) ativa e verificada.",
  "keyHealth.errResetEntry": "Não foi possível resetar a chave {key} ({model}).",
  "keyHealth.resetEntrySuccess": "Chave {key} ({model}) resetada para ACTIVE.",

  // LLM & Vault Settings (/settings)
  "settings.pageTitle": "LLM e Cofre",
  "settings.pageSubtitle":
    "Gerencie chaves criptografadas, roteamento dinâmico de modelos, saúde do pool e segurança do cofre local.",
  "settings.summaryVault": "Cofre: {state}",
  "settings.summaryRoute": "Rota: {route}",
  "settings.summaryKeys": "Chaves Salvas: {count}",
  "settings.tabsAria": "Seções de LLM e Cofre",
  "settings.tab.keys": "Chaves de API e Provedores",
  "settings.tab.routing": "Roteamento de Modelos",
  "settings.tab.health": "Saúde das Chaves",
  "settings.tab.vault": "Segurança do Cofre",
  "settings.vaultLockedAction": "Desbloquear no Cofre",
  "settings.vaultLockedBanner":
    "O cofre local está bloqueado. Desbloqueie na aba Segurança do Cofre antes de adicionar, testar ou alterar chaves de API.",
  "settings.errLoadVault": "Não foi possível carregar o status do cofre.",
  "settings.section1Aria": "Segurança do Cofre Local",
  "settings.section1Title": "Segurança do Cofre Local",
  "settings.section1Desc":
    "Criptografia local AES-256-GCM. Escolha entre chave mestre automática ou senha mestre com Argon2id.",
  "settings.modeBadge": "Modo: {mode}",
  "settings.modeAutoKey": "Chave Mestre Automática",
  "settings.modePassphrase": "Senha Argon2id",
  "settings.unlocked": "Desbloqueado",
  "settings.locked": "Bloqueado",
  "settings.autoKeyInfo":
    "As chaves estão criptografadas com uma chave mestre gerada automaticamente em disco. Defina uma senha (mínimo 8 caracteres) se quiser bloquear o cofre manualmente.",
  "settings.newPassphrase": "Nova Senha (mín. 8 caracteres)",
  "settings.enterPassphrase": "Digite a senha",
  "settings.confirmPassphrase": "Confirmar Senha",
  "settings.repeatPassphrase": "Repita a senha",
  "settings.enabling": "Ativando...",
  "settings.enablePassphrase": "Ativar Modo Senha Mestre",
  "settings.locking": "Bloqueando...",
  "settings.lockVault": "Bloquear Cofre",
  "settings.returnAutoMode": "Remover Senha Mestre",
  "settings.currentPassphrase": "Senha Atual",
  "settings.confirmCurrentPassphrase": "Confirme a senha atual",
  "settings.switching": "Alternando...",
  "settings.switchToAutoKey": "Mudar para Chave Automática",
  "settings.vaultPassphrase": "Senha do Cofre",
  "settings.enterPassphraseUnlock": "Digite a senha para desbloquear",
  "settings.unlocking": "Desbloqueando...",
  "settings.unlockVault": "Desbloquear Cofre",
  "settings.errPassphraseShort": "A senha deve ter pelo menos 8 caracteres.",
  "settings.errPassphraseMismatch": "As senhas não conferem.",
  "settings.errEnablePassphrase": "Não foi possível ativar o modo senha mestre.",
  "settings.passphraseEnabled":
    "Modo senha mestre ativado. Todas as chaves foram recriptografadas.",
  "settings.errLockVault": "Não foi possível bloquear o cofre.",
  "settings.vaultLockedSuccess":
    "Cofre bloqueado. Digite sua senha para desbloquear novamente.",
  "settings.errEnterPassphrase": "Digite a senha do cofre.",
  "settings.errWrongPassphrase": "Senha do cofre incorreta.",
  "settings.vaultUnlockedSuccess": "Cofre desbloqueado.",
  "settings.errCurrentPassphrase":
    "Digite sua senha atual para voltar ao modo Chave Automática.",
  "settings.errAutoMode": "Não foi possível alternar para o modo Chave Automática.",
  "settings.autoModeSuccess":
    "Modo Chave Automática restaurado. Chaves recriptografadas com a chave mestre local.",
  "settings.section2Aria": "Chaves de API e Provedores",
  "settings.testAll": "Testar Todas ({count})",
  "settings.resetKeyPool": "Resetar Pool",
  "settings.providersTabAria": "Provedores LLM",
  "settings.ollamaBaseUrl": "URL Base do Ollama",
  "settings.ollamaModelToTest": "Modelo para Testar (opcional)",
  "settings.ollamaModelPlaceholder":
    "Detectar primeiro modelo instalado (ex.: qwen3:14b)",
  "settings.testingOllama": "Testando Ollama...",
  "settings.testOllamaBtn": "Testar Conexão",
  "settings.ollamaTestHelper":
    "Verifica modelos instalados via /api/tags e executa um prompt curto de teste.",
  "settings.discoveredModels":
    "Modelos locais instalados (clique para definir como padrão):",
  "settings.selectedOllamaNotice":
    "Ollama ({model}) selecionado no Roteamento. Clique em Salvar Roteamento para aplicar.",
  "settings.errOllamaTest": "O teste de conexão com o Ollama falhou.",
  "settings.addKey": "Adicionar e Validar",
  "settings.addNKeys": "Adicionar {count} chave(s)",
  "settings.bulkKeysLabel": "Chaves de API (uma por linha)",
  "settings.bulkKeysCount": "{count} chave(s)",
  "settings.noKeysForProvider":
    "Nenhuma chave salva para {provider} ainda. Adicione uma chave acima para usar este provedor.",
  "settings.col.maskedKey": "Chave Mascarada",
  "settings.col.priority": "Prioridade",
  "settings.col.health": "Saúde",
  "settings.col.actions": "Ações",
  "settings.replaceKeyAria": "Substituir chave de API (opcional)",
  "settings.replaceKeyPlaceholder": "Rotacionar chave (deixe vazio para manter)",
  "settings.editPriorityAria": "Editar prioridade da chave",
  "settings.checkedAt": "Verificada em {ts}",
  "settings.checkedRecently": "Verificada recentemente",
  "settings.untested": "Não testada",
  "settings.testing": "Testando...",
  "settings.test": "Testar",
  "settings.errResetPool": "Não foi possível resetar o pool de chaves.",
  "settings.keyTestPassed": "Chave {key} ({model}) verificada.",
  "settings.errBulkEmpty": "Cole pelo menos uma chave de API (uma por linha).",
  "settings.errBulkSave": "Não foi possível salvar as chaves coladas.",
  "settings.bulkSaved": "{count} chave(s) salva(s) para {provider}.",
  "settings.errTestKey": "O teste falhou para a chave {key}.",
  "settings.errUpdateKey": "Não foi possível atualizar a chave {key}.",
  "settings.errDeleteKey": "Não foi possível excluir a chave {key}.",
  "settings.keyDeleted": "Chave {key} excluída.",
  "settings.errPriorityRange":
    "A prioridade deve ser um número inteiro entre 1 e 10000.",
  "settings.keyUpdated": "Chave {key} atualizada.",
  "settings.keyUpdatedRotated":
    "Chave {key} atualizada e nova chave criptografada.",
  "settings.section3Aria": "Roteamento de Modelos",
  "settings.section3Title": "Roteamento de Modelos",
  "settings.section3Desc":
    "Defina um provedor e modelo dinâmico padrão para todas as etapas, ou personalize etapas específicas.",
  "settings.saveRouting": "Salvar Roteamento",
  "settings.azureEndpoint": "Endpoint Azure OpenAI (HTTPS)",
  "settings.azureApiVersion": "Versão da API Azure",
  "settings.githubModelsUrl": "URL Base GitHub Models (HTTPS)",
  "settings.perAgentOverrides": "Sobrescritas por Etapa (Opcional)",
  "settings.perStageOverridesDesc":
    "Personalize etapas específicas do pipeline com outro provedor ou modelo.",
  "settings.perStageCountBadge": "{count} personalizada(s)",
  "settings.inheritDefault": "Herdar Padrão ({provider})",
  "settings.usesModel": "Usa {model}",
  "settings.defaultModelFallback": "modelo padrão",
  "settings.errDefaultModelEmpty":
    "Informe o nome do modelo padrão antes de salvar.",
  "settings.errSaveRouting": "Não foi possível salvar o roteamento.",
  "settings.routingSaved": "Configurações de roteamento salvas.",
  "settings.routingNoProviders":
    "Nenhum provedor configurado ainda. Adicione uma chave de API ou conecte o Ollama local na aba Chaves de API e Provedores.",
  "settings.routingGoToKeys": "Ir para Chaves de API e Provedores",
  "settings.providerModelAria": "Modelo de {provider}",
  "settings.agentRole.agent_0": "Extrai fatos de carreira e conduz perguntas de lacuna",
  "settings.agentRole.agent_1": "Extrai requisitos da vaga e regras do ATS",
  "settings.agentRole.agent_2": "Redige tópicos adaptados e fundamentados do currículo",
  "settings.agentRole.agent_3": "Pontua aderência e verifica afirmações sem suporte",
  "settings.agentRole.agent_4": "Audita a leitura do PDF exportado por parsers ATS",
  "settings.agentTitle.agent_0": "Curador de Perfil",
  "settings.agentTitle.agent_1": "Analista de Vagas",
  "settings.agentTitle.agent_2": "Redator de Currículo",
  "settings.agentTitle.agent_3": "Avaliador de Recrutamento",
  "settings.agentTitle.agent_4": "Auditor de Parser",

  // App Shell (v5 Split Workbench)
  "shell.skipToContent": "Pular para o conteúdo principal",
  "shell.expandSidebar": "Expandir barra lateral",
  "shell.collapseSidebar": "Recolher barra lateral",
  "shell.openMenu": "Abrir menu de navegação",
  "shell.closeMenu": "Fechar menu de navegação",
  "shell.themeToLight": "Alternar para tema claro",
  "shell.themeToDark": "Alternar para tema escuro",
  "shell.themeLight": "Claro",
  "shell.themeDark": "Escuro",
  "shell.openProfileDrawer":
    "Abrir perfil, regras padrão e status de atualização",
  "shell.group.workspace": "Espaço de Trabalho",
  "shell.group.system": "Sistema",
  "shell.route.delivery": "Análise do CV",

  // Profile / Default Rules & Setup Slide-Over Drawer
  "drawer.title": "Perfil e Regras Padrão",
  "drawer.subtitle": "Status do ambiente, preferências e atualizações",
  "drawer.defaultRulesTitle": "Regras Padrão",
  "drawer.tailoringLevelLabel": "Nível de Adaptação Padrão",
  "drawer.cvLanguageLabel": "Idioma Padrão do Currículo",
  "drawer.cvLanguageAuto": "Automático (vaga)",
  "drawer.themeLabel": "Tema",
  "drawer.uiLanguageLabel": "Idioma da Interface",
  "drawer.autoCheckLabel": "Verificar atualizações automaticamente",
  "drawer.autoCheckHint":
    "Consulta GitHub Releases (somente leitura) com cache de 6 horas.",
  "drawer.versionTitle": "Versão e Atualizações",

  // Version & Update Status (CG-010d)
  "version.cardTitle": "Versão e Atualizações",
  "version.installed": "Instalada",
  "version.latest": "Mais recente",
  "version.checkNow": "Verificar agora",
  "version.checking": "Verificando...",
  "version.status.upToDate": "Atualizado",
  "version.status.updateAvailable": "Atualização disponível",
  "version.status.offline": "Offline",
  "version.status.disabled": "Verificação pausada",
  "version.status.rateLimited": "Limite de API atingido",
  "version.status.loading": "Verificando versão...",
  "version.viewRelease": "Ver notas da versão",
  "version.checkedAt": "Verificado em",
  "version.offlineHint":
    "Não foi possível consultar o GitHub Releases. Seu ambiente local continua funcionando offline.",
  "version.disabledHint":
    "As verificações automáticas estão desativadas. Clique em Verificar agora para checar manualmente.",
  "version.rateLimitedHint":
    "Limite da API do GitHub atingido. Tente novamente mais tarde.",
  "version.upToDateHint":
    "Você está usando a versão mais recente do CareerGraph.",
  "version.updateAvailableHint":
    "A versão v{version} está disponível. Clique em Atualizar aplicação abaixo para ver as opções de atualização.",
  "version.copyCommandAria": "Copiar comando de atualização",
  "version.updateAppBtn": "Atualizar aplicação",
  "version.modal.title": "Atualizar o CareerGraph",
  "version.modal.question": "Pronto para atualizar para a versão mais recente?",
  "version.modal.dockerNote":
    "O CareerGraph roda em containers Docker isolados que não acessam o terminal da sua máquina por segurança. Copie o comando abaixo e execute na pasta do CareerGraph para baixar as imagens pré-compiladas em segundos, sem alertas de segurança do sistema.",
  "version.modal.dataSafeNote":
    "Seu banco local, Memória de Carreira e chaves criptografadas do Cofre continuam preservados nos volumes Docker.",
  "version.modal.osCommandLabel": "Comando recomendado de atualização",
  "version.modal.osToggleAria": "Selecione o seu sistema operacional",
  "version.modal.osUnix": "macOS / Linux",
  "version.modal.osWindows": "Windows",
  "version.modal.copyPrimaryBtn": "Copiar comando de atualização",
  "version.modal.commandCopied": "Comando copiado para a área de transferência",
  "version.modal.stepsHint":
    "1. Clique em Copiar acima. 2. Cole e execute no terminal dentro da pasta do CareerGraph (o script detecta a pasta automaticamente e faz build local se necessário).",
  "version.modal.orCopyLabel": "Ou execute o comando manual do Docker Compose diretamente",

  // Notifications Bell
  "notifications.title": "Notificações",
  "notifications.bellAria": "Abrir notificações",
  "notifications.bellAriaUnread": "Abrir notificações ({count} não lida(s))",
  "notifications.selectAll": "Selecionar todas",
  "notifications.selectedCount": "{count} selecionada(s)",
  "notifications.selectOneAria": "Selecionar notificação: {title}",
  "notifications.markRead": "Marcar como lida",
  "notifications.markUnread": "Marcar como não lida",
  "notifications.markSelectedRead": "Marcar como lidas",
  "notifications.markSelectedUnread": "Marcar como não lidas",
  "notifications.markAllRead": "Ler todas",
  "notifications.deleteOne": "Excluir notificação",
  "notifications.deleteSelected": "Excluir ({count})",
  "notifications.clearAll": "Excluir todas",
  "notifications.updateTitle": "Nova versão disponível (v{version})",
  "notifications.updateBody":
    "O CareerGraph {latest} já está disponível (você usa {current}). Veja as novidades e atualize seu ambiente local.",
  "notifications.extensionUpdateTitle":
    "Atualização da extensão disponível (v{latest})",
  "notifications.extensionUpdateBody":
    "A extensão v{latest} está disponível (instalada: v{installed}). Abra Extensão para recarregá-la.",
  "notifications.extensionUpdateAction": "Atualizar Extensão",
  "notifications.emptyTitle": "Você não possui notificações",
  "notifications.emptyBody": "Nenhuma notificação no momento.",

  // System Status Page (/status)
  "status.pageSubtitle":
    "Acompanhe os serviços locais, verificações de saúde e atualizações da aplicação.",
  "status.healthSectionTitle": "Saúde dos Serviços Locais",

  // Browser Extension / Add-on (/addon)
  "addon.title": "Extensão do Navegador",
  "addon.subtitle":
    "Capture vagas em 1 clique direto do seu navegador para o CareerGraph.",
  "addon.statusCardTitle": "Status da Extensão ao Vivo",
  "addon.statusCardAria": "Status ao vivo da extensão do navegador",
  "addon.recheckBtn": "Verificar Extensão",
  "addon.rechecking": "Verificando...",
  "addon.statusNotDetected": "Não detectada",
  "addon.statusNotDetectedDesc":
    "Nenhuma extensão do CareerGraph foi detectada neste navegador. Siga o guia abaixo para carregar a pasta local extension/.",
  "addon.statusUpToDate": "Instalada · v{version} · Atualizada",
  "addon.statusUpToDateDesc":
    "Sua extensão do navegador está conectada e na versão mais recente (v{version}).",
  "addon.statusUpdateAvailable": "Atualização disponível: v{installed} -> v{latest}",
  "addon.statusUpdateAvailableDesc":
    "Uma nova versão local da extensão (v{latest}) está disponível. Recarregue a extensão sem pacote no navegador para atualizar da v{installed}.",
  "addon.updateExtensionBtn": "Atualizar Extensão",
  "addon.updateModalTitle": "Atualizar Extensão do CareerGraph",
  "addon.updateModalSubtitle": "Atualize da v{installed} para a v{latest} em dois passos rápidos.",
  "addon.updateStep1Title": "1. Atualize seu repositório local",
  "addon.updateStep1Desc":
    "Garanta que a pasta local do CareerGraph esteja atualizada para que extension/ contenha a v{latest}:",
  "addon.updateStep2Title": "2. Recarregue a extensão no navegador",
  "addon.updateStep2Desc":
    "Abra a página de extensões do navegador, localize o CareerGraph e clique no ícone Recarregar (↻):",
  "addon.updateModalDoneRecheck": "Já recarreguei, Verificar Extensão",
  "addon.recheckUpToDateToast": "Extensão v{version} detectada e atualizada.",
  "addon.recheckUpdateToast":
    "Extensão v{installed} detectada (v{latest} disponível).",
  "addon.recheckNotDetectedToast":
    "Extensão ainda não detectada. Verifique se está ativa e recarregue esta aba.",
  "addon.placeholderTitle": "Instalação Local no Navegador",
  "addon.placeholderDesc":
    "Carregue a pasta extension/ sem pacote em qualquer navegador baseado em Chromium. Depois de fixá-la na barra, capture qualquer vaga aberta direto para o CareerGraph.",
  "addon.highlightsTitle": "O que a extensão local oferece",
  "addon.highlight1":
    "Captura em 1 clique direto da aba ativa do navegador que você já está lendo.",
  "addon.highlight2":
    "Funciona em portais com login como LinkedIn, Indeed e Glassdoor além de 12 plataformas ATS verificadas.",
  "addon.highlight3":
    "Comunicação estritamente em localhost, sem enviar cookies ou credenciais.",

  // Guided Setup Wizard (/setup)
  "setup.title": "Setup Guiado",
  "setup.subtitle":
    "Configure seu ambiente local passo a passo sem arquivos de configuração.",
  "setup.progressAria": "Progresso do setup",
  "setup.stepOf": "Etapa {step} de 6",
  "setup.step1Short": "Boas-vindas",
  "setup.step2Short": "IA e Cofre",
  "setup.step3Short": "Currículo Base",
  "setup.step4Short": "Aprofundar Perfil",
  "setup.step5Short": "Extensão",
  "setup.step6Short": "Tudo Pronto!",
  "setup.back": "Voltar",
  "setup.checklistTitle": "Checklist do Setup",
  "setup.checkServices": "Serviços Locais",
  "setup.checkServicesOk":
    "Motor local, armazenamento e busca de memória prontos",
  "setup.checkServicesPending": "Aguardando serviços locais obrigatórios",
  "setup.checkAi": "Cofre e Provedor de IA",
  "setup.checkAiLocked": "Cofre bloqueado",
  "setup.checkAiPending": "Conecte uma chave em nuvem ou Ollama local",
  "setup.checkCv": "Currículo Base Indexado",
  "setup.checkCvPending": "Nenhum currículo base enviado ainda",
  "setup.checkFacts": "Fatos na Memória RAG",
  "setup.checkFactsCount": "{count} fatos verificados",
  "setup.checkConflictsBadge": "{count} conflito(s) pendente(s)",
  "setup.privacyTitle": "Privacidade Local-First e LGPD",
  "setup.privacyBody":
    "Seu currículo base, fatos RAG e chaves de API criptografadas com AES-256-GCM ficam na sua máquina. Os prompts vão apenas para o provedor escolhido, ou permanecem 100% offline com o Ollama.",
  "setup.step1Title": "Boas-vindas ao CareerGraph",
  "setup.step1Lead":
    "Uma estação local de carreira que transforma sua experiência real em currículos adaptados e seguros para ATS.",
  "setup.pillar1Title": "Currículos verificados e seguros para ATS",
  "setup.pillar1Desc":
    "Cada tópico se baseia em fatos reais da sua carreira, sem informações inventadas.",
  "setup.pillar2Title": "Pergunte uma vez, lembre para sempre",
  "setup.pillar2Desc":
    "O RAG local multilíngue aprende com suas respostas em inglês ou português e reutiliza tudo em vagas futuras.",
  "setup.pillar3Title": "Privacidade 100% local, sem .env",
  "setup.pillar3Desc":
    "As chaves são criptografadas localmente com AES-256-GCM. Sem arquivos de ambiente manuais.",
  "setup.healthTitle": "Verificação do Sistema Local",
  "setup.healthRecheck": "Verificar novamente",
  "setup.healthRequiredErrorTitle": "Serviços locais obrigatórios estão offline",
  "setup.healthRequiredErrorDesc":
    "Inicie os containers locais no terminal e clique em Verificar novamente:",
  "setup.healthOpenStatus": "Abrir Status do Sistema",
  "setup.continueToAi": "Continuar para Config. de IA",
  "setup.step2Title": "Conectar Provedor de IA e Cofre Local",
  "setup.step2Desc":
    "Adicione uma chave de API em nuvem ou conecte um servidor Ollama local. Tudo fica criptografado no seu cofre local.",
  "setup.vaultLockedTitle": "Seu cofre local está bloqueado",
  "setup.vaultLockedDesc":
    "Digite a senha do cofre para desbloquear suas chaves de API criptografadas.",
  "setup.vaultPassphraseLabel": "Senha do Cofre",
  "setup.vaultPassphrasePlaceholder": "Digite a senha",
  "setup.vaultUnlockBtn": "Desbloquear Cofre",
  "setup.vaultUnlocking": "Desbloqueando...",
  "setup.tabCloud": "Chave de API em Nuvem (Mais rápido)",
  "setup.tabOllama": "Ollama Local (100% Gratuito e Offline)",
  "setup.freeTierTag": "Plano gratuito",
  "setup.providerLabel": "Provedor de IA",
  "setup.modelLabel": "Modelo Padrão",
  "setup.azureEndpointLabel": "Endpoint Azure OpenAI (HTTPS)",
  "setup.azureApiVersionLabel": "Versão da API Azure",
  "setup.errModelRequired": "Informe o nome do modelo antes de continuar.",
  "setup.ollamaUrlLabel": "URL Base do Ollama",
  "setup.ollamaDetecting": "Detectando modelos locais...",
  "setup.ollamaDiscoveredModels": "Modelos Locais Detectados",
  "setup.ollamaModelInputLabel": "Modelo Ollama Selecionado",
  "setup.ollamaConnectedSuccess": "Ollama definido como padrão ({model}).",
  "setup.ollama.connectedSuccess": "Ollama conectado e verificado ({model}).",
  "setup.modelsEmptyPlaceholder":
    "Os modelos disponíveis aparecerão aqui após adicionar uma chave de API válida.",
  "setup.modelsRefreshedSuccess":
    "{count} modelo(s) disponível(is) carregado(s) para {provider}.",
  "setup.modelsRefreshFailed":
    "Não foi possível atualizar os modelos de {provider}. Verifique se há pelo menos uma chave de API válida salva.",
  "setup.modelUpdatedSuccess": "Modelo padrão definido para {model}.",
  "setup.keys.duplicatesBulkSkipped":
    "{count} chave(s) duplicada(s) para {provider} foram descartadas antes da validação.",
  "setup.validationModal.titleRunning": "Validando chaves de API...",
  "setup.validationModal.titleDone": "Validação de chaves concluída",
  "setup.validationModal.titleStopped": "Validação de chaves interrompida",
  "setup.validationModal.progressCounter": "{current} / {total}",
  "setup.validationModal.currentKeyLabel": "Última chave testada",
  "setup.validationModal.statusTesting": "Testando...",
  "setup.validationModal.statusVerified": "Verificada",
  "setup.validationModal.statusFailed": "Falhou",
  "setup.validationModal.verifiedCount": "Verificadas: {count}",
  "setup.validationModal.failedCount": "Falharam: {count}",
  "setup.validationModal.doneBtn": "Concluir",
  "setup.validationModal.refreshingModels":
    "Atualizando modelos disponíveis para {provider}...",
  "setup.bulkKeysPlaceholder": "Cole uma chave de API por linha...",
  "setup.addingKeys": "Adicionando chaves...",
  "setup.poolTitle": "Pool de Chaves Configuradas",
  "setup.poolCountBadge": "{count} chave(s)",
  "setup.stopTestingBtn": "Parar",
  "setup.deleteAllFailedBtn": "Excluir Todas com Falha ({count})",
  "setup.deletingFailed": "Excluindo com falha...",
  "setup.poolStatusUntested": "Não testada",
  "setup.poolStatusTesting": "Testando...",
  "setup.poolStatusVerified": "Verificada",
  "setup.poolStatusError": "Erro",
  "setup.poolDeleteKeyAria": "Excluir chave {key}",
  "setup.modelsLiveBadge": "API ao vivo",
  "setup.modelsRefreshBtn": "Atualizar modelos",
  "setup.modelsRefreshing": "Atualizando...",
  "setup.modelsCustomOption": "ID de modelo personalizado...",
  "setup.modelsUseDropdown": "Escolher da lista ao vivo",
  "setup.modelsLoading": "Carregando modelos ao vivo...",
  "setup.ollamaInspecting": "Inspecionando Ollama local e hardware...",
  "setup.ollamaRedetectBtn": "Redetectar Ollama",
  "setup.ollamaDetectedTitle": "Ollama detectado (porta 11434)",
  "setup.ollamaNotDetectedTitle": "Ollama não detectado na porta 11434",
  "setup.ollamaNotDetectedDesc":
    "Instale o Ollama localmente para rodar modelos de IA 100% grátis e offline na sua máquina.",
  "setup.ollamaInstalledModelsLabel": "Modelos locais instalados",
  "setup.ollamaNoModelsInstalled":
    "O Ollama está em execução, mas nenhum modelo foi baixado ainda.",
  "setup.ollamaHardwareTitle": "Recomendação de Hardware",
  "setup.ollamaHardwareSpecs": "{ram} GB RAM · {cores} núcleos",
  "setup.ollamaRecommendedLabel": "Recomendado:",
  "setup.ollamaLighterLabel": "Opção mais leve:",
  "setup.ollamaDownloadModelBtn": "Baixar {model}",
  "setup.ollamaDownloadingModel": "Baixando {model}...",
  "setup.ollamaPullSuccess": "{model} baixado e selecionado para uso local.",
  "setup.ollamaPullError":
    "Não foi possível baixar {model}. Verifique se o Ollama está em execução e se há espaço em disco.",
  "setup.ollamaTestConnectionBtn": "Testar Conexão",
  "setup.ollamaInstallCta": "Instalar Ollama e {model}",
  "setup.ollamaModalTitle": "Instalar Ollama Local",
  "setup.ollamaModalSubtitle":
    "Configure o Ollama na sua máquina com {model} pré-baixado.",
  "setup.ollamaModalDockerNote":
    "O CareerGraph roda em containers Docker isolados e não pode instalar programas diretamente no seu computador por segurança. Baixe e execute o script instalador nativo de 1 clique para o seu sistema operacional abaixo.",
  "setup.ollamaModalStepsTitle": "O que o script instalador faz:",
  "setup.ollamaModalStep1": "Instala o Ollama caso ainda não esteja instalado.",
  "setup.ollamaModalStep2":
    "Configura o Ollama na porta 11434 (OLLAMA_HOST=0.0.0.0:11434) para que os containers Docker consigam acessá-lo.",
  "setup.ollamaModalStep3":
    "Baixa {model} automaticamente para ficar pronto para uso.",
  "setup.ollamaModalOsLabel": "Sistema Operacional",
  "setup.ollamaModalDownloadBtn": "Baixar instalador ({filename})",
  "setup.ollamaModalDownloaded": "{filename} baixado",
  "setup.ollamaModalRunHintMac":
    "Clique duas vezes no arquivo .command baixado (ou execute chmod +x e rode no Terminal). Ao terminar, clique em Redetectar Ollama.",
  "setup.ollamaModalRunHintWin":
    "Clique com o botão direito no arquivo .ps1 baixado e escolha Executar com PowerShell. Ao terminar, clique em Redetectar Ollama.",
  "setup.ollamaModalRunHintLinux":
    "Execute bash {filename} no seu terminal. Ao terminar, clique em Redetectar Ollama.",
  "setup.ollamaModalAfterInstallBtn": "Concluí a instalação, Redetectar Ollama",
  "setup.poolDeletedFailedSuccess":
    "{count} chave(s) com falha removida(s) do pool.",
  "setup.poolDeleteFailedError":
    "Não foi possível remover todas as chaves com falha. Tente novamente.",
  "setup.ollamaBadgeReady": "Pronto",
  "setup.ollamaBadgeFallback": "Fallback",
  "setup.ollamaBadgeDefault": "Padrão",
  "setup.ollamaRuleTitle": "Como o Ollama Local funciona automaticamente",
  "setup.ollamaRuleWithCloud":
    "Chaves em nuvem + Ollama: o Ollama é ativado automaticamente como fallback local gratuito sempre que todas as chaves em nuvem atingirem o limite de cota.",
  "setup.ollamaRuleOnly":
    "Somente Ollama (sem chaves em nuvem): o Ollama local se torna o motor de IA padrão de todo o aplicativo (100% gratuito e offline).",
  "setup.ollamaActivateBtn": "Ativar Ollama",
  "setup.ollamaActivating": "Ativando Ollama...",
  "setup.ollamaConnectedSuccessModel":
    "Conectado ao Ollama e modelo {model} verificado.",
  "setup.ollamaConnectedModelsFound":
    "Conectado ao Ollama e {count} modelo(s) local(is) encontrado(s).",
  "setup.ollamaConnectedNoModels":
    "Conectado ao Ollama, mas nenhum modelo local foi instalado ainda.",
  "setup.ollamaUnreachable":
    "Não foi possível acessar o Ollama nesta URL. Verifique se o Ollama está em execução localmente.",
  "setup.ollamaModelVerifyFailed":
    "O Ollama respondeu, mas o modelo {model} falhou na verificação.",
  "setup.ollamaFallbackSuccess":
    "Ollama ({model}) ativado como fallback local automático.",
  "setup.priorityTitle": "Fluxo de Prioridade de Consulta",
  "setup.priorityDesc":
    "Escolha a ordem em que o CareerGraph consulta seus provedores validados. Mova seu motor principal preferido para #1.",
  "setup.priorityPrimary": "Principal",
  "setup.priorityNext": "Próximo",
  "setup.priorityFallback": "Fallback",
  "setup.priorityMoveUpAria": "Mover {provider} para cima",
  "setup.priorityMoveDownAria": "Mover {provider} para baixo",
  "setup.priorityApplyBtn": "Aplicar Fluxo de Prioridade",
  "setup.priorityApplying": "Aplicando...",
  "setup.prioritySavedSuccess":
    "Fluxo de prioridade salvo. Motor principal definido como {provider}.",
  "setup.errCompleteSetup":
    "Não foi possível finalizar o onboarding agora. Tente novamente.",
  "setup.continueToCv": "Continuar para Currículo Base",
  "setup.step3Title": "Enviar Currículo Base e Indexar RAG Local",
  "setup.step3Desc":
    "Envie seu currículo em PDF, DOCX, Markdown ou texto puro (máx. 10 MB). O CareerGraph extrai fatos verificados de carreira e os indexa localmente para busca semântica.",
  "setup.dropzoneTitle":
    "Arraste e solte seu currículo base aqui, ou clique para escolher",
  "setup.dropzoneHint":
    "Formatos aceitos: .pdf, .docx, .md, .txt (até 10 MB)",
  "setup.extractingFacts": "Extraindo fatos de carreira...",
  "setup.indexingBanner":
    "Extraindo fatos de carreira e indexando na sua Memória de Carreira local...",
  "setup.indexingSubhint":
    "Modelos Ollama locais podem levar de 30 a 120 segundos em um currículo completo. Mantenha esta aba aberta.",
  "setup.indexingElapsed": "Tempo decorrido: {seconds}s",
  "setup.replaceCvHeading": "Enviar um currículo base mais recente (opcional)",
  "setup.continueToAgent0": "Continuar para Aprofundar Perfil",
  "setup.step4Title": "Aprofundar Perfil e Revisão de Memória",
  "setup.step4Desc":
    "Responda às perguntas opcionais para adicionar métricas concretas e resolva conflitos de fatos detectados na sua memória.",
  "setup.interviewSectionTitle": "Perguntas de Aprofundamento",
  "setup.whyQuestionHelps": "Por que esta pergunta ajuda:",
  "setup.noQuestionsYet":
    "Nenhuma pergunta de aprofundamento ativa ainda. Envie seu currículo base na Etapa 3 para gerar perguntas sobre seu perfil.",
  "setup.conflictsSectionTitle": "Conflitos de Fatos Pendentes ({count})",
  "setup.noConflictsBadge": "Sem conflitos pendentes",
  "setup.finishSetupBtn": "Continuar para Extensão do Navegador",
  "setup.finishingSetup": "Salvando perfil...",
  "setup.skipRemainingHint":
    "Você pode continuar agora e responder ou editar fatos depois na Memória RAG.",
  "setup.step5Title": "Instale a Extensão de 1 Clique para Navegador",
  "setup.step5RecommendedBadge": "Opcional, altamente recomendada",
  "setup.step5Desc":
    "A extensão local para navegador (extension/) é a forma mais fácil e rápida de coletar vagas. Ela captura anúncios direto da aba ativa que você já está lendo, funciona em portais com login como LinkedIn, Indeed e Glassdoor além de 12 plataformas ATS verificadas, e opera estritamente em localhost sem enviar cookies ou credenciais.",
  "setup.step5GuideTitle": "Guia de Instalação por Navegador",
  "setup.step5BrowserTabsAria": "Selecione seu navegador",
  "setup.step5BrowserChrome": "Google Chrome",
  "setup.step5BrowserEdge": "Microsoft Edge",
  "setup.step5BrowserBrave": "Brave",
  "setup.step5BrowserArc": "Arc / Chromium",
  "setup.step5GuideStep1": "Abra {url} em uma nova aba do navegador.",
  "setup.step5GuideStep2": "Ative o Modo do Desenvolvedor na página de extensões.",
  "setup.step5GuideStep3": "Clique em Carregar sem compactação.",
  "setup.step5GuideStep4":
    "Selecione a pasta extension/ dentro do diretório do projeto CareerGraph.",
  "setup.step5GuideStep5":
    "Fixe o CareerGraph na barra do navegador para capturar qualquer vaga aberta em 1 clique.",
  "setup.step5CopyUrlAria": "Copiar endereço da página de extensões",
  "setup.step5SkipBtn": "Pular por enquanto",
  "setup.step5InstalledBtn": "Já instalei, continuar",
  "setup.step6Title": "Tudo Pronto!",
  "setup.step6Desc":
    "Seu ambiente local do CareerGraph está configurado e pronto para uso. Agora você já pode começar a importar vagas e gerar currículos adaptados e seguros para ATS com base na sua experiência real.",
  "setup.step6GoodLuck":
    "Desejamos muito sucesso e boa sorte na conquista do seu próximo emprego!",
  "setup.summaryServices": "Serviços Locais",
  "setup.summaryServicesVal": "Saudável",
  "setup.summaryAi": "Rota de IA Ativa",
  "setup.summaryMemory": "Memória de Carreira",
  "setup.summaryMemoryVal": "{count} fatos RAG prontos",
  "setup.feedbackTitle": "Encontrou algum erro ou tem uma sugestão?",
  "setup.feedbackBody":
    "Se encontrar qualquer problema ou quiser sugerir uma melhoria, fale diretamente com o mantenedor pelo GitHub Issues.",
  "setup.feedbackCta": "Abrir GitHub Issues",
  "setup.openJobsCta": "Abrir Vagas",

  // Hub Unificado de Vagas (/jobs)
  "jobsHub.title": "Vagas",
  "jobsHub.subtitle":
    "Capture vagas, adapte currículos individualmente ou em lote e acompanhe cada candidatura em um só lugar.",
  "jobsHub.viewBoard": "Kanban",
  "jobsHub.viewTable": "Tabela",
  "jobsHub.batchesBtn": "Lotes",
  "jobsHub.addJobBtn": "Adicionar Vaga",
  "jobsHub.refreshBtn": "Atualizar",
  "jobsHub.stage.all": "Todas",
  "jobsHub.stage.queue": "Na Fila",
  "jobsHub.stage.generated": "CV Pronto",
  "jobsHub.stage.applied": "Inscrito",
  "jobsHub.stage.interview": "Entrevista",
  "jobsHub.stage.approved": "Aprovado",
  "jobsHub.stage.rejected": "Recusado",
  "jobsHub.searchPlaceholder": "Buscar cargo, empresa ou notas...",
  "jobsHub.atsAll": "Todos os ATS",
  "jobsHub.clearFilters": "Limpar filtros",
  "jobsHub.bulkTailorBtn": "Adaptar Selecionadas ({count})",
  "jobsHub.bulkClear": "Limpar seleção",
  "jobsHub.bulkStarting": "Iniciando lote...",
  "jobsHub.statusWaitingCv": "Aguardando CV",
  "jobsHub.statusNeedsPaste": "Colar Descrição",
  "jobsHub.statusTailoring": "Adaptando...",
  "jobsHub.statusFailed": "Falhou",
  "jobsHub.untitledRole": "Vaga sem título",
  "jobsHub.unknownCompany": "Empresa não informada",
  "jobsHub.tailorCvBtn": "Adaptar CV",
  "jobsHub.tailoringNow": "Adaptando...",
  "jobsHub.deliveryBtn": "Análise",
  "jobsHub.openInspector": "Inspecionar vaga",
  "jobsHub.deleteJobAria": "Excluir vaga",
  "jobsHub.selectJobAria": "Selecionar vaga para lote",
  "jobsHub.stageSelectAria": "Alterar fase da candidatura",
  "jobsHub.scoreLabel": "Nota {score}",
  "jobsHub.columnEmpty": "Nenhuma vaga aqui",
  "jobsHub.colRoleCompany": "Vaga e Empresa",
  "jobsHub.colAts": "ATS",
  "jobsHub.colScore": "Nota",
  "jobsHub.colUpdated": "Atualizado",
  "jobsHub.colActions": "Ações",
  "jobsHub.emptyTitle": "Nenhuma vaga no seu pipeline ainda",
  "jobsHub.emptyBody":
    "Adicione a URL de uma vaga, cole a descrição, inicie um lote ou capture direto pela extensão do navegador.",
  "jobsHub.noMatchesTitle": "Nenhuma vaga corresponde aos filtros",
  "jobsHub.noMatchesBody":
    "Tente limpar a busca, o filtro de ATS ou a fase selecionada.",
  "jobsHub.loadErrorTitle": "Não foi possível carregar as vagas",
  "jobsHub.retryBtn": "Tentar novamente",
  "jobsHub.modalTitle": "Adicionar Vagas ao Pipeline",
  "jobsHub.tabJobs": "Vagas",
  "jobsHub.tabExtension": "Extensão do Navegador",
  "jobsHub.descPlaceholder":
    "Cole o texto completo da vaga aqui (mínimo de 40 caracteres)...",
  "jobsHub.fieldTitle": "Cargo (opcional)",
  "jobsHub.fieldCompany": "Empresa (opcional)",
  "jobsHub.batchUrlsLabel": "URLs das Vagas (uma por linha, até 100)",
  "jobsHub.batchUrlsPlaceholder":
    "https://jobs.lever.co/empresa/...\nhttps://boards.greenhouse.io/empresa/...",
  "jobsHub.batchUrlCount": "{count} / 100 URLs",
  "jobsHub.batchLevelLabel": "Nível de Adaptação",
  "jobsHub.extTitle": "Captura em 1 Clique de Qualquer Portal",
  "jobsHub.extBody":
    "Capture vagas direto do LinkedIn, Greenhouse, Lever, Gupy, Workday e outros portais. As vagas capturadas entram automaticamente em Na Fila.",
  "jobsHub.extDetected": "Extensão detectada (v{version})",
  "jobsHub.extNotDetected": "Extensão não detectada neste navegador",
  "jobsHub.extOpenAddonBtn": "Abrir Configuração da Extensão",
  "jobsHub.batchStripTitle": "Lote Ativo",
  "jobsHub.batchStripProgress": "{done} de {total} processadas",
  "jobsHub.batchSseLive": "Ao vivo",
  "jobsHub.batchSseReconnecting": "Reconectando...",
  "jobsHub.batchCancelBtn": "Cancelar Lote",
  "jobsHub.batchCancellingBtn": "Cancelando...",
  "jobsHub.batchExportZipBtn": "Baixar ZIP do Lote",
  "jobsHub.batchDismissStrip": "Ocultar barra",
  "jobsHub.batchWaitingHitl": "Ação necessária para continuar este lote",
  "jobsHub.batchShowItems": "Ver itens ({count})",
  "jobsHub.batchHideItems": "Ocultar itens",
  "jobsHub.batchSkipItem": "Pular",
  "jobsHub.hitlSkipQuestions": "Pular Perguntas",
  "jobsHub.itemStatus.queued": "Na fila",
  "jobsHub.itemStatus.running": "Em execução",
  "jobsHub.itemStatus.ingesting": "Capturando",
  "jobsHub.itemStatus.analyzing": "Analisando",
  "jobsHub.itemStatus.writing": "Redigindo CV",
  "jobsHub.itemStatus.evaluating": "Revisão do Recrutador",
  "jobsHub.itemStatus.auditing": "Auditoria de Fatos",
  "jobsHub.itemStatus.waiting_hitl": "Aguardando Resposta",
  "jobsHub.itemStatus.completed": "Concluído",
  "jobsHub.itemStatus.completedSkippedQuestions": "Concluído (perguntas puladas)",
  "jobsHub.itemStatus.failed": "Erro",
  "jobsHub.itemStatus.skipped": "Vaga pulada",
  "jobsHub.itemStatus.cancelled": "Cancelado",
  "jobsHub.recentBatchesTitle": "Lotes Recentes",
  "jobsHub.recentBatchesEmpty": "Nenhum lote foi executado ainda.",
  "jobsHub.clearBatchesBtn": "Limpar histórico",
  "jobsHub.clearingBatchesBtn": "Limpando...",
  "jobsHub.toastClearBatchesSuccess": "Histórico de lotes finalizados limpo.",
  "jobsHub.toastClearBatchesError": "Não foi possível limpar o histórico de lotes.",
  "jobsHub.batchItemsSummary":
    "{completed} concluídas · {failed} com erro · {skipped} puladas",
  "jobsHub.batchInspectBtn": "Abrir Barra",
  "jobsHub.hitlManualTitle": "Descrição manual necessária",
  "jobsHub.hitlManualBody":
    "Este portal bloqueou a captura automática. Cole a descrição da vaga abaixo para continuar o lote.",
  "jobsHub.hitlManualSubmit": "Salvar e Continuar Lote",
  "jobsHub.hitlQuestionTitle": "Verificação rápida de experiência",
  "jobsHub.hitlQuestionBody":
    "Responda abaixo para o CareerGraph salvar fatos reais na sua memória e reutilizá-los em futuras vagas.",
  "jobsHub.hitlAnswerPlaceholder":
    "Descreva sua experiência real (deixe em branco para pular)...",
  "jobsHub.hitlAnswerSubmit": "Enviar e Continuar",
  "jobsHub.hitlConflictTitle": "Conflito de memória detectado",
  "jobsHub.hitlConflictBody":
    "Escolha como resolver cada fato conflitante antes de retomar a adaptação.",
  "jobsHub.hitlExistingFact": "Salvo na memória",
  "jobsHub.hitlNewFact": "Nova resposta",
  "jobsHub.hitlKeepOld": "Manter existente",
  "jobsHub.hitlReplace": "Substituir",
  "jobsHub.hitlKeepBoth": "Manter ambos",
  "jobsHub.hitlResolveSubmit": "Resolver e Continuar",
  "jobsHub.drawerTitle": "Inspetor da Vaga",
  "jobsHub.drawerCloseAria": "Fechar inspetor da vaga",
  "jobsHub.drawerOpenSource": "Abrir vaga original",
  "jobsHub.drawerStageLabel": "Fase da Candidatura",
  "jobsHub.drawerQualityTitle": "Verificações do Currículo",
  "jobsHub.drawerHallucinationPass": "Sem Alucinações",
  "jobsHub.drawerHallucinationWarn": "Revisar Fatos",
  "jobsHub.drawerParserPass": "Leitura ATS OK",
  "jobsHub.drawerParserWarn": "Alerta de Leitura",
  "jobsHub.drawerOpenDelivery": "Abrir Análise Detalhada",
  "jobsHub.drawerNotesLabel": "Notas da Candidatura",
  "jobsHub.drawerNotesPlaceholder":
    "Contato do recrutador, data da entrevista, faixa salarial, próximos passos...",
  "jobsHub.drawerSaveNotes": "Salvar Notas",
  "jobsHub.drawerSavingNotes": "Salvando...",
  "jobsHub.drawerTailorSection": "Adaptar CV e Carta",
  "jobsHub.drawerTailorBtn": "Adaptar CV e Carta",
  "jobsHub.drawerManualPasteTitle": "Cole a Descrição para Liberar",
  "jobsHub.drawerManualPasteBtn": "Salvar Descrição",
  "jobsHub.drawerAtsRulesTitle": "Regras do ATS",
  "jobsHub.toastDuplicateJob":
    "Esta vaga já está no seu fluxo. Abrimos o registro existente.",
  "jobsHub.bulkQueueHelper":
    "As URLs são verificadas contra duplicidade e enviadas direto para a fase Na Fila. Nenhuma geração de CV ou pergunta é feita até você clicar em Adaptar CV.",
  "jobsHub.bulkQueueBtn": "Adicionar {count} na Fila",
  "jobsHub.bulkQueueingBtn": "Importando para a Fila...",
  "jobsHub.toastBulkAdded": "{added} vaga(s) adicionada(s) na Fila.",
  "jobsHub.toastBulkAllDupes":
    "Todas as {duplicates} vaga(s) já estavam no seu fluxo.",
  "jobsHub.toastBulkDupesSkipped":
    "{duplicates} vaga(s) duplicada(s) já no seu fluxo foram ignoradas.",
  "jobsHub.toastBulkUseExtension":
    "{failed} vaga(s) não puderam ser lidas pelo link.\nUse a Extensão do Navegador para coletá-las.",
  "jobsHub.toastTailorStarted":
    "Adaptação iniciada.\nAcompanhe o progresso na barra acima.",
  "jobsHub.cardStageLabel": "Fase",
  "jobsHub.atsNotes.gupy":
    "O leitor e o ranqueamento da Gupy dão alto peso à correspondência exata de palavras-chave e a datas cronológicas limpas (MM/AAAA).",
  "jobsHub.atsNotes.workday":
    "O Workday preenche campos automaticamente a partir do currículo enviado. Tabelas ou colunas divididas costumam embaralhar o histórico.",
  "jobsHub.atsNotes.greenhouse":
    "A leitura humana do PDF é prioridade. Títulos estruturados facilitam a análise rápida do recrutador e o alinhamento com o scorecard.",
  "jobsHub.atsNotes.lever":
    "O Lever indexa o texto simples para busca enquanto exibe o PDF original para os gestores da vaga.",
  "jobsHub.atsNotes.ashby":
    "O Ashby prioriza revisão humana rápida e critérios estruturados. Tópicos objetivos com resultados concretos funcionam melhor.",
  "jobsHub.atsNotes.linkedin":
    "O LinkedIn combina o currículo enviado com os dados do seu perfil. Consistência em cargos, datas e habilidades gera confiança imediata.",
  "jobsHub.atsNotes.smartrecruiters":
    "O SmartRecruiters extrai campos estruturados do perfil e calcula sinais de aderência por palavras-chave a partir do texto simples.",
  "jobsHub.atsNotes.bamboohr":
    "O BambooHR costuma ser revisado diretamente pelos times de contratação, então a leitura limpa em coluna única faz diferença.",
  "jobsHub.atsNotes.icims":
    "Os leitores corporativos do iCIMS são sensíveis a layouts com múltiplas colunas e títulos de seção fora do padrão.",
  "jobsHub.atsNotes.indeed":
    "O Indeed converte o currículo enviado em uma visualização de texto padronizada para triagem rápida.",
  "jobsHub.atsNotes.glassdoor":
    "Vagas do Glassdoor costumam redirecionar para ATS parceiros. O formato em coluna única mantém a leitura segura em qualquer plataforma.",
  "jobsHub.atsNotes.generic":
    "Perfil ATS universal em coluna única projetado para leitura confiável em portais próprios de empresas.",
  "jobsHub.drawerDescriptionTitle": "Descrição da Vaga",
  "jobsHub.drawerNoDescription": "Nenhum texto de descrição salvo ainda.",
  "jobsHub.drawerDeleteBtn": "Excluir Vaga",
  "jobsHub.drawerUpdatedAt": "Atualizado em {timestamp}",
  "jobsHub.tableStagePrefix": "Fase:",
  "jobsHub.selectAllBtn": "Selecionar tudo",
  "jobsHub.deselectAllBtn": "Desmarcar",
  "jobsHub.moveUp": "Mover para cima",
  "jobsHub.moveDown": "Mover para baixo",
  "jobsHub.selectReadyJobAria": "Selecionar currículo pronto para exportar ZIP",
  "jobsHub.bulkDownloadZipBtn": "Baixar ZIP ({count})",
  "jobsHub.bulkDownloadingZip": "Gerando ZIP...",
  "jobsHub.toastBulkZipSuccess": "ZIP baixado com {count} currículo(s) adaptado(s).",
  "jobsHub.toastBulkZipError": "Não foi possível exportar os currículos selecionados em ZIP.",
  "jobsHub.drawerTabOutreach": "Carta e Mensagem",
  "jobsHub.drawerOutreachAuto": "Auto",
  "jobsHub.toastTailorError": "Não foi possível adaptar o CV: {reason}",
  "jobsHub.toastStageUpdated": "Movido para {stage}.",
  "jobsHub.toastBulkStageMoved": "{count} vaga(s) movida(s) para {stage}.",
  "jobsHub.toastStageError": "Não foi possível atualizar a fase.",
  "jobsHub.toastNotesSaved": "Notas salvas.",
  "jobsHub.toastNotesError": "Não foi possível salvar as notas.",
  "jobsHub.bulkAnySelected": "{count} selecionada(s)",
  "jobsHub.bulkDeleteBtn": "Excluir selecionadas ({count})",
  "jobsHub.bulkDeleting": "Excluindo...",
  "jobsHub.bulkDeleteConfirm":
    "Excluir {count} vaga(s) selecionada(s) e seus currículos adaptados? Esta ação não pode ser desfeita.",
  "jobsHub.toastBulkDeleted": "{count} vaga(s) selecionada(s) excluída(s).",
  "jobsHub.toastBulkDeleteError":
    "Não foi possível excluir as vagas selecionadas.",
  "jobsHub.toastJobDeleted": "Vaga removida.",
  "jobsHub.toastDeleteError": "Não foi possível excluir a vaga.",
  "jobsHub.toastManualSaved": "Descrição da vaga salva.",
  "jobsHub.toastBatchStarted": "Lote iniciado com {count} vagas.",
  "jobsHub.toastBatchError": "Não foi possível iniciar o lote: {reason}",
  "jobsHub.toastBatchCancelled": "Lote cancelado.",
  "jobsHub.toastBatchCompleted": "Lote concluído.",
  "jobsHub.toastHitlResolved": "Salvo. O lote está retomando.",
  "jobsHub.toastMinChars": "Cole pelo menos {min} caracteres.",
  "jobsHub.toastBatchLimit": "Informe entre 1 e 100 URLs de vagas.",

  // Assistente de Carreira (/chat - Recrutadores e Vagas + Coach de Perfil)
  "assistant.title": "Assistente de Carreira",
  "assistant.subtitle":
    "Dois espaços focados e fundamentados no seu Currículo Base real e na Memória de Carreira local.",
  "assistant.tabRecruiter": "Recrutadores e Vagas",
  "assistant.tabCoach": "Coach de Perfil",
  "assistant.tabListAria": "Espaços do assistente",
  "assistant.ragBadge": "Baseado no Currículo Base + Memória RAG",
  "assistant.zeroScrapingBadge": "Sem Scraping · Apenas PDF ou Texto Colado",
  "assistant.recruiterExplainTitle":
    "Não é um chatbot genérico: fundamentado na sua história real",
  "assistant.recruiterExplainBody":
    "Cada resposta consulta diretamente seu Currículo Base e sua Memória de Carreira local, sem inventar dados. Use este espaço para mensagens de recrutadores, perguntas de triagem ou para colar uma vaga e iniciar a adaptação de currículo na hora.",
  "assistant.coachExplainTitle":
    "Não é um chatbot genérico: evolui com suas vagas e memória verificada",
  "assistant.coachExplainBody":
    "Fundamentado no seu Currículo Base e na sua Memória de Carreira local, sem inventar dados. Melhore seu perfil no LinkedIn, Gupy, Workday, Indeed, portfólio ou outros sites usando apenas PDF enviado ou texto colado (sem scraping). Novas vagas e respostas salvas geram sugestões contínuas no Sino de Notificações.",
  "assistant.threadsTitle": "Conversas",
  "assistant.newThreadBtn": "Nova Conversa",
  "assistant.creatingThread": "Criando...",
  "assistant.deleteThreadAria": "Excluir conversa {title}",
  "assistant.threadsEmpty":
    "Nenhuma conversa ainda. Crie uma nova conversa para começar.",
  "assistant.threadsLoadError": "Não foi possível carregar as conversas.",
  "assistant.messagesLoadError":
    "Não foi possível carregar as mensagens desta conversa.",
  "assistant.sendError":
    "Não foi possível obter resposta agora. Verifique seu provedor de IA ativo e tente novamente.",
  "assistant.tailorLaunchError":
    "Não foi possível iniciar a adaptação do CV. Revise o texto da vaga e tente novamente.",
  "assistant.uploadError":
    "Não foi possível ler este arquivo de perfil. Use PDF, DOCX, Markdown ou TXT até 10 MB.",
  "assistant.langLabel": "Idioma da Resposta",
  "assistant.langAuto": "Auto (mesmo do pedido)",
  "assistant.recruiterEmptyTitle":
    "Inicie uma conversa fundamentada sobre vagas ou recrutadores",
  "assistant.recruiterEmptyBody":
    "Cole uma mensagem de recrutador, uma pergunta de triagem, um print de tela ou a descrição completa de uma vaga. As respostas citam fatos reais da sua Memória de Carreira e oferecem adaptação de CV em 1 clique quando uma vaga é detectada.",
  "assistant.recruiterPromptPlaceholder":
    "Cole uma mensagem de recrutador, pergunta de triagem, descrição de vaga ou print (Cmd/Ctrl+V)...",
  "assistant.sendBtn": "Enviar",
  "assistant.sendingBtn": "Pensando...",
  "assistant.thinkingBubble": "Pensando...",
  "assistant.coachSubTabListAria": "Visualizações do Coach de Perfil",
  "assistant.coachSubTabChat": "Conversa",
  "assistant.coachSubTabProfile": "Meu Perfil Consolidado",
  "assistant.citedMemoryLabel": "Memória de Carreira Citada ({count})",
  "assistant.launchTailorForJobBtn": "Iniciar Adaptação de CV para esta vaga",
  "assistant.launchingTailorForJobBtn": "Iniciando Adaptação de CV...",
  "assistant.attachFileAria": "Anexar imagem ou arquivo (até 3)",
  "assistant.removeAttachmentAria": "Remover anexo {filename}",
  "assistant.composerPasteHint":
    "Dica: Pressione Cmd/Ctrl+V para colar prints (até 5 MB) ou use o clipe para anexar imagens, PDF, DOCX, MD ou TXT (máx. 3 arquivos).",
  "assistant.attachmentLimitError":
    "Você pode anexar até 3 arquivos por mensagem.",
  "assistant.attachmentImageTooLarge": "As imagens devem ter no máximo 5 MB.",
  "assistant.attachmentDocTooLarge": "Os documentos devem ter no máximo 10 MB.",
  "assistant.attachmentUnsupported":
    "Tipo de anexo não suportado. Use PNG, JPEG, WebP, PDF, DOCX, MD ou TXT.",
  "assistant.attachmentOnlyFallback": "Analise o(s) arquivo(s) anexado(s).",
  "assistant.tailorLaunchedTitle": "Adaptação de CV Iniciada",
  "assistant.tailorLaunchedLink": "Acompanhar progresso em Vagas",
  "assistant.tailorMinChars":
    "Cole pelo menos 40 caracteres da descrição da vaga.",
  "assistant.coachUploadBtn": "Enviar PDF / DOCX / TXT",
  "assistant.coachUploading": "Lendo arquivo...",
  "assistant.coachPasteToggle": "Colar Texto do Perfil",
  "assistant.coachPastePlaceholder":
    "Cole aqui seu título atual, seção Sobre ou texto do perfil...",
  "assistant.coachSavePasteBtn": "Anexar Texto Colado",
  "assistant.coachSourceAttachedFile": "Arquivo anexado: {filename}",
  "assistant.coachSourceAttachedText":
    "Texto do perfil anexado ({chars} caracteres)",
  "assistant.coachSourceNone":
    "Nenhum recorte de perfil anexado ainda. O coach continuará usando seu Currículo Base e sua Memória RAG.",
  "assistant.coachEmptyTitle": "Revise e fortaleça seu perfil",
  "assistant.coachEmptyBody":
    "Conte ao coach em qual(is) plataforma(s) deseja melhorar (LinkedIn, Gupy, Workday, Indeed, portfólio ou qualquer site), cole um print ou envie o PDF do perfil para receber melhorias fundamentadas.",
  "assistant.coachPromptPlaceholder":
    "Peça sugestões para seu perfil em qualquer plataforma ou cole um print (Cmd/Ctrl+V)...",
  "assistant.masterProfileTitle": "Meu Perfil Consolidado",
  "assistant.masterProfileSubtitle":
    "Seus dados unificados de perfil (Título Profissional, Resumo, Experiências com datas de início e fim, Formação Acadêmica, Cursos e Certificações, Competências e Idiomas), mantidos atualizados a partir do seu Currículo Base, memória RAG e ajustes no Coach, prontos para copiar no LinkedIn, Gupy, Workday, Indeed ou qualquer portal.",
  "assistant.masterProfileSyncBtn": "Sincronizar com IA do CV + RAG",
  "assistant.masterProfileSyncing": "Extraindo com IA...",
  "assistant.masterProfileSyncedToast":
    "Meu Perfil Consolidado sincronizado com seu Currículo Base e Memória RAG.",
  "assistant.masterProfileSyncError":
    "Não foi possível sincronizar Meu Perfil Consolidado agora. Tente novamente.",
  "assistant.masterProfileLoadError":
    "Não foi possível carregar Meu Perfil Consolidado.",
  "assistant.masterProfileEmpty":
    "Seu Perfil Consolidado ainda não foi sincronizado. Clique em Sincronizar com IA do CV + RAG para montar Título Profissional, Resumo, Experiências, Formação Acadêmica, Cursos e Certificações, Competências e Idiomas prontos para copiar no LinkedIn, Gupy, Workday, Indeed ou qualquer portal.",
  "assistant.masterProfileLastSynced": "Sincronizado em: {ts}",
  "assistant.masterProfileHeadline": "Título Profissional",
  "assistant.masterProfileSummary": "Resumo",
  "assistant.masterProfileExperiences": "Experiências",
  "assistant.masterProfileEducation": "Formação Acadêmica",
  "assistant.masterProfileCourses": "Cursos e Certificações",
  "assistant.masterProfileSkills": "Competências e Idiomas",
  "assistant.masterProfileLanguagesLabel": "Idiomas",
  "assistant.masterProfilePresent": "Atual",
  "assistant.masterProfileNoItems": "Nenhum item registrado ainda.",
  "assistant.roleUser": "Você",
  "assistant.roleAssistant": "Assistente CareerGraph",
  "assistant.defaultRecruiterTitle": "Recrutadores e Vagas",
  "assistant.defaultCoachThreadTitle": "Sessão do Coach de Perfil",
  "assistant.mobileThreadsBtn": "Conversas",

  // Sugestões Contínuas do Coach no Sino de Notificações
  "notifications.coachOpenInCoach": "Abrir no Coach de Perfil",

  // Gaveta de Perfil: Backup para Migração de Computador e Zona de Perigo
  "drawer.backupTitle": "Backup e Migração de Computador",
  "drawer.backupDesc":
    "Exporte todos os dados do CareerGraph (Currículo Base, memória RAG, vagas, currículos adaptados, mensagens, conversas, sugestões e chaves de API LLM criptografadas opcionalmente com senha) para migrar de computador, ou importe um backup na nova máquina.",
  "drawer.backupOpenBtn": "Exportar / Importar Backup do Workspace",
  "drawer.dangerTitle": "Zona de Perigo",
  "drawer.dangerDesc":
    "Limpe categorias específicas de dados ou execute um reset completo para retornar o CareerGraph ao estado inicial.",
  "drawer.dangerResetBtn": "Reset Seletivo / Completo",

  // Modal de Backup do Workspace
  "backup.modalTitle": "Backup e Restauração do Workspace",
  "backup.modalSubtitle":
    "Leve seu workspace do CareerGraph para outro computador ou restaure um backup anterior.",
  "backup.securityNotice":
    "Aviso de segurança: chaves de API e roteamento de modelos só são incluídos quando você ativa a criptografia e define uma Senha do Backup (AES-256-GCM + Argon2id). As chaves nunca ficam em texto puro.",
  "backup.tabExport": "Exportar Backup",
  "backup.tabImport": "Importar Backup",
  "backup.exportDesc":
    "Baixa um único arquivo JSON com seu Currículo Base, Memória RAG, vagas, currículos adaptados, textos de abordagem, conversas do assistente, sugestões de perfil e chaves de API LLM criptografadas opcionalmente.",
  "backup.includeLlmKeysLabel":
    "Incluir chaves de API LLM e roteamento de modelos (criptografados com senha)",
  "backup.includeLlmKeysHint":
    "Criptografado dentro do arquivo JSON com AES-256-GCM + Argon2id usando a Senha do Backup abaixo. Nunca salvo em texto puro.",
  "backup.passphraseLabel": "Senha do Backup (mín. 6 caracteres)",
  "backup.showPassword": "Mostrar senha",
  "backup.hidePassword": "Ocultar senha",
  "backup.passphrasePlaceholder":
    "Digite uma senha forte para criptografar as chaves de API...",
  "backup.passphraseTooShort":
    "Informe uma senha de backup com pelo menos 6 caracteres.",
  "backup.exportVaultLocked":
    "Seu cofre local está bloqueado. Desbloqueie em LLM e Cofre antes de exportar chaves de API criptografadas.",
  "backup.exportBtn": "Baixar Backup do Workspace (.json)",
  "backup.exporting": "Preparando backup...",
  "backup.exportSuccess": "Backup do workspace baixado.",
  "backup.exportError":
    "Não foi possível exportar o backup do workspace. Tente novamente.",
  "backup.importDesc":
    "Selecione um arquivo de backup do CareerGraph (.json, máx. 25 MB). Os fatos RAG serão reindexados localmente de forma automática.",
  "backup.importModeLabel": "Modo de Importação",
  "backup.importModeMerge": "Mesclar com os dados atuais",
  "backup.importModeReplace": "Substituir workspace atual",
  "backup.importFileLabel": "Arquivo de Backup (.json)",
  "backup.importSelectFile": "Escolher arquivo .json de backup",
  "backup.importEncryptedBadge":
    "Chaves de API LLM e roteamento criptografados detectados neste backup",
  "backup.importPassphraseLabel":
    "Senha do Backup (obrigatória para descriptografar as chaves)",
  "backup.importPassphrasePlaceholder":
    "Digite a senha usada na exportação deste backup...",
  "backup.importPassphraseRequired":
    "Este backup inclui chaves de API criptografadas. Informe a senha do backup para restaurar.",
  "backup.importInvalidPassphrase":
    "Senha do backup incorreta.\nNão foi possível descriptografar as chaves de API e o roteamento.",
  "backup.importBtn": "Importar Backup do Workspace",
  "backup.importing": "Importando e reindexando...",
  "backup.importSuccessReloading":
    "Workspace restaurado ({jobs} vaga(s), {facts} fato(s), {chats} conversa(s)). Atualizando página...",
  "backup.importInvalidFile":
    "Escolha um arquivo JSON de backup válido do CareerGraph.",
  "backup.importTooLarge": "O arquivo de backup ultrapassa o limite de 25 MB.",
  "backup.importError":
    "Não foi possível importar o backup. Verifique o formato do arquivo e tente novamente.",

  // Modal de Reset Seletivo e Completo
  "reset.modalTitle": "Reset Seletivo e Completo",
  "reset.modalSubtitle":
    "Escolha exatamente o que apagar desta máquina. Os itens marcados serão excluídos permanentemente.",
  "reset.backupShortcut":
    "Precisa salvar seus dados antes? Exporte um backup do workspace",
  "reset.previewError": "Não foi possível carregar as contagens atuais.",
  "reset.selectAllLabel": "Selecionar Tudo (Reset Completo)",
  "reset.selectAllHint":
    "Apaga todos os dados do banco local, chaves do cofre e preferências do navegador.",
  "reset.cat.base_cv.title": "Currículo Base e Progresso do Setup",
  "reset.cat.base_cv.desc":
    "Remove o Currículo Base enviado e reinicia o progresso do onboarding.",
  "reset.cat.base_cv.countPresent": "1 Currículo Base salvo",
  "reset.cat.base_cv.countEmpty": "Nenhum Currículo Base salvo",
  "reset.cat.rag_memory.title": "Memória de Carreira (RAG e Embeddings)",
  "reset.cat.rag_memory.desc":
    "Exclui todos os fatos verificados de carreira e o índice de busca local.",
  "reset.cat.rag_memory.count": "{count} fato(s)",
  "reset.cat.jobs_and_runs.title": "Vagas, Lotes, CVs Adaptados e Mensagens",
  "reset.cat.jobs_and_runs.desc":
    "Cancela lotes ativos e exclui vagas, currículos adaptados, rascunhos de abordagem e arquivos exportados.",
  "reset.cat.jobs_and_runs.count":
    "{jobs} vaga(s) · {runs} CV(s) adaptado(s) · {batches} lote(s)",
  "reset.cat.chat_and_coach.title":
    "Histórico do Chat de Carreira e Coach de Perfil",
  "reset.cat.chat_and_coach.desc":
    "Exclui todas as conversas do assistente, mensagens e sugestões contínuas de perfil.",
  "reset.cat.chat_and_coach.count":
    "{sessions} conversa(s) · {messages} mensagem(ns) · {suggestions} sugestão(ões)",
  "reset.cat.telemetry.title": "Logs de Telemetria de IA",
  "reset.cat.telemetry.desc":
    "Limpa os registros locais de tokens, latência e roteamento de provedores.",
  "reset.cat.telemetry.count": "{events} evento(s)",
  "reset.cat.llm_and_vault.title":
    "Chaves de API LLM, Senha do Cofre e Roteamento",
  "reset.cat.llm_and_vault.desc":
    "Apaga chaves criptografadas, rotas de modelos, senha do cofre e rotaciona o master.key.",
  "reset.cat.llm_and_vault.count": "{keys} chave(s) · {routes} rota(s)",
  "reset.cat.browser_preferences.title":
    "Preferências de Interface e Notificações Locais",
  "reset.cat.browser_preferences.desc":
    "Reinicia tema, idioma, regras padrão de adaptação e notificações salvas no navegador.",
  "reset.cat.browser_preferences.count": "Armazenamento local do navegador",
  "reset.warningSummary":
    "Esta ação exclui permanentemente as {count} categoria(s) selecionada(s) e não pode ser desfeita.",
  "reset.confirmLabel": "Digite RESET para confirmar",
  "reset.confirmPlaceholder": "RESET",
  "reset.submitBtn": "Resetar Selecionados Permanentemente ({count})",
  "reset.submittingBtn": "Resetando workspace...",
  "reset.errorSelectOne": "Selecione pelo menos uma categoria para resetar.",
  "reset.errorSubmit":
    "Falha ao executar o reset. Verifique os logs do backend e tente novamente.",

  // Modal Visualizador do Currículo Base
  "baseCvViewer.openBtn": "Visualizar CV",
  "baseCvViewer.modalTitle": "Currículo Base Ativo",
  "baseCvViewer.modalAria": "Visualizador do Currículo Base Ativo",
  "baseCvViewer.copyTextBtn": "Copiar Texto",
  "baseCvViewer.copiedToast": "Texto do Currículo Base copiado.",
  "baseCvViewer.copyErrorToast":
    "Não foi possível copiar o texto do Currículo Base.",
  "baseCvViewer.loadError":
    "Não foi possível carregar o texto do Currículo Base ativo.",
  "baseCvViewer.notFound": "Nenhum Currículo Base ativo foi salvo ainda.",
  "baseCvViewer.emptyText":
    "Nenhum texto extraído está disponível para este Currículo Base.",
  "baseCvViewer.extractedTextLabel": "Texto Extraído do Currículo",
  "baseCvViewer.filenameLabel": "Arquivo",
  "baseCvViewer.languageLabel": "Idioma",
  "baseCvViewer.sizeLabel": "Tamanho",
  "baseCvViewer.uploadedLabel": "Enviado em",
};

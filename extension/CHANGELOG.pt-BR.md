[English](./CHANGELOG.md) | [Português](./CHANGELOG.pt-BR.md)

# Histórico de Versões da Extensão do Navegador

Todas as mudanças relevantes da extensão Manifest V3 **CareerGraph: 1-Click Job Capture** (`extension/`) ficam registradas aqui em ordem cronológica reversa.
A extensão segue [Versionamento Semântico](https://semver.org/lang/pt-BR/) em uma trilha independente da aplicação principal do CareerGraph.

## [v1.1.0] - 2027-01-02

### Adicionado
- Adicionada autodescoberta de porta local em `localhost` (`3000..3020`) via `/api/backend/api/v1/health` validando `environment === "production"`, com cache da última porta ativa em `localStorage` e redescoberta automática ao salvar caso a porta tenha mudado.
- Atualizados o rodapé, as mensagens de status e o botão `Abrir no CareerGraph` no popup para refletir dinamicamente a porta descoberta.

### Alterado
- Atualizados `host_permissions`, `content_scripts.matches` e a consulta de abas do `background.js` para `http://localhost/*` e `http://127.0.0.1/*`, mantendo privilégio mínimo (`activeTab` + `scripting`) e zero URLs remotas.

## [v1.0.0] - 2026-12-31

### Adicionado
- Publicada a documentação bilíngue da extensão ([README.md](./README.md) e [README.pt-BR.md](./README.pt-BR.md)) e este changelog bilíngue dedicado ([CHANGELOG.md](./CHANGELOG.md) e [CHANGELOG.pt-BR.md](./CHANGELOG.pt-BR.md)).
- Adicionadas checagens automatizadas de paridade de versão da extensão em `backend/tests/test_version_parity_and_governance.py`, validando `manifest.json`, `localhost_bridge.js` e constantes do backend/frontend de forma independente da versão do aplicativo principal.

### Alterado
- Promovida a extensão de Produção para Disponibilidade Geral `v1.0.0` (`manifest.json` e fallback do `localhost_bridge.js`), alinhada ao lançamento público MIT do CareerGraph.
- Validada a compatibilidade com a nova guarda CSRF de `Origin` no backend e proxy Next.js (`chrome-extension://` e `moz-extension://` permitidos para captura local).

## [v0.2.3.1] - 2026-12-31

### Adicionado
- Adicionado `background.js` (`chrome.runtime.onInstalled`) para reinjetar `localhost_bridge.js` automaticamente nas abas abertas de `http://localhost:3000` após recarregar a extensão, mantendo `/addon` e o Sino de Notificações sincronizados sem polling.
- Adicionados tema Claro/Escuro persistido e troca ao vivo de idioma (`EN` / `PT-BR`) no popup.
- Adicionado o pacote de ícones PNG `i5` do CareerGraph (`16`, `32`, `48` e `128px`) validado no CI.

### Alterado
- Revisados os textos do popup em inglês e português do Brasil para remover jargões técnicos internos e ampliar os rótulos de metadados em PT-BR.

## [v0.1.0] - 2026-12-16

### Adicionado
- Primeira versão sem build da extensão local Manifest V3 (apenas `activeTab` e `scripting`; `host_permissions` restritas a `http://localhost:3000/*` e `http://127.0.0.1:3000/*`).
- Campos editáveis de Cargo, Empresa e Local no popup com extração multiportal (JSON-LD, Schema.org Microdata, Next.js `__NEXT_DATA__`, detecção de iframes ATS incorporados e painéis divididos) validada em 12 portais de vagas.

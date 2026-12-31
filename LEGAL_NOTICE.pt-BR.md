[English](./LEGAL_NOTICE.md) | [Português](./LEGAL_NOTICE.pt-BR.md)

# Aviso Legal, Isenção de Responsabilidade e Privacidade (`CareerGraph`)

Este aviso complementa a [Licença MIT](./LICENSE) oficial para usuários públicos do `CareerGraph` (incluindo a aplicação Web, a API backend, as imagens Docker e a extensão Manifest V3). Ele não altera nem restringe as permissões concedidas pelo texto padrão da Licença MIT.

## 1. Distribuição Gratuita e Voluntária (Sem Garantia, SLA ou Relação de Consumo)
O `CareerGraph` é disponibilizado gratuitamente e de forma voluntária como uma aplicação open-source auto-hospedada. O software é fornecido "COMO ESTÁ" (*AS IS*) nos termos da [Licença MIT](./LICENSE), sem vínculo comercial, contrato de suporte, SLA ou garantia expressa ou implícita.

Caso você implante, hospede ou incorpore o `CareerGraph` em produtos comerciais ou serviços voltados a consumidores finais (incluindo sob o Código de Defesa do Consumidor, Lei nº 8.078/1990, ou legislações equivalentes), você atua como único fornecedor e assume integralmente a responsabilidade perante seus clientes e usuários finais.

## 2. Responsabilidade Exclusiva por Conteúdo Gerado com IA
O `CareerGraph` utiliza modelos de linguagem para sugerir adaptações de currículo, cartas de apresentação, mensagens a recrutadores e melhorias de perfil. Mesmo com checagens rígidas contra alucinações, modelos de IA podem cometer erros, interpretar requisitos de forma imprecisa ou gerar trechos que exigem revisão humana.

Você é o único responsável por:
- Revisar e confirmar a veracidade de cada currículo, carta de apresentação, mensagem ao recrutador e ajuste de perfil antes de enviar a qualquer empresa ou plataforma.
- Compreender que o `CareerGraph` não garante entrevistas, pontuações em sistemas ATS ou aprovações em processos seletivos.

## 3. Privacidade e Proteção de Dados (LGPD e GDPR)
O `CareerGraph` foi projetado como uma aplicação local-first executada na sua própria máquina:

| Aspecto | Comportamento |
| :--- | :--- |
| Zero telemetria do autor | O autor não coleta analytics, métricas de uso ou qualquer dado pessoal da sua instância. |
| Armazenamento local e exclusão | Seu Currículo Base, fatos da memória de carreira, vagas capturadas, arquivos gerados, histórico de conversas, telemetria de execução de IA e chaves de API criptografadas permanecem nos volumes Docker locais do seu computador. Você pode exportar ou apagar permanentemente qualquer categoria a qualquer momento pela gaveta de Perfil (`Backup e Restauração` e `Reset`). |
| Envio a provedores de LLM em nuvem | Quando você configura uma chave de API de provedor em nuvem (como Google Gemini, OpenAI, Anthropic Claude, Azure OpenAI ou GitHub Models), os prompts com fatos do currículo e descrições de vagas são enviados diretamente do seu container local para o provedor escolhido, sujeitos à política de privacidade e aos termos de uso desse provedor. Para manter 100% do processamento offline na sua máquina, utilize o **Ollama** local. |
| Verificação opcional no GitHub | Por padrão, o CareerGraph faz uma consulta somente leitura à API pública do GitHub para verificar se existe uma nova tag de versão (nenhum dado pessoal ou identificador da máquina é enviado). Você pode desativar essa verificação a qualquer momento na interface ou com `UPDATE_CHECK_ENABLED=false`. |
| Papel de Controlador | Ao executar o CareerGraph localmente com seus próprios dados, você tem controle integral dos arquivos armazenados. Caso utilize o software para tratar dados pessoais de terceiros, você permanece como único responsável na condição de Controlador ou Operador perante a LGPD (Lei nº 13.709/2018), a GDPR e demais normas aplicáveis. |

## 4. Política de Privacidade da Extensão do Navegador (`extension/`)
A extensão local Manifest V3 solicita apenas as permissões `activeTab` e `scripting`, com `host_permissions` e `content_scripts` restritos estritamente a `http://localhost:3000/*` e `http://127.0.0.1:3000/*` (`:3001` em `extension-development/`).

- A extensão lê o texto visível da vaga e a URL da aba **apenas quando você clica no ícone da barra**.
- Os dados capturados são enviados exclusivamente para a sua instância local do CareerGraph (`localhost`).
- A extensão nunca lê cookies, tokens de sessão, senhas ou histórico de navegação, e nunca faz requisições a servidores remotos.

## 5. Captura Ética de Vagas, Termos de Terceiros e Marcas
O `CareerGraph` nunca armazena credenciais de portais de vagas, nunca automatiza logins e nunca burla CAPTCHAs ou proteções anti-bot. Você é o único responsável por respeitar os Termos de Uso de qualquer portal de vagas ou API de terceiros que utilizar.

O `CareerGraph` é um projeto open-source independente, sem afiliação, endosso ou patrocínio de LinkedIn, Indeed, Glassdoor, Gupy, Workday, Greenhouse, Lever, Ashby, SmartRecruiters, BambooHR, iCIMS, Google, OpenAI, Anthropic, GitHub, Docker ou de qualquer outro terceiro mencionado na documentação. Todas as marcas pertencem aos seus respectivos titulares. Consulte [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) para atribuições de código aberto.

## 6. Governança do Repositório Oficial
Qualquer pessoa pode usar, copiar, estudar, modificar e fazer fork deste repositório livremente nos termos da [Licença MIT](./LICENSE). As permissões de escrita e merge no repositório oficial permanecem exclusivamente sob controle do autor (consulte [CONTRIBUTING.md](./CONTRIBUTING.md)).

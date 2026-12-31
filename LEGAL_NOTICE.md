[English](./LEGAL_NOTICE.md) | [Português](./LEGAL_NOTICE.pt-BR.md)

# Legal Notice, Disclaimers & Privacy (`CareerGraph`)

This notice supplements the official [MIT License](./LICENSE) for public users of `CareerGraph` (including the Web application, backend API, Docker images, and Manifest V3 browser extension). It does not modify or restrict any permissions granted by the MIT License.

## 1. Free, Volunteer Open-Source Distribution (No Warranty or SLA)
`CareerGraph` is published free of charge as a voluntary, open-source self-hosted application. It is provided strictly "AS IS" under the [MIT License](./LICENSE), with no commercial relationship, service-level agreement (SLA), maintenance obligation, or express or implied warranty.

If you deploy, host, or incorporate `CareerGraph` into a commercial product or consumer-facing service (including under Brazilian Consumer Protection Law, Lei n. 8.078/1990, or equivalent laws in your jurisdiction), you act as the sole provider and assume full legal responsibility toward your own customers and end users.

## 2. User Responsibility for AI-Generated Career Content
`CareerGraph` uses large language models to draft tailored resumes, cover letters, recruiter messages, and profile suggestions. Even with strict grounding and anti-hallucination checks, AI models can make mistakes, misinterpret job requirements, or produce phrasing that requires human review.

You are solely responsible for:
- Reviewing and verifying every tailored resume, cover letter, recruiter message, and profile update for factual accuracy before submitting it to any employer or platform.
- Understanding that `CareerGraph` does not guarantee interviews, ATS scores, or hiring outcomes.

## 3. Privacy & Data Protection (LGPD / GDPR)
`CareerGraph` is designed as a local-first application running on your own machine:

| Aspect | Behavior |
| :--- | :--- |
| Zero author telemetry | The author collects zero analytics, zero usage metrics, and zero personal data from your instance. |
| Local storage & erasure | Your Base CV, career memory facts, captured job postings, generated documents, chat history, AI execution telemetry, and encrypted API keys stay inside local Docker volumes on your computer. You can export or permanently delete any category at any time from the Profile drawer (`Backup & Restore` and `Hard Reset`). |
| Cloud LLM provider transmission | When you configure a cloud LLM provider API key (such as Google Gemini, OpenAI, Anthropic Claude, Azure OpenAI, or GitHub Models), prompts containing relevant resume facts and job descriptions are sent directly from your local container to the provider you chose, subject to that provider's own privacy policy and terms of service. To keep 100% of processing offline on your computer, use local **Ollama**. |
| Optional GitHub update checks | By default, CareerGraph makes a read-only request to the public GitHub API to check whether a newer release tag exists (zero personal data or instance identifiers are sent). You can disable this check anytime via the UI toggle or `UPDATE_CHECK_ENABLED=false`. |
| Data Controller role | When you run CareerGraph locally on your own data, you control all stored files. If you process third-party personal data with this software, you remain solely responsible as Data Controller or Operator under Brazil's LGPD (Lei n. 13.709/2018), the EU GDPR, and any applicable privacy regulations. |

## 4. Browser Extension Privacy Policy (`extension/`)
The local Manifest V3 browser extension requests only `activeTab` and `scripting` permissions, with `host_permissions` and `content_scripts` restricted strictly to `http://localhost:3000/*` and `http://127.0.0.1:3000/*` (`:3001` for `extension-development/`).

- The extension reads visible job posting text and the page URL **only when you click the toolbar icon**.
- It sends captured data exclusively to your local CareerGraph instance (`localhost`).
- It never reads browser cookies, session tokens, passwords, or browsing history, and never contacts remote servers.

## 5. Ethical Job Capture, Third-Party Terms & Trademarks
`CareerGraph` never stores third-party job portal credentials, never automates logins, and never bypasses CAPTCHAs or anti-bot walls. You are solely responsible for complying with the Terms of Service of any job board or third-party API you interact with.

`CareerGraph` is an independent open-source project. It is not affiliated with, endorsed by, or sponsored by LinkedIn, Indeed, Glassdoor, Gupy, Workday, Greenhouse, Lever, Ashby, SmartRecruiters, BambooHR, iCIMS, Google, OpenAI, Anthropic, GitHub, Docker, or any other third party mentioned in the documentation. All trademarks belong to their respective owners. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for open-source attributions.

## 6. Official Repository Governance
Anyone may freely use, copy, modify, and fork this repository under the [MIT License](./LICENSE). Write access and merge control over the official upstream repository remain exclusively with the author (see [CONTRIBUTING.md](./CONTRIBUTING.md)).

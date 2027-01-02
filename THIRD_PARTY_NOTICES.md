# Third-Party Notices & Open-Source Attributions

`CareerGraph` is original open-source work released under the [MIT License](./LICENSE) (`Copyright (c) 2026 Lucas Souza`). The application and its multi-architecture container images (`ghcr.io/lucashsouza7/career-graph-backend` and `ghcr.io/lucashsouza7/career-graph-frontend`) incorporate or depend on the free and open-source software components listed below. All copyrights and trademarks belong to their respective owners.

## 1. Weak-Copyleft & Attribution-Required Runtime Components

The components below are unmodified open-source libraries dynamically loaded or packaged in container images. Source code and license texts are available from their respective upstream repositories:

| Component | License | Role & Distribution Context | Upstream Source |
| :--- | :--- | :--- | :--- |
| `psycopg`, `psycopg-binary`, `psycopg-pool` | `LGPL-3.0-only` | PostgreSQL driver used by `langgraph-checkpoint-postgres` (`AsyncPostgresSaver`) in the backend runtime and container image. Dynamically imported unmodified via standard Python packaging. | https://github.com/psycopg/psycopg |
| `pyphen` | `GPL-2.0-or-later OR LGPL-2.1-or-later OR MPL-1.1` | Hyphenation library (transitive dependency of `WeasyPrint`, used under `LGPL-2.1-or-later` / `MPL-1.1`). | https://github.com/Kozea/Pyphen |
| `libpango`, `libcairo`, `libgdk-pixbuf` (Debian) | `LGPL-2.1-or-later` | System rendering libraries installed from Debian repositories inside `backend/Dockerfile` for `WeasyPrint` PDF export. | https://www.debian.org/ |
| `@img/sharp-libvips` (`sharp` / `libvips`) | `LGPL-3.0-or-later` | Transitive Next.js image dependency packaged inside the frontend standalone container runtime. | https://github.com/lovell/sharp-libvips |
| `certifi`, `tqdm`, `meteorjson` | `MPL-2.0` (`tqdm`: `MPL-2.0 AND MIT`) | Root CA bundle, progress utilities, and JSON helpers (Python dependencies). | https://github.com/certifi/python-certifi |
| `@vercel/og`, `lightningcss`, `axe-core` (dev) | `MPL-2.0` | Transitive Next.js, Tailwind CSS v4 (CSS engine), and ESLint accessibility dependencies. | https://github.com/parcel-bundler/lightningcss |
| `caniuse-lite` | `CC-BY-4.0` | Browser compatibility dataset used by PostCSS / Autoprefixer during frontend builds. | https://github.com/browserslist/caniuse-lite |

## 2. Core Permissive Open-Source Stack

| Component | License | Role in CareerGraph | Upstream Source |
| :--- | :--- | :--- | :--- |
| `FastAPI`, `Uvicorn`, `SQLAlchemy`, `Alembic`, `Pydantic` | `MIT` / `BSD-3-Clause` | Async Python REST/SSE backend API, ORM, migrations, and schema validation. | https://github.com/fastapi/fastapi |
| `asyncpg` | `Apache-2.0` | Async PostgreSQL driver for SQLAlchemy. | https://github.com/MagicStack/asyncpg |
| `LangChain` (`langchain-core`, `-google-genai`, `-openai`, `-anthropic`, `-ollama`) & `LangGraph` (`langgraph`, `langgraph-checkpoint-postgres`) | `MIT` | Multi-LLM provider abstraction and stateful multi-agent workflow orchestration. | https://github.com/langchain-ai/langgraph |
| `PostgreSQL` & `pgvector` (`pgvector/pgvector:pg16`, `pgvector-python`) | `PostgreSQL License` / `MIT` | Relational storage and 384-dimensional HNSW vector search. | https://github.com/pgvector/pgvector |
| `fastembed`, `onnxruntime`, `py_rust_stemmers` | `Apache-2.0` / `MIT` | Local CPU multilingual ONNX embeddings without external API keys. | https://github.com/qdrant/fastembed |
| `paraphrase-multilingual-MiniLM-L12-v2` (ONNX model) | `Apache-2.0` | Cross-lingual (EN/PT-BR) sentence embedding model cached locally at runtime. | https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 |
| `httpx`, `beautifulsoup4`, `trafilatura`, `langdetect` | `BSD-3-Clause` / `MIT` / `Apache-2.0` | Ethical public job URL extraction, HTML parsing, and language detection. | https://github.com/adbar/trafilatura |
| `Playwright` & `Chromium` | `Apache-2.0` / `BSD-3-Clause` | Headless browser fallback behind CareerGraph's IP-pinning SSRF proxy. | https://github.com/microsoft/playwright |
| `WeasyPrint`, `Jinja2`, `python-docx`, `pdfplumber`, `fonts-dejavu-core` | `BSD-3-Clause` / `MIT` / `Bitstream Vera` | ATS-safe single-column PDF/DOCX rendering and PDF round-trip text verification. | https://github.com/Kozea/WeasyPrint |
| `cryptography`, `argon2-cffi` | `Apache-2.0 OR BSD-3-Clause` / `MIT` | Local AES-256-GCM encryption vault and Argon2id key derivation. | https://github.com/pyca/cryptography |
| `Next.js`, `React`, `TypeScript`, `Tailwind CSS`, `Lucide Icons` | `MIT` / `Apache-2.0` / `ISC` | Responsive bilingual (`EN` / `PT-BR`) Light/Dark Web UI. | https://github.com/vercel/next.js |
| `uv`, `Ruff`, `pytest`, `pnpm`, `gitleaks/gitleaks-action` | `MIT` / `Apache-2.0` | Packaging, linting, testing, and CI secret scanning. | https://github.com/astral-sh/uv |

## 3. Workflow & Design Methodology Credits

- Built and governed with [Dev Factory](https://github.com/lucashsouza7/dev-factory) (`MIT License`), including its humanizer writing linter, SVG safety linter, and public-repo privacy hygiene workflow.
- Architecture and workflow diagrams in `docs/assets/` were authored in GitHub-safe SVG format inspired by [tt-a1i/archify](https://github.com/tt-a1i/archify) (`MIT License`).

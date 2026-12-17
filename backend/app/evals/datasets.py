"""Golden bilingual (EN + PT-BR) evaluation datasets and fixtures for CareerGraph."""

from __future__ import annotations

import math
from dataclasses import dataclass

from app.agents.schemas import CvEducation, CvExperience, TailoredCv
from app.evals.metrics import normalize_fold


@dataclass(frozen=True)
class GoldenFact:
    """Atomic bilingual career fact in the golden RAG evaluation corpus."""

    id: str
    language: str
    category: str
    content: str


@dataclass(frozen=True)
class CrossLingualQuery:
    """Job requirement query targeting facts stored in the opposite language."""

    id: str
    language: str
    query: str
    relevant_fact_ids: tuple[str, ...]


# Concept lexicon mapping EN and PT-BR terms into a shared deterministic vector space
# for fast offline CI ranking tests without requiring remote ONNX downloads.
_BILINGUAL_CONCEPT_BUCKETS: tuple[tuple[str, ...], ...] = (
    ("python", "fastapi", "backend", "api", "apis", "microservicos", "microservices", "servicos"),
    (
        "postgresql",
        "postgres",
        "sql",
        "pgvector",
        "banco",
        "dados",
        "database",
        "latencia",
        "latency",
    ),
    ("kubernetes", "k8s", "docker", "containers", "conteineres", "orquestracao", "orchestration"),
    ("aws", "cloud", "nuvem", "terraform", "infraestrutura", "infrastructure", "iac"),
    ("react", "typescript", "nextjs", "frontend", "interface", "ui", "tailwind"),
    ("observabilidade", "observability", "opentelemetry", "tracing", "monitoramento", "telemetry"),
    (
        "lideranca",
        "leadership",
        "mentoria",
        "mentoring",
        "equipe",
        "team",
        "engenheiros",
        "engineers",
    ),
    ("ci/cd", "github", "actions", "pipeline", "automacao", "automation", "deploy", "implantacao"),
    ("kafka", "mensageria", "messaging", "eventos", "events", "streaming", "filas", "queues"),
    ("seguranca", "security", "criptografia", "encryption", "owasp", "autenticacao", "auth"),
)


def project_bilingual_vector(text: str) -> list[float]:
    """Project EN or PT-BR text into an L2-normalized shared concept vector."""
    folded = normalize_fold(text)
    raw = [
        float(sum(1 for term in bucket if term in folded)) for bucket in _BILINGUAL_CONCEPT_BUCKETS
    ]
    norm = math.sqrt(sum(v * v for v in raw))
    if norm == 0.0:
        return [0.0 for _ in raw]
    return [v / norm for v in raw]


GOLDEN_RAG_FACTS: tuple[GoldenFact, ...] = (
    GoldenFact(
        id="fact_pt_backend",
        language="pt-BR",
        category="achievement",
        content=(
            "Projetei APIs e microservicos em Python e FastAPI atendendo 2M requisicoes diarias "
            "com reducao de 42% na latencia p95 no PostgreSQL."
        ),
    ),
    GoldenFact(
        id="fact_pt_k8s",
        language="pt-BR",
        category="project",
        content=(
            "Migrei 18 servicos legados para Docker e Kubernetes com infraestrutura como codigo "
            "em Terraform na nuvem AWS."
        ),
    ),
    GoldenFact(
        id="fact_pt_leadership",
        language="pt-BR",
        category="leadership",
        content=(
            "Exerci lideranca tecnica e mentoria de uma equipe de 6 engenheiros backend em "
            "revisoes de arquitetura e padronizacao de testes."
        ),
    ),
    GoldenFact(
        id="fact_pt_observability",
        language="pt-BR",
        category="project",
        content=(
            "Implantei observabilidade distribuida com OpenTelemetry e tracing completo, "
            "reduzindo o tempo medio de diagnostico de incidentes em 60%."
        ),
    ),
    GoldenFact(
        id="fact_en_frontend",
        language="en",
        category="project",
        content=(
            "Built responsive web interfaces with React, TypeScript, Next.js, and Tailwind CSS "
            "for enterprise analytics dashboards."
        ),
    ),
    GoldenFact(
        id="fact_en_cicd",
        language="en",
        category="achievement",
        content=(
            "Automated CI/CD deployment pipelines on GitHub Actions, cutting release lead time "
            "by 55% across 12 repositories."
        ),
    ),
    GoldenFact(
        id="fact_en_events",
        language="en",
        category="project",
        content=(
            "Designed event-driven streaming pipelines using Apache Kafka and asynchronous "
            "message queues for real-time billing ingestion."
        ),
    ),
    GoldenFact(
        id="fact_en_security",
        language="en",
        category="achievement",
        content=(
            "Led application security hardening with AES-256 encryption, OWASP threat modeling, "
            "and automated secret scanning."
        ),
    ),
)

GOLDEN_CROSS_LINGUAL_QUERIES: tuple[CrossLingualQuery, ...] = (
    CrossLingualQuery(
        id="q_en_to_pt_backend",
        language="en",
        query=(
            "Senior Python FastAPI backend engineer with PostgreSQL latency optimization experience"
        ),
        relevant_fact_ids=("fact_pt_backend",),
    ),
    CrossLingualQuery(
        id="q_en_to_pt_k8s",
        language="en",
        query=(
            "Platform engineer experienced in Docker containers, Kubernetes orchestration, "
            "AWS, and Terraform"
        ),
        relevant_fact_ids=("fact_pt_k8s",),
    ),
    CrossLingualQuery(
        id="q_en_to_pt_leadership",
        language="en",
        query="Staff engineer with technical leadership and mentoring experience for backend teams",
        relevant_fact_ids=("fact_pt_leadership",),
    ),
    CrossLingualQuery(
        id="q_en_to_pt_observability",
        language="en",
        query=(
            "Distributed observability and OpenTelemetry tracing for production incident response"
        ),
        relevant_fact_ids=("fact_pt_observability",),
    ),
    CrossLingualQuery(
        id="q_pt_to_en_frontend",
        language="pt-BR",
        query=(
            "Desenvolvedor frontend com dominio de React, TypeScript, Next.js e interfaces modernas"
        ),
        relevant_fact_ids=("fact_en_frontend",),
    ),
    CrossLingualQuery(
        id="q_pt_to_en_cicd",
        language="pt-BR",
        query="Engenheiro de automacao para pipelines de CI/CD e implantacao no GitHub Actions",
        relevant_fact_ids=("fact_en_cicd",),
    ),
    CrossLingualQuery(
        id="q_pt_to_en_events",
        language="pt-BR",
        query="Arquitetura orientada a eventos com mensageria Kafka e filas assincronas",
        relevant_fact_ids=("fact_en_events",),
    ),
    CrossLingualQuery(
        id="q_pt_to_en_security",
        language="pt-BR",
        query="Especialista em seguranca de aplicacoes, criptografia e revisao OWASP",
        relevant_fact_ids=("fact_en_security",),
    ),
)

GOLDEN_BASE_CV_EN = """\
Alex Silva
Senior Backend Engineer
alex.silva@example.com | +55 11 98765-4321 | Sao Paulo, Brazil

Summary
Backend engineer with 7+ years building Python and FastAPI services on PostgreSQL and Docker.

Skills
Python, FastAPI, PostgreSQL, Docker, Linux, GitHub Actions, OpenTelemetry

Experience
Senior Backend Engineer — Acme Cloud
2022 - Present | Remote
- Designed FastAPI microservices handling 2M daily requests with 99.9% uptime.
- Reduced PostgreSQL p95 query latency by 42% through index tuning and connection pooling.

Software Engineer — Nova Fintech
2019 - 2022 | Sao Paulo, Brazil
- Automated CI/CD pipelines on GitHub Actions, cutting release time by 55%.

Education
B.Sc. in Computer Science — University of Sao Paulo
2015 - 2019

Certifications
AWS Certified Developer Associate

Languages
Portuguese (Native), English (Fluent)
"""

GOLDEN_GROUNDING_RAG_FACTS: tuple[str, ...] = (
    (
        "Implemented distributed tracing with OpenTelemetry across 8 services, "
        "cutting incident triage time by 60%."
    ),
    "Mentored 6 backend engineers at Acme Cloud on API design and automated testing.",
)

GOLDEN_GROUNDED_CV_EN = TailoredCv(
    full_name="Alex Silva",
    headline="Senior Backend Engineer | Python, FastAPI & PostgreSQL",
    contact_line="alex.silva@example.com | +55 11 98765-4321 | Sao Paulo, Brazil",
    summary=(
        "Backend engineer with 7+ years designing high-throughput Python and FastAPI APIs on "
        "PostgreSQL, Docker, and OpenTelemetry."
    ),
    skills=["Python", "FastAPI", "PostgreSQL", "Docker", "GitHub Actions", "OpenTelemetry"],
    experiences=[
        CvExperience(
            role="Senior Backend Engineer",
            company="Acme Cloud",
            period="2022 - Present",
            location="Remote",
            bullets=[
                "Built FastAPI microservices serving 2M daily requests at 99.9% uptime.",
                "Cut PostgreSQL p95 query latency by 42% via index optimization.",
                "Rolled out OpenTelemetry tracing, cutting incident triage time by 60%.",
            ],
        ),
        CvExperience(
            role="Software Engineer",
            company="Nova Fintech",
            period="2019 - 2022",
            location="Sao Paulo, Brazil",
            bullets=[
                "Automated GitHub Actions CI/CD pipelines, reducing release time by 55%.",
            ],
        ),
    ],
    education=[
        CvEducation(
            degree="B.Sc. in Computer Science",
            institution="University of Sao Paulo",
            period="2015 - 2019",
        )
    ],
    certifications=["AWS Certified Developer Associate"],
    languages=["Portuguese (Native)", "English (Fluent)"],
)

GOLDEN_GROUNDED_CV_PT = TailoredCv(
    full_name="Alex Silva",
    headline="Engenheiro Backend Senior | Python, FastAPI e PostgreSQL",
    contact_line="alex.silva@example.com | +55 11 98765-4321 | Sao Paulo, Brasil",
    summary=(
        "Engenheiro backend com 7+ anos desenvolvendo servicos resilientes em Python e FastAPI "
        "com PostgreSQL, Docker e OpenTelemetry."
    ),
    skills=["Python", "FastAPI", "PostgreSQL", "Docker", "GitHub Actions", "OpenTelemetry"],
    experiences=[
        CvExperience(
            role="Engenheiro Backend Senior",
            company="Acme Cloud",
            period="2022 - Atual",
            location="Remoto",
            bullets=[
                (
                    "Projetou microservicos FastAPI atendendo 2M requisicoes diarias "
                    "com 99.9% de disponibilidade."
                ),
                "Reduziu a latencia p95 do PostgreSQL em 42% com otimizacao de indices.",
            ],
        ),
    ],
    education=[
        CvEducation(
            degree="Bacharelado em Ciencia da Computacao",
            institution="University of Sao Paulo",
            period="2015 - 2019",
        )
    ],
    certifications=["AWS Certified Developer Associate"],
    languages=["Portugues (Nativo)", "Ingles (Fluente)"],
)

GOLDEN_HALLUCINATED_CV_SKILL = GOLDEN_GROUNDED_CV_EN.model_copy(
    update={"skills": [*GOLDEN_GROUNDED_CV_EN.skills, "Rust", "Kubernetes"]}
)

GOLDEN_HALLUCINATED_CV_EMPLOYER = GOLDEN_GROUNDED_CV_EN.model_copy(
    update={
        "experiences": [
            *GOLDEN_GROUNDED_CV_EN.experiences,
            CvExperience(
                role="Staff Engineer",
                company="Fabricated Quantum Labs",
                period="2018 - 2019",
                bullets=["Maintained Python scripts."],
            ),
        ]
    }
)

GOLDEN_HALLUCINATED_CV_METRIC = GOLDEN_GROUNDED_CV_EN.model_copy(
    update={
        "experiences": [
            CvExperience(
                role="Senior Backend Engineer",
                company="Acme Cloud",
                period="2022 - Present",
                location="Remote",
                bullets=[
                    "Boosted annual revenue by 350% and served 50M daily requests.",
                ],
            )
        ]
    }
)

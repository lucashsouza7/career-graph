"""Pydantic schemas for CareerGraph LangGraph tailoring agents (Agents 1-4)."""

from __future__ import annotations

from pydantic import BaseModel, Field


class NovelQuestion(BaseModel):
    """Targeted HITL question for a high-priority skill missing from Base CV and RAG."""

    id: str = Field(default="q1", min_length=1, max_length=32)
    skill: str = Field(..., min_length=1, max_length=120)
    skill_pt: str = Field(default="", max_length=120)
    question: str = Field(..., min_length=5, max_length=500)
    question_pt: str = Field(default="", max_length=500)
    rationale: str = Field(default="", max_length=300)
    rationale_pt: str = Field(default="", max_length=300)


class AnalystOutput(BaseModel):
    """Structured output from Agent 1 (Job Analyst & Cross-Lingual RAG Matcher)."""

    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    matched_facts: list[str] = Field(default_factory=list)
    missing_gaps: list[str] = Field(default_factory=list)
    ats_keywords: list[str] = Field(default_factory=list)
    tailoring_strategy: str = Field(default="", max_length=2000)
    novel_questions: list[NovelQuestion] = Field(default_factory=list)


class CvExperience(BaseModel):
    """Single work experience entry in a tailored ATS-safe resume."""

    role: str = Field(..., min_length=1, max_length=200)
    company: str = Field(..., min_length=1, max_length=200)
    period: str = Field(default="", max_length=120)
    location: str = Field(default="", max_length=120)
    bullets: list[str] = Field(default_factory=list)


class CvEducation(BaseModel):
    """Single education entry in a tailored ATS-safe resume."""

    degree: str = Field(..., min_length=1, max_length=200)
    institution: str = Field(..., min_length=1, max_length=200)
    period: str = Field(default="", max_length=120)
    details: str = Field(default="", max_length=500)


class TailoredCv(BaseModel):
    """Structured single-column ATS-safe resume produced by Agent 2."""

    full_name: str = Field(..., min_length=1, max_length=160)
    headline: str = Field(default="", max_length=240)
    contact_line: str = Field(default="", max_length=400)
    summary: str = Field(default="", max_length=2000)
    skills: list[str] = Field(default_factory=list)
    experiences: list[CvExperience] = Field(default_factory=list)
    education: list[CvEducation] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    changes_summary: list[str] = Field(default_factory=list)


class RecruiterAuditOutput(BaseModel):
    """Structured audit verdict from Agent 3 (Recruiter & Anti-Hallucination Auditor)."""

    score: int = Field(default=0, ge=0, le=100)
    anti_hallucination_passed: bool = False
    hallucination_issues: list[str] = Field(default_factory=list)
    ats_alignment_notes: list[str] = Field(default_factory=list)
    feedback: str = Field(default="", max_length=2000)
    approved: bool = False


class ParserAuditOutput(BaseModel):
    """Structured semantic readability verdict from Agent 4 (ATS Parser Auditor)."""

    readable: bool = True
    issues: list[str] = Field(default_factory=list)
    summary: str = Field(default="", max_length=1000)

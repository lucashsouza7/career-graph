"""Tier 1 offline eval: ATS PDF/DOCX/MD render and pdfplumber round-trip extraction."""

from __future__ import annotations

import pytest

from app.evals.datasets import GOLDEN_GROUNDED_CV_EN, GOLDEN_GROUNDED_CV_PT
from app.evals.metrics import evaluate_ats_roundtrip
from app.evals.runner import run_offline_evals
from app.export.renderer import render_and_audit_exports


@pytest.mark.eval
@pytest.mark.parametrize(
    ("cv", "target_language", "stem"),
    [
        (GOLDEN_GROUNDED_CV_EN, "en", "Eval_Alex_Silva_EN"),
        (GOLDEN_GROUNDED_CV_PT, "pt-BR", "Eval_Alex_Silva_PT"),
    ],
)
def test_ats_roundtrip_render_and_pdfplumber_extraction(
    cv: object,
    target_language: str,
    stem: str,
) -> None:
    """Render EN & PT-BR CVs and verify >= 95% ATS section coverage & contact preservation."""
    bundle = render_and_audit_exports(
        cv,  # type: ignore[arg-type]
        target_language=target_language,
        filename_stem=stem,
    )
    assert bundle.pdf_bytes.startswith(b"%PDF")
    assert bundle.docx_bytes.startswith(b"PK")
    assert len(bundle.markdown_text) > 100
    assert bundle.deterministic_passed is True, (
        f"Renderer audit issues: {bundle.deterministic_issues}"
    )

    report = evaluate_ats_roundtrip(
        cv,  # type: ignore[arg-type]
        bundle.parser_extracted_text,
        target_language=target_language,
    )
    assert report.section_coverage >= 0.95
    assert report.contact_preserved is True
    assert report.name_preserved is True
    assert report.has_replacement_chars is False
    assert report.passed is True


@pytest.mark.eval
def test_offline_eval_runner_passes_end_to_end() -> None:
    """Verify the CLI offline eval runner aggregates all Tier 1 suites with passed=True."""
    summary = run_offline_evals()
    assert summary["mode"] == "offline"
    assert summary["passed"] is True
    assert summary["suites"]["rag_cross_lingual"]["passed"] is True
    assert summary["suites"]["cv_grounding"]["passed"] is True
    assert summary["suites"]["ats_roundtrip"]["passed"] is True

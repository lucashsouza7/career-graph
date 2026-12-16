"""Pytest configuration ensuring tracing stays disabled during unit tests."""

from __future__ import annotations

import os


def pytest_configure() -> None:
    os.environ["OTEL_ENABLED"] = "false"

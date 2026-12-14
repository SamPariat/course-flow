# Copyright Semester Garden contributors
"""The test and tool containers must not run as root."""

import os


def test_tools_container_does_not_run_as_root() -> None:
    """``api-tools`` runs under your uid (or 10001), never uid 0."""
    assert os.geteuid() != 0
    assert os.getegid() != 0

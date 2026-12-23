"""The live branch must hold what main says, and never go backwards."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "publish_live.sh"


@pytest.fixture
def repo(tmp_path, monkeypatch):
    for who in ("AUTHOR", "COMMITTER"):
        monkeypatch.setenv(f"GIT_{who}_NAME", "test")
        monkeypatch.setenv(f"GIT_{who}_EMAIL", "test@example.org")
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", os.devnull)
    monkeypatch.delenv("LIVE_BRANCH", raising=False)
    origin, work = tmp_path / "origin.git", tmp_path / "work"
    subprocess.run(["git", "init", "-q", "--bare", origin], check=True)
    subprocess.run(["git", "init", "-q", "-b", "main", work], check=True)
    git(work, "remote", "add", "origin", str(origin))
    for name in ("web/page.tsx", ".github/workflows/ci.yml", "docs/a.md"):
        commit(work, name, "one")
    return work


def git(work: Path, *args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=work, text=True).strip()


def commit(work: Path, name: str, text: str) -> str:
    (work / name).parent.mkdir(parents=True, exist_ok=True)
    (work / name).write_text(text)
    git(work, "add", "--", name)
    git(work, "commit", "-qm", name)
    return git(work, "rev-parse", "HEAD")


def publish(work: Path, data: str) -> str:
    """Run the script as CI does, at HEAD; return the live branch's commit."""
    here = git(work, "rev-parse", "HEAD")
    shutil.rmtree(work / "publish", ignore_errors=True)
    (work / "publish/dist").mkdir(parents=True)
    (work / "publish/dist/manifest.json").write_text(data)
    subprocess.run([SCRIPT], cwd=work, check=True, capture_output=True)
    git(work, "reset", "-q", "--hard", here)
    git(work, "clean", "-fdxq")
    return git(work, "ls-remote", "origin", "refs/heads/live").split("\t")[0]


def test_live_holds_the_build_its_revision_and_no_workflows(repo):
    head = git(repo, "rev-parse", "HEAD")
    live = publish(repo, "one")
    assert git(repo, "show", f"{live}:web/source-revision.txt") == head
    assert git(repo, "show", f"{live}:publish/dist/manifest.json") == "one"
    files = git(repo, "ls-tree", "-r", "--name-only", live).splitlines()
    assert "web/page.tsx" in files
    assert not [f for f in files if f.startswith(".github")]
    # One commit, however many times it is published.
    commit(repo, "web/page.tsx", "two")
    live = publish(repo, "two")
    assert git(repo, "rev-list", "--count", live) == "1"
    assert git(repo, "show", f"{live}:publish/dist/manifest.json") == "two"


def test_a_change_the_site_is_not_made_from_publishes_nothing(repo):
    live = publish(repo, "one")
    commit(repo, "docs/a.md", "two")
    assert publish(repo, "one") == live


def test_an_older_run_finishing_late_does_not_undo_a_newer_one(repo):
    older = git(repo, "rev-parse", "HEAD")
    newer = commit(repo, "catalog/a.yml", "two")
    live = publish(repo, "newer")
    git(repo, "checkout", "-q", older)
    assert publish(repo, "older") == live
    assert git(repo, "show", f"{live}:web/source-revision.txt") == newer

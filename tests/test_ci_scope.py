"""Exercise the workflow's actual classifier against Git merge trees, without a network."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

import yaml

JOBS = yaml.safe_load(
    (Path(__file__).resolve().parents[1] / ".github/workflows/ci.yml").read_text()
)["jobs"]


class TestCiScope(unittest.TestCase):
    def test_required_checks(self):
        build = JOBS["build"]
        self.assertEqual(build["needs"], "scope")
        self.assertNotIn("if", build)
        self.assertNotIn("if", JOBS["web"])
        steps = {s.get("name"): s for s in build["steps"]}
        self.assertNotIn("if", steps["Check published output"])
        for name in (
            "Install dbt packages",
            "Ingest all sources",
            "dbt build",
            "Fold into revision history",
            "Python tests",
            "Export published tables",
            "Upload published data",
        ):
            self.assertEqual(steps[name]["if"], "needs.scope.outputs.frontend != 'true'")

    def test_merge_scope(self):
        script = next(s["run"] for s in JOBS["scope"]["steps"] if s.get("id") == "paths")
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, text=True).strip()

            git("init", "-q", "-b", "main")
            git("config", "user.email", "test@example.org")
            git("config", "user.name", "CI test")
            git("config", "commit.gpgsign", "false")
            (root / "web").mkdir()
            (root / "web/page.tsx").write_text("original")
            (root / "data.csv").write_text("source")
            git("add", ".")
            git("commit", "-qm", "base")
            base = git("rev-parse", "HEAD")
            (root / "web/page.tsx").write_text("changed")
            git("commit", "-qam", "profile")

            def check(expected, event="pull_request", *, wrong_base=False):
                head = git("rev-parse", "HEAD")
                merge = git("commit-tree", "HEAD^{tree}", "-p", base, "-p", head, "-m", "PR")
                git("checkout", "-q", "--detach", merge)
                output = root / ".git/output"
                output.write_text("")
                env = dict(
                    os.environ,
                    GITHUB_EVENT_NAME=event,
                    BASE=head if wrong_base else base,
                    HEAD_SHA=head,
                    GITHUB_OUTPUT=str(output),
                )
                subprocess.run(["bash", "-e", "-c", script], cwd=root, env=env, check=True)
                self.assertEqual(output.read_text().strip() == "frontend=true", expected)
                git("checkout", "-q", "--detach", head)

            check(True)
            check(False, "push")
            check(False, "workflow_dispatch")
            check(False, wrong_base=True)
            git("mv", "data.csv", "web/data.csv")
            git("commit", "-qm", "move data into web")
            check(False)
            git("checkout", "-q", "--detach", base)
            (root / "data.csv").write_text("updated")
            git("commit", "-qam", "data only")
            check(False)
            (root / "web/page.tsx").write_text("updated")
            git("commit", "-qam", "mixed")
            check(False)

    def test_production_may_stay_on_the_last_commit_that_changed_the_site(self):
        steps = JOBS["verify-production"]["steps"]
        script = next(s["run"] for s in steps if s.get("id") == "revisions")
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root, text=True).strip()

            def commit(path, *, merge=True):
                """Change one file on a branch and merge it, as a pull request does."""
                if merge:
                    git("checkout", "-qb", "topic")
                (root / path).parent.mkdir(parents=True, exist_ok=True)
                (root / path).write_text(git("rev-list", "--count", "--all"))
                git("add", ".")
                git("commit", "-qm", path)
                if merge:
                    git("checkout", "-q", "main")
                    git("merge", "-q", "--no-ff", "-m", f"merge {path}", "topic")
                    git("branch", "-qD", "topic")
                return git("rev-parse", "HEAD")

            def revisions():
                output = root / ".git/output"
                output.write_text("")
                env = dict(os.environ, GITHUB_OUTPUT=str(output))
                subprocess.run(["bash", "-e", "-c", script], cwd=root, env=env, check=True)
                return set(output.read_text().strip().removeprefix("list=").split())

            git("init", "-q", "-b", "main")
            git("config", "user.email", "test@example.org")
            git("config", "user.name", "CI test")
            git("config", "commit.gpgsign", "false")
            root_commit = commit("web/page.tsx", merge=False)
            self.assertEqual(revisions(), {root_commit})
            docs = commit("docs/note.md")
            self.assertEqual(revisions(), {root_commit, docs})
            for path in (
                "web/page.tsx",
                "publish/dist/observations.parquet",
                "quality/series.csv",
                "ingestion/snapshots/margins.json",
            ):
                site = commit(path)
                self.assertEqual(revisions(), {site})
            first = commit("transform/model.sql")
            second = commit("ingestion/run.py")
            self.assertEqual(revisions(), {site, first, second})

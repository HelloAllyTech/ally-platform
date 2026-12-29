import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "audit", Path(__file__).with_name("audit.py")
)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)

FINDING = {"severity": "High", "title": "A title", "file": "src/a.ts", "what": "w"}


class NpmTest(unittest.TestCase):
    def test_keeps_only_serious_packages_and_says_if_a_fix_breaks(self):
        got = audit.npm_packages(
            {
                "metadata": {"vulnerabilities": {"high": 1}},
                "vulnerabilities": {
                    "a": {"severity": "high", "fixAvailable": True},
                    "b": {"severity": "critical", "fixAvailable": False},
                    "c": {
                        "severity": "high",
                        "fixAvailable": {"name": "c", "isSemVerMajor": True},
                    },
                    "d": {"severity": "moderate", "fixAvailable": True},
                },
            }
        )
        self.assertEqual(
            [(p["name"], p["fix"]) for p in got],
            [("a", "available"), ("b", "none"), ("c", "breaking")],
        )

    def test_names_the_installed_version_and_the_advisory_behind_a_dependency(self):
        got = audit.npm_packages(
            {
                "metadata": {"vulnerabilities": {}},
                "vulnerabilities": {
                    "top": {"severity": "high", "via": ["deep"], "nodes": ["n/top"]},
                    "deep": {
                        "severity": "high",
                        "via": [
                            "top",
                            {"severity": "low", "url": "x/GHSA-aaaa-aaaa-aaaa"},
                            {"severity": "high", "url": "x/GHSA-bbbb-bbbb-bbbb"},
                        ],
                    },
                },
            },
            {"n/top": {"version": "1.2.3"}},
        )
        self.assertEqual(got[0]["version"], "1.2.3")
        self.assertEqual(got[0]["advisory"], "GHSA-bbbb-bbbb-bbbb")

    def test_a_registry_error_is_not_zero_weaknesses(self):
        with self.assertRaises(audit.ScanFailed):
            audit.npm_packages({"error": {"code": "ENOTFOUND"}})


class PipTest(unittest.TestCase):
    def scan(self, vulns, ratings):
        deps = [{"name": "p", "version": "1", "vulns": vulns}]
        return audit.pip_packages({"dependencies": deps}, ratings.get)

    def test_takes_the_worst_rating_through_the_ghsa_alias(self):
        got = self.scan(
            [
                {"id": "PYSEC-1", "aliases": ["GHSA-a"], "fix_versions": ["2"]},
                {"id": "PYSEC-2", "aliases": ["GHSA-b"], "fix_versions": []},
            ],
            {"GHSA-a": "critical", "GHSA-b": "low"},
        )
        self.assertEqual(
            got,
            [
                {
                    "name": "p",
                    "severity": "critical",
                    "fix": "available",
                    "version": "1",
                    "advisory": "GHSA-a",
                }
            ],
        )

    def test_an_unrated_advisory_is_reported_not_dropped(self):
        got = self.scan(
            [{"id": "PYSEC-1"}, {"id": "GHSA-b", "fix_versions": ["2"]}],
            {"GHSA-b": "low"},
        )
        self.assertEqual(got[0]["severity"], "unrated")

    def test_lesser_ratings_are_left_out(self):
        self.assertEqual(self.scan([{"id": "GHSA-b"}], {"GHSA-b": "medium"}), [])

    def test_fails_when_nothing_could_be_rated(self):
        with self.assertRaises(audit.ScanFailed):
            self.scan([{"id": "GHSA-b"}], {})


class PayloadTest(unittest.TestCase):
    deps = {
        "status": "scanned",
        "packages": [{"name": "a", "severity": "high", "fix": "none"}],
    }

    def test_a_failed_review_still_sends_the_scan(self):
        got = audit.payload("ally-be", self.deps, None, "u")
        self.assertEqual(got["packages"], self.deps["packages"])
        self.assertFalse(got["reviewed"])

    def test_a_failed_scan_is_left_out_not_sent_empty(self):
        got = audit.payload("ally-be", None, [], "u")
        self.assertNotIn("packages", got)
        self.assertTrue(got["reviewed"])
        self.assertNotIn(
            "packages", audit.payload("m", {"status": "no_scanner"}, [], "u")
        )

    def test_findings_are_cleaned_to_what_the_endpoint_accepts(self):
        got = audit.payload(
            "ally-be",
            None,
            [
                {**FINDING, "what": "x" * 5000, "line": "12"},
                {**FINDING, "severity": "low"},
                {**FINDING, "file": None},
                {**FINDING, "severity": "critical", "fix": "AKIA" + "A" * 16},
            ],
            "u",
        )["findings"]
        self.assertEqual([f["severity"] for f in got], ["critical", "high"])
        self.assertEqual(got[0]["fix"], "[REDACTED]")
        self.assertEqual(len(got[1]["what"]), 1500)
        self.assertNotIn("line", got[1])

    def test_only_a_list_of_objects_counts_as_a_review(self):
        for bad in ("", "{}", "[1]", "not json"):
            self.assertIsNone(audit.findings_list(bad))
        self.assertEqual(audit.findings_list("[]"), [])


if __name__ == "__main__":
    unittest.main()

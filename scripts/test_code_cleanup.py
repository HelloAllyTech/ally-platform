"""Unit tests for scripts/code_cleanup.py (run: python3 -m unittest scripts/test_code_cleanup.py)."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import code_cleanup as cc  # noqa: E402

SOURCE = """
/** @Get('in-a-comment') is not a route. */
@Controller('v1/reports')
export class A {
  @Get()
  list() {}
  @Get(':id/export')
  one() {}
  @Post(['bulk', 'batch'])
  many() {}
}
@Controller({ path: 'v1/other' })
export class B {
  // @Delete('gone')
  @Sse('stream')
  s() {}
}
"""


class CodeCleanup(unittest.TestCase):
    def test_reads_every_route_of_every_controller_in_a_file(self):
        self.assertEqual(cc.parse_routes(SOURCE), [
            ("GET", "/v1/reports"),
            ("GET", "/v1/reports/:id/export"),
            ("POST", "/v1/reports/bulk"),
            ("POST", "/v1/reports/batch"),
            ("GET", "/v1/other/stream"),
        ])

    def test_a_route_is_called_when_a_client_writes_its_last_fixed_word(self):
        clients = {
            "a.ts": 'const BASE = "/v1/reports"; get(`${BASE}/${id}/export`)',
            "b.dart": "post('bulk');",
            "c.py": 'f"{url}/stream?x=1"',
        }
        assert cc.uncalled({"x.controller.ts": SOURCE}, clients) == {
            "x.controller.ts": ["POST /v1/reports/batch"]
        }

    def test_tail_skips_parameters_and_literal_colons(self):
        assert cc.tail("/v1/users/:id") == "users"
        assert cc.tail(r"/items/review\\:batch") == "review"
        assert cc.tail("/:id") == ""

    def test_the_real_config_guards_the_areas_it_must(self):
        rules = json.loads(cc.CONFIG_PATH.read_text())["protected"]
        for path in (
            "ally-be/src/chatbot/safety/x.ts",
            "ally-be/src/auth/service/auth.service.ts",
            "ally-be/src/audit/audit.module.ts",
            "ally-be/src/billing/x.ts",
            "ally-be/src/database/migrations/1-x.ts",
            "ally-be/src/conversational-guardrails/a.ts",
            ".github/workflows/x.yml",
        ):
            assert cc.protected([path], rules), path
        assert cc.protected(["ally-be/src/badge/badge.module.ts"], rules) == []

    def test_the_real_repo_parses(self):
        controllers, clients = cc.read_repo()
        assert sum(len(cc.parse_routes(s)) for s in controllers.values()) > 2000
        found = cc.uncalled(controllers, clients)
        assert 0 < sum(map(len, found.values())) < 500


if __name__ == "__main__":
    unittest.main()

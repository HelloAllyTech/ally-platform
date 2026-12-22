# Blog authoring from Claude Code

A coding agent can write a blog post and save it as a **draft** in Ally admin. It cannot publish.

## Pieces

| Piece | Where |
|---|---|
| MCP server (JSON-RPC over HTTP) | The one Ally MCP: `POST /api/v1/ally-mcp/mcp`, `src/ally-mcp/` (routes each blog tool call to `BlogAuthoringToolsService`) |
| Keys (`amk_…`, hash only, shown once) | Admin profile menu → **Connect Claude Code**, with the Blog ticked (needs the Blog toggle and `edit:blog`), table `ally_mcp_keys`. The blog's own `bga_` keys and `/blog-authoring` routes were retired by migration `1996000000000-DropPerToolMcpKeys` |
| Tools | `blog_guide` (with an optional `pass`), `check_draft`, `list_posts`, `get_post`, `list_suggestions`, `request_image_upload`, `create_draft`, `update_draft` (`src/blog/service/blog-authoring-tools.service.ts`) |
| Writing guidance | Four Skills Store prompts, returned by `blog_guide`: `blog_authoring_skill` (overview), `blog_research_skill`, `blog_compose_skill`, `blog_review_skill` (defaults in `src/prompts/blog/`). Three passes, each usable alone |
| What the blog supports | `src/blog/util/blog-authoring-guide.util.ts` (tags the sanitizer keeps, cover palette, body checks) |
| Claude Code side | The `ally` server (laptop, user scope, added by the page's **This computer** command) or the root `.mcp.json`'s `ally-cloud` (cloud sessions), and `.claude/skills/ally-blog/SKILL.md` at the monorepo root |

## Guardrails

- Every post an agent writes is a **draft**; there is no tool that publishes, unpublishes or deletes, and a published post is read-only to the agent.
- A key writes as its owner and stops carrying the blog tools when it is revoked or when its owner loses the Blog toggle or `edit:blog`.
- Calls are limited to 120 a minute per key, across every tool set it carries.
- Image bytes never go through a tool: `request_image_upload` returns a presigned S3 URL and the agent uploads with `curl`.
- `create_draft` and `update_draft` return what the blog's sanitizer would strip (div, span, figure, table, svg, inline styles, `data:` images, missing alt text) so the agent can fix it.

## Changing how posts are written

Edit the four prompts in the Skills Store. No deploy. `check_draft` (src/blog/util/blog-style-check.util.ts) is the mechanical part of the review pass: retrospective headings, internal words, unproven-claim phrases and aside dashes. Its word lists are code and change with a deploy.

## Sharing a draft for review

- An editor makes a **review link** for a draft (admin → Blog → Preview → Share for review): `GET/POST/DELETE /api/v1/blog-review/posts/:id…` (needs `edit:blog`; reading needs `view:blogs`). Tables `blog_review_links` and `blog_review_suggestions`.
- Anyone with the link can read the draft at `/blog/review/<token>` (no sign-in, `noindex`) and send suggestions: `GET /api/v1/blog-review/:token` and `POST /api/v1/blog-review/:token/suggestions` (public, rate limited: 10 an hour per reviewer, 200 per link). The token is long and random, expires (14 days by default, 60 at most), can be switched off, and stops showing the draft once the post is published.
- Claude reads suggestions with `list_suggestions` and applies them with `update_draft`. A person marks them done.
- `blogs.author_email` is shown with the byline. Claude fills it with the key owner's email unless told otherwise; posts made in the editor have none.

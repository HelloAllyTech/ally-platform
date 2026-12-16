---
name: ally-blog
description: Write a post for the Ally blog and save it as a draft in Ally admin, in three passes (research, compose, review). Use when the user asks for a blog post, an engineering write-up, a release note or a product article for Ally, including "turn this conversation into a blog". Not for editing a published post and never for publishing one.
---

# Ally blog

Writes posts for the Ally blog (app.helloally.ai/blog) through the Blog tools on the Ally MCP (server `ally`, or `ally-cloud` in a cloud session) and leaves them as **drafts**. A person reviews and publishes in Ally admin → Blog. You cannot publish, unpublish or delete.

## Setup (once)

In Ally admin, open your profile menu → **Connect Claude Code**, tick the Blog, create a key (shown only once) and run the page's **This computer** command: it adds the `ally` server at user scope, for every folder. A cloud session reads `ALLY_MCP_URL` and `ALLY_MCP_KEY` instead (the root `.mcp.json`'s `ally-cloud` server).

The key writes drafts as you, and its Blog tools stop working if you lose the blog edit permission. If the tools are missing, the key does not carry the Blog, the server is not set up, or Claude Code was started before it was: say so and stop.

## Three passes

The writing guidance lives in the **Skills Store**, one skill per pass, so it can change without a deploy. You do not carry a copy here. Read each with `blog_guide` and the pass name:

1. **research** (`blog_guide` with `pass: "research"`): find what is true and what can be said. Produce a research brief. Skill: `ally-blog-research`.
2. **compose** (`pass: "compose"`): write the post and its pictures from the brief, upload the images and save with `create_draft`. Skill: `ally-blog-compose`.
3. **review** (`pass: "review"`): read the saved draft as an outsider, run `check_draft`, fix with `update_draft`, report. Skill: `ally-blog-review`.

Use all three, in order, for a new post. Use one alone when that is all that is needed. Call `blog_guide` with no pass for the overview and what the blog supports. Never say a post is published.

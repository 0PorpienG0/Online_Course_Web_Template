# Archive Page Template

A synthesized answer saved on user request. Point-in-time snapshot — never
cascade-updated, never merged into.

```markdown
---
Title: <Query Topic>
Archived: YYYY-MM-DD
Sources: [<Article Title>](../<topic>/<article>.md); [<Article Title>](../<topic>/<article>.md)
---

# <Query Topic>

<The synthesized answer. Citations rewritten to file-relative paths.>
```

Rules:
- `Sources`: markdown links to the wiki articles cited in the answer.
- No `Raw` field — archive content is synthesized, not source material.
- Filename reflects the query topic (e.g. `transformer-architectures-overview.md`).
- Convert conversation citations (`wiki/topic/article.md`) to file-relative
  paths (`../topic/article.md`, or `article.md` for same directory).
- Index Summary is prefixed with `[Archived]`.

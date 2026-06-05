# Raw Source Template

Saved as `raw/<topic>/YYYY-MM-DD-descriptive-slug.md`. Immutable once written.

```markdown
---
Source: <URL or origin description>
Collected: YYYY-MM-DD
Published: YYYY-MM-DD | Unknown
---

# <Original Title>

<Original text, formatting noise cleaned. Opinions preserved verbatim — do not rewrite.>
```

Rules:
- Slug from the source title, kebab-case, max 60 chars.
- Published date unknown → omit the date prefix from the filename; set `Published: Unknown`.
- Filename collision → append numeric suffix (`-2`, `-3`).

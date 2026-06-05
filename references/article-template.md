# Wiki Article Template

Saved as `wiki/<topic>/<article>.md`. Named after the concept, not the raw file.

```markdown
---
Title: <Concept Name>
Updated: YYYY-MM-DD
Sources: <Author/Org/Publication + date>; <another source + date>
Raw: [<slug>](../../raw/<topic>/<file>.md); [<slug>](../../raw/<topic>/<file>.md)
---

# <Concept Name>

<Lead paragraph: the core thesis in plain terms.>

## <Section>

<Synthesized knowledge. Annotate conflicts inline with source attribution,
e.g. "Source A claims X (Author, 2024), but Source B argues Y (Author, 2025)."?>

## See Also

- [<Related Article>](../<topic>/<article>.md) — <why related>
```

Rules:
- `Sources`: author/org/publication name + date, semicolon-separated.
- `Raw`: markdown links to raw/ files, semicolon-separated. Paths relative to
  `wiki/<topic>/` use `../../raw/<topic>/<file>.md`.
- `Updated` reflects when the knowledge content last changed.
- All in-file links are relative to the current file.

# Index Template

`wiki/index.md` — one row per article, grouped by topic. Heading is
`# Knowledge Base Index`.

```markdown
# Knowledge Base Index

## <Topic>

<One-line description of the topic.>

| Article | Summary | Updated |
|---------|---------|---------|
| [<Title>](<topic>/<article>.md) | <one-line summary> | YYYY-MM-DD |
| [<Title>](<topic>/<article>.md) | [Archived] <summary> | YYYY-MM-DD |
```

Rules:
- Add a one-line description when introducing a new topic section.
- `Updated` reflects when the article's knowledge content last changed, not the
  filesystem timestamp.
- Archive pages get their Summary prefixed with `[Archived]`.
- Links are relative to `wiki/index.md` (e.g. `topic/article.md`).

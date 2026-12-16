# ADR 0002: Own content layer instead of fumadocs-mdx and fumadocs-ui

Status: accepted · 2026-12-16

## Context
Fumadocs (v17) provides a content source, MDX loader and a polished docs UI. The brief asks us to evaluate it and not ship something that looks like a Fumadocs starter. Strata's content model is wider than docs: a catalog with typed relations, glossary, datasets with provenance, scenarios, and build-time reference validation with precise errors.

## Decision
Write a small content layer: file walk, YAML frontmatter, strict Zod schemas, `@mdx-js/mdx` compile and run in RSC, remark plugins for code blocks, heading ids and link resolution. Borrow Fumadocs conventions (meta files, separators, `...` rest, root folders) so authors who know it feel at home. Do not depend on fumadocs-ui.

## Consequences
- Every error names the file and, where possible, the line, with a hint.
- Catalog, glossary and data resolution live in the same graph as docs.
- We own more code (about 1.2k lines) and its tests.
- Revisit if fumadocs-core's source API grows a pluggable validation and entity model.

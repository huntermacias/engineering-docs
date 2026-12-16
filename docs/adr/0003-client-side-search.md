# ADR 0003: MiniSearch over a static index

Status: accepted · 2026-12-16

## Context
Search must work offline and on a static host, and must find identifiers such as `/v1/products`, `catalog-cache` and `ORDER_CREATED`.

## Decision
Build search records (docs, sections, entities, glossary terms) at build time into `/search-index.json`. Load MiniSearch and the index lazily on first open. A custom tokenizer keeps whole identifiers and also splits them into parts. Exact identifier matches are boosted above fuzzy matches.

## Consequences
- No service, no external call. Index size grows linearly; records are capped at 1.2k characters.
- Past roughly 10k records, move indexing to a worker or ship a prebuilt serialized index.
- Pagefind was considered; it indexes rendered HTML and is excellent for prose, but cannot index catalog entities and identifiers with our own fields as directly.

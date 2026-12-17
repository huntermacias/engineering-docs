# Fixture: a column rename that breaks a response field

Synthetic. Not applied to the handbook.

`sources/migrations/catalog-db/0007_rename_default_title.sql` renames
`products.default_title` to `base_title`. In review it reads as a tidy-up. The
model knows that `title` in the Get a product response falls back to that
column (rule R4), so the rename breaks the field for every product without a
translation.

To see the report:

```sh
cp fixtures/rename-default-title/sources/migrations/catalog-db/*.sql sources/migrations/catalog-db/
pnpm strata impact --base HEAD
```

`expected-comment.md` is the pull request comment it produces. The test in
`packages/strata/test/impact.test.ts` checks the same result.

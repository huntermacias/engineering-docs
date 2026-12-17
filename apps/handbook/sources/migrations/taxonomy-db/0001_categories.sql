-- Category navigation for the storefront. Synthetic example for the Halden handbook.
CREATE TABLE categories (
  id         bigint PRIMARY KEY,
  slug       varchar(64) NOT NULL UNIQUE,
  name       varchar(120) NOT NULL,
  parent_id  bigint REFERENCES categories (id),
  sort_order integer NOT NULL,
  active     boolean NOT NULL DEFAULT true
);
COMMENT ON TABLE categories IS 'The whole category tree. About 25 rows; changes a few times a month through the merchandising tool.';
COMMENT ON COLUMN categories.slug IS 'URL segment. Unique across the tree.';
COMMENT ON COLUMN categories.name IS 'English display name.';
COMMENT ON COLUMN categories.parent_id IS 'Null for top-level categories.';
COMMENT ON COLUMN categories.sort_order IS 'Navigation order, ascending. Children sort after their parent.';
COMMENT ON COLUMN categories.active IS 'Inactive categories stay in the list so links keep resolving; the storefront hides them.';

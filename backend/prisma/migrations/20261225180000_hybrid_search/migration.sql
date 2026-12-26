-- Accent-insensitive, typo-tolerant word search
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- unaccent() is only STABLE; naming the dictionary makes it safe to declare IMMUTABLE for the indexes
CREATE OR REPLACE FUNCTION search_text(VARIADIC parts text[]) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, array_to_string(parts, ' '))) $$;

-- One index per table: typos in the title, words anywhere, typos anywhere
CREATE INDEX "projects_search_idx" ON "projects" USING gin (
  search_text("title") gin_trgm_ops,
  to_tsvector('simple', search_text("title", "description")),
  search_text("title", "description") gin_trgm_ops
);
CREATE INDEX "tasks_search_idx" ON "tasks" USING gin (
  search_text("title") gin_trgm_ops,
  to_tsvector('simple', search_text("title", "description")),
  search_text("title", "description") gin_trgm_ops
);
CREATE INDEX "documents_search_idx" ON "documents" USING gin (
  search_text("file_name") gin_trgm_ops,
  to_tsvector('simple', search_text("file_name", "description")),
  search_text("file_name", "description") gin_trgm_ops
);

-- Built on empty tables, so every vector landed in a few lists: slower than no index
DROP INDEX IF EXISTS "projects_embedding_idx";
DROP INDEX IF EXISTS "tasks_embedding_idx";
DROP INDEX IF EXISTS "documents_embedding_idx";

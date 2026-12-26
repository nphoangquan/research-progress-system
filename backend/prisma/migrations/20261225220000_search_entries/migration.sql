-- One index for everything searchable: a row per project and task, and for each
-- document one row for its name and description (position 0) plus one per part of its content.
CREATE TABLE "search_entries" (
    "id" BIGSERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "words" tsvector NOT NULL,
    "embedding" vector(1536),

    CONSTRAINT "search_entries_pkey" PRIMARY KEY ("id")
);
-- Compression saves almost nothing here and doubles the time of a search
ALTER TABLE "search_entries" ALTER COLUMN "words" SET STORAGE EXTERNAL;
CREATE UNIQUE INDEX "search_entries_type_entity_id_position_key" ON "search_entries"("type", "entity_id", "position");
CREATE INDEX "search_entries_project_id_idx" ON "search_entries"("project_id");
CREATE INDEX "search_entries_words_idx" ON "search_entries" USING GIN ("words");
ALTER TABLE "search_entries" ADD CONSTRAINT "search_entries_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Lower case, composed accents, punctuation to spaces. Same rules as tokenize() in src/utils/searchText.ts
CREATE FUNCTION search_clean(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT translate(
    replace(replace(lower(normalize(input, NFC)), 'c++', 'cplusplus'), 'c#', 'csharp'),
    '!"#$%&''()*+,-./:;<=>?@[\]^_`{|}~',
    repeat(' ', 32)
  )
$$;

-- Every word twice: without accents, and as written. Title words carry weight A.
-- "BaoCaoCuoiKy" is also indexed as "Bao Cao Cuoi Ky".
CREATE FUNCTION search_words(title text, body text) RETURNS tsvector
LANGUAGE sql STABLE PARALLEL SAFE
AS $$
  SELECT setweight(to_tsvector('simple', public.unaccent(t)), 'A') || setweight(to_tsvector('simple', t), 'A')
      || to_tsvector('simple', public.unaccent(b)) || to_tsvector('simple', b)
  FROM (SELECT
    search_clean(title || ' ' || regexp_replace(title, '([[:lower:]])([[:upper:]])', '\1 \2', 'g')) AS t,
    search_clean(left(body, 50000)) AS b
  ) cleaned
$$;

CREATE FUNCTION search_entry_changed() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.title = OLD.title AND NEW.body = OLD.body THEN
    RETURN NEW;
  END IF;
  NEW.words := search_words(NEW.title, NEW.body);
  IF TG_OP = 'UPDATE' THEN
    NEW.embedding := NULL; -- the indexer fills it in again
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER search_entry_changed BEFORE INSERT OR UPDATE OF title, body ON search_entries
  FOR EACH ROW EXECUTE FUNCTION search_entry_changed();

CREATE FUNCTION sync_search_entry() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  kind text := TG_ARGV[0];
  owner_id text;
  new_title text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM search_entries WHERE type = kind AND entity_id = OLD.id;
    RETURN OLD;
  END IF;

  IF kind = 'project' THEN
    owner_id := NEW.id;
  ELSE
    owner_id := NEW.project_id;
  END IF;
  IF kind = 'document' THEN
    new_title := NEW.file_name;
  ELSE
    new_title := NEW.title;
  END IF;

  INSERT INTO search_entries (type, entity_id, project_id, title, body)
  VALUES (kind, NEW.id, owner_id, new_title, coalesce(NEW.description, ''))
  ON CONFLICT (type, entity_id, position) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body;

  -- Content parts of a moved or renamed document follow it
  IF TG_OP = 'UPDATE' THEN
    UPDATE search_entries SET project_id = owner_id, title = new_title
    WHERE type = kind AND entity_id = NEW.id AND (project_id <> owner_id OR title <> new_title);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER sync_search_entry AFTER INSERT OR DELETE OR UPDATE OF title, description ON projects
  FOR EACH ROW EXECUTE FUNCTION sync_search_entry('project');
CREATE TRIGGER sync_search_entry AFTER INSERT OR DELETE OR UPDATE OF title, description, project_id ON tasks
  FOR EACH ROW EXECUTE FUNCTION sync_search_entry('task');
CREATE TRIGGER sync_search_entry AFTER INSERT OR DELETE OR UPDATE OF file_name, description, project_id ON documents
  FOR EACH ROW EXECUTE FUNCTION sync_search_entry('document');

-- Existing data. Old embeddings are left behind: they came from another model and cannot be compared
INSERT INTO search_entries (type, entity_id, project_id, title, body)
  SELECT 'project', id, id, title, description FROM projects
  UNION ALL SELECT 'task', id, project_id, title, coalesce(description, '') FROM tasks
  UNION ALL SELECT 'document', id, project_id, file_name, coalesce(description, '') FROM documents;

-- Replaced by search_entries
DROP INDEX "projects_search_idx";
DROP INDEX "tasks_search_idx";
DROP INDEX "documents_search_idx";
DROP FUNCTION search_text(text[]);
ALTER TABLE "projects" DROP COLUMN "embedding";
ALTER TABLE "tasks" DROP COLUMN "embedding";
ALTER TABLE "documents" DROP COLUMN "embedding";

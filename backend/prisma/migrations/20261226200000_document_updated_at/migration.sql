-- updated_at is now set by the code that edits a document, no longer by every write (indexing is one)
ALTER TABLE "documents" ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

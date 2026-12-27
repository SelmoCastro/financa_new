ALTER TABLE "AuditLog"
  ADD COLUMN "actorIdAtWrite" TEXT,
  ADD COLUMN "hashVersion" INTEGER NOT NULL DEFAULT 1;

-- Preserve existing actor references without rewriting historical hashes.
UPDATE "AuditLog" SET "actorIdAtWrite" = "actorId" WHERE "actorId" IS NOT NULL;

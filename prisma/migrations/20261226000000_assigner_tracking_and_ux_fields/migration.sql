-- Add assigner tracking on TaskAssignment, workspace description, and notification digest/in-app preferences
ALTER TABLE "TaskAssignment" ADD COLUMN IF NOT EXISTS "assignedById" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'TaskAssignment_assignedById_fkey'
  ) THEN
    ALTER TABLE "TaskAssignment"
      ADD CONSTRAINT "TaskAssignment_assignedById_fkey"
      FOREIGN KEY ("assignedById") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "TaskAssignment_assignedById_idx" ON "TaskAssignment"("assignedById");

ALTER TABLE "Workspace" ADD COLUMN IF NOT EXISTS "description" TEXT;

ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "inAppEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "digestFrequency" TEXT NOT NULL DEFAULT 'instant';

-- Convert NotificationPreference.digestFrequency from TEXT to DigestFrequency enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DigestFrequency') THEN
    CREATE TYPE "DigestFrequency" AS ENUM ('instant', 'daily', 'weekly');
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'NotificationPreference'
      AND column_name = 'digestFrequency'
      AND data_type = 'text'
  ) THEN
    UPDATE "NotificationPreference"
      SET "digestFrequency" = 'instant'
      WHERE "digestFrequency" IS NULL
         OR "digestFrequency" NOT IN ('instant', 'daily', 'weekly');

    ALTER TABLE "NotificationPreference"
      ALTER COLUMN "digestFrequency" DROP DEFAULT;

    ALTER TABLE "NotificationPreference"
      ALTER COLUMN "digestFrequency" TYPE "DigestFrequency"
      USING ("digestFrequency"::"DigestFrequency");

    ALTER TABLE "NotificationPreference"
      ALTER COLUMN "digestFrequency" SET DEFAULT 'instant'::"DigestFrequency";
  END IF;
END $$;

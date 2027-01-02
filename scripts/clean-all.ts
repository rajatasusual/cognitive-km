import { createClient } from '@supabase/supabase-js';
import postgres from 'postgres';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// 1. Wipe all storage buckets via the API
const { data: buckets } = await supabase.storage.listBuckets();
for (const bucket of buckets ?? []) {
  await supabase.storage.emptyBucket(bucket.id);
  await supabase.storage.deleteBucket(bucket.id);
}

// 2. Reset your Postgres schemas
const sql = postgres(process.env.DATABASE_URL!);
await sql.unsafe(`
  DROP SCHEMA public CASCADE;
  CREATE SCHEMA public;
  ALTER SCHEMA public OWNER TO postgres;
  GRANT USAGE, CREATE ON SCHEMA public TO postgres, anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres, anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres, anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres, anon, authenticated, service_role;
  DROP SCHEMA IF EXISTS drizzle CASCADE;
`);
await sql.end();

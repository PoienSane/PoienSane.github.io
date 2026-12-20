import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const setup = fs.readFileSync(new URL("../supabase/setup.sql", import.meta.url), "utf8");
const migration = fs.readFileSync(
  new URL("../supabase/migrations/20261220000000_pan_guest_uploads.sql", import.meta.url),
  "utf8",
);
const setupMarker = "-- Limited guest upload keys and explicit, single-use download authorization. Safe to re-run.\n";

async function makeDatabase() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  // Minimal Supabase auth/storage surface for running policies locally.
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create schema storage;
    create table storage.buckets(
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint
    );
    create table storage.objects(
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets(id),
      name text not null,
      metadata jsonb,
      unique(bucket_id, name)
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    grant select on storage.buckets to anon, authenticated;
  `);
  return db;
}

async function checkRls(db) {
  await db.exec(fs.readFileSync(new URL("./rls_test.sql", import.meta.url), "utf8"));
}

// Ensure a project with the previous schema can upgrade using the new migration.
const legacyDb = await makeDatabase();
try {
  const markerIndex = setup.indexOf(setupMarker);
  if (markerIndex < 0) throw new Error("setup SQL does not contain the upload migration marker");
  const legacySetup = setup.slice(0, markerIndex) + "notify pgrst,'reload schema';\ncommit;\n";
  await legacyDb.exec(legacySetup);
  await legacyDb.exec(migration);
  await checkRls(legacyDb);
  console.log("Incremental migration + RLS/download/upload regression: PASS");
} finally {
  await legacyDb.close();
}

// The documented all-in-one SQL remains safe to run repeatedly.
const freshDb = await makeDatabase();
try {
  await freshDb.exec(setup);
  await freshDb.exec(setup);
  await checkRls(freshDb);
  console.log("Fresh setup + idempotent re-run + RLS regression: PASS");
} finally {
  await freshDb.close();
}

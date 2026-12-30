# WorldSeek Supabase backend

The migration in `migrations/20261230144921_worldseek.sql` is deliberately scoped
to the `worldseek` schema. It does not alter `public.pan_files`, other schemas,
auth users, triggers or storage buckets. Review it before applying; never use a
destructive reset or a broad push against an existing project.

## Review and apply

1. Apply the migration through the normal Supabase migration runner. The schema
   is idempotent and isolated from the existing Pan objects.
2. Deploy `functions/worldseek` as the `worldseek` Edge Function with
   `--no-verify-jwt`. The app performs its own anonymous recovery-token
   authorization, and this also works with publishable API keys. Pure shared
   modules are inside the function directory; no Vite `src` files are required
   at runtime.
3. Edge Runtime injects `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and the
   newer Supabase key dictionaries automatically. Do not create reserved
   `SUPABASE_` secrets or put service credentials in Git/browser variables.
   Set only custom secrets: `DAILY_SECRET`, `ADMIN_KEY`, and `PUBLIC_BASE_URL`
   (the public URL of `data/admin.json.gz`). Optionally set
   `PANO_ALLOWED_HOSTS` to a comma-separated image-host allowlist.
4. Set Vercel browser build variables `VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY`, and `VITE_BASE_PATH`. Without the first two, the
   frontend intentionally uses the labelled offline demo adapter.

For a single-file connector deployment, bundle the function with esbuild; the
command is documented in `../README.md`.

The function uses the service role only on the server. The schema has RLS enabled
and no anon/authenticated policies. Current-round location coordinates and
administrative truth stay in `worldseek.locations`; signed, short-lived tickets
authorize panorama proxy requests, and scoring reads the location row only when
a guess is submitted.

For a local type check with Deno (from `apps/worldseek`):

```bash
npm run sync:function
npx deno check --node-modules-dir=none supabase/functions/worldseek/index.ts
```

The frontend build never performs a remote database or function mutation.

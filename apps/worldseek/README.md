# 寻界 WorldSeek

WorldSeek is a static Vite/React frontend with a Supabase Edge Function for
private question truth, authoritative SEEK-Σ scoring, persistent games,
adaptive selection, daily challenges, friend challenges and admin review.
The app has six core modes and hash routing, so it works as a static site
without a Next.js server.

## Run locally

```bash
cd apps/worldseek
npm ci
npm run dev
npm run typecheck
npm test
npm run build
```

Without `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, the app starts in an
explicit **offline demo** mode. It has 10,000 deterministic demonstration
training points stored only in the browser, a local demo panorama, and
persistent local games. `public/demo-pano.jpg` is a 2048×1024 AI-generated
offline placeholder, not a real street image or a production question. This mode
is useful for UI testing; it is not represented as authoritative server scoring
or as harvested street imagery.

## Vercel deployment

Deploy `apps/worldseek` as the Vercel project root. `vercel.json` builds the
static `dist` directory and maps `/worldseek/*` to that output. The default
Vite base is `/worldseek/`; set `VITE_BASE_PATH=/` instead if the Vercel site
should be served at the domain root.

Set these **public browser** variables in Vercel:

- `VITE_SUPABASE_URL=https://<project-ref>.supabase.co`
- `VITE_SUPABASE_ANON_KEY=<publishable key>` (never the service-role key)
- `VITE_BASE_PATH=/worldseek/` (or `/` for a root deployment)

After authenticating the Vercel CLI, the usual commands are:

```bash
cd apps/worldseek
npx vercel
npx vercel --prod
```

No GitHub Pages deployment is required for the Vercel target. The repository's
existing static-site workflow is independent and is not run by this package.

## Supabase (existing project, isolated schema)

The migration creates only the `worldseek` schema. It does not create or alter
`public` tables, other schemas, auth users, triggers or storage buckets. RLS is
enabled with no anon policies; only the server-side service role can read/write.
Apply the migration through the normal Supabase migration process. Do not run
`db reset` or a broad `db push` against an existing project.

The Edge Runtime injects `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (and the
newer key dictionaries). Do not create secrets with the reserved `SUPABASE_`
prefix and do not put service credentials in the browser or Git. Set only these
custom server secrets:

- `DAILY_SECRET` (daily seed and ticket signing; use a long random value)
- `ADMIN_KEY` (admin review; use a long random value)
- `PUBLIC_BASE_URL=https://<vercel-deployment>/worldseek/` (public admin geometry)
- optionally `PANO_ALLOWED_HOSTS=commons.wikimedia.org,upload.wikimedia.org,thumb.wikimedia.org`

Deploy the function with JWT verification disabled because the app uses its own
anonymous recovery-token authorization and also supports publishable API keys:

```bash
supabase functions deploy worldseek --no-verify-jwt
```

For a connector/single-file deployment, bundle the function first:

```bash
npx esbuild supabase/functions/worldseek/index.ts \
  --bundle --minify --format=esm --platform=neutral --target=es2022 \
  --external:npm:@supabase/supabase-js@2 \
  --outfile=/tmp/worldseek-function.mjs
```

The frontend calls one `worldseek` Edge Function dispatcher. Current-round API
responses contain no latitude/longitude, country or province. A short-lived
HMAC ticket authorizes the panorama proxy; the scoring Function reads truth from
`worldseek.locations` only after a guess. Image hosts are allowlisted and the
service-role key is never sent to the browser.

## Data and precision

```bash
npm run build:admin       # Natural Earth 10m -> public/data/admin.json.gz
npm run build:centers     # deduplicated admin-0/admin-1 demo centres
node scripts/harvest.mjs 40
node scripts/harvest.mjs 10 cn
node scripts/enrich-neighbors.mjs 20
node scripts/build-questions.mjs
npm run import:bank
```

The production target is 5,000 world + 5,000 China questions. The importer can
refuse a partial bank with `WORLDSEEK_REQUIRE_BANK=1`. New rows start as
`pending` and require admin review; re-imports ignore existing files so play
statistics and review decisions are preserved. Every image needs an explicit
allowed Commons licence—Mapillary filenames are not treated as proof of a
licence. See `data/README.md` for licensing/harvest notes.

The repository does not include a production 10,000-image bank. The deterministic
points in `src/lib/demo-bank.ts` are demo data, not a substitute for authorized
street imagery. A production import must contain real, reviewed images and pass
the bank-size gate before it is enabled.

The pure scoring/knowledge modules are synced into
`supabase/functions/worldseek/shared/` by `npm run sync:function` (also run
automatically before typecheck, test and build). This keeps the Edge Function
deployment self-contained instead of importing files outside its function
directory.

The scoring engine uses WGS-84 Vincenty distance, hierarchical boundary-softened
credit, environment channels, calibration and anti-abuse gates. Boundary distance
is measured to polygon edges (not to a polygon interior, where distance is zero).
MapLibre uses street-level vector tiles through zoom 22; the admin geometry is
Natural Earth 10m simplified data, not an official survey map.

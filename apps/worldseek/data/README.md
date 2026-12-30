# WorldSeek question bank

The production target is **5,000 world + 5,000 China** authorized 360° questions.
This directory intentionally does not contain fabricated panoramic imagery.
The separate `public/demo-pano.jpg` is explicitly an AI-generated UI placeholder;
it is never imported into the production bank.

1. `node scripts/harvest.mjs 40` (and `node scripts/harvest.mjs 10 cn` for China)
2. `node scripts/enrich-neighbors.mjs 20`
3. `node scripts/build-questions.mjs` — reads each file's Commons
   `LicenseShortName`; unknown, NC/ND and missing licences are rejected. Neighbour
   references are filtered to images that passed the same checks.
4. `npm run build:admin` — rebuilds Natural Earth scoring geometry
5. `npm run build:centers` — rebuilds deduplicated approximate demo centres
   from admin-0/admin-1 data (not camera coordinates)
6. `npm run import:bank` — imports only into the `worldseek` schema

New rows are imported as `pending` and require admin approval before they become
`live`. Re-importing an existing file ignores the conflict, preserving plays,
difficulty, status and review decisions. Set `WORLDSEEK_REQUIRE_BANK=1` for a
production import to refuse a partial bank. The offline browser adapter generates
10,000 explicitly labelled demonstration training points at runtime; those points
are never imported by this script.

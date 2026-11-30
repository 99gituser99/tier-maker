# Local Tier Maker

Offline TierMaker-style app built with Next.js App Router, TypeScript, Prisma, SQLite, and a local `/pictures` directory.

## Features

- Dynamic tier CRUD with persisted ordering
- Drag and drop between tiers and Unranked using `dnd-kit`
- Filesystem sync for `/pictures`
- Local image upload into `/pictures`
- Client-side unranked search
- JSON export and import
- SQLite as the single source of truth for tier state

## Local Run

```bash
pnpm install
npm run dev
```

Open `http://localhost:3000`.

The app bootstraps from `/pictures` on first load if the database has no games yet. You can also trigger a manual rescan from the `Sync /pictures` button in the UI.

## Scripts

```bash
npm run dev
npm run build
npm run lint
pnpm typecheck
```

Prisma files live in `prisma/schema.prisma` and `prisma/migrations`.

## Production deployment: Turso and Vercel Blob

The deployed application does not use `prisma/dev.db` or the local `pictures/` directory. It requires these Vercel environment variables:

```text
TURSO_DATABASE_URL=
TURSO_AUTH_TOKEN=
BLOB_READ_WRITE_TOKEN=
OWNER_PASSWORD=
AUTH_SECRET=
```

Create a Turso database and copy its URL and auth token to Vercel. Create a **private** Vercel Blob store connected to the same Vercel project; Vercel provides `BLOB_READ_WRITE_TOKEN`. Set the owner password and a random `AUTH_SECRET` of at least 32 characters in every environment that needs access.

Apply the cloud schema explicitly after setting the Turso variables:

```bash
npm run db:migrate:cloud
```

For a one-time migration of the existing local data, do not delete the legacy files. First create a backup, inspect it, then run the migration:

```bash
npm run backup:legacy
npm run migrate:legacy
```

The migration uploads each legacy image to private Vercel Blob, writes a report to `backups/`, and leaves the legacy SQLite database and images untouched. Review the report, especially `skippedCovers`, before treating the migration as complete. Do not run it repeatedly against the same cloud database.

Vercel server uploads are limited to 4 MB in this application to remain below the Vercel Function request-body limit. Configure a Vercel WAF rate-limit rule for `POST /api/auth/login` before production deployment.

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

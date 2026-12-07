# Kandetiya Agro Master Data Tracker

[Open the live Kandetiya Agro Master Data Tracker](https://masterdatatracking.vercel.app/)

The tracker keeps separate UAT and Live checklists for SAP S/4HANA master data. Each entry records template sharing, file receipt, amendments, upload, revisions and confirmation.

## Deploy to Vercel

1. Import this repository into Vercel with the repository root as the project root. The checked-in configuration selects the Other framework preset, builds `public/`, and serves the tracker and API through Node.js functions.
2. Connect a Neon PostgreSQL database to the Vercel project and make its connection string available as the server-side `DATABASE_URL` environment variable. The production build initializes the tracker table using `drizzle/0000_tracker.sql`.
3. Redeploy after connecting the database. Open the production URL and switch between UAT and Live.

The Vercel tracker has no app sign-in. Anyone who can open the production URL can view and edit tracker entries.

Vercel uses its connected Neon database. The existing ChatGPT Sites deployment uses its own Cloudflare D1 database, so existing tracker records do not automatically appear on Vercel.

## Build for ChatGPT Sites

Run `npm run build` followed by `npm run validate` to build and check the Cloudflare Worker artifact under `dist/`.

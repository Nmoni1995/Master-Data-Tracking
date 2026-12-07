# Kandetiya Agro Master Data Tracker

The tracker keeps separate UAT and Live checklists for SAP S/4HANA master data. Each entry records template sharing, file receipt, amendments, upload, revisions and confirmation.

## Deploy to Vercel

1. Import this repository into Vercel with the repository root as the project root. The checked-in configuration selects the Other framework preset, builds `public/`, and serves the tracker and API through Node.js functions.
2. Connect a Neon PostgreSQL database to the Vercel project and make its connection string available as the server-side `DATABASE_URL` environment variable. In the Neon SQL Editor, initialize a new tracker database with the SQL in `drizzle/0000_tracker.sql`.
3. In the Vercel project settings, add a strong, unique server-side `TRACKER_PASSWORD` for each deployment environment you use. Redeploy after setting the variables and sign in with username `tracker` and that password.
4. Open the deployment, switch between UAT and Live, and verify that a saved entry in one phase stays independent from the other.

Vercel uses its connected Neon database. The existing ChatGPT Sites deployment uses its own Cloudflare D1 database, so existing tracker records do not automatically appear on Vercel.

## Build for ChatGPT Sites

Run `npm run build` followed by `npm run validate` to build and check the Cloudflare Worker artifact under `dist/`.

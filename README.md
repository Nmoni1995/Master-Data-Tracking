# Kandetiya Agro Master Data Tracker

[Open the live Kandetiya Agro Master Data Tracker](https://masterdatatracking.vercel.app/)

The tracker keeps separate UAT and Live checklists for SAP S/4HANA master data. Each entry records template sharing, file receipt, amendments, upload, revisions and confirmation.

## Deploy to Vercel

1. Import this repository into Vercel with the repository root as the project root. The checked-in configuration selects the Other framework preset, builds `public/`, and serves the tracker and API through Node.js functions.
2. Connect a Neon PostgreSQL database to the Vercel project and make its connection string available as the server-side `DATABASE_URL` environment variable. The production build initializes the tracker table using `drizzle/0000_tracker.sql`.
3. Redeploy after connecting the database. Open the production URL and switch between UAT and Live.

## Enable private projects and email sign-in

Add the following server-side variables to the Vercel **Production** environment together, then redeploy.

| Variable | Value |
| --- | --- |
| `TRACKER_ADMIN_EMAIL` | The first project owner's email address. |
| `TRACKER_FROM_EMAIL` | A sender on a domain verified in Resend. |
| `RESEND_API_KEY` | A Resend sending key. |

The app uses Vercel's system variable `VERCEL_PROJECT_PRODUCTION_URL` for sign-in links. Email links expire after 15 minutes and can be used once. The tracker creates the private Kandetiya Agro project and copies its existing Vercel entries when the first project owner opens the project list. Each project owner can invite teammates by email. Authenticated users can create projects, and project members can access their own UAT and Live trackers.

Open a saved data object and select **Files** to upload a received master, uploaded master, client confirmation, or amended version. Uploads are limited to 4 MB each and 50 MB per project. New uploads add versions without replacing prior files.

Until email sign-in is configured, the existing Vercel tracker remains accessible at the production URL and private projects and uploads are unavailable. The separate ChatGPT Sites deployment uses Cloudflare D1 and is outside the Vercel data migration.

## Build for ChatGPT Sites

Run `npm run build` followed by `npm run validate` to build and check the Cloudflare Worker artifact under `dist/`.

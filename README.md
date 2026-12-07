# Kandetiya Agro Master Data Tracker

[Open the live Kandetiya Agro Master Data Tracker](https://masterdatatracking.vercel.app/)

The tracker keeps separate UAT and Live checklists for SAP S/4HANA master data. Each entry records template sharing, file receipt, amendments, upload, revisions and confirmation.

## Deploy to Vercel

1. Import this repository into Vercel with the repository root as the project root. The checked-in configuration selects the Other framework preset, builds `public/`, and serves the tracker and API through Node.js functions.
2. Connect a Neon PostgreSQL database to the Vercel project and make its connection string available as the server-side `DATABASE_URL` environment variable. The production build initializes the tracker table using `drizzle/0000_tracker.sql`.
3. Redeploy after connecting the database. Open the production URL and switch between UAT and Live.

## Open projects without sign-in

The production homepage opens the Projects screen. Create a link-shared project and use **Copy project link** on its tracker to share it with teammates. Anyone who has that URL can view and edit the project and use its attachments. New shared projects appear in the browser's recent project list, and the homepage includes the original Kandetiya Agro tracker. Previously private projects and their attachments remain restricted.

## Opening balances

Open a project and select **Opening Balances** next to **Master Data**. The opening balance tracker has an independent UAT and Live checklist for G/L balances, customer and supplier open items, fixed assets, inventory, bank and cash balances, and reconciliation. Open a saved item’s **Files** to attach received balances, uploaded balances, client confirmations or amendments. The existing 4 MB file and 50 MB project limits apply to both trackers together.

The original Kandetiya master data checklist links to project setup for Opening Balances. A project link keeps opening-balance files off the public project directory.

## Enable private projects and one-time invite links

Set `TRACKER_ADMIN_EMAIL` for **Production** and redeploy. A person with access to the production Neon database runs [the owner-invite SQL](scripts/create-owner-invite.sql) with that same email. Keep the resulting one-time URL private. Existing Vercel data is copied into the private Kandetiya Agro project.

Everyone uses a one-time invite to sign in. An invite expires after 24 hours, and the session lasts seven days. The app administrator manages invitations and can access all projects. Other users see projects they create or join. The **Users** panel lists members and pending invitations.

Create a project to manage separate UAT and Live trackers. Open a saved data object and select **Files** to upload a received master, uploaded master, client confirmation, or amended version. Uploads are limited to 4 MB each and 50 MB per project. New uploads add versions without replacing prior files.

Private projects require an administrator invite. Link-shared projects and their uploads are available without signing in. The separate ChatGPT Sites deployment uses Cloudflare D1 and is outside the Vercel data migration.

## Build for ChatGPT Sites

Run `npm run build` followed by `npm run validate` to build and check the Cloudflare Worker artifact under `dist/`.

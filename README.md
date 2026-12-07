# Kandetiya Agro Master Data Tracker

[Open the live Kandetiya Agro Master Data Tracker](https://masterdatatracking.vercel.app/)

The tracker keeps separate UAT and Live checklists for SAP S/4HANA master data. Each entry records template sharing, file receipt, amendments, upload, revisions and confirmation.

## Deploy to Vercel

1. Import this repository into Vercel with the repository root as the project root. The checked-in configuration selects the Other framework preset, builds `public/`, and serves the tracker and API through Node.js functions.
2. Connect a Neon PostgreSQL database to the Vercel project and make its connection string available as the server-side `DATABASE_URL` environment variable. The production build initializes the tracker table using `drizzle/0000_tracker.sql`.
3. Redeploy after connecting the database. Open the production URL and switch between UAT and Live.

## Enable private projects and one-time invite links

Add these two server-side variables to the Vercel **Production** environment together, then redeploy.

| Variable | Value |
| --- | --- |
| `TRACKER_ADMIN_EMAIL` | The first project owner's email address. |
| `TRACKER_OWNER_CODE` | A private, randomly generated access code of at least 24 characters. |

The owner signs in using **Project owner access**. The app creates the private Kandetiya Agro project and copies its existing Vercel entries when the owner first opens the project list. Owners can create one-time links for invited teammates and share them directly. Invitations expire after 24 hours and sessions last seven days. Open **Users** in each project to see account status and create invites. New users open their link, enter the temporary password provided by the owner, and choose a password of at least 12 characters. Existing users accept invites with their current password. The app administrator can issue one-time reset links. Passwords are stored only as salted hashes. No email service is required.

Create a project to manage separate UAT and Live trackers. Open a saved data object and select **Files** to upload a received master, uploaded master, client confirmation, or amended version. Uploads are limited to 4 MB each and 50 MB per project. New uploads add versions without replacing prior files.

Until owner access is configured, the existing Vercel tracker remains accessible and private projects and uploads are unavailable. The separate ChatGPT Sites deployment uses Cloudflare D1 and is outside the Vercel data migration.

## Build for ChatGPT Sites

Run `npm run build` followed by `npm run validate` to build and check the Cloudflare Worker artifact under `dist/`.

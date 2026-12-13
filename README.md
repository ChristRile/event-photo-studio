# Afterglow

React 19 and Django 5.2. Use two PowerShell terminals in the repository root.
Restart any running React dev server after changing the API proxy.

## Django

Configure Supabase in backend/.env before migrating, or set `$env:AFTERGLOW_LOCAL='1'` in PowerShell for offline SQLite. Missing database credentials no longer silently select SQLite.

```powershell
cd backend
python -m venv venv
venv\Scripts\python -m pip install -r requirements.txt
venv\Scripts\python manage.py migrate
venv\Scripts\python manage.py runserver
```

If the environment was created with uv, use `uv pip install -r requirements.txt` in backend instead of creating a second environment.

## React

```powershell
cd frontend
npm ci
npm start
```

Open http://localhost:3000 and sign up. Request an event. Staff approval immediately unlocks the QR code. Each host can have one pending or upcoming or live event at a time. The next request becomes available at the scheduled end or after rejection or cancellation. The dashboard links to the gallery, review, builder and publication screens. The reservation form remains at /inquire. The old demo is at /sample.

## Configuration

- Use the same origin for the UI and /api. The development proxy targets http://127.0.0.1:8000 unless STUDIO_API overrides it. Set FRONTEND_URL in Django to the browser origin for CSRF, QR, recovery and album links. Set REACT_APP_PUBLIC_URL if the copy-link origin differs from the current browser origin.
- A phone needs a reachable HTTPS origin for the live camera. A localhost QR only works on the development machine. Use a same-origin HTTPS deployment with Django host settings configured for that domain.
- Email prints to the Django terminal until EMAIL_HOST is set. SMTP also reads EMAIL_PORT, EMAIL_USE_TLS (1 or 0), EMAIL_HOST_USER, EMAIL_HOST_PASSWORD and DEFAULT_FROM_EMAIL. Keep credentials out of source control.
- Uploads open at the scheduled Manila start time after approval and close manually or at its Manila end time. Each event accepts 1 to 5 photos per guest browser session and at most 100 per event. Guest photos are private to the session and host. Clearing cookies starts a new guest session. Unsubmitted files stay in memory until navigation or refresh.
- JPEG, PNG and WebP uploads are stored as JPEGs up to 1,000,000 bytes and 2400 pixels per side in the private afterglow-photos bucket when connected to Supabase. Local SQLite development keeps images in the database. Album selections never delete uploaded photos. Published PDF snapshots have a shared unlisted link valid for seven days. In Singapore, Supabase Cron removes expired media every minute.
- This is a development configuration. Before public use configure a private Django secret, disable debug, configure allowed hosts and secure cookies, rate-limit account and upload endpoints, and plan storage and retention.

## Checks

Set `$env:AFTERGLOW_LOCAL='1'` in a separate PowerShell terminal before running `venv\Scripts\python manage.py test` in backend. This isolates tests from cloud data and storage. Run `npm test -- --watchAll=false --runInBand` and `npm run build` in frontend.

## Management and storage

- Sign in at /login with a Django staff account to open /management. The Management link on /dashboard returns to the staff workspace. New accounts are hosts. For a fresh local installation use Django createsuperuser and use an email address as the username.
- Hosts request time in Asia/Manila. Multiple pending requests may overlap. Approving one holds the time across the host and inquiry calendars. The database excludes overlapping holds and confirmed events. Back-to-back events are allowed. Release a confirmed slot before the start to reopen it.
- Bookings are free. Staff can log voluntary donations received outside the app with an amount in PHP and an optional note. Donations never change access or reservation status. Decisions are logged with actor and time. The separate /inquire flow records requests without creating a host login or album.
- Configure the three SUPABASE_DB_* fields in backend/.env with the session pooler. Django uses the private afterglow schema. Create this schema before the first migration on a fresh database. Leave AFTERGLOW_LOCAL unset for cloud operation.
- Set SUPABASE_URL and SUPABASE_SECRET_KEY only on Django. Use a private bucket named afterglow-photos accepting image/jpeg. Restart the backend after editing environment settings. Uploaded photos are served through authorized Django endpoints. New PDFs go to the private afterglow-albums bucket. Only the publication metadata and object key are needed in PostgreSQL.

## Scheduled expiry

Finish album publishing and original downloads before the scheduled end in Manila. At that deadline Django denies original access, including ZIP, gallery, drafts and publishing. Closing uploads early does not move this deadline. Published PDF links stay valid for seven days from publication. Previously downloaded copies and external emails are outside this cleanup.

Singapore has the afterglow-expire-media job enabled. Each minute it removes expired drafts, rolls including guest names and emails, photo metadata and original uploads. It removes PDFs seven days after publication. Storage API failures are retried by scanning the private bucket namespaces on later runs. A paused project or unavailable service can delay physical deletion. Check Cron runs and Storage for stale objects. Local SQLite tests enforce access expiry without cloud cleanup.

For a fresh Supabase installation or a rotated backend secret, apply migrations first. Then run venv\Scripts\python manage.py install_retention from backend with AFTERGLOW_LOCAL unset. This provisions the two private buckets, uses the http and pg_cron extensions, stores the backend secret as afterglow_storage_cleanup in Supabase Vault and schedules bookings/retention.sql. Only run it against the intended project with trusted database administrators. Keep the bucket names and event UUID folder structure dedicated to Afterglow.

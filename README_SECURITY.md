# Clipfame Secure MVP v2

## What is improved
- Account registration and login; passwords hashed with bcrypt (cost 12).
- JWT authentication for API and Socket.IO, seven-day expiry.
- Private direct chats and groups with membership checks on history and sends.
- PostgreSQL persistence for accounts, chats, membership and messages.
- Parameterized SQL queries, input validation and message length limits.
- Rate limits on API and stricter limits on authentication.
- Helmet security headers and a restrictive same-origin Content Security Policy.
- Online presence and typing indicator.
- Editable profile: unique username, display name, short bio, uploaded PNG/JPEG/WebP avatar (stored in PostgreSQL; max 500 KB).
- Responsive iPhone interface and Add to Home Screen manifest.

## Deploy on Render
1. Create a PostgreSQL database in Render. Copy its **Internal Database URL** if the web service and DB are in the same region; otherwise use the External URL.
2. Create a GitHub repository named `clipfame` and upload the contents of this archive to its root.
3. Render → New → Web Service → connect that GitHub repository.
4. Build command `npm install`; Start command `npm start`; choose a plan.
5. Add environment variables:
   - `DATABASE_URL`: PostgreSQL connection string from Render.
   - `JWT_SECRET`: random secret at least 32 characters. Render can generate one; never share it or commit it to GitHub.
   - `DATABASE_SSL`: leave unset for Render internal DB URL. Set `false` only for a local database that does not use TLS.
6. Deploy and open the Render URL over HTTPS.

`render.yaml` declares the web service, but database creation and its `DATABASE_URL` secret must be configured in the Render dashboard.

## Security boundaries / production checklist
This is a safer MVP, not a security certification and not end-to-end encrypted. The server can read message content. Do not use it for highly sensitive communication.
Before opening it to the public: add email/phone verification or passkeys, password reset, account/session revocation, CSRF strategy if switching to cookies, moderation/report/block tools, audit logging, backups and restore tests, upload scanning/object storage, message pagination and abuse monitoring. Consider a professional security review and penetration test.
Profile editing and avatar uploads are supported. Group membership is fixed at creation in this MVP; there is no invite-management UI yet. Attachments, voice/video calls, push notifications, message edits/deletes, read receipts, and E2E encryption are not included yet. Avoid promising that all possible messenger features exist.
Render free web services may sleep and free database availability/retention/limits can change. Check current Render pricing and database lifecycle before production use. For important chats use a paid, backed-up database plan.

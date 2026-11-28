# Security Incident & Git History Remediation Guide

Previously committed commits in the repository contained two plaintext default credentials (`SUPER_ADMIN_DEFAULT_PASSWORD` in `src/db/lymboSqlite.ts` and `sharedStaffPassword` in `src/db/persistentStore.ts`), a sample customer password (`LymboCustomer@2026`), and tracked SQLite database files under `data/`.

Removing secrets from the latest files **does not** remove them from past git commits or clones. Complete all manual steps below before making the repository public or deploying to production.

## 1. Rotate All Exposed Credentials Immediately

Change the password/credential on **every** environment, account, and third-party service where either exposed value was ever used:

1. **Super-Admin Account (`jkiiru8251@gmail.com`)**
   - Generate a fresh high-entropy password (minimum 16 characters).
   - Set `LYMBO_ADMIN_PASSWORD` in your local `.env` and hosting provider environment variables (e.g., Vercel / Cloud Run / Docker secrets).
   - Apply the rotated password hash to the production SQLite database (`npm run migrate:admin`).
2. **Company / Shared Staff Accounts (`lymboventures0@gmail.com` and any seeded staff)**
   - Generate unique passwords for every active staff account via the Admin Portal -> Staff tab (or `POST /api/auth/change-password`).
   - Update `ADMIN_INITIAL_PASSWORD`, `LYMBO_SEED_STAFF_PASSWORD`, and `LYMBO_COMPANY_STAFF_PASSWORD` in your hosting environment variables.
3. **Database & Integration Secrets**
   - Rotate `SESSION_SECRET`, `LYMBO_API_KEY`, Gmail App Passwords (`GMAIL_APP_PASSWORD` / `SMTP_PASS`), Safaricom Daraja keys (`DARAJA_CONSUMER_KEY`, `DARAJA_CONSUMER_SECRET`, `DARAJA_PASSKEY`), and Twilio credentials (`TWILIO_AUTH_TOKEN`) if any `.env` or `.db` snapshot was ever committed or shared.

## 2. Purge Exposed Secrets & Database Files from Git History

Coordinate with all collaborators (every contributor must re-clone after a force-push). Do **not** run history rewriting on an unbacked-up repository; take a mirror backup first.

### Option A: Using `git filter-repo` (Recommended)

```bash
# 1. Create a fresh mirror clone
git clone --mirror <YOUR_REPO_URL> lymbo-cleanup.git
cd lymbo-cleanup.git

# 2. Create a replacements file (do NOT commit this file)
cat << 'EOF' > /tmp/lymbo-secrets.txt
literal:<OLD_SUPER_ADMIN_PASSWORD>==>***REMOVED***
literal:<OLD_SHARED_STAFF_PASSWORD>==>***REMOVED***
literal:<OLD_DEMO_CUSTOMER_PASSWORD>==>***REMOVED***
EOF

# 3. Rewrite commits to scrub secret literals and tracked database snapshots
git filter-repo --replace-text /tmp/lymbo-secrets.txt
git filter-repo --invert-paths --path data/lymbo_production.db --path data/lymbo_production.db-shm --path data/lymbo_production.db-wal --path data/lymbo_store.json

# 4. Shred the temporary file and force-push rewritten refs
rm -f /tmp/lymbo-secrets.txt
git push --force --all
git push --force --tags
```

### Option B: Using BFG Repo-Cleaner

```bash
git clone --mirror <YOUR_REPO_URL> lymbo-cleanup.git
java -jar bfg.jar --replace-text /tmp/lymbo-secrets.txt lymbo-cleanup.git
java -jar bfg.jar --delete-files '*.db*' lymbo-cleanup.git
cd lymbo-cleanup.git
git reflog expire --expire=now --all && git gc --prune=now --aggressive
git push --force --all
git push --force --tags
```

## 3. Untrack Local SQLite Files in Existing Working Clones

If `data/*.db*` was ever tracked in git, untrack it without deleting your local database file:

```bash
git rm --cached -f data/*.db data/*.db-shm data/*.db-wal data/*.json 2>/dev/null || true
git commit -m "chore(security): stop tracking local SQLite database files"
```

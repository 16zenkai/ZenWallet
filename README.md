# ZenWallet

ZenWallet is a private, account-based INR and USD ledger built with Next.js and Supabase.

## Authentication and data isolation

- Google OAuth and passwordless email links are supported.
- Every cloud row belongs to a Supabase user.
- Row Level Security policies in `supabase/schema.sql` restrict reads and writes to `auth.uid()`.
- Browser caches use a separate key per user and are cleared from memory during account changes.
- Existing pre-login browser data is claimed once by the first account that signs in.

## Supabase setup

1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Copy `.env.example` to `.env.local` and set the project URL and publishable/anon key.
3. In **Authentication → Providers → Google**, enable Google and add the OAuth client ID and secret.
4. In Google Cloud, add this authorized redirect URI:

   `https://<your-project-ref>.supabase.co/auth/v1/callback`

5. In **Authentication → URL Configuration**, set the production Site URL and allow both the production URL and local development URL:

   - `https://ledger-cash-handler.agile-morel-6138.chatgpt.site/**`
   - `http://localhost:3000/**`

Email sign-in works when Supabase Email auth is enabled. New users are created automatically after completing either sign-in flow.

## Development

```bash
npm install
npm run dev
```

Run verification with:

```bash
npm test
npm run build
```

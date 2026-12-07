# MyGameShelf

A responsive board-game collection tracker. The demo shelf works locally in a browser; Supabase enables real accounts, private cloud collections, online game lookup, and administrator tools.

## Run locally

Install Node.js 20 or newer, then from this folder run:

```powershell
npm install
npm run dev
```

Without Supabase environment variables, choose **Explore the demo shelf** on the sign-in screen. Demo changes are stored only in that browser and are not an authentication system.

## Supabase setup

1. Create a Supabase project at [supabase.com](https://supabase.com/).
2. In the SQL Editor, run `supabase/schema.sql`.
3. In Authentication settings, enable email/password sign-in. For early testing, email confirmation can be disabled; re-enable it before inviting real users.
4. Copy `.env.example` to `.env.local` and fill in the project URL and anon/public key from **Project Settings → API**. Never put the service-role key in a `VITE_` variable.
5. Install the Supabase CLI, log in, link the project, and deploy both Edge Functions:

   ```powershell
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase functions deploy account-auth
   supabase functions deploy game-lookup
   supabase functions deploy admin-users
   ```

   The functions use the project URL, anon key, and service-role key supplied by Supabase at runtime. Keep the service-role key server-side only.
6. Restart the Vite server after changing `.env.local`.

New users register with a unique username, email, and password. Sign-in uses the username; account recovery uses the email. The `account-auth` Edge Function resolves usernames server-side so account email addresses are not exposed during login.

## First administrator

Create the initial account through the app using the admin username you choose and an email address you control. Then run this in the Supabase SQL Editor, replacing the email:

```sql
update public.profiles p
set role = 'admin', must_change_password = true
from auth.users u
where p.id = u.id and u.email = 'YOUR_ADMIN_EMAIL';
```

For the requested initial password, use `Password` only as a temporary credential when creating the account through Supabase's dashboard or an approved secure provisioning method, then change it immediately. Supabase password rules may reject it as too weak. The application does not ship a shared default admin login; after promotion, an administrator can issue temporary passwords of at least 12 characters, which the recipient must change at sign-in.

## Game data and barcode lookup

Title search uses BoardGameGeek's public XML API and reads title, player range, play time, publisher, categories, year, description, and thumbnail where available. Barcode lookup first asks UPCitemdb's trial endpoint to resolve a product name, then enriches that title with BoardGameGeek data. Public lookup services can return incomplete matches or enforce rate limits; manual entry remains available. Camera scanning requires HTTPS (or localhost) and browser camera permission.

## Deploy

Run `npm run build`, then deploy the generated `dist/` folder to a static host such as Vercel, Netlify, or Cloudflare Pages. Configure the same two public Supabase variables in the host's environment settings and set the deployed site URL in Supabase Authentication URL configuration.
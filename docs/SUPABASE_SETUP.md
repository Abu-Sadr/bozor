# Supabase online rooms

The app's online mode stores room state in Supabase and distributes room updates with Postgres Changes. Local mode does not require Supabase.

## Configure a Supabase project

1. Create a Supabase project and enable **Anonymous Sign-Ins** under Authentication providers.
2. Run [`supabase.sql`](./supabase.sql) in the project's SQL Editor. It creates the room schema, participant-only policies for private messages and deal proposals, and adds the room, message, and proposal tables to the `supabase_realtime` publication.
3. Install and authenticate the Supabase CLI, then link the project and deploy both functions:

   ```powershell
   supabase link --project-ref <project-ref>
   supabase functions deploy resolve-round
   supabase functions deploy respond-deal
   ```

   Keep JWT verification enabled. The functions require the signed-in anonymous user's bearer token and use the server-side service role key supplied by Supabase.
4. Copy `.env.example` to `.env.local` and replace both placeholders with the project's **Project URL** and **anon/public key**. Do not put the service role key in a `VITE_` variable or in client code.
5. Restart the Vite server. The Online button becomes available only when both values are valid and no longer placeholders.

## Verify

Open the app in two separate browser profiles, create an online room in one, and join with its six-character code in the other. Submit decisions from both profiles and confirm that phase changes and round results arrive in both. Also test a bank action, a direct message, and a deal proposal/response; updates should arrive without switching either client to local mode.

The app cannot verify that the database schema and functions were deployed just by checking the URL and public key. If online requests fail after configuration, check the browser console and Supabase Function/Realtime logs. Never share the service role key.

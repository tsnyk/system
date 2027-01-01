# Sign-in with Clerk

Every page except the public ones needs a Clerk session of an allowed user. Clerk proves who someone is;
the allowlist in `.env` decides who gets in.

## Setting up Clerk

Create **two Clerk instances**, Development for local work and Production for
`system.example.com`. In the Clerk Dashboard:

1. **Create application** → choose the sign-in methods you use (e.g. email + passkey, Google,
   GitHub). OAuth providers are configured under **Configure → SSO connections** (social
   connections). Every provider enabled there appears on `/sign-in` without code changes; use
   your own OAuth credentials for production instances.
2. **Configure → Restrictions** (or *User & authentication → Restrictions / Access mode*):
   set **Sign-up mode → Restricted**, so nobody can create an account: `/sign-up` then shows Clerk's
   notice instead of the form, and `/sign-in` has no link to it. With **Public**, anyone can create an
   account, but it still opens nothing until you [allow it](#allowing-your-user). In development you can
   create your own user from **Users → Create user**. Optional: enable the **Allowlist** with
   your email address (production allowlists are a paid feature; the system's own allowlist
   [below](#allowing-your-user) is what actually enforces access).
3. **Configure → Paths:** sign-in URL `/sign-in`, sign-up URL `/sign-up`, after both `/-`. The app also passes
   these explicitly.
4. **Production instance → Domains:** add `system.example.com`, then create the DNS records Clerk
   shows (`clerk.system.example.com`, `accounts.…`, email DKIM CNAMEs) in Cloudflare. Clerk-hosted
   CNAMEs must be **DNS only (grey cloud)**.
5. **Configure → API keys:** copy the **Publishable key** → `CLERK_PUBLISHABLE_KEY` and the
   **Secret key** → `CLERK_SECRET_KEY`. Under **Show JWT public key → PEM**, copy the key
   → `CLERK_JWT_KEY` (recommended; enables networkless token verification).
6. Recommended: **Sessions** → set a sensible maximum lifetime (e.g. 7 days) and inactivity
   timeout; **Multi-factor** → enable a second factor for your account.

The keys are read at **runtime**, not baked into the image, so one image works with any instance.

## Connecting OAuth accounts

In the sidebar, open the user menu → **Account & connections**
(a popup with Clerk's `UserProfile`, also in the ⌘K menu). Under **Connected accounts** you can link or unlink any
provider enabled on the instance, add passkeys, and set up two-factor authentication. Linking a
provider to your existing user keeps the same Clerk user ID, so the allowlist still matches. Signing
in with a provider account that is *not* linked creates a different Clerk user (if sign-up is open),
and that user is denied.

## Sharing one instance with other apps

An existing production instance of a domain whose subdomains are other apps works without extra Clerk
configuration, because subdomains of the primary domain share the instance automatically. Reuse its keys, and
skip steps 1, 3 and 4. Don't change instance-wide **Paths**, because other apps rely on them;
the system passes its own `/sign-in` and `/sign-up` URLs explicitly. It still admits only the IDs in
`CLERK_ALLOWED_USER_IDS`, and it rejects session tokens issued to sibling apps, because their
`azp` claim doesn't match `PUBLIC_SERVER_URL`. An integration test covers both cases.

## Allowing your user

Access is granted by **Clerk user ID**, which is immutable. Emails can be changed or reassigned.

1. Sign in or sign up once (or create your user in the Clerk Dashboard).
2. Copy the **user ID** (`user_2xYz…`) that the **Access denied** page shows. It is also in the Clerk
   Dashboard → **Users** → your user.
3. Set `CLERK_ALLOWED_USER_IDS=user_2xYz…` (comma-separate several) and apply
   it (`docker compose up -d app`).

On your first sign-in the CMS creates a matching admin record (Payload `users`) automatically. Anyone else who
signs in through Clerk, even with a valid session, sees **Access denied** and is treated as
anonymous by every API. After an ID is removed and applied, that user has
no access; the CMS record stays.

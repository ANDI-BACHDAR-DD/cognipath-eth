import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import bcrypt from "bcryptjs";

/**
 * Makes the two passwords the app needs, on this computer. They are written to .env.local only. What goes to Supabase is
 * supabase/setup.local.sql, which holds nothing but their hashes. Neither file is committed.
 *   npm run setup -- https://<project-ref>.supabase.co <publishable key> [pooler host]
 */
const [url, key, pooler = "aws-1-ap-southeast-1.pooler.supabase.com"] = process.argv.slice(2);
const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url ?? "")?.[1];
if (!ref || !key) {
  console.error("Usage: npm run setup -- https://<project-ref>.supabase.co <publishable key> [pooler host]");
  process.exit(1);
}
const [envFile, sqlFile] = [".env.local", "supabase/setup.local.sql"];
if (existsSync(envFile)) {
  console.error(`${envFile} exists already. Move it away first, so that no working password is lost.`);
  process.exit(1);
}

/** What PostgreSQL stores for a password (RFC 5802), so that the password itself never has to be sent. */
function scram(password) {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, 4096, 32, "sha256");
  const hmac = (text) => createHmac("sha256", salted).update(text).digest();
  return `SCRAM-SHA-256$4096:${salt.toString("base64")}$${createHash("sha256").update(hmac("Client Key")).digest("base64")}:${hmac("Server Key").toString("base64")}`;
}
const [database, demo] = [randomBytes(24).toString("base64url"), randomBytes(24).toString("base64url")];

writeFileSync(envFile, `NEXT_PUBLIC_SUPABASE_URL=https://${ref}.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=${key}
DATABASE_URL=postgresql://cognipath_app.${ref}:${database}@${pooler}:6543/postgres
DEMO_PASSWORD=${demo}
APP_URL=
NEXT_PUBLIC_GOOGLE_LOGIN=
`, { mode: 0o600 });

writeFileSync(sqlFile, `-- Made by npm run setup. Paste it into the SQL editor of Supabase and run it once. It holds hashes, not passwords.
begin;
alter role cognipath_app password '${scram(database)}';

-- The shared demo account. An older one is replaced, together with what its visitors saved.
delete from auth.users where email = 'demo@cognipath.eth' and raw_app_meta_data ->> 'app' = 'cognipath';
with new_user as (
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', 'demo@cognipath.eth',
          '${bcrypt.hashSync(demo, 10).replace(/^\$2b\$/, "$2a$")}', now(), '{"provider":"email","providers":["email"],"demo":true,"app":"cognipath"}', '{"full_name":"Demo Researcher"}',
          now(), now(), '', '', '', '')
  returning id, email
)
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now() from new_user;
commit;
`);
console.log(`Two files are written:
  ${envFile}                 passwords, for this computer and later for Vercel. Keep it private.
  ${sqlFile}   hashes. Paste it into the Supabase SQL editor and run it once.
Then: npm run dev, and open http://localhost:3000/api/health. If the database says "tenant/user not found",
change aws-1 to aws-0 in DATABASE_URL, or copy the host from Supabase > Connect > Transaction pooler.`);

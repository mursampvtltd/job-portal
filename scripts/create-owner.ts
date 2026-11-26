// Creates (or resets) the single portal owner and locks the portal to it.
//   npm run owner          (in Command Prompt; in PowerShell use npm.cmd run owner)
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { createInterface } from "node:readline";

config({ path: ".env.local" });
const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be filled in .env.local first.");
  process.exit(1);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = (q: string) => new Promise<string>((r) => rl.question(q, (a) => r(a.trim())));

async function main() {
  console.log("\n=== Create your portal login ===\n");
  const email = await ask("Login email: ");
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("That doesn't look like an email address.");
  let pw = "";
  while (pw.length < 12) {
    pw = await ask("Password (at least 12 characters): ");
    if (pw.length < 12) console.log("  Too short, try again.");
  }
  console.clear();

  const admin = createClient(url!, key!, { auth: { persistSession: false } });
  const { data: list, error: le } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (le) throw le;
  let user = list.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (user) {
    const { error } = await admin.auth.admin.updateUserById(user.id, { password: pw, email_confirm: true });
    if (error) throw error;
    console.log("✓ Existing account found — password updated");
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
    if (error) throw error;
    user = data.user;
    console.log("✓ Login created");
  }
  await admin.from("portal_owner").delete().neq("user_id", user.id);
  const { error: oe } = await admin.from("portal_owner").upsert({ user_id: user.id });
  if (oe) throw oe;
  console.log(`✓ Portal locked to ${email}\n\nYou can close this window.`);
}

main()
  .catch((e) => {
    console.error("\nFailed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => rl.close());

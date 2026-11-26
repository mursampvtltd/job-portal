import { config } from "dotenv";
// Locally: read .env / .env.local. In GitHub Actions secrets arrive as environment variables.
config({ path: ".env.local" });
config({ path: ".env" });

export function env(name: string, required = false): string | undefined {
  const v = process.env[name]?.trim();
  if (required && !v) throw new Error(`Missing required environment variable ${name}`);
  return v || undefined;
}

export function envInt(name: string, def: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : def;
}

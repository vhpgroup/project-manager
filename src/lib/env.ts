import { z } from "zod";

/**
 * Validated server-side environment configuration.
 * Parsed lazily and cached so importing this module never crashes a build step
 * that does not actually read env values.
 */
const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: z.string().min(16, "AUTH_SECRET must be at least 16 characters"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().default(168),
  APP_BASE_URL: z.string().default("http://localhost:3000"),
  BUSINESS_TIMEZONE: z.string().default("Asia/Ho_Chi_Minh"),
  DEFAULT_CURRENCY: z.string().default("VND"),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Test helper: reset the cached env (used when tests mutate process.env). */
export function resetEnvCache(): void {
  cached = null;
}

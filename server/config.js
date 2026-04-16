import dotenv from "dotenv";

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4300),
  appUrl: process.env.APP_URL || "https://base.tonyai.au/app",
  appBasePath: process.env.APP_BASE_PATH || "/app",
  sessionSecret: process.env.SESSION_SECRET || "change-me",
  databaseUrl:
    process.env.DATABASE_URL ||
    "postgres://translation_app:translation_app_pw@127.0.0.1:5432/translation_dashboard",
  defaultTimezone: process.env.DEFAULT_TIMEZONE || "Australia/Sydney",
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL || "admin@tonyai.au",
  seedAdminName: process.env.SEED_ADMIN_NAME || "Admin",
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || "ChangeMe123!",
};

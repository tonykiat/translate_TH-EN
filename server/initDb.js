import bcrypt from "bcryptjs";

import { config } from "./config.js";
import { pool, withClient } from "./db.js";

async function main() {
  await withClient(async (client) => {
    await client.query("BEGIN");

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
        timezone TEXT NOT NULL DEFAULT 'Australia/Sydney',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        source_zip TEXT NOT NULL,
        source_root_name TEXT,
        status TEXT NOT NULL,
        created_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        total_files INTEGER NOT NULL DEFAULT 0,
        done_files INTEGER NOT NULL DEFAULT 0,
        failed_files INTEGER NOT NULL DEFAULT 0,
        pending_files INTEGER NOT NULL DEFAULT 0,
        processing_files INTEGER NOT NULL DEFAULT 0,
        percent_complete NUMERIC(5,2) NOT NULL DEFAULT 0,
        eta_seconds INTEGER,
        estimated_finish_at TIMESTAMPTZ,
        latest_completed_file TEXT,
        latest_pending_file TEXT,
        public_base_url TEXT NOT NULL,
        zip_url TEXT,
        progress_json_path TEXT NOT NULL,
        job_json_path TEXT NOT NULL,
        resume_command TEXT NOT NULL,
        source_of_truth TEXT NOT NULL DEFAULT 'filesystem'
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS job_files (
        id SERIAL PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        source_rel TEXT NOT NULL,
        translated_name TEXT NOT NULL,
        slug TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'done', 'failed')),
        review_url TEXT,
        html_url TEXT,
        pdf_url TEXT,
        docx_url TEXT,
        error_message TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(job_id, source_rel),
        UNIQUE(job_id, slug)
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS job_memberships (
        id SERIAL PRIMARY KEY,
        job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        access_level TEXT NOT NULL DEFAULT 'viewer' CHECK (access_level IN ('owner', 'editor', 'viewer')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(job_id, user_id)
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS session (
        sid VARCHAR NOT NULL PRIMARY KEY,
        sess JSON NOT NULL,
        expire TIMESTAMPTZ NOT NULL
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS session_expire_idx ON session(expire)`);

    const existingAdmin = await client.query("SELECT id FROM users WHERE email = $1", [config.seedAdminEmail]);
    if (existingAdmin.rowCount === 0) {
      const passwordHash = await bcrypt.hash(config.seedAdminPassword, 10);
      await client.query(
        `
          INSERT INTO users (email, password_hash, full_name, role, status, timezone)
          VALUES ($1, $2, $3, 'admin', 'approved', $4)
        `,
        [config.seedAdminEmail, passwordHash, config.seedAdminName, config.defaultTimezone],
      );
    }

    await client.query("COMMIT");
  });

  console.log("Database initialized.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

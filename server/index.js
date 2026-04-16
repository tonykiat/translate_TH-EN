import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import childProcess from "child_process";
import { promisify } from "util";

import bcrypt from "bcryptjs";
import AdmZip from "adm-zip";
import connectPgSimple from "connect-pg-simple";
import cors from "cors";
import express from "express";
import session from "express-session";
import multer from "multer";

import { config } from "./config.js";
import { pool } from "./db.js";
import { INBOX_DIR, UPLOAD_DIR, filenameSlug, slugify } from "./utils.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistDir = path.join(__dirname, "..", "client", "dist");
const PgSession = connectPgSimple(session);
const app = express();
const apiBase = `${config.appBasePath}/api`;
const appOrigin = new URL(config.appUrl).origin;
const execFile = promisify(childProcess.execFile);
let lastJobImportAt = 0;
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 1024 * 1024 * 1024 },
});

app.set("trust proxy", 1);
app.use(cors({ origin: appOrigin, credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use(
  session({
    store: new PgSession({
      pool,
      tableName: "session",
      createTableIfMissing: false,
    }),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      maxAge: 1000 * 60 * 60 * 24 * 14,
    },
  }),
);

function toUser(row) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    status: row.status,
    timezone: row.timezone,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadUser(userId) {
  const result = await pool.query(
    `SELECT id, email, full_name, role, status, timezone, created_at, updated_at FROM users WHERE id = $1`,
    [userId],
  );
  return result.rowCount ? toUser(result.rows[0]) : null;
}

async function authRequired(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Authentication required." });
  }
  const user = await loadUser(req.session.userId);
  if (!user) {
    req.session.destroy(() => {});
    return res.status(401).json({ error: "Session expired." });
  }
  req.user = user;
  next();
}

function approvedRequired(req, res, next) {
  if (req.user.status !== "approved") {
    return res.status(403).json({ error: "Your account is awaiting approval." });
  }
  next();
}

function adminRequired(req, res, next) {
  if (req.user.role !== "admin" || req.user.status !== "approved") {
    return res.status(403).json({ error: "Admin access required." });
  }
  next();
}

async function userCanAccessJob(userId, role, jobId) {
  if (role === "admin") return true;
  const result = await pool.query("SELECT 1 FROM job_memberships WHERE job_id = $1 AND user_id = $2", [jobId, userId]);
  return result.rowCount > 0;
}

function mapJob(row) {
  return {
    id: row.id,
    sourceZip: row.source_zip,
    sourceRootName: row.source_root_name,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    totalFiles: row.total_files,
    doneFiles: row.done_files,
    failedFiles: row.failed_files,
    pendingFiles: row.pending_files,
    processingFiles: row.processing_files,
    percentComplete: Number(row.percent_complete || 0),
    etaSeconds: row.eta_seconds,
    estimatedFinishAt: row.estimated_finish_at,
    latestCompletedFile: row.latest_completed_file,
    latestPendingFile: row.latest_pending_file,
    publicBaseUrl: row.public_base_url,
    zipUrl: row.zip_url,
    progressJsonPath: row.progress_json_path,
    jobJsonPath: row.job_json_path,
    resumeCommand: row.resume_command,
    sourceOfTruth: row.source_of_truth,
  };
}

function mapFile(row) {
  return {
    id: row.id,
    sourceRel: row.source_rel,
    translatedName: row.translated_name,
    slug: row.slug,
    status: row.status,
    reviewUrl: row.review_url,
    htmlUrl: row.html_url,
    pdfUrl: row.pdf_url,
    docxUrl: row.docx_url,
    errorMessage: row.error_message,
    updatedAt: row.updated_at,
  };
}

function checkZipPattern(filePath, originalName) {
  const zip = new AdmZip(filePath);
  const entries = zip.getEntries().filter((entry) => !entry.isDirectory);
  const docxEntries = entries.filter((entry) => entry.entryName.toLowerCase().endsWith(".docx"));
  const bugEntries = entries.filter((entry) => /bug\.txt$/i.test(entry.entryName));
  const sampleEntries = docxEntries.slice(0, 8);
  const timestampRegex = /\d{2}:\d{2}:\d{2}\s*-\s*\d{2}:\d{2}:\d{2}/;
  const samples = [];
  let matchedSamples = 0;

  for (const entry of sampleEntries) {
    let timestampCount = 0;
    let readable = false;
    try {
      const nestedZip = new AdmZip(entry.getData());
      const documentEntry = nestedZip.getEntry("word/document.xml");
      if (documentEntry) {
        const xml = documentEntry.getData().toString("utf8");
        const matches = xml.match(new RegExp(timestampRegex.source, "g")) || [];
        timestampCount = matches.length;
        readable = true;
      }
    } catch (error) {
      readable = false;
    }
    if (timestampCount > 0) {
      matchedSamples += 1;
    }
    samples.push({
      path: entry.entryName,
      readable,
      timestampCount,
      patternMatch: readable && timestampCount > 0,
    });
  }

  const rootFolders = Array.from(new Set(docxEntries.map((entry) => entry.entryName.split("/")[0]).filter(Boolean))).sort();
  const folders = Array.from(
    docxEntries.reduce((map, entry) => {
      const parts = entry.entryName.split("/");
      parts.pop();
      const folder = parts.join("/") || "Root";
      map.set(folder, (map.get(folder) || 0) + 1);
      return map;
    }, new Map()),
  )
    .map(([folder, count]) => ({ folder, count }))
    .sort((a, b) => a.folder.localeCompare(b.folder));

  const warnings = [];
  if (docxEntries.length === 0) warnings.push("No .docx files found.");
  if (rootFolders.length > 3) warnings.push("Archive has many top-level folders; verify this is one training module.");
  if (matchedSamples === 0 && docxEntries.length > 0) warnings.push("Sample .docx files did not contain timestamp transcript lines.");
  if (docxEntries.some((entry) => entry.entryName.includes("_TH-EN"))) warnings.push("Archive appears to contain already translated files.");

  const patternScore = docxEntries.length === 0 ? 0 : Math.round((matchedSamples / Math.max(sampleEntries.length, 1)) * 100);
  const ok = docxEntries.length > 0 && patternScore >= 50;
  const jobId = slugify(originalName.replace(/\.zip$/i, ""));

  return {
    ok,
    jobId,
    originalName,
    totalEntries: entries.length,
    docxCount: docxEntries.length,
    bugTxtCount: bugEntries.length,
    rootFolders,
    folders,
    samples,
    patternScore,
    warnings,
  };
}

async function getUnitState(unit) {
  try {
    const { stdout } = await execFile("systemctl", ["is-active", unit]);
    return stdout.trim();
  } catch (error) {
    return String(error.stdout || "").trim() || "inactive";
  }
}

async function translatorStatus() {
  const [timer, service] = await Promise.all([
    getUnitState("paperclip-translator.timer"),
    getUnitState("paperclip-translator.service"),
  ]);
  return {
    timer,
    service,
    running: timer === "active" || service === "active",
    workerCount: 3,
    cadence: "Every 90 seconds",
    resumeCommand: "systemctl start paperclip-translator.timer",
    stopCommand: "systemctl stop paperclip-translator.timer paperclip-translator.service",
  };
}

async function syncJobsIfStale(maxAgeMs = 30000) {
  const now = Date.now();
  if (now - lastJobImportAt < maxAgeMs) {
    return;
  }
  lastJobImportAt = now;
  try {
    await execFile("node", [path.join(__dirname, "importJobs.js")], {
      cwd: path.join(__dirname, ".."),
    });
  } catch (error) {
    console.error("Job import failed", error.stderr || error.message);
  }
}

function createFilteredResultZip(jobId, type) {
  const resultsDir = path.join("/home/paperclip/results", jobId);
  if (!fs.existsSync(resultsDir)) {
    throw new Error("Result folder does not exist yet.");
  }
  const normalizedType = type === "all" ? null : type;
  const zip = new AdmZip();

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (!normalizedType || fullPath.toLowerCase().endsWith(`.${normalizedType}`)) {
        zip.addLocalFile(fullPath, path.dirname(path.relative(resultsDir, fullPath)));
      }
    }
  }

  walk(resultsDir);
  if (zip.getEntries().length === 0) {
    throw new Error(`No ${type} result files are available yet.`);
  }
  const zipPath = path.join("/tmp", `${jobId}-${type}-${Date.now()}.zip`);
  zip.writeZip(zipPath);
  return zipPath;
}

app.get(`${apiBase}/health`, async (_req, res) => {
  const result = await pool.query("SELECT NOW() AS now");
  res.json({ ok: true, now: result.rows[0].now, timezone: config.defaultTimezone });
});

app.post(`${apiBase}/auth/register`, async (req, res) => {
  const { email, password, fullName, timezone } = req.body || {};
  if (!email || !password || !fullName) {
    return res.status(400).json({ error: "Email, password, and full name are required." });
  }
  const passwordHash = await bcrypt.hash(password, 10);
  try {
    const result = await pool.query(
      `
        INSERT INTO users (email, password_hash, full_name, role, status, timezone)
        VALUES ($1, $2, $3, 'member', 'pending', $4)
        RETURNING id, email, full_name, role, status, timezone, created_at, updated_at
      `,
      [email.trim().toLowerCase(), passwordHash, fullName.trim(), timezone || config.defaultTimezone],
    );
    res.status(201).json({ user: toUser(result.rows[0]) });
  } catch (error) {
    if (String(error.message).includes("users_email_key")) {
      return res.status(409).json({ error: "Email already exists." });
    }
    throw error;
  }
});

app.post(`${apiBase}/auth/login`, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }
  const result = await pool.query("SELECT * FROM users WHERE email = $1", [email.trim().toLowerCase()]);
  if (!result.rowCount) {
    return res.status(401).json({ error: "Invalid credentials." });
  }
  const user = result.rows[0];
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    return res.status(401).json({ error: "Invalid credentials." });
  }
  req.session.userId = user.id;
  res.json({ user: toUser(user) });
});

app.post(`${apiBase}/auth/logout`, authRequired, (req, res) => {
  req.session.destroy(() => {
    res.json({ ok: true });
  });
});

app.get(`${apiBase}/auth/me`, authRequired, (req, res) => {
  res.json({ user: req.user, defaultTimezone: config.defaultTimezone });
});

app.patch(`${apiBase}/me/settings`, authRequired, async (req, res) => {
  const { timezone } = req.body || {};
  if (!timezone) {
    return res.status(400).json({ error: "Timezone is required." });
  }
  const result = await pool.query(
    `UPDATE users SET timezone = $2, updated_at = NOW() WHERE id = $1 RETURNING id, email, full_name, role, status, timezone, created_at, updated_at`,
    [req.user.id, timezone],
  );
  res.json({ user: toUser(result.rows[0]) });
});

app.get(`${apiBase}/dashboard`, authRequired, approvedRequired, async (req, res) => {
  await syncJobsIfStale();
  const jobsResult =
    req.user.role === "admin"
      ? await pool.query(`SELECT * FROM jobs ORDER BY created_at DESC NULLS LAST, id ASC`)
      : await pool.query(
          `
            SELECT j.*
            FROM jobs j
            JOIN job_memberships jm ON jm.job_id = j.id
            WHERE jm.user_id = $1
            ORDER BY j.created_at DESC NULLS LAST, j.id ASC
          `,
          [req.user.id],
        );

  const jobs = [];
  for (const row of jobsResult.rows) {
    const recentResult = await pool.query(
      `
        SELECT *
        FROM job_files
        WHERE job_id = $1 AND status = 'done'
        ORDER BY source_rel ASC
        LIMIT 6
      `,
      [row.id],
    );
    jobs.push({ ...mapJob(row), recentCompletedFiles: recentResult.rows.map(mapFile) });
  }

  const summary = jobs.reduce(
    (acc, job) => {
      acc.totalJobs += 1;
      acc.totalFiles += job.totalFiles;
      acc.doneFiles += job.doneFiles;
      acc.failedFiles += job.failedFiles;
      return acc;
    },
    { totalJobs: 0, totalFiles: 0, doneFiles: 0, failedFiles: 0 },
  );

  res.json({
    summary,
    jobs,
    timezone: req.user.timezone || config.defaultTimezone,
    translator: await translatorStatus(),
  });
});

app.get(`${apiBase}/jobs/:jobId`, authRequired, approvedRequired, async (req, res) => {
  await syncJobsIfStale();
  const { jobId } = req.params;
  if (!(await userCanAccessJob(req.user.id, req.user.role, jobId))) {
    return res.status(404).json({ error: "Job not found." });
  }

  const jobResult = await pool.query("SELECT * FROM jobs WHERE id = $1", [jobId]);
  if (!jobResult.rowCount) {
    return res.status(404).json({ error: "Job not found." });
  }
  const job = mapJob(jobResult.rows[0]);

  const filesResult = await pool.query(
    `SELECT * FROM job_files WHERE job_id = $1 ORDER BY
      CASE status
        WHEN 'processing' THEN 1
        WHEN 'failed' THEN 2
        WHEN 'done' THEN 3
        ELSE 4
      END,
      source_rel ASC`,
    [jobId],
  );

  const membersResult = await pool.query(
    `
      SELECT u.id, u.email, u.full_name, u.role, u.status, u.timezone, jm.access_level
      FROM job_memberships jm
      JOIN users u ON u.id = jm.user_id
      WHERE jm.job_id = $1
      ORDER BY jm.access_level ASC, u.email ASC
    `,
    [jobId],
  );

  res.json({
    job,
    files: filesResult.rows.map(mapFile),
    members: membersResult.rows.map((row) => ({
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      status: row.status,
      timezone: row.timezone,
      accessLevel: row.access_level,
    })),
    timezone: req.user.timezone || config.defaultTimezone,
  });
});

app.get(`${apiBase}/jobs/:jobId/download`, authRequired, approvedRequired, async (req, res) => {
  const { jobId } = req.params;
  const type = String(req.query.type || "all").toLowerCase();
  if (!["all", "docx", "pdf", "html"].includes(type)) {
    return res.status(400).json({ error: "type must be one of: all, docx, pdf, html." });
  }
  if (!(await userCanAccessJob(req.user.id, req.user.role, jobId))) {
    return res.status(404).json({ error: "Job not found." });
  }
  try {
    const zipPath = createFilteredResultZip(jobId, type);
    res.download(zipPath, `${jobId}-${type}.zip`, (error) => {
      fs.rm(zipPath, { force: true }, () => {});
      if (error && !res.headersSent) {
        res.status(500).json({ error: error.message });
      }
    });
  } catch (error) {
    res.status(404).json({ error: error.message });
  }
});

app.get(`${apiBase}/jobs/:jobId/files/:slug`, authRequired, approvedRequired, async (req, res) => {
  const { jobId, slug } = req.params;
  if (!(await userCanAccessJob(req.user.id, req.user.role, jobId))) {
    return res.status(404).json({ error: "File not found." });
  }
  const result = await pool.query("SELECT * FROM job_files WHERE job_id = $1 AND slug = $2", [jobId, slug]);
  if (!result.rowCount) {
    return res.status(404).json({ error: "File not found." });
  }
  res.json({ file: mapFile(result.rows[0]) });
});

app.get(`${apiBase}/admin/users`, authRequired, adminRequired, async (_req, res) => {
  const result = await pool.query(
    `SELECT id, email, full_name, role, status, timezone, created_at, updated_at FROM users ORDER BY created_at ASC`,
  );
  res.json({ users: result.rows.map(toUser) });
});

app.patch(`${apiBase}/admin/users/:userId`, authRequired, adminRequired, async (req, res) => {
  const { userId } = req.params;
  const { role, status, timezone, fullName } = req.body || {};
  const existing = await pool.query("SELECT * FROM users WHERE id = $1", [userId]);
  if (!existing.rowCount) {
    return res.status(404).json({ error: "User not found." });
  }
  const current = existing.rows[0];
  const result = await pool.query(
    `
      UPDATE users
      SET role = $2, status = $3, timezone = $4, full_name = $5, updated_at = NOW()
      WHERE id = $1
      RETURNING id, email, full_name, role, status, timezone, created_at, updated_at
    `,
    [userId, role || current.role, status || current.status, timezone || current.timezone, fullName || current.full_name],
  );
  res.json({ user: toUser(result.rows[0]) });
});

app.get(`${apiBase}/admin/jobs`, authRequired, adminRequired, async (_req, res) => {
  await syncJobsIfStale();
  const jobs = await pool.query("SELECT * FROM jobs ORDER BY created_at DESC NULLS LAST, id ASC");
  const users = await pool.query(
    `SELECT id, email, full_name, role, status, timezone, created_at, updated_at FROM users WHERE status = 'approved' ORDER BY email ASC`,
  );
  res.json({ jobs: jobs.rows.map(mapJob), users: users.rows.map(toUser) });
});

app.post(`${apiBase}/admin/jobs/:jobId/members`, authRequired, adminRequired, async (req, res) => {
  const { jobId } = req.params;
  const { userId, accessLevel } = req.body || {};
  if (!userId) {
    return res.status(400).json({ error: "userId is required." });
  }
  await pool.query(
    `
      INSERT INTO job_memberships (job_id, user_id, access_level)
      VALUES ($1, $2, $3)
      ON CONFLICT (job_id, user_id) DO UPDATE SET access_level = EXCLUDED.access_level
    `,
    [jobId, userId, accessLevel || "viewer"],
  );
  res.json({ ok: true });
});

app.delete(`${apiBase}/admin/jobs/:jobId`, authRequired, adminRequired, async (req, res) => {
  const { jobId } = req.params;
  const safeJobId = path.basename(jobId);
  if (safeJobId !== jobId) {
    return res.status(400).json({ error: "Invalid job id." });
  }
  await pool.query("DELETE FROM jobs WHERE id = $1", [jobId]);
  const targets = [
    `/home/paperclip/jobs/${jobId}`,
    `/home/paperclip/work/${jobId}`,
    `/home/paperclip/results/${jobId}`,
    `/srv/public/results/paperclip-published/${jobId}`,
  ];
  for (const target of targets) {
    await fs.promises.rm(target, { recursive: true, force: true });
  }
  res.json({ ok: true });
});

app.delete(`${apiBase}/admin/jobs/:jobId/members/:userId`, authRequired, adminRequired, async (req, res) => {
  const { jobId, userId } = req.params;
  await pool.query("DELETE FROM job_memberships WHERE job_id = $1 AND user_id = $2", [jobId, userId]);
  res.json({ ok: true });
});

app.post(`${apiBase}/admin/import-jobs`, authRequired, adminRequired, async (_req, res) => {
  childProcess.execFile("node", [path.join(__dirname, "importJobs.js")], (error, stdout, stderr) => {
    if (error) {
      return res.status(500).json({ error: stderr || error.message });
    }
    res.json({ ok: true, output: stdout.trim() });
  });
});

app.post(`${apiBase}/jobs/check-upload`, authRequired, approvedRequired, upload.single("archive"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "ZIP file is required." });
  }
  if (!req.file.originalname.toLowerCase().endsWith(".zip")) {
    fs.rmSync(req.file.path, { force: true });
    return res.status(400).json({ error: "Only .zip uploads are supported for now." });
  }
  try {
    const check = checkZipPattern(req.file.path, req.file.originalname);
    res.json({
      upload: {
        token: path.basename(req.file.path),
        originalName: req.file.originalname,
      },
      check,
    });
  } catch (error) {
    fs.rmSync(req.file.path, { force: true });
    res.status(400).json({ error: `Could not inspect ZIP: ${error.message}` });
  }
});

app.post(`${apiBase}/jobs/create-from-upload`, authRequired, approvedRequired, async (req, res) => {
  const { token, originalName, force } = req.body || {};
  if (!token || !originalName) {
    return res.status(400).json({ error: "Upload token and originalName are required." });
  }
  const uploadedPath = path.join(UPLOAD_DIR, path.basename(token));
  if (!fs.existsSync(uploadedPath)) {
    return res.status(404).json({ error: "Uploaded file no longer exists." });
  }
  const check = checkZipPattern(uploadedPath, originalName);
  if (!check.ok && !force) {
    return res.status(422).json({ error: "ZIP does not match the expected workflow pattern.", check });
  }

  const safeName = originalName.replace(/[^\p{L}\p{N} ._()\\-]/gu, "_");
  let inboxPath = path.join(INBOX_DIR, safeName);
  const ext = path.extname(safeName);
  const stem = path.basename(safeName, ext);
  let counter = 1;
  while (fs.existsSync(inboxPath)) {
    inboxPath = path.join(INBOX_DIR, `${stem}-${counter}${ext}`);
    counter += 1;
  }
  fs.renameSync(uploadedPath, inboxPath);
  const jobId = check.jobId;
  await execFile("python3", ["/home/paperclip/translator_pipeline/intake.py", "--zip", inboxPath], {
    cwd: "/home/paperclip/translator_pipeline",
    env: { ...process.env, HOME: "/home/paperclip" },
  });
  await execFile("chown", [
    "-R",
    "paperclip:paperclip",
    `/home/paperclip/jobs/${jobId}`,
    `/home/paperclip/work/${jobId}`,
    `/home/paperclip/results/${jobId}`,
    `/srv/public/results/paperclip-published/${jobId}`,
  ]).catch(() => {});
  await syncJobsIfStale(0);
  await pool.query(
    `
      INSERT INTO job_memberships (job_id, user_id, access_level)
      VALUES ($1, $2, 'owner')
      ON CONFLICT (job_id, user_id) DO UPDATE SET access_level = 'owner'
    `,
    [jobId, req.user.id],
  );
  res.json({ ok: true, jobId, inboxPath, check });
});

app.get(`${apiBase}/admin/translator`, authRequired, adminRequired, async (_req, res) => {
  res.json({ translator: await translatorStatus() });
});

app.post(`${apiBase}/admin/translator/resume`, authRequired, adminRequired, async (_req, res) => {
  await execFile("systemctl", ["start", "paperclip-translator.timer"]);
  res.json({ translator: await translatorStatus() });
});

app.post(`${apiBase}/admin/translator/stop`, authRequired, adminRequired, async (_req, res) => {
  await execFile("systemctl", ["stop", "paperclip-translator.timer", "paperclip-translator.service"]);
  res.json({ translator: await translatorStatus() });
});

app.get(`${apiBase}/timezones`, (_req, res) => {
  res.json({
    timezones: [
      "Australia/Sydney",
      "UTC",
      "Europe/Berlin",
      "Asia/Bangkok",
      "Asia/Singapore",
      "Asia/Tokyo",
      "America/New_York",
      "America/Los_Angeles",
    ],
  });
});

if (fs.existsSync(clientDistDir)) {
  app.use(config.appBasePath, express.static(clientDistDir));
  app.get(`${config.appBasePath}/*splat`, (_req, res) => {
    res.sendFile(path.join(clientDistDir, "index.html"));
  });
}

app.listen(config.port, () => {
  console.log(`Translation dashboard app listening on ${config.port}`);
});

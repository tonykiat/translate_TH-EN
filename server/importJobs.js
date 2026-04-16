import fs from "fs";
import path from "path";

import { pool, withClient } from "./db.js";
import {
  ensureArray,
  filePublicLinks,
  filenameSlug,
  formatDurationHuman,
  listJobDirectories,
  readJson,
  safeIso,
  translatedBaseName,
} from "./utils.js";

const RUN_NEXT_COMMAND = "su - paperclip -c 'cd /home/paperclip/translator_pipeline && python3 run_next.py --intake'";

function computeEta(createdAt, totalFiles, doneFiles) {
  if (!createdAt || !totalFiles || !doneFiles || doneFiles >= totalFiles) {
    return { etaSeconds: null, estimatedFinishAt: null };
  }
  const created = new Date(createdAt);
  const elapsedSeconds = (Date.now() - created.getTime()) / 1000;
  if (elapsedSeconds <= 0) {
    return { etaSeconds: null, estimatedFinishAt: null };
  }
  const rate = doneFiles / elapsedSeconds;
  if (rate <= 0) {
    return { etaSeconds: null, estimatedFinishAt: null };
  }
  const remaining = totalFiles - doneFiles;
  const etaSeconds = Math.round(remaining / rate);
  return {
    etaSeconds,
    estimatedFinishAt: new Date(Date.now() + etaSeconds * 1000).toISOString(),
  };
}

function collectFileRows(jobId, progress) {
  const statuses = [
    ...ensureArray(progress.completed_files).map((sourceRel) => ({ sourceRel, status: "done" })),
    ...ensureArray(progress.processing_files).map((sourceRel) => ({ sourceRel, status: "processing" })),
    ...ensureArray(progress.pending_files).map((sourceRel) => ({ sourceRel, status: "pending" })),
  ];

  const failedEntries = Object.entries(progress.failed || {}).map(([sourceRel, errorMessage]) => ({
    sourceRel,
    status: "failed",
    errorMessage: typeof errorMessage === "string" ? errorMessage : JSON.stringify(errorMessage),
  }));

  const map = new Map();
  for (const item of [...statuses, ...failedEntries]) {
    map.set(item.sourceRel, item);
  }
  return Array.from(map.values()).map((item) => {
    const links = filePublicLinks(jobId, item.sourceRel);
    return {
      sourceRel: item.sourceRel,
      translatedName: `${translatedBaseName(item.sourceRel)}.docx`,
      slug: filenameSlug(item.sourceRel),
      status: item.status,
      reviewUrl: item.status === "done" ? links.reviewUrl : null,
      htmlUrl: item.status === "done" ? links.htmlUrl : null,
      pdfUrl: item.status === "done" ? links.pdfUrl : null,
      docxUrl: item.status === "done" ? links.docxUrl : null,
      errorMessage: item.errorMessage || null,
    };
  });
}

async function main() {
  await withClient(async (client) => {
    const adminResult = await client.query("SELECT id FROM users WHERE role = 'admin' ORDER BY id ASC LIMIT 1");
    if (adminResult.rowCount === 0) {
      throw new Error("No admin user found. Run db:init first.");
    }
    const adminId = adminResult.rows[0].id;

    for (const jobDir of listJobDirectories()) {
      const jobJsonPath = path.join(jobDir, "job.json");
      const progressJsonPath = path.join(jobDir, "progress.json");
      if (!fs.existsSync(jobJsonPath) || !fs.existsSync(progressJsonPath)) {
        continue;
      }

      const job = readJson(jobJsonPath);
      const progress = readJson(progressJsonPath);
      const jobId = job.job_id;
      const totalFiles = Number(progress.total_files || 0);
      const doneFiles = Number(progress.done_files || 0);
      const failedFiles = Number(progress.failed_files || 0);
      const pendingFiles = ensureArray(progress.pending_files).length;
      const processingFiles = ensureArray(progress.processing_files).length;
      const percentComplete = totalFiles ? Number(((doneFiles / totalFiles) * 100).toFixed(2)) : 0;
      const derivedStatus =
        totalFiles > 0 && doneFiles + failedFiles >= totalFiles && pendingFiles === 0 && processingFiles === 0
          ? failedFiles > 0
            ? "completed_with_errors"
            : "completed"
          : job.status || "active";
      const { etaSeconds, estimatedFinishAt } = computeEta(job.created_at, totalFiles, doneFiles);
      const publicBaseUrl = `https://base.tonyai.au/results/paperclip-published/${jobId}`;
      const zipUrl = `${publicBaseUrl}/${jobId}.zip`;
      const latestCompletedFile = ensureArray(progress.completed_files).slice(-1)[0] || null;
      const latestPendingFile = ensureArray(progress.pending_files)[0] || null;

      await client.query(
        `
          INSERT INTO jobs (
            id, source_zip, source_root_name, status, created_at, updated_at, total_files, done_files, failed_files,
            pending_files, processing_files, percent_complete, eta_seconds, estimated_finish_at, latest_completed_file,
            latest_pending_file, public_base_url, zip_url, progress_json_path, job_json_path, resume_command, source_of_truth
          )
          VALUES (
            $1, $2, $3, $4, $5, NOW(), $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, 'filesystem'
          )
          ON CONFLICT (id) DO UPDATE SET
            source_zip = EXCLUDED.source_zip,
            source_root_name = EXCLUDED.source_root_name,
            status = EXCLUDED.status,
            created_at = EXCLUDED.created_at,
            updated_at = NOW(),
            total_files = EXCLUDED.total_files,
            done_files = EXCLUDED.done_files,
            failed_files = EXCLUDED.failed_files,
            pending_files = EXCLUDED.pending_files,
            processing_files = EXCLUDED.processing_files,
            percent_complete = EXCLUDED.percent_complete,
            eta_seconds = EXCLUDED.eta_seconds,
            estimated_finish_at = EXCLUDED.estimated_finish_at,
            latest_completed_file = EXCLUDED.latest_completed_file,
            latest_pending_file = EXCLUDED.latest_pending_file,
            public_base_url = EXCLUDED.public_base_url,
            zip_url = EXCLUDED.zip_url,
            progress_json_path = EXCLUDED.progress_json_path,
            job_json_path = EXCLUDED.job_json_path,
            resume_command = EXCLUDED.resume_command,
            source_of_truth = EXCLUDED.source_of_truth
        `,
        [
          jobId,
          job.source_zip,
          job.source_root_name || null,
          derivedStatus,
          safeIso(job.created_at),
          totalFiles,
          doneFiles,
          failedFiles,
          pendingFiles,
          processingFiles,
          percentComplete,
          etaSeconds,
          safeIso(estimatedFinishAt),
          latestCompletedFile,
          latestPendingFile,
          publicBaseUrl,
          zipUrl,
          progressJsonPath,
          jobJsonPath,
          RUN_NEXT_COMMAND,
        ],
      );

      const rows = collectFileRows(jobId, progress);
      for (const row of rows) {
        await client.query(
          `
            INSERT INTO job_files (
              job_id, source_rel, translated_name, slug, status, review_url, html_url, pdf_url, docx_url, error_message, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
            ON CONFLICT (job_id, source_rel) DO UPDATE SET
              translated_name = EXCLUDED.translated_name,
              slug = EXCLUDED.slug,
              status = EXCLUDED.status,
              review_url = EXCLUDED.review_url,
              html_url = EXCLUDED.html_url,
              pdf_url = EXCLUDED.pdf_url,
              docx_url = EXCLUDED.docx_url,
              error_message = EXCLUDED.error_message,
              updated_at = NOW()
          `,
          [
            jobId,
            row.sourceRel,
            row.translatedName,
            row.slug,
            row.status,
            row.reviewUrl,
            row.htmlUrl,
            row.pdfUrl,
            row.docxUrl,
            row.errorMessage,
          ],
        );
      }

      await client.query("DELETE FROM job_files WHERE job_id = $1 AND source_rel <> ALL($2::text[])", [
        jobId,
        rows.map((row) => row.sourceRel),
      ]);

      await client.query(
        `
          INSERT INTO job_memberships (job_id, user_id, access_level)
          VALUES ($1, $2, 'owner')
          ON CONFLICT (job_id, user_id) DO UPDATE SET access_level = 'owner'
        `,
        [jobId, adminId],
      );
    }
  });

  console.log("Jobs imported.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

import fs from "fs";
import path from "path";

export const FILES_BASE_DIR = "/home/paperclip/jobs";
export const INBOX_DIR = "/home/paperclip/inbox";
export const UPLOAD_DIR = "/home/paperclip/uploads";
export const PUBLIC_RESULTS_BASE_URL = "https://base.tonyai.au/results/paperclip-published";

export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

export function filenameSlug(sourceRel) {
  const stem = path.basename(sourceRel, path.extname(sourceRel)).replace(/_TH-EN$/, "");
  return slugify(stem).slice(0, 80) || "file";
}

export function translatedBaseName(sourceRel) {
  return `${path.basename(sourceRel, path.extname(sourceRel))}_TH-EN`;
}

export function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

export function listJobDirectories() {
  if (!fs.existsSync(FILES_BASE_DIR)) {
    return [];
  }
  return fs
    .readdirSync(FILES_BASE_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(FILES_BASE_DIR, entry.name));
}

export function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

export function safeIso(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function formatDurationHuman(totalSeconds) {
  if (totalSeconds == null || Number.isNaN(totalSeconds)) return null;
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

export function filePublicLinks(jobId, sourceRel) {
  const slug = filenameSlug(sourceRel);
  const base = `${PUBLIC_RESULTS_BASE_URL}/${jobId}/${slug}`;
  return {
    slug,
    reviewUrl: `${base}/`,
    htmlUrl: `${base}/content.html`,
    pdfUrl: `${base}/download.pdf`,
    docxUrl: `${base}/download.docx`,
  };
}

export function translatedFilePath(sourceRel) {
  const dir = path.dirname(sourceRel);
  return path.join(dir, `${translatedBaseName(sourceRel)}.docx`);
}

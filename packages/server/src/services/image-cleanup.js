// packages/server/src/services/image-cleanup.js
// Periodic cleanup for orphaned question image files

const fs = require("fs");
const path = require("path");
const { get } = require("../db");
const { getUploadsDir, imageConfig } = require("../db/paths");

const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_INTERVAL_HOURS = 24;

function resolveNumber(value, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

/**
 * Delete orphaned files in uploads/questions when they are older than threshold.
 *
 * @param {Object} [options]
 * @param {string} [options.uploadsDir]
 * @param {number} [options.maxOrphanAgeHours]
 * @param {number} [options.nowMs]
 * @param {boolean} [options.dryRun]
 * @returns {Object} cleanup summary
 */
function cleanupOrphanedImages(options = {}) {
  const uploadsDir = options.uploadsDir || getUploadsDir();
  const maxOrphanAgeHours = resolveNumber(
    options.maxOrphanAgeHours,
    imageConfig.orphanCleanupHours
  );
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const dryRun = options.dryRun === true;

  const summary = {
    uploadsDir,
    scannedFiles: 0,
    referencedFiles: 0,
    recentOrphans: 0,
    deletedFiles: 0,
    skippedEntries: 0,
    errors: 0,
    deletedFileNames: [],
  };

  if (!fs.existsSync(uploadsDir)) {
    return summary;
  }

  const entries = fs.readdirSync(uploadsDir);

  for (const entry of entries) {
    const fullPath = path.join(uploadsDir, entry);

    try {
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) {
        summary.skippedEntries++;
        continue;
      }

      summary.scannedFiles++;

      const ref = get(
        "SELECT COUNT(*) as count FROM questions WHERE image_path = ?",
        [entry]
      );
      const refCount = Number(ref?.count || 0);

      if (refCount > 0) {
        summary.referencedFiles++;
        continue;
      }

      const ageHours = Math.max(0, (nowMs - stat.mtimeMs) / HOUR_MS);
      if (ageHours <= maxOrphanAgeHours) {
        summary.recentOrphans++;
        continue;
      }

      if (!dryRun) {
        fs.unlinkSync(fullPath);
      }

      summary.deletedFiles++;
      summary.deletedFileNames.push(entry);
    } catch (error) {
      summary.errors++;
      console.error(`Failed to process upload file ${entry}:`, error.message);
    }
  }

  return summary;
}

/**
 * Start periodic orphan cleanup scheduler.
 *
 * @param {Object} [options]
 * @param {number} [options.intervalHours]
 * @param {boolean} [options.runOnStart]
 * @param {Object} [options.cleanupOptions]
 * @param {Console} [options.logger]
 * @returns {{stop: Function, runNow: Function, intervalMs: number}}
 */
function startOrphanCleanupJob(options = {}) {
  const intervalHours = resolveNumber(
    options.intervalHours ?? process.env.ORPHAN_CLEANUP_INTERVAL_HOURS,
    DEFAULT_INTERVAL_HOURS
  );
  const intervalMs = intervalHours * HOUR_MS;
  const runOnStart = options.runOnStart !== false;
  const cleanupOptions = options.cleanupOptions || {};
  const logger = options.logger || console;

  const runCleanup = (reason = "scheduled") => {
    const summary = cleanupOrphanedImages(cleanupOptions);
    logger.log(
      `[image-cleanup] ${reason}: scanned=${summary.scannedFiles}, referenced=${summary.referencedFiles}, recentOrphans=${summary.recentOrphans}, deleted=${summary.deletedFiles}, errors=${summary.errors}`
    );
    return summary;
  };

  if (runOnStart) {
    runCleanup("startup");
  }

  const timer = setInterval(() => {
    runCleanup("scheduled");
  }, intervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }

  return {
    intervalMs,
    runNow: () => runCleanup("manual"),
    stop: () => clearInterval(timer),
  };
}

module.exports = {
  cleanupOrphanedImages,
  startOrphanCleanupJob,
};

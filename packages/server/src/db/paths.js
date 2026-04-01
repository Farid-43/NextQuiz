// packages/server/src/db/paths.js
// Centralized path utilities for data directories and uploads
// Phase A: Image Questions Feature

const path = require("path");
const fs = require("fs");

/**
 * Get the base data directory for the application.
 * Uses NEXTQUIZ_DATA_DIR env var if set (Electron production mode),
 * otherwise defaults to packages/server/data
 * @returns {string} Absolute path to data directory
 */
function getDataDir() {
  return process.env.NEXTQUIZ_DATA_DIR || path.join(__dirname, "../../data");
}

/**
 * Get the uploads directory for question images.
 * @returns {string} Absolute path to question images upload directory
 */
function getUploadsDir() {
  return path.join(getDataDir(), "uploads", "questions");
}

/**
 * Ensure the uploads directory exists.
 * Creates it recursively if it doesn't exist.
 * @returns {string} Absolute path to the created/existing directory
 */
function ensureUploadsDir() {
  const uploadsDir = getUploadsDir();
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
    console.log(`📁 Created uploads directory: ${uploadsDir}`);
  }
  return uploadsDir;
}

/**
 * Get configuration values for image uploads.
 * Values can be overridden via environment variables.
 */
const imageConfig = {
  // Maximum file size in bytes (default: 2MB for LAN bandwidth)
  maxSizeBytes: parseInt(process.env.MAX_IMAGE_SIZE_MB || "2", 10) * 1024 * 1024,
  
  // Maximum dimensions in pixels
  maxWidth: parseInt(process.env.MAX_IMAGE_WIDTH || "2048", 10),
  maxHeight: parseInt(process.env.MAX_IMAGE_HEIGHT || "2048", 10),
  
  // Allowed MIME types
  allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  
  // Hours before orphaned images are cleaned up
  orphanCleanupHours: parseInt(process.env.ORPHAN_CLEANUP_HOURS || "24", 10),
};

module.exports = {
  getDataDir,
  getUploadsDir,
  ensureUploadsDir,
  imageConfig,
};

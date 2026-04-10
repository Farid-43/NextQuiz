// packages/server/src/routes/media.js
// Media upload routes - Phase B: Image Questions Feature
// Handles image uploads for quiz questions

const { v4: uuidv4 } = require("uuid");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { run } = require("../db");
const { authenticateTeacher } = require("./auth");
const { getUploadsDir, imageConfig } = require("../db/paths");

const UPLOAD_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const UPLOAD_RATE_LIMIT_MAX = 10;
const uploadRateLimitState = new Map();

// Magic bytes for file type verification
const MAGIC_BYTES = {
  "image/jpeg": [
    [0xff, 0xd8, 0xff, 0xe0],
    [0xff, 0xd8, 0xff, 0xe1],
    [0xff, 0xd8, 0xff, 0xe2],
    [0xff, 0xd8, 0xff, 0xe8],
    [0xff, 0xd8, 0xff, 0xdb],
  ],
  "image/png": [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  "image/gif": [
    [0x47, 0x49, 0x46, 0x38, 0x37, 0x61], // GIF87a
    [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], // GIF89a
  ],
  "image/webp": null, // Special handling: RIFF....WEBP
};

// Dangerous file signatures to reject (executables, scripts, etc.)
const DANGEROUS_SIGNATURES = [
  [0x4d, 0x5a], // MZ (Windows EXE)
  [0x7f, 0x45, 0x4c, 0x46], // ELF (Linux executable)
  [0x23, 0x21], // #! (shell script)
  [0x50, 0x4b, 0x03, 0x04], // PK (ZIP/Office docs)
  [0x25, 0x50, 0x44, 0x46], // %PDF
];

/**
 * Simple in-memory upload rate limiter (per teacher).
 * Returns limiter status and retry hint.
 * @param {number|string} teacherId
 * @returns {{ limited: boolean, retryAfterSec: number }}
 */
function consumeUploadQuota(teacherId) {
  const nowMs = Date.now();
  const key = String(teacherId || "anonymous");
  const existing = uploadRateLimitState.get(key);

  if (!existing || nowMs - existing.windowStartMs >= UPLOAD_RATE_LIMIT_WINDOW_MS) {
    uploadRateLimitState.set(key, {
      windowStartMs: nowMs,
      count: 1,
    });

    return {
      limited: false,
      retryAfterSec: Math.ceil(UPLOAD_RATE_LIMIT_WINDOW_MS / 1000),
    };
  }

  existing.count += 1;
  uploadRateLimitState.set(key, existing);

  if (existing.count > UPLOAD_RATE_LIMIT_MAX) {
    const elapsedMs = nowMs - existing.windowStartMs;
    const retryAfterMs = Math.max(0, UPLOAD_RATE_LIMIT_WINDOW_MS - elapsedMs);
    return {
      limited: true,
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
    };
  }

  return {
    limited: false,
    retryAfterSec: Math.ceil(
      Math.max(0, UPLOAD_RATE_LIMIT_WINDOW_MS - (nowMs - existing.windowStartMs)) /
        1000
    ),
  };
}

/**
 * Write image-related events to event_log.
 * @param {string} eventType
 * @param {number|null} actorUserId
 * @param {Object} details
 */
function logImageEvent(eventType, actorUserId, details) {
  try {
    run(
      "INSERT INTO event_log (event_type, student_id, payload, processed, created_at) VALUES (?, ?, ?, 1, ?)",
      [eventType, actorUserId ?? null, JSON.stringify(details || {}), Date.now()]
    );
  } catch (error) {
    console.warn(`Failed to write image event ${eventType}:`, error.message);
  }
}

/**
 * Verify file magic bytes match declared MIME type
 * @param {Buffer} buffer - File buffer
 * @param {string} declaredMime - Declared MIME type
 * @returns {boolean} - True if valid
 */
function verifyMagicBytes(buffer, declaredMime) {
  if (buffer.length < 12) return false;

  // Check for dangerous signatures first
  for (const sig of DANGEROUS_SIGNATURES) {
    let matches = true;
    for (let i = 0; i < sig.length; i++) {
      if (buffer[i] !== sig[i]) {
        matches = false;
        break;
      }
    }
    if (matches) return false; // Dangerous file detected
  }

  // Special handling for WebP (RIFF....WEBP)
  if (declaredMime === "image/webp") {
    const riff =
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46;
    const webp =
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50;
    return riff && webp;
  }

  // Check against known signatures for declared MIME
  const signatures = MAGIC_BYTES[declaredMime];
  if (!signatures) return false;

  for (const sig of signatures) {
    let matches = true;
    for (let i = 0; i < sig.length; i++) {
      if (buffer[i] !== sig[i]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }

  return false;
}

/**
 * Get image dimensions from buffer (basic implementation)
 * Supports JPEG, PNG, GIF, WebP
 * @param {Buffer} buffer - Image buffer
 * @param {string} mime - MIME type
 * @returns {{ width: number, height: number } | null}
 */
function getImageDimensions(buffer, mime) {
  try {
    switch (mime) {
      case "image/png": {
        // PNG: width at bytes 16-19, height at bytes 20-23
        if (buffer.length < 24) return null;
        const width = buffer.readUInt32BE(16);
        const height = buffer.readUInt32BE(20);
        return { width, height };
      }

      case "image/gif": {
        // GIF: width at bytes 6-7 (little endian), height at bytes 8-9
        if (buffer.length < 10) return null;
        const width = buffer.readUInt16LE(6);
        const height = buffer.readUInt16LE(8);
        return { width, height };
      }

      case "image/jpeg": {
        // JPEG: Need to parse markers to find SOF
        let offset = 2;
        while (offset < buffer.length - 8) {
          if (buffer[offset] !== 0xff) break;
          const marker = buffer[offset + 1];

          // SOF markers (Start Of Frame)
          if (
            marker === 0xc0 ||
            marker === 0xc1 ||
            marker === 0xc2 ||
            marker === 0xc3
          ) {
            const height = buffer.readUInt16BE(offset + 5);
            const width = buffer.readUInt16BE(offset + 7);
            return { width, height };
          }

          // Skip to next marker
          const length = buffer.readUInt16BE(offset + 2);
          offset += 2 + length;
        }
        return null;
      }

      case "image/webp": {
        // WebP: Check for VP8/VP8L/VP8X chunks
        if (buffer.length < 30) return null;

        // Check chunk type at byte 12
        const chunk = buffer.toString("ascii", 12, 16);

        if (chunk === "VP8 ") {
          // Lossy WebP
          // Frame tag at byte 23, dimensions follow
          if (buffer.length < 30) return null;
          const width = buffer.readUInt16LE(26) & 0x3fff;
          const height = buffer.readUInt16LE(28) & 0x3fff;
          return { width, height };
        } else if (chunk === "VP8L") {
          // Lossless WebP
          if (buffer.length < 25) return null;
          const bits = buffer.readUInt32LE(21);
          const width = (bits & 0x3fff) + 1;
          const height = ((bits >> 14) & 0x3fff) + 1;
          return { width, height };
        } else if (chunk === "VP8X") {
          // Extended WebP
          if (buffer.length < 30) return null;
          const width =
            (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16)) + 1;
          const height =
            (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16)) + 1;
          return { width, height };
        }
        return null;
      }

      default:
        return null;
    }
  } catch (e) {
    return null;
  }
}

/**
 * Generate a unique filename for uploaded image
 * @param {string} originalExt - Original file extension
 * @returns {string} - Unique filename
 */
function generateFilename(originalExt) {
  const uuid = uuidv4();
  const timestamp = Date.now();
  // Sanitize extension
  const ext = originalExt.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `question_${uuid}_${timestamp}.${ext}`;
}

/**
 * Get file extension from MIME type
 * @param {string} mime - MIME type
 * @returns {string} - File extension
 */
function getExtensionFromMime(mime) {
  const mimeToExt = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
  };
  return mimeToExt[mime] || "bin";
}

/**
 * Register media routes
 */
async function mediaRoutes(fastify, options) {
  // ============================================
  // POST /api/quiz/media/upload - Upload question image
  // ============================================
  fastify.post(
    "/upload",
    { preHandler: authenticateTeacher },
    async (request, reply) => {
      try {
        const teacherId = request.user?.id ?? null;

        // Limit upload bursts per teacher to reduce abuse and accidental flooding.
        const quota = consumeUploadQuota(teacherId);
        if (quota.limited) {
          reply.header("Retry-After", String(quota.retryAfterSec));
          return reply.code(429).send({
            success: false,
            error: "Too many uploads. Try again later.",
            code: "RATE_LIMITED",
          });
        }

        // Get uploaded file
        const data = await request.file();

        if (!data) {
          return reply.code(400).send({
            success: false,
            error: "No file uploaded",
            code: "NO_FILE",
          });
        }

        const fileBuffer = await data.toBuffer();
        const declaredMime = data.mimetype;
        const originalFilename = data.filename || "unknown";

        // ============================================
        // VALIDATION 1: Check file is not empty
        // ============================================
        if (fileBuffer.length === 0) {
          return reply.code(400).send({
            success: false,
            error: "File is empty",
            code: "FILE_EMPTY",
          });
        }

        // ============================================
        // VALIDATION 2: Check MIME type is allowed
        // ============================================
        if (!imageConfig.allowedMimeTypes.includes(declaredMime)) {
          return reply.code(400).send({
            success: false,
            error: `Invalid file type. Allowed: ${imageConfig.allowedMimeTypes.map((m) => m.split("/")[1].toUpperCase()).join(", ")}`,
            code: "INVALID_MIME_TYPE",
          });
        }

        // ============================================
        // VALIDATION 3: Check file size
        // ============================================
        if (fileBuffer.length > imageConfig.maxSizeBytes) {
          const maxMB = imageConfig.maxSizeBytes / (1024 * 1024);
          return reply.code(400).send({
            success: false,
            error: `File too large. Maximum size: ${maxMB} MB`,
            code: "FILE_TOO_LARGE",
          });
        }

        // ============================================
        // VALIDATION 4: Verify magic bytes match MIME
        // ============================================
        if (!verifyMagicBytes(fileBuffer, declaredMime)) {
          return reply.code(400).send({
            success: false,
            error:
              "File signature does not match declared type. Please upload a valid image file.",
            code: "INVALID_FILE_SIGNATURE",
          });
        }

        // ============================================
        // VALIDATION 5: Get and validate dimensions
        // ============================================
        const dimensions = getImageDimensions(fileBuffer, declaredMime);

        if (!dimensions) {
          return reply.code(400).send({
            success: false,
            error: "Could not read image dimensions. The file may be corrupt.",
            code: "CORRUPT_IMAGE",
          });
        }

        if (
          dimensions.width > imageConfig.maxWidth ||
          dimensions.height > imageConfig.maxHeight
        ) {
          return reply.code(400).send({
            success: false,
            error: `Image dimensions too large. Maximum: ${imageConfig.maxWidth}x${imageConfig.maxHeight} pixels`,
            code: "DIMENSIONS_TOO_LARGE",
          });
        }

        // ============================================
        // GENERATE HASH AND FILENAME
        // ============================================
        const hash = crypto
          .createHash("sha256")
          .update(fileBuffer)
          .digest("hex");
        const ext = getExtensionFromMime(declaredMime);
        const filename = generateFilename(ext);

        // ============================================
        // SAVE FILE TO DISK
        // ============================================
        const uploadsDir = getUploadsDir();
        const filePath = path.join(uploadsDir, filename);

        fs.writeFileSync(filePath, fileBuffer);

        console.log(
          `📷 Image uploaded: ${filename} (${(fileBuffer.length / 1024).toFixed(1)} KB, ${dimensions.width}x${dimensions.height})`
        );

        logImageEvent("IMAGE_UPLOADED", teacherId, {
          path: filename,
          mime: declaredMime,
          size: fileBuffer.length,
          width: dimensions.width,
          height: dimensions.height,
          hash: `sha256:${hash}`,
        });

        // ============================================
        // RETURN SUCCESS RESPONSE
        // ============================================
        return reply.code(201).send({
          success: true,
          image: {
            path: filename,
            url: `/media/questions/${filename}`,
            mime: declaredMime,
            size: fileBuffer.length,
            width: dimensions.width,
            height: dimensions.height,
            hash: `sha256:${hash}`,
          },
        });
      } catch (error) {
        console.error("❌ Image upload error:", error);
        return reply.code(500).send({
          success: false,
          error: "Failed to process image upload",
          code: "UPLOAD_ERROR",
        });
      }
    }
  );

  // ============================================
  // GET /api/quiz/media/info - Get storage info (admin)
  // ============================================
  fastify.get(
    "/info",
    { preHandler: authenticateTeacher },
    async (request, reply) => {
      try {
        const uploadsDir = getUploadsDir();
        let files = [];
        let totalSize = 0;

        if (fs.existsSync(uploadsDir)) {
          files = fs.readdirSync(uploadsDir);
          for (const file of files) {
            try {
              const stat = fs.statSync(path.join(uploadsDir, file));
              totalSize += stat.size;
            } catch (e) {
              // Skip files that can't be read
            }
          }
        }

        return {
          success: true,
          storage: {
            imageCount: files.length,
            totalSizeBytes: totalSize,
            totalSizeMB: (totalSize / (1024 * 1024)).toFixed(2),
            maxSizeMB: 2048, // 2 GB limit
            uploadsDir: uploadsDir,
          },
        };
      } catch (error) {
        console.error("❌ Storage info error:", error);
        return reply.code(500).send({
          success: false,
          error: "Failed to get storage info",
        });
      }
    }
  );
}

module.exports = mediaRoutes;
module.exports.verifyMagicBytes = verifyMagicBytes;
module.exports.getImageDimensions = getImageDimensions;
module.exports.getExtensionFromMime = getExtensionFromMime;
module.exports.generateFilename = generateFilename;

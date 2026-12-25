// packages/server/src/index.js
// Main server entry point - Step 4 Complete

// Use pino-pretty transport only if available (not bundled in production)
let loggerConfig = { level: 'info' };
try {
  require.resolve('pino-pretty');
  loggerConfig.transport = {
    target: 'pino-pretty',
    options: {
      translateTime: 'HH:MM:ss',
      ignore: 'pid,hostname',
    },
  };
} catch (e) {
  // pino-pretty not available in production, use default JSON logger
}

const fastify = require("fastify")({ logger: loggerConfig });
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");
const { initDatabase, closeDatabase } = require("./db");
const { runMigrations } = require("./db/migrations");
const { recoverFromCrash, getRecoveryStats, cleanupOldEvents } = require("./db/recovery");
const { ensureUploadsDir, getUploadsDir } = require("./db/paths");
const { startOrphanCleanupJob } = require("./services/image-cleanup");
const os = require("os");

// Store io instance for use in routes
let io = null;
let orphanCleanupJob = null;

/**
 * Resolve the built student client directory for both dev and packaged modes.
 * Returns null if not found.
 */
function resolveClientDistPath() {
  const candidates = [
    // Dev mode from packages/server/src
    path.join(__dirname, "../../client/dist"),
    // Packaged mode when copied to resources/server/client/dist
    path.join(__dirname, "../client/dist"),
    // Fallback when running from repository root
    path.join(process.cwd(), "packages/client/dist"),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

/**
 * Get the Socket.io instance
 * @returns {Server} Socket.io server instance
 */
function getIO() {
  return io;
}

async function start() {
  try {
    // ============================================
    // REGISTER PLUGINS
    // ============================================
    
    // CORS - Allow all origins for LAN access
    await fastify.register(require("@fastify/cors"), { 
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: true,
    });
    
    // Multipart - For file uploads (question import)
    await fastify.register(require("@fastify/multipart"), {
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB max file size
      },
    });

    // ============================================
    // SETUP UPLOADS DIRECTORY (Phase A: Image Questions)
    // ============================================
    const uploadsDir = ensureUploadsDir();
    
    // Static files - Serve question images
    // Register with decorateReply: false to avoid conflicts with main static route
    await fastify.register(require("@fastify/static"), {
      root: uploadsDir,
      prefix: "/media/questions/",
      decorateReply: false,
      // Cache headers for images (1 hour)
      setHeaders: (res) => {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      },
    });
    console.log(`📷 Media route: /media/questions/ → ${uploadsDir}`);

    // Static files - Serve the built student client app
    const clientDistPath = resolveClientDistPath();
    if (clientDistPath) {
      await fastify.register(require("@fastify/static"), {
        root: clientDistPath,
        prefix: "/",
      });
      console.log(`🌐 Student UI route: / → ${clientDistPath}`);
    } else {
      console.warn("⚠️ Student UI build not found. Non-API routes may fail in this environment.");
    }

    // ============================================
    // INITIALIZE DATABASE
    // ============================================
    console.log("\n📦 Initializing database...");
    await initDatabase();
    runMigrations();

    // ============================================
    // START IMAGE ORPHAN CLEANUP JOB (Phase G)
    // ============================================
    orphanCleanupJob = startOrphanCleanupJob();

    // ============================================
    // CRASH RECOVERY
    // ============================================
    const recovered = recoverFromCrash();
    if (recovered > 0) {
      console.log(`🔄 Recovered ${recovered} events from previous crash`);
    }

    const removed = cleanupOldEvents();
    if (removed > 0) {
      console.log(`🧹 Removed ${removed} old events`);
    }
    
    // Log recovery stats
    const stats = getRecoveryStats();
    console.log(`📊 Event log: ${stats.totalEvents} total, ${stats.processedEvents} processed`);

    // ============================================
    // HEALTH CHECK & API INFO ROUTES
    // ============================================
    
    // Health check endpoint
    fastify.get("/api/health", async () => {
      return { 
        status: "ok", 
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      };
    });

    // Server info endpoint (for teacher app)
    fastify.get("/api/info", async () => {
      const interfaces = os.networkInterfaces();
      const addresses = [];
      
      Object.values(interfaces)
        .flat()
        .forEach((iface) => {
          if (iface && iface.family === "IPv4" && !iface.internal) {
            addresses.push(iface.address);
          }
        });

      return {
        version: "1.0.0",
        addresses,
        port: process.env.PORT || 3000,
        recoveryStats: getRecoveryStats(),
      };
    });

    // ============================================
    // REGISTER API ROUTES
    // ============================================
    
    // Auth routes (Step 5)
    fastify.register(require('./routes/auth'), { prefix: '/api/auth' });
    
    // Quiz management routes (Step 6)
    fastify.register(require('./routes/quiz'), { prefix: '/api/quiz' });
    
    // Question management routes (Step 7)
    fastify.register(require('./routes/questions'), { prefix: '/api/quiz' });
    
    // Media upload routes (Phase B: Image Questions)
    fastify.register(require('./routes/media'), { prefix: '/api/quiz/media' });
    
    // Student management routes (Step 21)
    fastify.register(require('./routes/students'), { prefix: '/api/students' });

    // Retire older PWA service workers so student browsers do not keep stale quiz code.
    const retireServiceWorker = async (_request, reply) => {
      reply
        .type("application/javascript; charset=utf-8")
        .header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
        .send(`
self.addEventListener('install', function () {
  self.skipWaiting();
});
self.addEventListener('activate', function (event) {
  event.waitUntil(
    Promise.all([
      self.registration.unregister(),
      caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (key) { return caches.delete(key); }));
      }),
      self.clients.matchAll({ type: 'window' }).then(function (clients) {
        clients.forEach(function (client) { client.navigate(client.url); });
      })
    ])
  );
});
`);
    };
    fastify.get("/sw.js", retireServiceWorker);
    fastify.get("/service-worker.js", retireServiceWorker);

    // TODO: Register more route modules
    // fastify.register(require('./routes/results'), { prefix: '/api/results' });

    // Catch-all route for SPA - serve index.html for client-side routing
    fastify.setNotFoundHandler(async (request, reply) => {
      // If it's an API route, return 404
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Not Found' });
      }

      // Otherwise serve the SPA if static plugin decorated reply.
      if (typeof reply.sendFile === 'function') {
        return reply.sendFile('index.html');
      }

      return reply.code(500).send({
        statusCode: 500,
        error: 'Internal Server Error',
        message: 'Student UI files are missing. Rebuild installer with client dist included.',
      });
    });

    // ============================================
    // START HTTP SERVER
    // ============================================
    const port = process.env.PORT || 3000;
    await fastify.listen({ port, host: "0.0.0.0" });

    // Display startup banner with connection info
    displayStartupBanner(port);

    // ============================================
    // INITIALIZE SOCKET.IO
    // ============================================
    io = new Server(fastify.server, {
      cors: { 
        origin: "*",
        methods: ["GET", "POST"],
      },
      pingTimeout: 60000,
      pingInterval: 25000,
    });

    // Set up socket handlers (Step 9)
    const socketUtils = require('./sockets')(io);

    console.log("✅ Socket.io initialized");
    console.log("\n🚀 Server ready to accept connections!\n");

    // Notify parent process (Electron) that server is ready
    if (process.send) {
      process.send({ type: 'ready', port: Number(port) });
    }

  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
}

/**
 * Display startup banner with server information
 */
function displayStartupBanner(port) {
  const interfaces = os.networkInterfaces();
  const addresses = [];

  Object.values(interfaces)
    .flat()
    .forEach((iface) => {
      if (iface && iface.family === "IPv4" && !iface.internal) {
        addresses.push(iface.address);
      }
    });

  console.log("\n" + "═".repeat(55));
  console.log("  📡 NextQuiz Server is running!");
  console.log("═".repeat(55));

  if (addresses.length > 0) {
    console.log("\n  🖥️  Students can connect at:");
    addresses.forEach((addr) => {
      console.log(`     → http://${addr}:${port}`);
    });
  }

  console.log(`\n  🏠 Local: http://localhost:${port}`);
  console.log(`  📊 Health: http://localhost:${port}/api/health`);
  console.log("\n" + "═".repeat(55));
}

/**
 * Graceful shutdown handler
 */
async function shutdown(signal) {
  console.log(`\n🛑 Received ${signal}, shutting down gracefully...`);

  try {
    // Stop image cleanup interval
    if (orphanCleanupJob) {
      console.log("  → Stopping image cleanup job...");
      orphanCleanupJob.stop();
      orphanCleanupJob = null;
    }

    // Close Socket.io connections
    if (io) {
      console.log("  → Closing Socket.io connections...");
      io.close();
    }

    // Close database
    console.log("  → Saving and closing database...");
    closeDatabase();

    // Close Fastify server
    console.log("  → Closing HTTP server...");
    await fastify.close();

    console.log("✅ Server shutdown complete");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error during shutdown:", error);
    process.exit(1);
  }
}

// Handle shutdown signals
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

// Handle uncaught errors
process.on("uncaughtException", (error) => {
  console.error("❌ Uncaught Exception:", error);
  shutdown("uncaughtException");
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("❌ Unhandled Rejection at:", promise, "reason:", reason);
});

// Start the server
start();

// Export for use in other modules
module.exports = { getIO };

// packages/server/src/index.js
// Main server entry point - Step 4 Complete

const fastify = require("fastify")({ 
  logger: {
    level: 'info',
    transport: {
      target: 'pino-pretty',
      options: {
        translateTime: 'HH:MM:ss',
        ignore: 'pid,hostname',
      },
    },
  },
});
const { Server } = require("socket.io");
const path = require("path");
const { initDatabase, closeDatabase } = require("./db");
const { runMigrations } = require("./db/migrations");
const { recoverFromCrash, getRecoveryStats } = require("./db/recovery");
const os = require("os");

// Store io instance for use in routes
let io = null;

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

    // Static files - Serve the built client app
    await fastify.register(require("@fastify/static"), {
      root: path.join(__dirname, "../../client/dist"),
      prefix: "/",
      decorateReply: false,
    });

    // ============================================
    // INITIALIZE DATABASE
    // ============================================
    console.log("\n📦 Initializing database...");
    await initDatabase();
    runMigrations();

    // ============================================
    // CRASH RECOVERY
    // ============================================
    const recovered = recoverFromCrash();
    if (recovered > 0) {
      console.log(`🔄 Recovered ${recovered} events from previous crash`);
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
    
    // TODO: Register more route modules (Step 8)
    // fastify.register(require('./routes/results'), { prefix: '/api/results' });

    // Catch-all route for SPA - serve index.html for client-side routing
    fastify.setNotFoundHandler(async (request, reply) => {
      // If it's an API route, return 404
      if (request.url.startsWith('/api/')) {
        return reply.code(404).send({ error: 'Not Found' });
      }
      // Otherwise serve the SPA
      return reply.sendFile('index.html');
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

    // TODO: Set up socket handlers (Steps 9-11)
    // require('./sockets')(io);

    // Basic connection logging (will be replaced in Steps 9-11)
    io.on("connection", (socket) => {
      console.log(`🔌 Client connected: ${socket.id}`);
      
      // Send connection confirmation
      socket.emit("connected", { 
        message: "Connected to NextQuiz server",
        socketId: socket.id,
      });

      socket.on("disconnect", (reason) => {
        console.log(`🔌 Client disconnected: ${socket.id} (${reason})`);
      });

      socket.on("error", (error) => {
        console.error(`❌ Socket error for ${socket.id}:`, error);
      });
    });

    console.log("✅ Socket.io initialized");
    console.log("\n🚀 Server ready to accept connections!\n");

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

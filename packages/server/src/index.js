// packages/server/src/index.js
// Main server entry point - to be completed in Step 4

const fastify = require("fastify")({ logger: true });
const { Server } = require("socket.io");
const { initDatabase, closeDatabase } = require("./db");
const { runMigrations } = require("./db/migrations");
const { recoverFromCrash } = require("./db/recovery");
const os = require("os");

async function start() {
  try {
    // Register plugins
    await fastify.register(require("@fastify/cors"), { origin: true });
    await fastify.register(require("@fastify/multipart"));

    // Initialize database (sql.js is async)
    console.log("📦 Initializing database...");
    await initDatabase();
    runMigrations();

    // Run crash recovery on startup
    const recovered = recoverFromCrash();
    if (recovered > 0) {
      console.log(`🔄 Recovered ${recovered} events from previous crash`);
    }

    // Health check route
    fastify.get("/api/health", async () => {
      return { status: "ok", timestamp: new Date().toISOString() };
    });

    // TODO: Register route modules (Steps 5-8)
    // fastify.register(require('./routes/auth'), { prefix: '/api/auth' });
    // fastify.register(require('./routes/quiz'), { prefix: '/api/quiz' });
    // fastify.register(require('./routes/questions'), { prefix: '/api/quiz' });
    // fastify.register(require('./routes/results'), { prefix: '/api/results' });

    // Start server
    const port = process.env.PORT || 3000;
    await fastify.listen({ port, host: "0.0.0.0" });

    // Display IP addresses for students to connect
    console.log("\n" + "=".repeat(50));
    console.log("📡 NextQuiz Server is running!");
    console.log("=".repeat(50));

    const interfaces = os.networkInterfaces();
    const addresses = [];

    Object.values(interfaces)
      .flat()
      .forEach((iface) => {
        if (iface && iface.family === "IPv4" && !iface.internal) {
          addresses.push(iface.address);
        }
      });

    if (addresses.length > 0) {
      console.log("\n🖥️  Students can connect at:");
      addresses.forEach((addr) => {
        console.log(`   http://${addr}:${port}`);
      });
    }

    console.log(`\n🏠 Local: http://localhost:${port}`);
    console.log("=".repeat(50) + "\n");

    // Initialize Socket.io
    const io = new Server(fastify.server, {
      cors: { origin: "*" },
    });

    // TODO: Set up socket handlers (Steps 9-11)
    // require('./sockets')(io);

    io.on("connection", (socket) => {
      console.log(`🔌 Client connected: ${socket.id}`);

      socket.on("disconnect", () => {
        console.log(`🔌 Client disconnected: ${socket.id}`);
      });
    });

    console.log("✅ Socket.io initialized");

  } catch (error) {
    console.error("❌ Failed to start server:", error);
    process.exit(1);
  }
}

// Graceful shutdown
async function shutdown() {
  console.log("\n🛑 Shutting down gracefully...");

  try {
    closeDatabase();
    await fastify.close();
    console.log("✅ Server shutdown complete");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error during shutdown:", error);
    process.exit(1);
  }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

// Start the server
start();

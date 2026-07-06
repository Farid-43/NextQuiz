// packages/server/src/sockets/index.js
// Socket.io Server Setup - Step 9
// Real-time bidirectional communication with crash recovery

const { verifySession, sessions } = require("../routes/auth");
const { get } = require("../db");

// Socket-to-user mapping for quick lookups
const socketToUser = new Map();

// User-to-socket mapping for sending messages to specific users
const userToSocket = new Map();

// Session subscriptions - track which sockets are in which quiz sessions
const sessionSubscriptions = new Map(); // sessionId -> Set of socketIds

function toUserKey(userId) {
  return String(userId);
}

/**
 * Get socket ID for a specific user
 * @param {string} userId - The user's ID
 * @returns {string|null} Socket ID or null if not connected
 */
function getSocketByUserId(userId) {
  return userToSocket.get(toUserKey(userId)) || null;
}

/**
 * Get user data for a specific socket
 * @param {string} socketId - The socket ID
 * @returns {Object|null} User data or null if not found
 */
function getUserBySocketId(socketId) {
  return socketToUser.get(socketId) || null;
}

/**
 * Get all connected sockets for a quiz session
 * @param {string} sessionId - The quiz session ID
 * @returns {Set} Set of socket IDs
 */
function getSessionSockets(sessionId) {
  return sessionSubscriptions.get(sessionId) || new Set();
}

/**
 * Initialize Socket.io with authentication and handlers
 * @param {Server} io - Socket.io server instance
 */
function initializeSockets(io) {
  
  // ============================================
  // AUTHENTICATION MIDDLEWARE
  // ============================================
  io.use((socket, next) => {
    try {
      // Get token from handshake auth or query
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      
      if (!token) {
        console.log(`🔒 Socket ${socket.id}: No auth token provided`);
        return next(new Error("Authentication required"));
      }
      
      // Verify the session token
      const session = verifySession(token);
      
      if (!session) {
        console.log(`🔒 Socket ${socket.id}: Invalid or expired token`);
        return next(new Error("Invalid or expired token"));
      }
      
      // Get user data from database
      const user = get(
        "SELECT id, email, name, role, roll_number FROM users WHERE id = ?",
        [session.userId]
      );
      
      if (!user) {
        console.log(`🔒 Socket ${socket.id}: User not found`);
        return next(new Error("User not found"));
      }
      
      // Attach user data to socket for use in handlers
      socket.user = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        roll_number: user.roll_number,
      };
      socket.token = token;
      
      next();
    } catch (error) {
      console.error(`🔒 Socket auth error:`, error);
      next(new Error("Authentication failed"));
    }
  });

  // ============================================
  // CONNECTION HANDLING
  // ============================================
  io.on("connection", (socket) => {
    const user = socket.user;
    
    console.log(`✅ ${user.name} connected (${user.role}) [${socket.id}]`);
    
    // Track socket-to-user mapping
    socketToUser.set(socket.id, user);
    
    // Track user-to-socket mapping (handle reconnection - replace old socket)
    const userKey = toUserKey(user.id);
    const existingSocketId = userToSocket.get(userKey);
    if (existingSocketId && existingSocketId !== socket.id) {
      if (user.role === "student") {
        const existingSocket = io.sockets.sockets.get(existingSocketId);
        if (existingSocket) {
          existingSocket.emit("auth:replaced", {
            message: "This account was opened in another tab or device.",
            timestamp: Date.now(),
          });
          existingSocket.disconnect(true);
        }
      }
      // User reconnected with new socket, clean up old mapping
      socketToUser.delete(existingSocketId);
      console.log(`🔄 ${user.name} reconnected (old socket: ${existingSocketId})`);
    }
    userToSocket.set(userKey, socket.id);
    
    // Send connection confirmation with user data
    socket.emit("connected", {
      message: "Connected to NextQuiz server",
      socketId: socket.id,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
    });

    // ============================================
    // ROOM MANAGEMENT
    // ============================================
    
    /**
     * Join a quiz session room
     * Students join: session:${sessionId}
     * Teachers join: teacher:${sessionId}
     */
    socket.on("room:join", ({ sessionId }, callback) => {
      if (!sessionId) {
        socket.emit("error", { message: "Session ID is required" });
        callback?.({ success: false, error: "Session ID is required" });
        return;
      }
      
      // Determine room name based on role
      const studentRoom = `session:${sessionId}`;
      const teacherRoom = `teacher:${sessionId}`;
      
      if (user.role === "teacher") {
        socket.join(teacherRoom);
        socket.join(studentRoom); // Teacher also joins student room to receive updates
        console.log(`👨‍🏫 ${user.name} joined teacher room: ${teacherRoom}`);
      } else {
        socket.join(studentRoom);
        console.log(`👨‍🎓 ${user.name} joined session room: ${studentRoom}`);
      }
      
      // Track session subscription
      if (!sessionSubscriptions.has(sessionId)) {
        sessionSubscriptions.set(sessionId, new Set());
      }
      sessionSubscriptions.get(sessionId).add(socket.id);
      
      // Store session ID on socket for disconnect handling
      socket.sessionId = sessionId;
      
      socket.emit("room:joined", { 
        sessionId,
        room: user.role === "teacher" ? teacherRoom : studentRoom,
      });

      callback?.({
        success: true,
        sessionId,
        room: user.role === "teacher" ? teacherRoom : studentRoom,
      });
    });
    
    /**
     * Leave a quiz session room
     */
    socket.on("room:leave", ({ sessionId }) => {
      if (!sessionId) return;
      
      const studentRoom = `session:${sessionId}`;
      const teacherRoom = `teacher:${sessionId}`;
      
      socket.leave(studentRoom);
      socket.leave(teacherRoom);
      
      // Remove from session subscriptions
      const sessionSockets = sessionSubscriptions.get(sessionId);
      if (sessionSockets) {
        sessionSockets.delete(socket.id);
        if (sessionSockets.size === 0) {
          sessionSubscriptions.delete(sessionId);
        }
      }
      
      socket.sessionId = null;
      console.log(`🚪 ${user.name} left session: ${sessionId}`);
    });

    // ============================================
    // HEARTBEAT / PING-PONG
    // ============================================
    
    // Custom heartbeat for application-level connection monitoring
    socket.on("heartbeat", () => {
      socket.emit("heartbeat:ack", { timestamp: Date.now() });
    });

    // ============================================
    // DISCONNECT HANDLING
    // ============================================
    socket.on("disconnect", (reason) => {
      console.log(`❌ ${user.name} disconnected (${reason}) [${socket.id}]`);
      
      // Clean up socket-to-user mapping
      socketToUser.delete(socket.id);
      
      // Only remove user-to-socket if this is the current socket for the user
      const userKey = toUserKey(user.id);
      if (userToSocket.get(userKey) === socket.id) {
        userToSocket.delete(userKey);
      }
      
      // Clean up session subscriptions
      if (socket.sessionId) {
        const sessionId = socket.sessionId;
        const sessionSockets = sessionSubscriptions.get(sessionId);
        if (sessionSockets) {
          sessionSockets.delete(socket.id);
          if (sessionSockets.size === 0) {
            sessionSubscriptions.delete(sessionId);
          }
        }
        
        // Notify teacher if student disconnected
        if (user.role === "student") {
          io.to(`teacher:${sessionId}`).emit("student:disconnected", {
            studentId: user.id,
            studentName: user.name,
            timestamp: Date.now(),
            reason,
          });
        }
      }
    });

    // ============================================
    // ERROR HANDLING
    // ============================================
    socket.on("error", (error) => {
      console.error(`❌ Socket error for ${user.name} [${socket.id}]:`, error);
    });

    // ============================================
    // REGISTER ROLE-SPECIFIC HANDLERS
    // ============================================
    
    if (user.role === "student") {
      require('./studentHandlers')(io, socket);
      console.log(`📝 Student handlers registered for ${user.name}`);
    } else if (user.role === "teacher") {
      require('./teacherHandlers')(io, socket);
      console.log(`📝 Teacher handlers registered for ${user.name}`);
    }
  });

  console.log("✅ Socket.io handlers initialized");
  
  // Return utilities for use in other parts of the app
  return {
    io,
    socketToUser,
    userToSocket,
    sessionSubscriptions,
    getSocketByUserId,
    getUserBySocketId,
    getSessionSockets,
  };
}

module.exports = initializeSockets;
module.exports.socketToUser = socketToUser;
module.exports.userToSocket = userToSocket;
module.exports.sessionSubscriptions = sessionSubscriptions;
module.exports.getSocketByUserId = getSocketByUserId;
module.exports.getUserBySocketId = getUserBySocketId;
module.exports.getSessionSockets = getSessionSockets;

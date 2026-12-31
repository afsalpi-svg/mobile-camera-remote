const express = require("express");
const http = require("http");
const https = require("https");
const fs = require("fs");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const localMode = process.env.LOCAL_MODE === "1";
const server = localMode
  ? https.createServer({ key: fs.readFileSync(process.env.HTTPS_KEY || "./certs/camera-key.pem"), cert: fs.readFileSync(process.env.HTTPS_CERT || "./certs/camera-cert.pem") }, app)
  : http.createServer(app);
const io = new Server(server);
const roomPasswords = new Map();
const roomOwners = new Map();
const pendingRequests = new Map();

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true, localMode }));
app.get("/config.js", (_req, res) => { res.type("application/javascript").send("window.LOCAL_MODE = " + (localMode ? "true" : "false") + "; window.LOCAL_HOST = " + JSON.stringify(process.env.LOCAL_HOST || "") + ";"); });

function clearPasswordIfRoomEmpty(room) {
  const members = io.sockets.adapter.rooms.get(room);
  if (!members || members.size === 0) {
    roomPasswords.delete(room);
    roomOwners.delete(room);
    for (const [id, request] of pendingRequests) if (request.room === room) pendingRequests.delete(id);
  }
}

io.on("connection", (socket) => {
  socket.on("join-room", ({ room, role, password } = {}) => {
    if (typeof room !== "string" || !/^[0-9]{5}$/.test(room)) {
      socket.emit("join-error", { message: "Enter a valid 5-digit room code." });
      return;
    }
    if (!["phone", "laptop"].includes(role)) return;
    if (typeof password !== "string" || password.length < 4 || password.length > 64) {
      socket.emit("join-error", { message: "Enter a password with at least 4 characters." });
      return;
    }
    if (socket.data.room) {
      const previousRoom = socket.data.room;
      socket.to(previousRoom).emit("peer-left", { role: socket.data.role });
      socket.leave(previousRoom);
      socket.data.room = null;
      socket.data.role = null;
      clearPasswordIfRoomEmpty(previousRoom);
    }

    const savedPassword = roomPasswords.get(room);
    if (savedPassword && savedPassword !== password) {
      socket.emit("join-error", { message: "Incorrect password. Check it and try again." });
      return;
    }
    if (!savedPassword) roomPasswords.set(room, password);

    const existingPeers = [...(io.sockets.adapter.rooms.get(room) || [])]
      .map(id => io.sockets.sockets.get(id))
      .filter(peer => peer && peer.data.role);
    socket.join(room);
    socket.data.room = room;
    socket.data.role = role;
    if (role === "laptop" && !roomOwners.has(room)) roomOwners.set(room, socket.id);
    socket.to(room).emit("peer-joined", { role });
    for (const peer of existingPeers) socket.emit("peer-joined", { role: peer.data.role });
    socket.emit("joined", { room, role });
  });

  socket.on("request-join", ({ room, role } = {}) => {
    if (typeof room !== "string" || !/^[0-9]{5}$/.test(room) || !["phone", "laptop"].includes(role)) {
      socket.emit("request-denied", { message: "Enter a valid room code and device role." });
      return;
    }
    const members = io.sockets.adapter.rooms.get(room);
    const ownerId = roomOwners.get(room);
    const owner = ownerId && io.sockets.sockets.get(ownerId);
    if (!members || !owner || !owner.connected) {
      socket.emit("request-denied", { message: "Room not found or room creator is offline." });
      return;
    }
    const requestId = require("crypto").randomUUID();
    pendingRequests.set(requestId, { room, role, socketId: socket.id, ownerId });
    owner.emit("join-request", { requestId, role });
    socket.emit("request-sent");
  });

  socket.on("approve-join", ({ requestId, approve } = {}) => {
    const request = pendingRequests.get(requestId);
    if (!request || request.ownerId !== socket.id || request.room !== socket.data.room) return;
    pendingRequests.delete(requestId);
    const requester = io.sockets.sockets.get(request.socketId);
    if (!requester || !requester.connected) return;
    if (approve !== true) {
      requester.emit("request-denied", { message: "The room creator rejected your join request." });
      return;
    }
    if (requester.data.room) {
      const previousRoom = requester.data.room;
      requester.leave(previousRoom);
      requester.data.room = null;
      requester.data.role = null;
      clearPasswordIfRoomEmpty(previousRoom);
    }
    const existingPeers = [...(io.sockets.adapter.rooms.get(request.room) || [])]
      .map(id => io.sockets.sockets.get(id))
      .filter(peer => peer && peer.data.role);
    requester.join(request.room);
    requester.data.room = request.room;
    requester.data.role = request.role;
    requester.emit("join-approved", { room: request.room, role: request.role });
    requester.emit("joined", { room: request.room, role: request.role });
    requester.to(request.room).emit("peer-joined", { role: request.role });
    for (const peer of existingPeers) requester.emit("peer-joined", { role: peer.data.role });
  });

  for (const eventName of ["offer", "answer", "ice-candidate", "capture-request", "phone-status"]) {
    socket.on(eventName, payload => {
      if (socket.data.room) socket.to(socket.data.room).emit(eventName, payload);
    });
  }

  socket.on("leave-room", () => {
    const room = socket.data.room;
    if (!room) return;
    socket.to(room).emit("peer-left", { role: socket.data.role });
    if (roomOwners.get(room) === socket.id) roomOwners.delete(room);
    for (const [id, request] of pendingRequests) if (request.socketId === socket.id || request.ownerId === socket.id) pendingRequests.delete(id);
    socket.leave(room);
    socket.data.room = null;
    socket.data.role = null;
    clearPasswordIfRoomEmpty(room);
  });

  socket.on("disconnect", () => {
    const room = socket.data.room;
    if (!room) return;
    socket.to(room).emit("peer-left", { role: socket.data.role });
    if (roomOwners.get(room) === socket.id) roomOwners.delete(room);
    for (const [id, request] of pendingRequests) if (request.socketId === socket.id || request.ownerId === socket.id) pendingRequests.delete(id);
    socket.data.room = null;
    socket.data.role = null;
    setTimeout(() => clearPasswordIfRoomEmpty(room), 0);
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Camera remote server listening on ${port}`));

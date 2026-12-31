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

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true, localMode }));
app.get("/config.js", (_req, res) => { res.type("application/javascript").send("window.LOCAL_MODE = " + (localMode ? "true" : "false") + "; window.LOCAL_HOST = " + JSON.stringify(process.env.LOCAL_HOST || "") + ";"); });

function clearPasswordIfRoomEmpty(room) {
  const members = io.sockets.adapter.rooms.get(room);
  if (!members || members.size === 0) roomPasswords.delete(room);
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
    socket.to(room).emit("peer-joined", { role });
    for (const peer of existingPeers) socket.emit("peer-joined", { role: peer.data.role });
    socket.emit("joined", { room, role });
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
    socket.leave(room);
    socket.data.room = null;
    socket.data.role = null;
    clearPasswordIfRoomEmpty(room);
  });

  socket.on("disconnect", () => {
    const room = socket.data.room;
    if (!room) return;
    socket.to(room).emit("peer-left", { role: socket.data.role });
    socket.data.room = null;
    socket.data.role = null;
    setTimeout(() => clearPasswordIfRoomEmpty(room), 0);
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Camera remote server listening on ${port}`));

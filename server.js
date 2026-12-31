const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true }));

io.on("connection", (socket) => {
  socket.on("join-room", ({ room, role }) => {
    if (typeof room !== "string" || !/^[A-Za-z0-9-]{4,30}$/.test(room)) return;
    if (!["phone", "laptop"].includes(role)) return;
    const existingPeers = [...(io.sockets.adapter.rooms.get(room) || [])]
      .map(id => io.sockets.sockets.get(id))
      .filter(peer => peer && peer.data.role);
    socket.join(room);
    socket.data.room = room;
    socket.data.role = role;
    socket.to(room).emit("peer-joined", { role });
    for (const peer of existingPeers) {
      socket.emit("peer-joined", { role: peer.data.role });
    }
    socket.emit("joined", { room, role });
  });

  // Relay WebRTC negotiation messages only within the private room.
  for (const eventName of ["offer", "answer", "ice-candidate", "capture-request", "phone-status"]) {
    socket.on(eventName, (payload) => {
      const room = socket.data.room;
      if (!room) return;
      socket.to(room).emit(eventName, payload);
    });
  }

  socket.on("leave-room", () => {
    const room = socket.data.room;
    if (room) {
      socket.to(room).emit("peer-left", { role: socket.data.role });
      socket.leave(room);
    }
    socket.data.room = null;
    socket.data.role = null;
  });\n\n  socket.on("disconnect", () => {
    if (socket.data.room) socket.to(socket.data.room).emit("peer-left", { role: socket.data.role });
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Camera remote server listening on ${port}`));
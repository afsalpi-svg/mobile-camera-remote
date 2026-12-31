const socket = io();
const $ = (id) => document.getElementById(id);
const statusEl = $("status");
let role = null, room = "", localStream = null, pc = null, dataChannel = null;
let facingMode = "environment", pendingIce = [];

function setStatus(message) { statusEl.textContent = message; }
function validRoom(value) { return /^[A-Za-z0-9-]{4,30}$/.test(value); }
function showRole(value) {
  $("deviceRole").textContent = value === "phone" ? "📱 This device: PHONE CAMERA" : value === "laptop" ? "💻 This device: LAPTOP REMOTE" : "No device role selected";
}
function makeRoomCode() {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return "CAM-" + Array.from(bytes, b => (b % 36).toString(36).toUpperCase()).join("");
}
function showQr() {
  const url = new URL(window.location.href);
  url.search = "";
  url.searchParams.set("room", room);
  url.searchParams.set("role", "phone");
  $("roomQr").replaceChildren();
  $("qrUrl").textContent = url.toString();
  $("qrPanel").classList.remove("hidden");
  if (window.QRCode) new QRCode($("roomQr"), { text: url.toString(), width: 210, height: 210, correctLevel: QRCode.CorrectLevel.M });
  else $("roomQr").textContent = "QR library unavailable. Copy the phone link above.";
}
function join(roleChoice) {
  const value = $("room").value.trim();
  if (!validRoom(value)) { setStatus("Use 4–30 letters, numbers or hyphens for the room code."); return; }
  if (role && (role !== roleChoice || room !== value)) disconnect(false);
  role = roleChoice; room = value; showRole(role);
  $("phonePanel").classList.toggle("hidden", role !== "phone");
  $("laptopPanel").classList.toggle("hidden", role !== "laptop");
  $("disconnect").disabled = false;
  socket.emit("join-room", { room, role });
  setStatus(`Joining room ${room} as ${role}…`);
}
function disconnect(notify = true) {
  if (notify && socket.connected) socket.emit("leave-room");
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  if (pc) { pc.ontrack = null; pc.close(); pc = null; }
  dataChannel = null; pendingIce = []; role = null; room = "";
  $("phoneVideo").srcObject = null; $("remoteVideo").srcObject = null;
  $("shutter").disabled = true; $("phonePanel").classList.add("hidden"); $("laptopPanel").classList.add("hidden");
  $("qrPanel").classList.add("hidden"); $("disconnect").disabled = true; showRole(null);
  setStatus("Disconnected. Create or join a room to connect again.");
}
$("createRoom").onclick = () => {
  $("room").value = makeRoomCode();
  join("laptop");
  showQr();
};
$("phoneMode").onclick = () => join("phone");
$("laptopMode").onclick = () => join("laptop");
$("disconnect").onclick = () => disconnect(true);
$("phoneDisconnect").onclick = () => disconnect(true);
$("laptopDisconnect").onclick = () => disconnect(true);
$("copyRoom").onclick = async () => {
  try { await navigator.clipboard.writeText($("room").value); setStatus("Room code copied."); }
  catch { setStatus("Select and copy the room code manually."); }
};
socket.on("joined", ({ role: joinedRole }) => setStatus(`Connected to server as ${joinedRole}. Waiting for the other device…`));
socket.on("peer-joined", async ({ role: otherRole }) => {
  setStatus(`${otherRole === "phone" ? "Phone camera" : "Laptop remote"} joined. Connecting…`);
  if (role === "phone" && localStream) await makeOffer();
});
socket.on("peer-left", ({ role: leftRole } = {}) => {
  if (pc) { pc.close(); pc = null; } dataChannel = null; pendingIce = [];
  if (role === "laptop") $("shutter").disabled = true;
  setStatus(`${leftRole === "phone" ? "Phone camera" : "Other device"} disconnected from the room.`);
});
function iceServers() {
  const servers = [{ urls: "stun:stun.l.google.com:19302" }];
  const turnUrl = window.TURN_URL || "", turnUser = window.TURN_USERNAME || "", turnCredential = window.TURN_CREDENTIAL || "";
  if (turnUrl && turnUser && turnCredential) servers.push({ urls: turnUrl, username: turnUser, credential: turnCredential });
  return servers;
}
function createPeerConnection() {
  if (pc) pc.close();
  pc = new RTCPeerConnection({ iceServers: iceServers() });
  pc.onicecandidate = e => { if (e.candidate) socket.emit("ice-candidate", e.candidate); };
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    setStatus(`Camera connection: ${pc.connectionState}`);
    if (role === "laptop") $("shutter").disabled = pc.connectionState !== "connected" || !dataChannel || dataChannel.readyState !== "open";
  };
  if (role === "phone") {
    if (!localStream) return pc;
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    dataChannel = pc.createDataChannel("remote-shutter"); setupDataChannel();
  } else {
    pc.ondatachannel = e => { dataChannel = e.channel; setupDataChannel(); };
    pc.ontrack = e => { $("remoteVideo").srcObject = e.streams[0]; setStatus("Live phone camera connected. Ready to take a photo."); };
  }
  return pc;
}
function setupDataChannel() {
  dataChannel.onopen = () => { if (role === "laptop") { $("shutter").disabled = false; setStatus("Connected. Click TAKE PHOTO to capture on your phone."); } };
  dataChannel.onclose = () => { if (role === "laptop") $("shutter").disabled = true; };
  dataChannel.onmessage = e => { if (role === "phone" && e.data === "CAPTURE") captureOnPhone(); };
}
async function makeOffer() {
  if (role !== "phone" || !localStream) return;
  createPeerConnection();
  const offer = await pc.createOffer(); await pc.setLocalDescription(offer); socket.emit("offer", offer);
}
socket.on("offer", async offer => {
  if (role !== "laptop") return;
  createPeerConnection(); await pc.setRemoteDescription(offer);
  const answer = await pc.createAnswer(); await pc.setLocalDescription(answer); socket.emit("answer", answer);
  for (const candidate of pendingIce) await pc.addIceCandidate(candidate); pendingIce = [];
});
socket.on("answer", async answer => {
  if (role !== "phone" || !pc) return;
  await pc.setRemoteDescription(answer);
  for (const candidate of pendingIce) await pc.addIceCandidate(candidate); pendingIce = [];
});
socket.on("ice-candidate", async candidate => {
  if (!pc || !pc.remoteDescription) pendingIce.push(candidate);
  else { try { await pc.addIceCandidate(candidate); } catch (e) { console.warn(e); } }
});
$("startCamera").onclick = async () => {
  try {
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    localStream = await navigator.mediaDevices.getUserMedia({ audio:false, video:{ facingMode:{ideal:facingMode}, width:{ideal:1920}, height:{ideal:1080} } });
    $("phoneVideo").srcObject = localStream; setStatus("Phone camera is on. Connecting to laptop when it joins…");
    if (pc) { pc.close(); pc = null; }
    // If laptop is already present, renegotiate after camera startup.
    await makeOffer();
  } catch (error) { setStatus(`Camera error: ${error.message}. Allow camera permission and use HTTPS.`); }
};
$("switchCamera").onclick = () => { facingMode = facingMode === "environment" ? "user" : "environment"; if (localStream) $("startCamera").click(); };
function captureOnPhone() {
  const video = $("phoneVideo");
  if (!video.videoWidth || !video.videoHeight) { setStatus("Camera is not ready yet. Start the camera and try again."); return; }
  const canvas = $("captureCanvas"); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  canvas.toBlob(blob => {
    if (!blob) { setStatus("Could not create photo. Try again."); return; }
    const url = URL.createObjectURL(blob), image = document.createElement("img");
    image.src = url; image.className = "photo"; image.alt = "Captured photo";
    const save = document.createElement("a"); save.href = url;
    save.download = `phone-photo-${new Date().toISOString().replace(/[:.]/g,"-")}.jpg`;
    save.textContent = "Save photo to this phone"; save.className = "save";
    save.addEventListener("click", () => setStatus("Photo download requested. Check Downloads or Photos."));
    $("phoneResult").replaceChildren(image, document.createElement("br"), save);
    save.click(); setStatus("Photo captured. If it did not download, tap Save photo below.");
  }, "image/jpeg", .94);
}
$("shutter").onclick = () => { if (dataChannel && dataChannel.readyState === "open") { dataChannel.send("CAPTURE"); setStatus("Capture command sent to phone."); } };
const params = new URLSearchParams(location.search);
const incomingRoom = params.get("room"), incomingRole = params.get("role");
if (incomingRoom && incomingRole === "phone" && validRoom(incomingRoom)) {
  $("room").value = incomingRoom; join("phone");
  setStatus("QR scanned. This device is identified as the PHONE CAMERA. Tap Start camera.");
}
window.addEventListener("beforeunload", () => { if (localStream) localStream.getTracks().forEach(t => t.stop()); });

const socket = io();
const $ = (id) => document.getElementById(id);
const statusEl = $("status");
let role = null;
let room = "";
let localStream = null;
let pc = null;
let dataChannel = null;
let facingMode = "environment";
let pendingIce = [];

function setStatus(message) { statusEl.textContent = message; }
function validRoom(value) { return /^[A-Za-z0-9-]{4,30}$/.test(value); }

function join(roleChoice) {
  room = $("room").value.trim();
  if (!validRoom(room)) {
    setStatus("Use 4–30 letters, numbers or hyphens for the room code.");
    return;
  }
  role = roleChoice;
  socket.emit("join-room", { room, role });
  $("phonePanel").classList.toggle("hidden", role !== "phone");
  $("laptopPanel").classList.toggle("hidden", role !== "laptop");
  setStatus(`Joining room ${room} as ${role}…`);
}

$("phoneMode").onclick = () => join("phone");
$("laptopMode").onclick = () => join("laptop");
$("copyRoom").onclick = async () => {
  try { await navigator.clipboard.writeText($("room").value); setStatus("Room code copied."); }
  catch { setStatus("Select and copy the room code manually."); }
};

socket.on("joined", ({ role: joinedRole }) => setStatus(`Connected to server as ${joinedRole}. Waiting for the other device…`));
socket.on("peer-joined", async ({ role: otherRole }) => {
  setStatus(`${otherRole} joined. Connecting camera…`);
  if (role === "phone" && localStream) await makeOffer();
});
socket.on("peer-left", () => {
  setStatus("The other device disconnected. Keep this page open and reconnect the other device.");
  if (role === "laptop") $("shutter").disabled = true;
});

function iceServers() {
  const servers = [{ urls: "stun:stun.l.google.com:19302" }];
  // Optional TURN relay. Add credentials from a TURN provider for more reliable
  // connections across strict mobile networks, carrier NATs and firewalls.
  const turnUrl = window.TURN_URL || "";
  const turnUser = window.TURN_USERNAME || "";
  const turnCredential = window.TURN_CREDENTIAL || "";
  if (turnUrl && turnUser && turnCredential) {
    servers.push({ urls: turnUrl, username: turnUser, credential: turnCredential });
  }
  return servers;
}

function createPeerConnection() {
  if (pc) pc.close();
  pc = new RTCPeerConnection({ iceServers: iceServers() });
  pc.onicecandidate = (event) => {
    if (event.candidate) socket.emit("ice-candidate", event.candidate);
  };
  pc.onconnectionstatechange = () => {
    setStatus(`Camera connection: ${pc.connectionState}`);
    if (role === "laptop") $("shutter").disabled = pc.connectionState !== "connected" || !dataChannel || dataChannel.readyState !== "open";
  };
  if (role === "phone") {
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    dataChannel = pc.createDataChannel("remote-shutter");
    setupDataChannel();
  } else {
    pc.ondatachannel = (event) => { dataChannel = event.channel; setupDataChannel(); };
    pc.ontrack = (event) => {
      $("remoteVideo").srcObject = event.streams[0];
      $("shutter").disabled = false;
      setStatus("Live camera connected. Ready to take a photo.");
    };
  }
  return pc;
}

function setupDataChannel() {
  dataChannel.onopen = () => {
    if (role === "laptop") {
      $("shutter").disabled = false;
      setStatus("Connected. Click TAKE PHOTO to capture on your phone.");
    }
  };
  dataChannel.onclose = () => { if (role === "laptop") $("shutter").disabled = true; };
  dataChannel.onmessage = (event) => {
    if (role === "phone" && event.data === "CAPTURE") captureOnPhone();
  };
}

async function makeOffer() {
  createPeerConnection();
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  socket.emit("offer", offer);
}

socket.on("offer", async (offer) => {
  if (role !== "laptop") return;
  createPeerConnection();
  await pc.setRemoteDescription(offer);
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  socket.emit("answer", answer);
  for (const candidate of pendingIce) await pc.addIceCandidate(candidate);
  pendingIce = [];
});
socket.on("answer", async (answer) => {
  if (role !== "phone" || !pc) return;
  await pc.setRemoteDescription(answer);
  for (const candidate of pendingIce) await pc.addIceCandidate(candidate);
  pendingIce = [];
});
socket.on("ice-candidate", async (candidate) => {
  if (!pc || !pc.remoteDescription) pendingIce.push(candidate);
  else {
    try { await pc.addIceCandidate(candidate); } catch (e) { console.warn(e); }
  }
});

$("startCamera").onclick = async () => {
  try {
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    $("phoneVideo").srcObject = localStream;
    setStatus("Phone camera is on. Waiting for laptop…");
    const otherExists = false; // A fresh laptop joining will trigger peer-joined.
    if (pc) pc.close();
    pc = null;
    // If the laptop is already in the room, this starts negotiation now.
    // If it joins later, the peer-joined event below starts negotiation.
    await makeOffer();
  } catch (error) {
    setStatus(`Camera error: ${error.message}. Allow camera permission and use HTTPS.`);
  }
};
$("switchCamera").onclick = async () => {
  facingMode = facingMode === "environment" ? "user" : "environment";
  if ($("phoneVideo").srcObject) $("startCamera").click();
};

function captureOnPhone() {
  const video = $("phoneVideo");
  if (!video.videoWidth || !video.videoHeight) {
    setStatus("Camera is not ready yet. Start the camera and try again.");
    return;
  }
  const canvas = $("captureCanvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  // Mirror only the front camera preview? Keep the captured image natural.
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  canvas.toBlob((blob) => {
    if (!blob) { setStatus("Could not create photo. Try again."); return; }
    const url = URL.createObjectURL(blob);
    const image = document.createElement("img");
    image.src = url;
    image.className = "photo";
    image.alt = "Captured photo";
    const save = document.createElement("a");
    save.href = url;
    save.download = `phone-photo-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`;
    save.textContent = "Save photo to this phone";
    save.className = "save";
    save.addEventListener("click", () => setStatus("Photo download requested. Check your phone's Downloads or Photos."));
    $("phoneResult").replaceChildren(image, document.createElement("br"), save);
    // Request an automatic download. Some mobile browsers require the visible
    // Save photo link to be tapped because this click originated on the laptop.
    save.click();
    setStatus("Photo captured. If it did not download, tap “Save photo to this phone” below.");
  }, "image/jpeg", 0.94);
}

$("shutter").onclick = () => {
  if (dataChannel && dataChannel.readyState === "open") {
    dataChannel.send("CAPTURE");
    setStatus("Capture command sent to phone.");
  }
};

window.addEventListener("beforeunload", () => {
  if (localStream) localStream.getTracks().forEach(t => t.stop());
});
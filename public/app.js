const socket = io();
const $ = id => document.getElementById(id);
const statusEl = $("status");
let role=null, room="", localStream=null, pc=null, dataChannel=null;
let facingMode="environment", pendingIce=[], recorder=null, recordedChunks=[], rotated=false;
function setStatus(message){statusEl.textContent=message;}
function validRoom(v){return /^[0-9]{5}$/.test(v);}
function showRole(v){$("deviceRole").textContent=v==="phone"?"📱 This device: PHONE CAMERA":v==="laptop"?"💻 This device: LAPTOP REMOTE":"No device role selected";}
function makeRoomCode(){
  const bytes=new Uint32Array(1);crypto.getRandomValues(bytes);
  return String(10000+(bytes[0]%90000));
}
function showQr(){
  const url=new URL(location.href);if(window.LOCAL_MODE&&window.LOCAL_HOST)url.hostname=window.LOCAL_HOST;url.search="";url.searchParams.set("room",room);url.searchParams.set("role","phone");
  $("roomQr").replaceChildren();$("qrUrl").textContent=url.toString();$("qrPanel").classList.remove("hidden");
  if(window.QRCode)new QRCode($("roomQr"),{text:url.toString(),width:210,height:210,correctLevel:QRCode.CorrectLevel.M});
  else $("roomQr").textContent="QR unavailable. Open the link shown below.";
}
function setRoomCreated(on){
  $("createRoom").textContent=on?"Room created ✓":"Create room";
  $("createRoom").disabled=false;
}
function join(choice){
  const value=$("room").value.trim();
  if(!validRoom(value)){setStatus("Enter a valid 5-digit room code.");return;}
  if($("roomPassword").value.length<4){setStatus("Enter a password with at least 4 characters.");return;}
  if(role&&(role!==choice||room!==value))disconnect(false);
  role=choice;room=value;showRole(role);
  $("phonePanel").classList.toggle("hidden",role!=="phone");
  $("laptopPanel").classList.toggle("hidden",role!=="laptop");
  $("disconnect").disabled=false;
  socket.emit("join-room",{room,role,password:$("roomPassword").value});setStatus("Checking room password…");
}
function disconnect(notify=true){
  if(notify&&socket.connected)socket.emit("leave-room");
  if(recorder&&recorder.state!=="inactive")recorder.stop();
  if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null;}
  if(pc){pc.ontrack=null;pc.close();pc=null;}
  dataChannel=null;pendingIce=[];role=null;room="";
  $("phoneVideo").srcObject=null;$("remoteVideo").srcObject=null;
  $("shutter").disabled=true;$("startRecording").disabled=true;$("stopRecording").disabled=true;
  $("phonePanel").classList.add("hidden");$("laptopPanel").classList.add("hidden");
  $("qrPanel").classList.add("hidden");$("requestsPanel").classList.add("hidden");accessRequests.clear();renderAccessRequests();$("disconnect").disabled=true;showRole(null);setRoomCreated(false);
  setStatus("Disconnected. Create or join a room to connect again.");
}
$("createRoom").onclick=()=>{$("deviceSetup").classList.remove("hidden");$("deviceSetup").scrollIntoView({behavior:"smooth",block:"start"});if(role)disconnect(true);$("room").value=makeRoomCode();setStatus("Room code created. Set a password, then choose Join as Laptop Remote to open the room.");$("roomPassword").focus();};
$("randomRoom").onclick=()=>{$("room").value=makeRoomCode();setStatus("Random room code generated. Enter a password and choose a device role.");};
$("joinRoomAction").onclick=()=>{$("deviceSetup").classList.remove("hidden");$("deviceSetup").scrollIntoView({behavior:"smooth",block:"start"});$("room").focus();};
$("randomName").onclick=()=>{const a=["Blue","Swift","Bright","Yellow","Silver","Pixel","Nova","Sunny"],b=["Fox","Lens","Falcon","Eagle","Tiger","Camera","Wave","Bird"];const pick=x=>x[Math.floor(Math.random()*x.length)];$("deviceName").value=pick(a)+pick(b)+"_"+Math.floor(10+Math.random()*90);};
$("phoneMode").onclick=()=>join("phone");$("laptopMode").onclick=()=>join("laptop");
function requestJoin(choice){
  const value=$("room").value.trim();
  if(!validRoom(value)){setStatus("Enter the 5-digit room code first.");return;}
  if(role)disconnect(true);
  role=null;room=value;pendingRequestedRole=choice;
  socket.emit("request-join",{room:value,role:choice});
  setStatus("Join request sent. Waiting for the room creator to approve…");
}
let pendingRequestedRole=null;
$("requestPhone").onclick=()=>requestJoin("phone");
$("requestLaptop").onclick=()=>requestJoin("laptop");
const accessRequests=new Map();
function renderAccessRequests(){
  const list=$("requestsList");list.replaceChildren();
  if(!accessRequests.size){list.textContent="No pending requests.";return;}
  for(const [requestId,request] of accessRequests){
    const item=document.createElement("div");item.className="request-item";
    const label=document.createElement("strong");label.textContent="A device wants to join as "+request.role;
    const actions=document.createElement("div");actions.className="actions";
    const approve=document.createElement("button");approve.textContent="Approve";
    approve.onclick=()=>{socket.emit("approve-join",{requestId,approve:true});accessRequests.delete(requestId);renderAccessRequests();};
    const reject=document.createElement("button");reject.textContent="Reject";reject.className="danger";
    reject.onclick=()=>{socket.emit("approve-join",{requestId,approve:false});accessRequests.delete(requestId);renderAccessRequests();};
    actions.append(approve,reject);item.append(label,actions);list.append(item);
  }
}
socket.on("join-request",request=>{
  accessRequests.set(request.requestId,request);
  $("requestsPanel").classList.remove("hidden");renderAccessRequests();
  setStatus("A device is requesting to join your room.");
});
socket.on("request-sent",()=>setStatus("Request sent. Keep this page open for approval."));
socket.on("request-denied",({message}={})=>{pendingRequestedRole=null;room="";setStatus(message||"The room creator rejected the request.");});
socket.on("join-approved",({room:approvedRoom,role:approvedRole})=>{
  pendingRequestedRole=null;room=approvedRoom;role=approvedRole;showRole(role);
  $("phonePanel").classList.toggle("hidden",role!=="phone");
  $("laptopPanel").classList.toggle("hidden",role!=="laptop");
  $("disconnect").disabled=false;
  setStatus("Request approved. Connecting…");
});
$("disconnect").onclick=()=>disconnect(true);$("laptopDisconnect").onclick=()=>disconnect(true);
$("copyRoom").onclick=async()=>{try{await navigator.clipboard.writeText($("room").value);setStatus("Room code copied.");}catch{setStatus("Select and copy the room code manually.");}};
$("shareRoom").onclick=async()=>{
  const code=$("room").value.trim(),password=$("roomPassword").value;
  if(!validRoom(code)){setStatus("Create or enter a valid room code first.");return;}
  if(password.length<4){setStatus("Enter the room password before sharing, or ask the other device to send a join request.");return;}
  const url=new URL(location.href);url.search="";url.searchParams.set("room",code);url.searchParams.set("role","phone");
  const message="Join my LiveLens camera room.\nRoom code: "+code+"\nPassword: "+password+"\nOpen: "+url.toString()+"\nKeep these details private.";
  try{if(navigator.share)await navigator.share({title:"Join my LiveLens room",text:message,url:url.toString()});else{await navigator.clipboard.writeText(message);setStatus("Room details copied. Share them privately.");return;}setStatus("Room details ready to share.");}
  catch(error){if(error.name!=="AbortError")setStatus("Could not open sharing. Copy the room code and password manually.");}
};
socket.on("joined",({role:r})=>setStatus("Password accepted. Connected as "+r+". Waiting for the other device…"));
socket.on("join-error",({message})=>{role=null;room="";$("phonePanel").classList.add("hidden");$("laptopPanel").classList.add("hidden");$("disconnect").disabled=true;showRole(null);$("qrPanel").classList.add("hidden");setRoomCreated(false);setStatus(message||"Could not join room.");});
socket.on("peer-joined",async({role:other})=>{setStatus((other==="phone"?"Phone camera":"Laptop remote")+" joined. Connecting…");if(role==="phone"&&localStream)await makeOffer();});
socket.on("peer-left",({role:left}={})=>{if(!role)return;setStatus((left==="phone"?"Phone camera":"Other device")+" disconnected. Disconnecting this device too…");disconnect(true);});
function iceServers(){const a=window.LOCAL_MODE?[]:[{urls:"stun:stun.l.google.com:19302"}];const u=window.TURN_URL||"",n=window.TURN_USERNAME||"",p=window.TURN_CREDENTIAL||"";if(u&&n&&p)a.push({urls:u,username:n,credential:p});return a;}
function createPeerConnection(){
 if(pc)pc.close();pc=new RTCPeerConnection({iceServers:iceServers()});
 pc.onicecandidate=e=>{if(e.candidate)socket.emit("ice-candidate",e.candidate);};
 pc.onconnectionstatechange=()=>{if(!pc)return;setStatus("Camera connection: "+pc.connectionState);const ready=pc.connectionState==="connected"&&dataChannel&&dataChannel.readyState==="open";if(role==="laptop"){$("shutter").disabled=!ready;$("startRecording").disabled=!ready;}};
 if(role==="phone"){if(!localStream)return pc;localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));dataChannel=pc.createDataChannel("remote-shutter");setupDataChannel();}
 else{pc.ondatachannel=e=>{dataChannel=e.channel;setupDataChannel();};pc.ontrack=e=>{$("remoteVideo").srcObject=e.streams[0];setStatus("Live phone camera connected.");};}
 return pc;
}
function setupDataChannel(){
 dataChannel.onopen=()=>{if(role==="laptop"){$("shutter").disabled=false;$("startRecording").disabled=false;setStatus("Connected. Photo and video controls are ready.");}};
 dataChannel.onclose=()=>{$("shutter").disabled=true;$("startRecording").disabled=true;$("stopRecording").disabled=true;};
 dataChannel.onmessage=e=>{if(role==="phone"){if(e.data==="CAPTURE")captureOnPhone();if(e.data==="START_VIDEO")startPhoneRecording();if(e.data==="STOP_VIDEO")stopPhoneRecording();}};
}
async function makeOffer(){if(role!=="phone"||!localStream)return;createPeerConnection();const offer=await pc.createOffer();await pc.setLocalDescription(offer);socket.emit("offer",offer);}
socket.on("offer",async offer=>{if(role!=="laptop")return;createPeerConnection();await pc.setRemoteDescription(offer);const answer=await pc.createAnswer();await pc.setLocalDescription(answer);socket.emit("answer",answer);for(const x of pendingIce)await pc.addIceCandidate(x);pendingIce=[];});
socket.on("answer",async answer=>{if(role!=="phone"||!pc)return;await pc.setRemoteDescription(answer);for(const x of pendingIce)await pc.addIceCandidate(x);pendingIce=[];});
socket.on("ice-candidate",async candidate=>{if(!pc||!pc.remoteDescription)pendingIce.push(candidate);else try{await pc.addIceCandidate(candidate);}catch(e){console.warn(e);}});
function selectedCameraConstraints(){
 const source=$("cameraSource")?.value||facingMode;
 const [width,height]=($("cameraResolution")?.value||"1920x1080").split("x").map(Number);
 const fps=Number($("cameraFps")?.value||30);
 facingMode=source;
 return {audio:false,video:{facingMode:{ideal:source},width:{ideal:width},height:{ideal:height},frameRate:{ideal:fps,max:fps}}};
}
$("startCamera").onclick=async()=>{try{if(localStream)localStream.getTracks().forEach(t=>t.stop());localStream=await navigator.mediaDevices.getUserMedia(selectedCameraConstraints());$("phoneVideo").srcObject=localStream;$("stopCamera").disabled=false;setStatus("Phone camera is on. Waiting for laptop…");if(pc){pc.close();pc=null;}await makeOffer();}catch(e){setStatus("Camera error: "+e.message+". Allow camera permission and use HTTPS.");}};
$("switchCamera").onclick=()=>{facingMode=facingMode==="environment"?"user":"environment";if($("cameraSource"))$("cameraSource").value=facingMode;if(localStream)$("startCamera").click();};
$("cameraSource").onchange=()=>{facingMode=$("cameraSource").value;if(localStream)$("startCamera").click();};
$("cameraResolution").onchange=()=>{if(localStream)$("startCamera").click();};
$("cameraFps").onchange=()=>{if(localStream)$("startCamera").click();};
$("stopCamera").onclick=()=>{if(localStream){localStream.getTracks().forEach(t=>t.stop());localStream=null;}$("phoneVideo").srcObject=null;$("stopCamera").disabled=true;if(pc){pc.close();pc=null;}dataChannel=null;setStatus("Camera stream stopped.");};
function togglePreviewRotation(){rotated=!rotated;for(const id of ["phoneVideo","remoteVideo"]){const v=$(id);if(v)v.classList.toggle("rotated-view",rotated);}setStatus(rotated?"Preview rotated 90°. Tap again to restore.":"Preview orientation restored.")}
$("rotateView").onclick=togglePreviewRotation;$("rotateRemoteView").onclick=togglePreviewRotation;
function captureOnPhone(){
 const v=$("phoneVideo");if(!v.videoWidth||!v.videoHeight){setStatus("Camera is not ready yet.");return;}
 const canvas=$("captureCanvas");canvas.width=v.videoWidth;canvas.height=v.videoHeight;canvas.getContext("2d").drawImage(v,0,0,canvas.width,canvas.height);
 canvas.toBlob(blob=>{if(!blob){setStatus("Could not create photo.");return;}const url=URL.createObjectURL(blob),img=document.createElement("img");img.src=url;img.className="photo";img.alt="Captured photo";const a=document.createElement("a");a.href=url;a.download="phone-photo-"+Date.now()+".jpg";a.textContent="Save photo to this phone";a.className="save";$("phoneResult").replaceChildren(img,document.createElement("br"),a);a.click();setStatus("Photo captured on phone.");},"image/jpeg",.94);
}
function startPhoneRecording(){
 if(!localStream){setStatus("Start the phone camera first.");return;}
 if(!window.MediaRecorder){setStatus("Video recording is not supported in this browser.");return;}
 try{
  recordedChunks=[];const mime=["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
  recorder=new MediaRecorder(localStream,mime?{mimeType:mime}:undefined);
  recorder.ondataavailable=e=>{if(e.data&&e.data.size)recordedChunks.push(e.data);};
  recorder.onstop=()=>{const type=recorder.mimeType||"video/webm",blob=new Blob(recordedChunks,{type}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="phone-video-"+Date.now()+".webm";a.textContent="Save video to this phone";a.className="save";const video=document.createElement("video");video.controls=true;video.src=url;video.className="photo";$("videoResult").replaceChildren(video,document.createElement("br"),a);a.click();setStatus("Video recorded. Save it on your phone if it did not download automatically.");};
  recorder.start(500);setStatus("Video recording started on phone.");
 }catch(e){setStatus("Could not start recording: "+e.message);}
}
function stopPhoneRecording(){if(recorder&&recorder.state!=="inactive"){recorder.stop();}}
$("shutter").onclick=()=>{if(dataChannel&&dataChannel.readyState==="open"){dataChannel.send("CAPTURE");setStatus("Photo command sent.");}};
$("startRecording").onclick=()=>{if(dataChannel&&dataChannel.readyState==="open"){dataChannel.send("START_VIDEO");$("startRecording").disabled=true;$("stopRecording").disabled=false;setStatus("Video recording requested on phone.");}};
$("stopRecording").onclick=()=>{if(dataChannel&&dataChannel.readyState==="open"){dataChannel.send("STOP_VIDEO");$("startRecording").disabled=false;$("stopRecording").disabled=true;setStatus("Stopping video recording on phone…");}};
const params=new URLSearchParams(location.search),incomingRoom=params.get("room"),incomingRole=params.get("role");
if(incomingRoom&&incomingRole==="phone"&&validRoom(incomingRoom)){$("room").value=incomingRoom;setStatus("QR scanned. Enter the room password, then tap I am the phone camera.");}
window.addEventListener("beforeunload",()=>{if(localStream)localStream.getTracks().forEach(t=>t.stop());});

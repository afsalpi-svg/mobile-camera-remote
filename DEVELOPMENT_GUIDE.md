# LiveLens — Complete Development Guide

This guide describes the source code currently in this repository. It is a guide to the implemented project, not a claim that every feature in the design mockups has already been built.

## 1. Current project scope

LiveLens currently connects one phone browser acting as a camera to one laptop browser acting as a remote shutter/controller. The phone captures and saves photos and video locally on the phone. The website is served by a Node.js/Express server; Socket.IO handles room signaling; WebRTC carries live video and the remote-control data channel.

### Implemented in the current source
- Five-digit room code and room password.
- QR-based room link.
- Phone Camera and Laptop Remote roles.
- Room join requests with owner approval/rejection.
- Phone camera preview, front/rear selection, resolution and FPS settings.
- WebRTC live preview.
- Remote photo capture and video start/stop commands.
- Photo/video save links on the phone.
- Preview rotation control.
- Windows local HTTPS mode using USB tethering and mkcert.

### Not yet implemented (future work)
- Multi-camera monitoring grid and multi-peer production dashboard.
- Desktop Camera Receiver / hardware bridge for USB DSLR or HDMI capture devices.
- Lumetri-style RGB parade, waveform, vectorscope and histogram.
- Full multi-device recording management, cloud recording, cloud gallery/storage.
- Production-grade user authentication, persistent room storage, rate limiting and managed TURN credential issuance.

## 2. Architecture

```text
Phone browser (getUserMedia)
    | Socket.IO room join + WebRTC signaling
    v
Node.js + Express + Socket.IO server
    ^ WebRTC offer / answer / ICE signaling
    |
Laptop browser (remote controller)

After signaling, WebRTC sends live video peer-to-peer.
The WebRTC data channel sends CAPTURE / START_VIDEO / STOP_VIDEO commands.
The server does not store the photo or video in the current implementation.
```

## 3. Source file map

| File | Purpose |
|---|---|
| `server.js` | Express server, static files, health/config routes, Socket.IO room membership, password checks, join approval and signaling relay. |
| `package.json` | Node engine, dependencies and start script. |
| `public/index.html` | Website page structure, room setup, QR panel, phone camera and laptop remote controls. |
| `public/style.css` | Responsive dark navy/blue visual design for desktop and mobile. |
| `public/app.js` | Browser logic for rooms, Socket.IO, WebRTC, camera access, photo/video capture and rotation. |
| `public/livelens-logo.png` | LiveLens logo. |
| `public/robots.txt` | Search crawler instructions. |
| `public/sitemap.xml` | Sitemap. |
| `start-local.ps1` | Windows local HTTPS helper for USB tethering. |
| `README.md` | Existing setup and user instructions. |

## 4. Run locally

Requirements: Node.js 18 or newer.

1. Download and extract the repository ZIP.
2. Open a terminal in the extracted folder.
3. Install dependencies:

```bash
npm install
```

4. Start the server:

```bash
npm start
```

5. Open `http://localhost:3000` on the computer. For phone camera access, use HTTPS. The local USB-tethered HTTPS mode is described in README.md and uses `start-local.ps1`, mkcert, a locally installed CA certificate and Android USB tethering.

## 5. GitHub

Repository: https://github.com/afsalpi-svg/livelens

The default branch is `main`. Commit changes to this branch to trigger deployment when Render auto-deploy is enabled. Never commit TURN provider secrets, passwords, private keys or generated certificate files.

## 6. Render deployment

Create a **Web Service**, not a Static Site.

| Setting | Value |
|---|---|
| Repository | `afsalpi-svg/livelens` |
| Branch | `main` |
| Runtime | Node |
| Root Directory | blank |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Instance | Free if available, otherwise suitable paid plan |

Render supplies `PORT`; `server.js` listens on `process.env.PORT || 3000`. After deployment, open the Render HTTPS URL on both devices and test room join, camera permission, video, photo capture and recording.

**Important:** the current `public/index.html`, `public/robots.txt` and `public/sitemap.xml` still contain the previous `mobile-camera-remote.onrender.com` canonical/sitemap address. Once the final new Render URL is known, update all those references to the new URL and redeploy.

## 7. WebRTC and TURN

The browser currently uses Google's public STUN server. STUN is not sufficient on every carrier, office network or NAT. For reliable internet-wide connectivity, use a TURN provider.

The current frontend recognises `window.TURN_URL`, `window.TURN_USERNAME` and `window.TURN_CREDENTIAL`. Do not publish permanent credentials in a public repository. For production, issue short-lived TURN credentials from a protected backend endpoint.

## 8. Security and limitations

- Camera access requires browser permission and HTTPS (localhost is a browser exception).
- Keep room code and password private. The room code is not a full user identity.
- Room password/owner/request state is stored in memory and is cleared when the server restarts or the room empties.
- Add persistent storage, rate limits, stronger identity/authentication, abuse controls and security testing before public production use.
- Network quality, browser support, device performance and TURN availability affect stream reliability.
- Current photo/video capture is saved on the phone; there is no cloud photo or video storage.
- Preview rotation is a visual CSS transform and does not guarantee the saved media orientation changes.

## 9. Planned production dashboard work

To match the supplied design references, implement these as separate development milestones:

1. Add multi-peer room state and a per-device registry.
2. Create one WebRTC peer connection and status record per camera device.
3. Build Grid, Speaker, Focus, Sidebar and Presentation view modes.
4. Add a separate Monitoring Only role with view-only permissions.
5. Implement real frame analysis for RGB parade, waveform, vectorscope and histogram; do not display decorative fake scopes as if they are measurements.
6. Add per-device recording state and clear recording ownership.
7. Build a desktop Camera Receiver bridge to enumerate supported cameras/capture cards. A normal webpage cannot universally discover/control every DSLR directly.
8. Add optional storage only with explicit consent, retention controls and access rules.

## 10. Test checklist

- Phone and laptop open the same HTTPS site.
- Room code/password accepted; incorrect password rejected.
- QR opens the correct room on the phone.
- Camera permission prompt appears and preview works.
- Laptop receives the live phone video.
- Remote Take Photo saves a photo on the phone.
- Start/Stop Recording creates a video on the phone.
- Front/rear camera switch and video settings work.
- Preview rotation works on both devices.
- Join request approval and rejection work.
- Different-network connectivity is tested; add TURN if required.
- Disconnect and server restart behaviour is understood.

## 11. Troubleshooting

| Symptom | Check |
|---|---|
| Camera permission error | Use HTTPS, allow camera permission, close other camera apps. |
| Black preview | Reload, check camera selection, stop other camera apps. |
| Different networks cannot connect | Configure TURN; STUN alone is not guaranteed. |
| Room lost after restart | Expected with current in-memory room state. |
| Render build fails | Check Node runtime, `npm install`, `npm start`, branch and logs. |
| Old URL in search preview | Update canonical, Open Graph, robots and sitemap URLs. |

Last reviewed: 2 January 2027.

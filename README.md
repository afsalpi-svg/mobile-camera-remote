# Mobile Camera Remote Shutter

Use an Android phone as a live camera and a laptop as the remote shutter. The laptop sends a capture command; the phone captures and saves the image on the phone.

## Important: what “anywhere” means
The website and signaling server can be hosted online, so the phone and laptop do not need the same Wi-Fi. Live video uses WebRTC. STUN often works, but some mobile carriers, office networks and strict firewalls require a TURN relay. For reliable cross-network use, add TURN credentials as described below.

## 1. Put the project online (beginner-friendly: GitHub + Render)

1. Extract this ZIP.
2. Create or sign in to a GitHub account.
3. Create a new **Public** repository, for example `mobile-camera-remote`.
4. Upload the project files and folders (`package.json`, `server.js`, `public/`) to the repository.
5. Open https://render.com and sign in with GitHub.
6. Choose **New +** → **Web Service**, then connect your repository.
7. Use these settings:
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `npm start`
   - Instance type: Free (if available on your account)
8. Deploy. Render will give you an address similar to `https://your-service.onrender.com`.
9. Open that HTTPS address on both devices.

Free hosting may sleep when unused, so the first opening can take a little time.

## 2. Add TURN for better “anywhere” connectivity

WebRTC needs STUN/TURN to cross different networks. This app already supports TURN values, but does not include a TURN service.

1. Create an account with a TURN provider that offers WebRTC credentials (for example, Metered.ca).
2. Create a TURN credential / ICE server configuration in that provider dashboard.
3. Copy the TURN URL, username and credential. Do not publish credentials in a public repository.
4. In `public/index.html`, add this before `/app.js`, replacing the values:
   ```html
   <script>
     window.TURN_URL = "turn:YOUR_TURN_HOST:443?transport=tcp";
     window.TURN_USERNAME = "YOUR_USERNAME";
     window.TURN_CREDENTIAL = "YOUR_CREDENTIAL";
   </script>
   ```
5. Commit the change to GitHub; Render will redeploy.

Provider dashboards may give several URLs (UDP/TCP/TLS). Prefer the exact secure/recommended URL they provide. Treat credentials as secrets. For a public production app, move short-lived TURN credential generation to a protected backend rather than committing permanent credentials.

## 3. Use it

1. Open your hosted HTTPS link on the phone.
2. Keep the default room code or type a private code (4–30 letters/numbers/hyphens).
3. Tap **Use this phone as camera**.
4. Tap **Start camera** and allow camera permission. Keep the page open and the screen awake.
5. Open the same link on the laptop.
6. Enter the exact same room code.
7. Tap **Use this laptop as remote**.
8. Wait for “Live camera connected”.
9. Click **TAKE PHOTO** on the laptop.
10. The phone captures the image. If the browser does not automatically save it, tap **Save photo to this phone** shown on the phone page. Check Downloads / Photos.

## Notes and troubleshooting

- Use the HTTPS hosted link. Phone camera access generally does not work on ordinary HTTP sites.
- Keep both pages open. Do not lock the phone or switch away from its browser while using it.
- If video does not connect across networks, configure TURN as above. STUN alone is not guaranteed to work on every network.
- If the phone asks for permission, allow camera access in the browser.
- If the camera is black, close other apps using the camera and reload the page.
- The room code is not user authentication. Anyone who knows it and can reach the server may join that room. Do not use a predictable code for private situations.
- The photo is saved on the phone only. The laptop displays the live feed and sends the shutter command; it does not receive or save the captured photo.
- Browser restrictions mean a remote laptop click may not be allowed to trigger a silent download on every phone. The app therefore also shows a **Save photo to this phone** link to tap if needed.


## Offline USB mode (Windows + Android)

This runs the signaling server on your laptop and uses USB tethering as the local network. It does not use Render or internet.

### One-time setup
1. Install Node.js 18 or newer on Windows.
2. Install mkcert using its official guide: https://github.com/FiloSottile/mkcert#installation
3. Download or clone this project to your laptop.
4. Connect the phone by USB and enable Android **USB tethering**.
5. Open PowerShell in the project folder and run `.start-local.ps1`.
6. The script creates a local HTTPS certificate and displays the laptop's IP addresses.
7. Copy `certs\rootCA.pem` to Android and install it as a CA certificate under Android Settings → Security (menu names vary). Only install the certificate you generated and keep it private.

### Use it
1. Connect USB and enable USB tethering.
2. Run `.start-local.ps1` on the laptop.
3. On the phone, open the laptop USB-network address printed by the script, using `https://` and port `:3000`.
4. On the laptop, open `https://localhost:3000`.
5. Create a room, scan the QR code, enter the same password on both devices, and start the phone camera.

Use the actual USB-network IP, not an unrelated Wi-Fi/Ethernet IP. If the page does not load, check Windows Firewall and try the other detected IP. The generated root CA must be installed on the phone for browser camera access. USB tethering provides the network; WebRTC carries the video. This is not a direct USB camera driver. Keep the local server running while using the app.

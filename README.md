<p align="center">
  <img src="assets/logo.png" alt="NearDrop logo" width="128" height="128">
</p>

<h1 align="center">NearDrop</h1>

<p align="center"><strong>Send files directly, device to device.</strong></p>

<p align="center">
  Open the same room on two devices, tap the other device, pick a file.<br>
  It travels straight there over WebRTC — never uploaded to a server.
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-7c3aed">
  <img alt="No account needed" src="https://img.shields.io/badge/account-not%20needed-15803d">
  <img alt="WebRTC" src="https://img.shields.io/badge/transfer-WebRTC%20P2P-111827">
</p>

<p align="center">
  <a href="https://ineardrop.vercel.app"><strong>Open NearDrop live</strong></a>
  ·
  <a href="https://sudiptokumar.vercel.app">Author portfolio</a>
</p>

<p align="center">
  <img src="assets/screenshot-desktop.png" alt="NearDrop on desktop" width="720">
</p>

<p align="center">
  <img src="assets/screenshot-phone.png" alt="NearDrop on phone" width="280">
</p>

## Features

- **Direct transfer** — file bytes go device to device over an encrypted WebRTC data channel
- **Room link + QR code + camera scanner** — show the QR on one device, scan it with the other, both land in the same 6-letter room; no account, nothing to install
- **Beautiful device names** — every device arrives with a name like Violet Breeze or Jade Harbor, from 50 combinations, never duplicated inside a room
- **Device icons** — phone, tablet and laptop icons show what each device is, orbiting the NearDrop logo
- **Premium motion** — light faded background, floating logo with breathing glow, radar pulse, and an animation on every action
- **Accept first** — the receiving side sees file names and sizes and accepts or declines
- **Multiple files** — pick or drop several files at once, with live progress on both sides
- **Any device with a browser** — phone, tablet, Windows, Mac, Linux; works across networks, not only on the same Wi-Fi
- **No storage** — nothing is kept on a server, so there is nothing to delete later

## How it works

1. Open NearDrop. You get a room with a short code, a shareable link and a QR code.
2. On the other device, tap the scan icon and point the camera at the QR — or open the link. Both devices appear in the circle with their beautiful names.
3. Tap the other device and choose files, or drop files onto it.
4. The other side accepts, the transfer runs directly between the devices, and each file gets a Save button.

A small signaling service only introduces the two browsers to each other. It never sees the files.

## Privacy and safety

- Files are never uploaded to, or stored on, a server
- Transfers are encrypted by WebRTC (DTLS)
- Nothing is sent until the receiving side accepts
- No account, no tracking, no analytics, no cookies
- Anyone with the room link can join that room, so share it only with the person you are sending to, and start a new room when you are done

## Tech stack

- Plain HTML, CSS and JavaScript — no build step, no framework
- WebRTC data channels for the transfer itself
- PeerJS (MIT, bundled in `vendor/`) for signaling only
- QR Code Generator for JavaScript (MIT, bundled in `vendor/`) for the room QR code
- Hosted as a static site on Vercel, with a strict Content Security Policy

## Run it yourself

Any static file server works:

```bash
git clone https://github.com/SudiptoKumar/NearDrop.git
cd NearDrop
python3 -m http.server 8765
```

Then open `http://localhost:8765` on two devices (or two browser windows) with the same `?room=` code.

## Project structure

- `index.html` — the single page
- `styles.css` — design tokens and all styling
- `app.js` — room, peer discovery and the transfer protocol
- `logo.svg` / `favicon.svg` — Twin squares mark
- `assets/` — logo, icons, social image and screenshots
- `vendor/` — bundled MIT libraries, see `THIRD_PARTY.md`
- `vercel.json` — security headers and caching

## Credits

Bundled libraries are listed in [THIRD_PARTY.md](THIRD_PARTY.md). Their MIT license notices are kept with the code.

## Author

**Sudipto Kumar** — [Portfolio](https://sudiptokumar.vercel.app) · [GitHub](https://github.com/SudiptoKumar)

## License

[MIT](LICENSE)

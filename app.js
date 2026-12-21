"use strict";

/* NearDrop — direct device-to-device file transfer over WebRTC.
   Signaling only introduces the two browsers; file bytes never touch a server. */

const CHUNK_SIZE = 64 * 1024;
const MAX_BUFFERED = 1024 * 1024;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const els = {
  status: document.getElementById("statusPill"),
  roomCode: document.getElementById("roomCode"),
  copyLink: document.getElementById("copyLinkBtn"),
  newRoom: document.getElementById("newRoomBtn"),
  deviceName: document.getElementById("deviceName"),
  qr: document.getElementById("qrCanvas"),
  peerGrid: document.getElementById("peerGrid"),
  peerCount: document.getElementById("peerCount"),
  empty: document.getElementById("emptyState"),
  transferCard: document.getElementById("transferCard"),
  transferList: document.getElementById("transferList"),
  fileInput: document.getElementById("fileInput"),
  modal: document.getElementById("offerModal"),
  offerText: document.getElementById("offerText"),
  offerList: document.getElementById("offerList"),
  accept: document.getElementById("acceptBtn"),
  decline: document.getElementById("declineBtn"),
  toast: document.getElementById("toast"),
};

let peer = null;
let myId = null;
let isHost = false;
let roomCode = readRoomCode();
let sendTargetId = null;
let pendingOffer = null;
const connections = new Map(); // peerId -> { conn, name }
const transfers = new Map(); // transferId -> state

function readRoomCode() {
  const fromUrl = new URLSearchParams(location.search).get("room");
  if (fromUrl && /^[A-Za-z0-9]{4,12}$/.test(fromUrl)) return fromUrl.toUpperCase();
  return makeCode();
}

function makeCode() {
  let code = "";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

function roomUrl() {
  return `${location.origin}${location.pathname}?room=${roomCode}`;
}

function hostId() {
  return `neardrop-v1-${roomCode.toLowerCase()}`;
}

const NAME_COMBOS = [
  "Violet Breeze","Hazel Star","Coral Lotus","Jade Harbor","Ivory Ocean",
  "Amber River","Silver Meadow","Golden Falcon","Scarlet Garden","Emerald Island",
  "Azure Summit","Pearl Lagoon","Saffron Valley","Indigo Comet","Crimson Aurora",
  "Misty Forest","Sunny Orchard","Velvet Tide","Crystal Canyon","Willow Creek",
  "Maple Sunrise","Cedar Grove","Lotus Petal","Mango Blossom","Peach Cloud",
  "Olive Branch","Lilac Rain","Marigold Field","Jasmine Night","Ruby Ember",
  "Opal Wave","Topaz Peak","Quartz Brook","Garnet Shore","Sapphire Bay",
  "Turquoise Reef","Magenta Dusk","Lavender Hill","Mint Cascade","Rose Quartz",
  "Copper Canyon","Bronze Meadow","Platinum Star","Diamond Falls","Emerald Bay",
  "Golden Hour","Silver Lining","Violet Horizon","Coral Reef","Amber Glow",
];

function beautifulName(exclude = []) {
  const pool = NAME_COMBOS.filter((name) => !exclude.includes(name));
  const list = pool.length ? pool : NAME_COMBOS;
  return list[crypto.getRandomValues(new Uint8Array(1))[0] % list.length];
}

function defaultDeviceName() {
  return beautifulName();
}

function ensureUniqueName() {
  const others = [...connections.values()].map((entry) => entry.name);
  if (!others.includes(myName())) return;
  els.deviceName.value = beautifulName([...others, myName()]);
  for (const { conn } of connections.values()) {
    if (conn.open) conn.send({ t: "hello", name: myName(), kind: deviceKind() });
  }
}

function deviceKind() {
  const ua = navigator.userAgent;
  if (/iPad|Tablet/.test(ua)) return "tablet";
  if (/iPhone|Android.*Mobile|Mobile/.test(ua)) return "phone";
  if (/Android/.test(ua)) return "tablet";
  return "laptop";
}

const KIND_ICONS = {
  phone: '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
  tablet: '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
  laptop: '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/></svg>',
};

function myName() {
  return els.deviceName.value.trim() || defaultDeviceName();
}

function setStatus(text, kind) {
  els.status.setAttribute("aria-label", text);
  els.status.title = text;
  els.status.className = `status-dot${kind ? ` ${kind}` : ""}`;
}

let toastTimer = null;
function toast(text) {
  els.toast.textContent = text;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 3200);
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

function drawQr() {
  try {
    const qr = qrcode(0, "H");
    qr.addData(roomUrl());
    qr.make();
    const count = qr.getModuleCount();
    const size = 720;
    els.qr.width = size;
    els.qr.height = size;
    const quiet = 3;
    const cell = size / (count + quiet * 2);
    const offset = quiet * cell;
    const ctx = els.qr.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);

    const inFinder = (row, col) =>
      (row < 7 && col < 7) || (row < 7 && col >= count - 7) || (row >= count - 7 && col < 7);
    const center = count / 2;
    const logoHalf = 2.7;
    const inLogo = (row, col) =>
      Math.abs(row + 0.5 - center) < logoHalf && Math.abs(col + 0.5 - center) < logoHalf;

    ctx.fillStyle = "#17112b";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (!qr.isDark(row, col) || inFinder(row, col) || inLogo(row, col)) continue;
        ctx.beginPath();
        ctx.arc(offset + (col + 0.5) * cell, offset + (row + 0.5) * cell, cell * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const finder = (x, y) => {
      const r = cell * 1.9;
      ctx.fillStyle = "#17112b";
      ctx.beginPath();
      ctx.roundRect(x, y, cell * 7, cell * 7, r);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(x + cell, y + cell, cell * 5, cell * 5, r * 0.72);
      ctx.fill();
      ctx.fillStyle = "#7c3aed";
      ctx.beginPath();
      ctx.roundRect(x + cell * 2, y + cell * 2, cell * 3, cell * 3, r * 0.52);
      ctx.fill();
    };
    finder(offset, offset);
    finder(offset + (count - 7) * cell, offset);
    finder(offset, offset + (count - 7) * cell);

    const chip = logoHalf * 2 * cell;
    const chipX = size / 2 - chip / 2;
    const chipY = size / 2 - chip / 2;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.roundRect(chipX, chipY, chip, chip, chip * 0.28);
    ctx.fill();
    const logo = new Image();
    logo.onload = () => {
      const pad = chip * 0.10;
      ctx.drawImage(logo, chipX + pad, chipY + pad, chip - pad * 2, chip - pad * 2);
    };
    logo.src = "/logo.svg";
  } catch (error) {
    els.qr.setAttribute("aria-label", "QR code unavailable. Use the room link instead.");
  }
}

function syncRoomUi() {
  els.roomCode.textContent = roomCode;
  history.replaceState(null, "", `?room=${roomCode}`);
  drawQr();
}

/* ---------- peer setup ---------- */

function start() {
  syncRoomUi();
  setStatus("Connecting…");
  peer = new Peer(hostId(), { debug: 0 });

  peer.on("open", (id) => {
    myId = id;
    isHost = true;
    setStatus("Room ready", "ready");
    renderPeers();
  });

  peer.on("connection", (conn) => wireConnection(conn));

  peer.on("error", (error) => {
    if (error.type === "unavailable-id" && !myId) {
      joinAsGuest();
    } else if (error.type === "peer-unavailable") {
      setStatus("Room host left — tap New room", "error");
    } else if (!myId) {
      setStatus("Connection problem — check internet, then refresh", "error");
    }
  });

  peer.on("disconnected", () => {
    if (peer && !peer.destroyed) peer.reconnect();
  });
}

function joinAsGuest() {
  if (peer) peer.destroy();
  peer = new Peer(undefined, { debug: 0 });
  peer.on("open", (id) => {
    myId = id;
    isHost = false;
    setStatus("In room", "ready");
    connectTo(hostId());
  });
  peer.on("connection", (conn) => wireConnection(conn));
  peer.on("error", (error) => {
    if (error.type === "peer-unavailable") {
      setStatus("Room host left — tap New room", "error");
    }
  });
  peer.on("disconnected", () => {
    if (peer && !peer.destroyed) peer.reconnect();
  });
}

function connectTo(peerId) {
  if (!peerId || peerId === myId || connections.has(peerId)) return;
  const conn = peer.connect(peerId, { reliable: true });
  wireConnection(conn);
}

function wireConnection(conn) {
  const entry = { conn, name: "Device", kind: "laptop" };
  connections.set(conn.peer, entry);

  conn.on("open", () => {
    conn.send({ t: "hello", name: myName(), kind: deviceKind() });
    renderPeers();
  });

  conn.on("data", (data) => handleData(conn.peer, data));

  const drop = () => {
    connections.delete(conn.peer);
    renderPeers();
    if (isHost) broadcastPeers();
  };
  conn.on("close", drop);
  conn.on("error", drop);
}

function broadcastPeers() {
  const members = [...connections.entries()].map(([id, entry]) => ({ id, name: entry.name, kind: entry.kind }));
  for (const { conn } of connections.values()) {
    if (conn.open) conn.send({ t: "peers", members });
  }
}

function handleData(fromId, data) {
  if (!data || typeof data !== "object") return;
  const entry = connections.get(fromId);

  switch (data.t) {
    case "hello":
      if (entry) {
        entry.name = String(data.name || "Device").slice(0, 32);
        if (KIND_ICONS[data.kind]) entry.kind = data.kind;
      }
      ensureUniqueName();
      renderPeers();
      if (isHost) broadcastPeers();
      break;
    case "peers":
      for (const member of data.members || []) {
        if (member.id !== myId && myId < member.id) connectTo(member.id);
        const known = connections.get(member.id);
        if (known && member.name) known.name = member.name;
        if (known && KIND_ICONS[member.kind]) known.kind = member.kind;
      }
      renderPeers();
      break;
    case "offer":
      showOffer(fromId, data);
      break;
    case "accept": {
      const transfer = transfers.get(data.id);
      if (transfer && transfer.direction === "send") {
        transfer.accepted = true;
        sendFiles(transfer);
      }
      break;
    }
    case "decline": {
      const transfer = transfers.get(data.id);
      if (transfer) finishTransfer(transfer, "Declined by the other device");
      break;
    }
    case "file-start":
      startReceivingFile(fromId, data);
      break;
    case "chunk":
      receiveChunk(data);
      break;
    case "file-end":
      finishReceivingFile(data);
      break;
    case "cancel": {
      const transfer = transfers.get(data.id);
      if (transfer) finishTransfer(transfer, "Cancelled");
      break;
    }
    default:
      break;
  }
}

/* ---------- peers UI ---------- */

function renderPeers() {
  const peers = [...connections.entries()].filter(([, entry]) => entry.conn.open);
  els.peerGrid.innerHTML = "";
  els.empty.classList.toggle("hidden", peers.length > 0);
  els.peerCount.textContent = peers.length
    ? `${peers.length} device${peers.length === 1 ? "" : "s"} here`
    : "";

  peers.forEach(([id, entry], index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "peer";
    button.setAttribute("aria-label", `Send files to ${entry.name}`);

    const avatar = document.createElement("span");
    avatar.className = "peer-avatar";
    avatar.innerHTML = KIND_ICONS[entry.kind] || KIND_ICONS.laptop;
    avatar.setAttribute("aria-hidden", "true");

    const name = document.createElement("span");
    name.className = "peer-name";
    name.textContent = entry.name;

    const hint = document.createElement("span");
    hint.className = "peer-hint";
    hint.textContent = "Tap to send files";

    button.append(avatar, name, hint);
    button.addEventListener("click", () => {
      try { navigator.vibrate && navigator.vibrate(12); } catch {}
      if (window.__pastedFiles && window.__pastedFiles.length) {
        const files = window.__pastedFiles;
        window.__pastedFiles = null;
        document.body.classList.remove("pick-peer");
        offerFiles(id, files);
        return;
      }
      sendTargetId = id;
      els.fileInput.click();
    });
    button.addEventListener("dragover", (event) => {
      event.preventDefault();
      button.classList.add("drag-over");
    });
    button.addEventListener("dragleave", () => button.classList.remove("drag-over"));
    button.addEventListener("drop", (event) => {
      event.preventDefault();
      button.classList.remove("drag-over");
      const files = [...event.dataTransfer.files];
      if (files.length) offerFiles(id, files);
    });

    const angle = (index / Math.max(peers.length, 1)) * Math.PI * 2 - Math.PI / 2;
    const radius = Math.min(window.innerWidth, window.innerHeight) * 0.30;
    button.style.transform = `translate(${Math.cos(angle) * radius}px, ${Math.sin(angle) * radius}px)`;
    els.peerGrid.appendChild(button);
  });
}

/* ---------- sending ---------- */

function offerFiles(targetId, files) {
  const entry = connections.get(targetId);
  if (!entry || !entry.conn.open) {
    toast("That device is no longer in the room.");
    return;
  }
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const transfer = {
    id,
    direction: "send",
    peerId: targetId,
    peerName: entry.name,
    files,
    total,
    done: 0,
    accepted: false,
    cancelled: false,
  };
  transfers.set(id, transfer);
  renderTransfer(transfer, `Waiting for ${entry.name}…`);
  entry.conn.send({
    t: "offer",
    id,
    fromName: myName(),
    files: files.map((file) => ({ name: file.name, size: file.size, type: file.type })),
  });
}

async function sendFiles(transfer) {
  const entry = connections.get(transfer.peerId);
  if (!entry) return;
  const { conn } = entry;

  for (let index = 0; index < transfer.files.length; index += 1) {
    const file = transfer.files[index];
    conn.send({ t: "file-start", id: transfer.id, index, name: file.name, size: file.size, type: file.type });

    let offset = 0;
    while (offset < file.size) {
      if (transfer.cancelled || !conn.open) return;
      const slice = file.slice(offset, offset + CHUNK_SIZE);
      const buffer = await slice.arrayBuffer();
      conn.send({ t: "chunk", id: transfer.id, index, data: buffer });
      offset += buffer.byteLength;
      transfer.done += buffer.byteLength;
      updateTransfer(transfer, `Sending to ${transfer.peerName}`);
      while (conn.dataChannel && conn.dataChannel.bufferedAmount > MAX_BUFFERED) {
        await new Promise((resolve) => setTimeout(resolve, 40));
        if (transfer.cancelled || !conn.open) return;
      }
    }
    conn.send({ t: "file-end", id: transfer.id, index });
  }
  finishTransfer(transfer, `Sent to ${transfer.peerName}`);
  toast("Files sent."); try { navigator.vibrate && navigator.vibrate([18, 40, 18]); } catch {}
}

/* ---------- receiving ---------- */

function showOffer(fromId, data) {
  pendingOffer = { fromId, ...data };
  const total = data.files.reduce((sum, file) => sum + file.size, 0);
  els.offerText.textContent = data.fromName || "Device";
  els.offerList.innerHTML = "";
  for (const file of data.files) {
    const item = document.createElement("li");
    item.className = "offer-file";
    const nameEl = document.createElement("span");
    nameEl.className = "offer-file-name";
    nameEl.textContent = file.name;
    const sizeEl = document.createElement("span");
    sizeEl.className = "offer-file-size";
    sizeEl.textContent = formatBytes(file.size);
    item.append(nameEl, sizeEl);
    els.offerList.appendChild(item);
  }
  els.modal.classList.remove("hidden");
  els.accept.focus();
}

function answerOffer(accepted) {
  if (!pendingOffer) return;
  const entry = connections.get(pendingOffer.fromId);
  els.modal.classList.add("hidden");

  if (accepted && entry) {
    const total = pendingOffer.files.reduce((sum, file) => sum + file.size, 0);
    const transfer = {
      id: pendingOffer.id,
      direction: "receive",
      peerId: pendingOffer.fromId,
      peerName: pendingOffer.fromName || entry.name,
      files: pendingOffer.files,
      total,
      done: 0,
      received: new Map(),
      cancelled: false,
    };
    transfers.set(transfer.id, transfer);
    renderTransfer(transfer, `From ${transfer.peerName}`);
    entry.conn.send({ t: "accept", id: pendingOffer.id });
  } else if (entry) {
    entry.conn.send({ t: "decline", id: pendingOffer.id });
  }
  pendingOffer = null;
}

function startReceivingFile(fromId, data) {
  const transfer = transfers.get(data.id);
  if (!transfer) return;
  transfer.received.set(data.index, {
    name: data.name,
    size: data.size,
    type: data.type || "application/octet-stream",
    chunks: [],
    got: 0,
  });
}

function receiveChunk(data) {
  const transfer = transfers.get(data.id);
  if (!transfer || transfer.direction !== "receive") return;
  const file = transfer.received.get(data.index);
  if (!file) return;
  const buffer = data.data instanceof ArrayBuffer ? data.data : new Uint8Array(data.data).buffer;
  file.chunks.push(buffer);
  file.got += buffer.byteLength;
  transfer.done += buffer.byteLength;
  updateTransfer(transfer, `From ${transfer.peerName}`);
}

function finishReceivingFile(data) {
  const transfer = transfers.get(data.id);
  if (!transfer || transfer.direction !== "receive") return;
  const file = transfer.received.get(data.index);
  if (!file) return;

  const blob = new Blob(file.chunks, { type: file.type });
  file.chunks = [];
  const url = URL.createObjectURL(blob);
  addSaveButton(transfer, file.name, url, blob.size);

  const finished = [...transfer.received.values()].filter((item) => item.got >= item.size).length;
  if (finished >= transfer.files.length) {
    finishTransfer(transfer, `Received from ${transfer.peerName}`);
    toast("Files received."); try { navigator.vibrate && navigator.vibrate([18, 40, 18]); } catch {}
  }
}

/* ---------- transfer UI ---------- */

function transferElement(transfer) {
  let item = document.getElementById(`transfer-${transfer.id}`);
  if (item) return item;
  els.transferCard.classList.remove("hidden");
  item = document.createElement("li");
  item.className = "transfer";
  item.id = `transfer-${transfer.id}`;
  item.innerHTML = `
    <div class="transfer-head">
      <span class="transfer-file-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg></span>
      <span class="transfer-title"></span>
      <span class="transfer-pct">0%</span><button class="transfer-cancel" type="button" aria-label="Cancel transfer"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
    </div>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="progress-bar"></div></div>
    <p class="transfer-meta"></p>
    <div class="transfer-actions"></div>`;
  item.querySelector(".transfer-cancel").addEventListener("click", () => {
    transfer.cancelled = true;
    const entry = connections.get(transfer.peerId);
    if (entry && entry.conn.open) entry.conn.send({ t: "cancel", id: transfer.id });
    item.remove();
    if (!els.transferList.children.length) els.transferCard.classList.add("hidden");
    toast("Transfer cancelled");
  });
  els.transferList.prepend(item);
  return item;
}

function renderTransfer(transfer, label) {
  const item = transferElement(transfer);
  const first = transfer.files[0] ? transfer.files[0].name : "File";
  item.querySelector(".transfer-title").textContent =
    transfer.files.length > 1 ? `${first} +${transfer.files.length - 1} more` : first;
  updateTransfer(transfer, label);
}

function updateTransfer(transfer, label) {
  if (!transfer.startedAt && transfer.done > 0) transfer.startedAt = Date.now();
  const item = transferElement(transfer);
  const pct = transfer.total ? Math.min(100, Math.round((transfer.done / transfer.total) * 100)) : 100;
  item.querySelector(".transfer-pct").textContent = `${pct}%`;
  item.querySelector(".progress-bar").style.transform = `scaleX(${pct / 100})`;
  item.querySelector(".progress").setAttribute("aria-valuenow", String(pct));
  let speedText = "";
  if (transfer.startedAt && transfer.done > 0 && pct < 100) {
    const seconds = (Date.now() - transfer.startedAt) / 1000;
    if (seconds > 0.6) {
      const rate = transfer.done / seconds;
      const eta = Math.max(1, Math.round((transfer.total - transfer.done) / rate));
      speedText = ` · ${formatBytes(rate)}/s · ${eta}s left`;
    }
  }
  item.querySelector(".transfer-meta").textContent =
    `${label} · ${formatBytes(transfer.done)} of ${formatBytes(transfer.total)}${speedText}`;
}

function finishTransfer(transfer, label) {
  transfer.done = transfer.total;
  updateTransfer(transfer, label);
}

function addSaveButton(transfer, name, url, size) {
  const item = transferElement(transfer);
  const link = document.createElement("a");
  link.className = "btn btn-primary save-btn";
  link.href = url;
  link.download = name;
  link.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg><span>Save file</span><span class="save-size">${formatBytes(size)}</span>`;
  item.querySelector(".transfer-actions").appendChild(link);
}

/* ---------- controls ---------- */

els.copyLink.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(roomUrl());
    toast("Room link copied.");
  } catch (error) {
    toast(roomUrl());
  }
});

els.newRoom.addEventListener("click", () => {
  els.newRoom.classList.add("spin-once");
  toast("New room…");
  sessionStorage.setItem("neardrop-new-room", "1");
  setTimeout(() => {
    location.search = `?room=${makeCode()}`;
  }, 450);
});

if (sessionStorage.getItem("neardrop-new-room")) {
  sessionStorage.removeItem("neardrop-new-room");
  setTimeout(() => {
    openShare();
    toast("New room ready");
  }, 600);
}

els.deviceName.addEventListener("change", () => {
  for (const { conn } of connections.values()) {
    if (conn.open) conn.send({ t: "hello", name: myName(), kind: deviceKind() });
  }
});

els.fileInput.addEventListener("change", () => {
  const files = [...els.fileInput.files];
  els.fileInput.value = "";
  if (files.length && sendTargetId) offerFiles(sendTargetId, files);
});

const shareModal = document.getElementById("shareModal");
const openShare = () => { drawQr(); shareModal.classList.remove("hidden"); };
document.getElementById("qrBtn").addEventListener("click", openShare);
document.getElementById("shareCloseBtn").addEventListener("click", () => shareModal.classList.add("hidden"));
document.getElementById("shareCopyBtn").addEventListener("click", () => els.copyLink.click());
shareModal.addEventListener("click", (event) => {
  if (event.target === shareModal) shareModal.classList.add("hidden");
});
window.addEventListener("resize", renderPeers);

els.accept.addEventListener("click", () => answerOffer(true));
els.decline.addEventListener("click", () => answerOffer(false));

els.deviceName.value = defaultDeviceName();
start();

// QR scanner: camera reads a NearDrop room QR and joins that room.
let scanStream = null;
let scanTimer = null;

async function openScanner() {
  const backdrop = document.getElementById("scanBackdrop");
  const video = document.getElementById("scanVideo");
  backdrop.classList.remove("hidden");
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch {
    closeScanner();
    toast("Camera blocked — allow camera, then scan again");
    return;
  }
  video.srcObject = scanStream;
  await video.play().catch(() => {});
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const tick = () => {
    if (!scanStream) return;
    if (video.readyState >= 2 && window.jsQR) {
      const scale = Math.min(1, 720 / video.videoWidth);
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
      if (code && code.data) {
        const match = code.data.match(/room=([A-Za-z0-9]{6})/) || code.data.match(/^([A-Za-z0-9]{6})$/);
        if (match) {
          const target = match[1].toUpperCase();
          closeScanner();
          if (target === roomCode) {
            toast("Already in this room");
          } else {
            location.search = "?room=" + target;
          }
          return;
        }
      }
    }
    scanTimer = setTimeout(tick, 120);
  };
  tick();
}

function closeScanner() {
  document.getElementById("scanBackdrop").classList.add("hidden");
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = null;
  if (scanStream) {
    scanStream.getTracks().forEach((track) => track.stop());
    scanStream = null;
  }
}

document.getElementById("scanBtn").addEventListener("click", openScanner);
document.getElementById("scanClose").addEventListener("click", closeScanner);
document.getElementById("scanBackdrop").addEventListener("click", (event) => {
  if (event.target.id === "scanBackdrop") closeScanner();
});

// Action-first touches: tap logo for QR, paste files, shuffle name, haptics.
const buzz = (pattern) => { try { navigator.vibrate && navigator.vibrate(pattern); } catch {} };
document.querySelector(".me").addEventListener("click", () => { buzz(12); openShare(); });
document.querySelector(".me").style.cursor = "pointer";

window.addEventListener("paste", (event) => {
  const files = [...(event.clipboardData ? event.clipboardData.files : [])];
  if (!files.length) return;
  const peers = [...connections.entries()].filter(([, entry]) => entry.conn.open);
  if (peers.length === 1) {
    buzz(16);
    offerFiles(peers[0][0], files);
  } else if (peers.length > 1) {
    toast("Tap a device to send the pasted file");
    document.body.classList.add("pick-peer");
    setTimeout(() => document.body.classList.remove("pick-peer"), 2600);
    window.__pastedFiles = files;
  } else {
    toast("Connect a device first, then paste");
  }
});
document.getElementById("nameShuffle").addEventListener("click", () => {
  const others = [...connections.values()].map((entry) => entry.name);
  els.deviceName.value = beautifulName([...others, myName()]);
  els.deviceName.dispatchEvent(new Event("change"));
  buzz(12);
  toast(els.deviceName.value);
});

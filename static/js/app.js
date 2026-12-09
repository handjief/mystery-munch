// static/js/app.js
// ==============================================================================
// LOGIKA INTERAKSI BROWSER, ANIMASI SLOT, SOLO/TEAM QUEST, AUTH, & KOMPRESI FOTO
// ==============================================================================

const bootstrapEl = document.getElementById("app-bootstrap");
let appState = bootstrapEl?.dataset.initialState
  ? JSON.parse(bootstrapEl.dataset.initialState)
  : window.INITIAL_STATE;

let arenaTab = "solo"; // "solo" | "team"
let selectedMode = "makan_siang";
let selectedRating = 5;
let dexFilter = "all";
let reviewScope = "all";
let authMode = "register";
let compressedPhotoBase64 = null;
let isSpinning = false;

let partyPollTimer = null;
let isPartyPolling = false;
let lastKnownPartySpinKey = null;

function getLocalDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

let toastTimer = null;
let toastHideTimer = null;

function showToast(message, duration = 2800) {
  const toast = document.getElementById("toast-msg");
  if (!toast) return;

  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);

  toast.textContent = message;
  toast.classList.remove("hidden", "toast-leave");
  void toast.offsetWidth;
  toast.classList.add("toast-show");

  toastTimer = setTimeout(() => {
    toast.classList.remove("toast-show");
    toast.classList.add("toast-leave");

    toastHideTimer = setTimeout(() => {
      toast.classList.add("hidden");
      toast.classList.remove("toast-leave");
    }, 260);
  }, duration);
}

function formatRupiah(num) {
  return "Rp " + Number(num || 0).toLocaleString("id-ID");
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatFacultyLocation(kantin, facultyNama) {
  if (kantin && facultyNama) return `${kantin} - ${facultyNama}`;
  return facultyNama || kantin || "-";
}

function formatQuestLocation(quest) {
  const kantin = quest.faculty_kantin || quest.kantin_nama;
  return formatFacultyLocation(kantin, quest.faculty_nama);
}

function getCurrentUser() {
  return appState.current_user || appState.user || { id: null, username: "Player", is_guest: true };
}

function getAllReviews() {
  return appState.reviews || [];
}

function getMyReviews() {
  if (Array.isArray(appState.my_reviews)) return appState.my_reviews;
  const myId = getCurrentUser().id;
  return getAllReviews().filter(
    (r) => r.is_mine || (myId != null && String(r.user_id) === String(myId))
  );
}

function isInParty() {
  return Boolean(appState.party && appState.party.code);
}

function isPartyHost() {
  return Boolean(appState.party && appState.party.is_host);
}

function getPartySpinKey(state) {
  const party = state?.party;
  if (!party || !party.code || !party.spin_version) return null;
  return `${party.code}:${party.spin_version}`;
}

function isWarungUnlocked(warung) {
  const visited = appState.visited_warungs || appState.warung_status || {};
  if (visited[warung.id]) return true;
  const menuStatus = appState.menu_status || {};
  return (warung.menu || []).some((m) => menuStatus[m.id]?.status === "mastered");
}

function getWarungProgress(warung) {
  const menuStatus = appState.menu_status || {};
  const menus = warung.menu || [];
  let tried = 0;
  let coverPhoto = null;
  let bestRating = 0;

  menus.forEach((m) => {
    const entry = menuStatus[m.id];
    if (entry && entry.status === "mastered") {
      tried += 1;
      if (!coverPhoto && entry.photo) coverPhoto = entry.photo;
      if ((entry.rating || 0) > bestRating) bestRating = entry.rating || 0;
    }
  });

  return {
    total: menus.length,
    tried,
    coverPhoto,
    bestRating,
    unlocked: isWarungUnlocked(warung),
  };
}

function updateStarButtons(val) {
  selectedRating = val;
  document.querySelectorAll(".star-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.val) <= selectedRating);
  });
}

function syncCompleteModalForParty() {
  const q = appState?.active_quest;
  const party = appState?.party;
  const isHostParty = Boolean(q && q.is_party_quest && party && party.is_host);
  const isNonHostParty = Boolean(q && q.is_party_quest && party && !party.is_host);

  const fileInput = document.querySelector('input[type="file"]');
  if (!fileInput) return;

  const modalEl = fileInput.closest(".modal, .modal-overlay, [role='dialog']") || document;
  const uploadWrapper =
    fileInput.closest(".form-group, .upload-zone, .upload-area, .photo-upload, label") ||
    fileInput.parentElement;
  const photoPreviewBox = document.getElementById("photo-preview-box");
  const photoPreviewImg =
    (photoPreviewBox && photoPreviewBox.querySelector("img")) || modalEl.querySelector("img");
  const submitBtn = modalEl.querySelector(
    '#btn-submit-mission, button[type="submit"], #btn-confirm-complete'
  );

  let partyPhotoNote = document.getElementById("party-photo-note");
  if (!partyPhotoNote && uploadWrapper && uploadWrapper.parentNode) {
    partyPhotoNote = document.createElement("p");
    partyPhotoNote.id = "party-photo-note";
    partyPhotoNote.className = "hint-text hidden";
    uploadWrapper.parentNode.insertBefore(partyPhotoNote, uploadWrapper);
  }

  if (isNonHostParty) {
    fileInput.disabled = true;
    fileInput.value = "";
    if (uploadWrapper) uploadWrapper.classList.add("hidden");
    if (partyPhotoNote) partyPhotoNote.classList.remove("hidden");

    if (party.shared_photo) {
      if (partyPhotoNote) {
        partyPhotoNote.textContent =
          "✅ Foto bukti diambil otomatis dari Host. Silakan isi rating & review kamu!";
      }
      if (photoPreviewImg) {
        photoPreviewImg.src = party.shared_photo;
        photoPreviewImg.classList.remove("hidden");
      }
      if (photoPreviewBox) {
        photoPreviewBox.classList.remove("hidden");
      } else if (photoPreviewImg && photoPreviewImg.parentElement) {
        photoPreviewImg.parentElement.classList.remove("hidden");
      }
      if (submitBtn) submitBtn.disabled = false;
    } else {
      if (partyPhotoNote) {
        partyPhotoNote.textContent = "⏳ Menunggu Host mengupload foto bukti terlebih dahulu...";
      }
      if (photoPreviewImg) photoPreviewImg.classList.add("hidden");
      if (photoPreviewBox) photoPreviewBox.classList.add("hidden");
      if (submitBtn) submitBtn.disabled = true;
    }
  } else if (isHostParty) {
    fileInput.disabled = false;
    if (uploadWrapper) uploadWrapper.classList.remove("hidden");
    if (partyPhotoNote) {
      partyPhotoNote.textContent =
        "Pastikan foto bukti mencakup menu semua anggota Party, karena foto ini akan dipakai bersama oleh seluruh tim.";
      partyPhotoNote.classList.remove("hidden");
    }
    if (submitBtn) submitBtn.disabled = false;
  } else {
    fileInput.disabled = false;
    if (uploadWrapper) uploadWrapper.classList.remove("hidden");
    if (partyPhotoNote) partyPhotoNote.classList.add("hidden");
    if (submitBtn) submitBtn.disabled = false;
  }
}

// ------------------------------------------------------------------------------
// 1. KOMPRESI GAMBAR CLIENT-SIDE (<canvas> max width 400px, JPEG 0.7)
// ------------------------------------------------------------------------------
function compressImageFile(file, maxWidth = 400, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const targetW = Math.round(img.width * scale);
        const targetH = Math.round(img.height * scale);

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, targetW, targetH);

        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ------------------------------------------------------------------------------
// 2. ANIMASI GULIR MESIN SLOT BERURUTAN (1.0s, 1.8s, 2.5s, 3.2s)
// ------------------------------------------------------------------------------
function buildDummyPools() {
  const faculties = [];
  const warungs = [];
  const foods = [];
  const drinks = [];

  (appState.faculties || []).forEach((f) => {
    faculties.push(`${f.ikon || "🏛️"} ${f.singkatan || f.nama}`);
    (f.warung || []).forEach((w) => {
      warungs.push(w.nama);
      (w.menu || []).forEach((m) => {
        const label = `${m.ikon || "🍽️"} ${m.nama}`;
        if (m.kategori === "minuman") drinks.push(label);
        else foods.push(label);
      });
    });
  });

  return {
    1: faculties.length ? faculties : ["🏛️ Fakultas", "🍽️ Kantin Kampus"],
    2: warungs.length ? warungs : ["Warung Kantin", "Kedai Kampus"],
    3: foods.length ? foods : ["🍗 Ayam Geprek", "🍜 Mie Ayam", "🍛 Rice Bowl", "🍲 Soto"],
    4: drinks.length ? drinks : ["🧋 Es Kopi", "🧊 Es Teh Manis", "🥤 Jus Buah"],
  };
}

function animateSlotMachine(quest, lockFacultyBox = false) {
  return new Promise((resolve) => {
    isSpinning = true;
    updateModeUI(quest.mode);
    document.getElementById("btn-spin").disabled = true;
    document.getElementById("btn-reroll").disabled = true;

    const isCombo = quest.mode === "paket_komplit";
    const activeReels = isCombo ? [1, 2, 3, 4] : [1, 2, 3];
    const stopTimes = { 1: 1000, 2: 1800, 3: 2500, 4: 3200 };

    const facultyText = quest.faculty_singkatan
      ? `${quest.faculty_singkatan} — ${formatQuestLocation(quest)}`
      : formatQuestLocation(quest);

    const finalTexts = {
      1: facultyText,
      2: quest.warung_nama,
      3: `${quest.menu_ikon} ${quest.menu_nama}`,
      4: quest.drink_nama
        ? `${quest.drink_ikon} ${quest.drink_nama}${quest.drink_is_fallback ? ` (${quest.drink_warung_nama})` : ""}`
        : "Tidak ada minuman",
    };

    const pools = buildDummyPools();
    const intervals = {};

    activeReels.forEach((idx) => {
      const box = document.getElementById(`reel-${idx}`);
      const valEl = document.getElementById(`reel-val-${idx}`);
      box.classList.remove("locked-pop");

      if (idx === 1 && lockFacultyBox) {
        valEl.textContent = finalTexts[1];
        return;
      }

      const pool = pools[idx];
      box.classList.add("rolling");
      intervals[idx] = setInterval(() => {
        valEl.textContent = pool[Math.floor(Math.random() * pool.length)];
      }, 80);

      setTimeout(() => {
        clearInterval(intervals[idx]);
        box.classList.remove("rolling");
        box.classList.add("locked-pop");
        valEl.textContent = finalTexts[idx];

        if (idx === activeReels[activeReels.length - 1]) {
          isSpinning = false;
          document.getElementById("btn-spin").disabled = false;
          document.getElementById("btn-reroll").disabled = false;
          resolve();
        }
      }, stopTimes[idx]);
    });
  });
}

// ------------------------------------------------------------------------------
// 3. KOMUNIKASI API DENGAN BACKEND PYTHON (Flask)
// ------------------------------------------------------------------------------
async function syncWithServer({ animateIfNewPartySpin = false } = {}) {
  const res = await fetch("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_date: getLocalDateString() }),
  });
  const data = await res.json();
  if (!data.ok || !data.state) return false;

  const prevSpinKey = lastKnownPartySpinKey;
  const nextSpinKey = getPartySpinKey(data.state);

  const shouldAnimateMemberSpin =
    animateIfNewPartySpin &&
    !isSpinning &&
    data.state.party &&
    !data.state.party.is_host &&
    data.state.active_quest &&
    data.state.active_quest.is_party_quest &&
    nextSpinKey &&
    nextSpinKey !== prevSpinKey;

  lastKnownPartySpinKey = nextSpinKey;

  if (shouldAnimateMemberSpin) {
    setArenaTab("team", false);
    document.getElementById("active-quest-card").classList.add("hidden");
    showToast("🎉 Host memutar gacha Party! Lihat menu yang kamu dapatkan...");
    await animateSlotMachine(data.state.active_quest, false);
  }

  appState = data.state;
  renderAll();
  managePartyPolling();
  syncCompleteModalForParty();
  return true;
}

function managePartyPolling() {
  if (isInParty()) {
    if (!partyPollTimer) {
      partyPollTimer = setInterval(async () => {
        if (isSpinning || isPartyPolling || document.hidden) return;
        isPartyPolling = true;
        try {
          await syncWithServer({ animateIfNewPartySpin: true });
        } catch (_) {
          // Abaikan gangguan jaringan sementara
        } finally {
          isPartyPolling = false;
        }
      }, 3000);
    }
  } else if (partyPollTimer) {
    clearInterval(partyPollTimer);
    partyPollTimer = null;
  }
}

async function triggerSpin(isReroll = false) {
  if (isSpinning) return;

  const isTeamMode = arenaTab === "team";
  if (isTeamMode) {
    if (!isInParty()) {
      showToast("Buat atau gabung ke Party terlebih dahulu.");
      return;
    }
    if (!isPartyHost()) {
      showToast("Hanya Host party yang bisa memutar atau reroll gacha.");
      return;
    }
  } else {
    if (isInParty()) {
      showToast("Kamu sedang di dalam Party! Pindah ke tab Team Quest atau keluar Party dulu.");
      return;
    }
    if (!isReroll && appState.active_quest) {
      showToast("Selesaikan quest aktif dulu atau gunakan tombol Reroll!");
      return;
    }
  }

  const endpoint = isTeamMode ? "/api/party/spin" : "/api/spin";

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: selectedMode,
        is_reroll: isReroll,
        client_date: getLocalDateString(),
      }),
    });
    const data = await res.json();
    if (!data.ok) {
      showToast(data.error || "Gagal memutar gacha.");
      return;
    }

    document.getElementById("active-quest-card").classList.add("hidden");
    await animateSlotMachine(data.quest, false);
    appState = data.state;
    lastKnownPartySpinKey = getPartySpinKey(appState);
    renderAll();
    managePartyPolling();
  } catch (_) {
    showToast("Terjadi kesalahan koneksi ke server.");
  }
}

async function triggerReportClosed() {
  if (isSpinning) return;

  const isTeamMode = arenaTab === "team";
  if (isTeamMode && !isPartyHost()) {
    showToast("Hanya Host party yang bisa melaporkan warung tutup untuk seluruh party.");
    return;
  }

  const endpoint = isTeamMode ? "/api/party/report-closed" : "/api/report-closed";

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_date: getLocalDateString() }),
    });
    const data = await res.json();
    if (!data.ok) {
      if (data.state) {
        appState = data.state;
        renderAll();
      }
      showToast(data.error || "Gagal melaporkan warung tutup.");
      return;
    }

    showToast("Warung dicoret hari ini! Mengacak ulang warung & menu di kantin yang sama...");
    document.getElementById("active-quest-card").classList.add("hidden");
    await animateSlotMachine(data.quest, true);
    appState = data.state;
    lastKnownPartySpinKey = getPartySpinKey(appState);
    renderAll();
  } catch (_) {
    showToast("Gagal menghubungi server.");
  }
}

async function createParty() {
  const btn = document.getElementById("btn-party-create");
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    const res = await fetch("/api/party/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_date: getLocalDateString() }),
    });
    const data = await res.json();
    if (!data.ok) {
      showToast(data.error || "Gagal membuat party.");
      return;
    }
    appState = data.state;
    lastKnownPartySpinKey = getPartySpinKey(appState);
    setArenaTab("team");
    managePartyPolling();
    showToast(`🎉 Party dibuat! Bagikan kode ${appState.party?.code || ""} ke temanmu.`);
  } catch (_) {
    showToast("Gagal menghubungi server saat membuat party.");
  } finally {
    btn.disabled = false;
  }
}

async function joinParty() {
  const input = document.getElementById("input-party-code");
  const code = (input.value || "").trim().toUpperCase();
  if (!code) {
    showToast("Masukkan kode party terlebih dahulu.");
    input.focus();
    return;
  }

  const btn = document.getElementById("btn-party-join");
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    const res = await fetch("/api/party/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, client_date: getLocalDateString() }),
    });
    const data = await res.json();
    if (!data.ok) {
      showToast(data.error || "Gagal bergabung ke party.");
      return;
    }
    input.value = "";
    appState = data.state;
    lastKnownPartySpinKey = getPartySpinKey(appState);
    setArenaTab("team");
    managePartyPolling();
    showToast(`✅ Berhasil bergabung ke Party ${appState.party?.code || code}!`);
  } catch (_) {
    showToast("Gagal menghubungi server saat bergabung ke party.");
  } finally {
    btn.disabled = false;
  }
}

async function leaveParty() {
  const btn = document.getElementById("btn-party-leave");
  const soloBtn = document.getElementById("btn-solo-leave-party");
  if (btn) btn.disabled = true;
  if (soloBtn) soloBtn.disabled = true;

  try {
    const res = await fetch("/api/party/leave", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_date: getLocalDateString() }),
    });
    const data = await res.json();
    if (!data.ok) {
      showToast(data.error || "Gagal keluar dari party.");
      return;
    }
    appState = data.state;
    lastKnownPartySpinKey = null;
    renderAll();
    managePartyPolling();
    showToast("Kamu telah keluar dari party.");
  } catch (_) {
    showToast("Gagal menghubungi server.");
  } finally {
    if (btn) btn.disabled = false;
    if (soloBtn) soloBtn.disabled = false;
  }
}

async function copyPartyCode() {
  const code = appState.party?.code;
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    showToast(`📋 Kode party ${code} disalin!`);
  } catch (_) {
    const temp = document.createElement("input");
    temp.value = code;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
    showToast(`📋 Kode party ${code} disalin!`);
  }
}

// ------------------------------------------------------------------------------
// 4. RENDER UI (ARENA SUB-TABS, SIDEBAR, PARTY, QUEST, POLAROID, POKÉDEX, PASPOR)
// ------------------------------------------------------------------------------
function setArenaTab(tab, shouldRender = true) {
  arenaTab = tab === "team" ? "team" : "solo";
  document.querySelectorAll("#arena-mode-tabs .filter-btn").forEach((btn) => {
    const active = btn.dataset.arenaTab === arenaTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  if (shouldRender) renderAll();
}

function updateModeUI(mode) {
  selectedMode = mode;
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  });

  const reelsGrid = document.getElementById("reels-container");
  const reel4 = document.getElementById("reel-4");
  const label3 = document.getElementById("reel-label-3");

  if (mode === "paket_komplit") {
    reelsGrid.className = "reels-grid reels-4";
    reel4.classList.remove("hidden");
    label3.textContent = "MAKANAN BERAT";
  } else if (mode === "jajan") {
    reelsGrid.className = "reels-grid reels-3";
    reel4.classList.add("hidden");
    label3.textContent = "JAJANAN / MINUMAN";
  } else {
    reelsGrid.className = "reels-grid reels-3";
    reel4.classList.add("hidden");
    label3.textContent = "MAKANAN BERAT";
  }
}

function countUnlockedWarungs() {
  let unlocked = 0;
  let total = 0;
  (appState.faculties || []).forEach((f) => {
    (f.warung || []).forEach((w) => {
      total += 1;
      if (isWarungUnlocked(w)) unlocked += 1;
    });
  });
  return { unlocked, total };
}

function renderSidebar() {
  const user = getCurrentUser();
  const usernameEl = document.getElementById("player-username");
  const authBtn = document.getElementById("btn-open-auth");
  if (usernameEl) {
    usernameEl.textContent = user.is_guest ? `${user.username} (Tamu)` : `@${user.username}`;
  }
  if (authBtn) {
    authBtn.textContent = user.is_guest ? "Simpan Akun" : "Akun";
  }

  document.getElementById("total-points").textContent = appState.points;
  document.getElementById("level-icon").textContent = appState.level.ikon;
  document.getElementById("level-title").textContent = appState.level.gelar;

  const nextLvl = appState.next_level;
  if (nextLvl) {
    const floorPts = appState.level.min_poin || 0;
    const span = Math.max(1, nextLvl.min_poin - floorPts);
    const pct = Math.min(100, Math.max(0, Math.round(((appState.points - floorPts) / span) * 100)));
    document.getElementById("xp-next-label").textContent = `Next: ${nextLvl.gelar}`;
    document.getElementById("xp-ratio-label").textContent = `${appState.points} / ${nextLvl.min_poin}`;
    document.getElementById("xp-bar-fill").style.width = `${pct}%`;
  } else {
    document.getElementById("xp-next-label").textContent = "Level Maksimal!";
    document.getElementById("xp-ratio-label").textContent = "MAX";
    document.getElementById("xp-bar-fill").style.width = "100%";
  }

  const freeLeft = appState.free_rerolls_left;
  const rerollCost = appState.config?.biaya_reroll ?? 10;
  document.getElementById("free-reroll-count").textContent = freeLeft;
  document.getElementById("reroll-cost-label").textContent =
    freeLeft > 0 ? `Gratis ${freeLeft}x` : `-${rerollCost} Poin`;

  document.getElementById("nav-quest-dot").classList.toggle("hidden", !appState.active_quest);
  document.getElementById("nav-review-count").textContent = getAllReviews().length;

  const { unlocked, total } = countUnlockedWarungs();
  const visitedEl = document.getElementById("sidebar-visited-warung");
  if (visitedEl) {
    visitedEl.textContent = `${unlocked} / ${total}`;
  }
  document.getElementById("nav-dex-count").textContent = `${unlocked}`;
  document.getElementById("nav-stamp-count").textContent = `${Object.keys(appState.passport || {}).length}`;
}

function getActiveQuestLocks() {
  const q = appState?.active_quest || null;
  const hasSoloQuest = Boolean(q && !q.is_party_quest);
  const hasPartyQuest = Boolean(q && q.is_party_quest);
  return { hasSoloQuest, hasPartyQuest, activeMode: q ? q.mode : null };
}

function updateArenaLocks() {
  const { hasSoloQuest, hasPartyQuest, activeMode } = getActiveQuestLocks();
  const party = appState?.party || null;
  const memberCount = Array.isArray(party?.members) ? party.members.length : 0;
  const notEnoughMembers = Boolean(party && party.code && memberCount < 2);
  const spinning = typeof isSpinning !== "undefined" && isSpinning;

  // Cek apakah ada anggota party yang sudah dapat menu tapi belum selesai review
  const hasPendingPartyMembers = Boolean(
    party &&
    party.status === "spun" &&
    Array.isArray(party.members) &&
    party.members.some((m) => m.assigned_menu && !m.quest_completed)
  );

  const soloTabBtn = document.querySelector('#arena-mode-tabs [data-arena-tab="solo"]');
  const teamTabBtn = document.querySelector('#arena-mode-tabs [data-arena-tab="team"]');

  if (teamTabBtn) {
    teamTabBtn.disabled = hasSoloQuest;
    teamTabBtn.title = hasSoloQuest ? "Selesaikan Quest Solo aktif terlebih dahulu" : "";
  }
  if (soloTabBtn) {
    soloTabBtn.disabled = hasPartyQuest || hasPendingPartyMembers;
    soloTabBtn.title = (hasPartyQuest || hasPendingPartyMembers)
      ? "Menunggu semua anggota Team Quest selesai atau keluar Party dulu"
      : "";
  }

  // Kunci tombol mode jika ada quest aktif ATAU ada anggota party yang belum selesai review
  const lockModes = hasSoloQuest || hasPartyQuest || hasPendingPartyMembers;
  const lockedModeValue = activeMode || (hasPendingPartyMembers ? party.mode : null);
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    const isCurrentQuestMode = btn.dataset.mode === lockedModeValue;
    btn.disabled = lockModes;
    if (lockModes && lockedModeValue) {
      btn.classList.toggle("active", isCurrentQuestMode);
    }
  });

  // Kunci tombol Spin & Reroll sesuai tab, role Host, jumlah anggota, dan status review
  const spinBtn = document.getElementById("btn-spin");
  const rerollBtn = document.getElementById("btn-reroll");

  if (arenaTab === "team" && party && party.code) {
    if (!party.is_host) {
      if (spinBtn) {
        spinBtn.disabled = true;
        spinBtn.textContent = "⏳ Menunggu Host Spin";
        spinBtn.title = "Hanya Host yang bisa memutar mesin slot";
      }
      if (rerollBtn) rerollBtn.disabled = true;
    } else if (notEnoughMembers) {
      if (spinBtn) {
        spinBtn.disabled = true;
        spinBtn.textContent = "👥 Minimal 2 Pemain";
        spinBtn.title = "Minimal 2 pemain di dalam Party untuk memulai Team Quest";
      }
      if (rerollBtn) {
        rerollBtn.disabled = true;
        rerollBtn.title = "Minimal 2 pemain di dalam Party untuk Reroll Team Quest";
      }
    } else if (hasPendingPartyMembers) {
      if (spinBtn) {
        spinBtn.disabled = true;
        spinBtn.textContent = "🎲 Spin Party Sekarang";
        spinBtn.title = "Menunggu semua anggota menyelesaikan quest & review";
      }
      if (rerollBtn && !spinning) {
        rerollBtn.disabled = false;
        rerollBtn.title = "";
      }
    } else {
      if (spinBtn && !spinning) {
        spinBtn.disabled = false;
        spinBtn.textContent = "🎲 Spin Party Sekarang";
        spinBtn.title = "";
      }
      if (rerollBtn && !spinning) {
        rerollBtn.disabled = false;
        rerollBtn.title = "";
      }
    }
  } else if (arenaTab === "solo") {
    if (spinBtn && !spinning) {
      spinBtn.disabled = hasSoloQuest;
      spinBtn.textContent = "🎲 Spin Sekarang";
      spinBtn.title = "";
    }
    if (rerollBtn && !spinning) {
      rerollBtn.disabled = false;
      rerollBtn.title = "";
    }
  }
}

function renderArenaLayout() {
  const partyPanel = document.getElementById("party-panel");
  const soloLockNotice = document.getElementById("solo-party-lock-notice");
  const teamEmptyNotice = document.getElementById("team-empty-notice");
  const gameArea = document.getElementById("arena-game-area");

  const inParty = isInParty();

  if (arenaTab === "solo") {
    partyPanel.classList.add("hidden");
    teamEmptyNotice.classList.add("hidden");

    if (inParty) {
      document.getElementById("solo-party-code-ref").textContent = appState.party.code;
      soloLockNotice.classList.remove("hidden");
      gameArea.classList.add("hidden");
    } else {
      soloLockNotice.classList.add("hidden");
      gameArea.classList.remove("hidden");
    }
  } else {
    soloLockNotice.classList.add("hidden");
    partyPanel.classList.remove("hidden");

    if (inParty) {
      teamEmptyNotice.classList.add("hidden");
      gameArea.classList.remove("hidden");
    } else {
      teamEmptyNotice.classList.remove("hidden");
      gameArea.classList.add("hidden");
    }
  }
  updateArenaLocks();
}

function renderPartyPanel() {
  const idleView = document.getElementById("party-idle-view");
  const activeView = document.getElementById("party-active-view");
  const party = appState.party;

  if (!party || !party.code) {
    idleView.classList.remove("hidden");
    activeView.classList.add("hidden");
    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.disabled = false;
    });
    return;
  }

  idleView.classList.add("hidden");
  activeView.classList.remove("hidden");

  const members = party.members || [];
  const maxMembers = party.max_size || 6;
  const hostFlag = Boolean(party.is_host);

  document.getElementById("party-code-display").textContent = party.code;
  document.getElementById("party-member-count").textContent = `${members.length} / ${maxMembers}`;

  const roleBadge = document.getElementById("party-role-badge");
  roleBadge.textContent = hostFlag ? "👑 Host" : "🙋 Anggota";
  roleBadge.className = hostFlag ? "pill pill-accent" : "pill pill-muted";

  const statusText = document.getElementById("party-status-text");
  if (party.status === "spun" && party.current_warung_nama) {
    statusText.textContent =
      `Warung terpilih: ${party.current_warung_nama} (${party.current_faculty_label || ""}). Tiap anggota mendapat menu berbeda!`;
  } else if (hostFlag) {
    statusText.textContent =
      "Bagikan kode ke temanmu, lalu tekan Spin untuk mengacak 1 warung dengan menu berbeda untuk tiap orang.";
  } else {
    statusText.textContent =
      "Menunggu Host memutar mesin slot untuk menentukan warung & menu masing-masing...";
  }

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.disabled = arenaTab === "team" && !hostFlag;
  });

  const listEl = document.getElementById("party-members-list");
  listEl.innerHTML = members
    .map((m) => {
      const isDone = Boolean(m.quest_completed);
      let assignmentHtml = `<span class="party-member-waiting">Menunggu spin...</span>`;

      if (m.assigned_menu) {
        const drinkPart = m.assigned_drink ? ` + ${escapeHtml(m.assigned_drink)}` : "";
        assignmentHtml = `
          <div class="party-member-menu">
            <span>${escapeHtml(m.assigned_ikon || "🍽️")} ${escapeHtml(m.assigned_menu)}${drinkPart}</span>
            <span class="party-member-status ${isDone ? "is-done" : ""}">
              ${isDone ? "✅ Selesai" : "🎯 Aktif"}
            </span>
          </div>
        `;
      }

      const hostIcon = m.is_host ? "👑 " : "";
      const meTag = m.is_me ? `<span class="party-me-tag">Kamu</span>` : "";

      return `
        <div class="party-member-card ${m.is_me ? "is-me" : ""}">
          <div class="party-member-top">
            <strong class="party-member-name">${hostIcon}${escapeHtml(m.username || "Player")}</strong>
            ${meTag}
          </div>
          ${assignmentHtml}
        </div>
      `;
    })
    .join("");
    
  updateArenaLocks();
}

function resetReelsToMystery() {
  [1, 2, 3, 4].forEach((idx) => {
    const box = document.getElementById(`reel-${idx}`);
    const valEl = document.getElementById(`reel-val-${idx}`);
    if (box) box.classList.remove("locked-pop", "rolling");
    if (valEl) valEl.textContent = "???";
  });
}

function renderActiveQuest() {
  const rawQuest = appState.active_quest;
  const inParty = isInParty();
  const host = isPartyHost();

  // Di tab Team, hanya tampilkan quest jika memang quest hasil Party
  const quest =
    arenaTab === "team"
      ? (rawQuest && rawQuest.is_party_quest ? rawQuest : null)
      : (!inParty ? rawQuest : null);

  const card = document.getElementById("active-quest-card");
  const rerollBtn = document.getElementById("btn-reroll");
  const spinBtn = document.getElementById("btn-spin");
  const closedBtn = document.getElementById("btn-report-closed");
  const typeBadge = document.getElementById("quest-type-badge");

  if (!quest) {
    card.classList.add("hidden");
    rerollBtn.classList.add("hidden");
    if (arenaTab === "team" && inParty && !host) {
      spinBtn.disabled = true;
      spinBtn.textContent = "⏳ Menunggu Host Spin";
    } else {
      spinBtn.disabled = isSpinning;
      spinBtn.textContent = arenaTab === "team" ? "🎲 Spin Party Sekarang" : "🎲 Spin Solo Sekarang";
    }
    if (!isSpinning) resetReelsToMystery();
    return;
  }

  spinBtn.disabled = true;
  spinBtn.textContent = arenaTab === "team" ? "🎯 Quest Party Berjalan" : "🎯 Quest Solo Berjalan";
  if (typeBadge) {
    typeBadge.textContent = arenaTab === "team" ? "👥 Quest Party Aktif" : "🎯 Quest Solo Aktif";
  }

  updateModeUI(quest.mode);
  card.classList.remove("hidden");

  const canControlSpin = arenaTab === "solo" || host;
  rerollBtn.classList.toggle("hidden", !canControlSpin);
  closedBtn.classList.toggle("hidden", !canControlSpin);

  const locLabel = formatQuestLocation(quest);
  const facultyReelText = quest.faculty_singkatan
    ? `${quest.faculty_singkatan} — ${locLabel}`
    : locLabel;

  document.getElementById("reel-val-1").textContent = facultyReelText;
  document.getElementById("reel-val-2").textContent = quest.warung_nama;
  document.getElementById("reel-val-3").textContent = `${quest.menu_ikon} ${quest.menu_nama}`;
  if (quest.mode === "paket_komplit") {
    document.getElementById("reel-val-4").textContent = quest.drink_nama
      ? `${quest.drink_ikon} ${quest.drink_nama}${quest.drink_is_fallback ? ` (${quest.drink_warung_nama})` : ""}`
      : "-";
  }

  document.getElementById("quest-icon-badge").textContent = quest.menu_ikon || "🍽️";
  document.getElementById("quest-menu-name").textContent = quest.menu_nama;
  document.getElementById("quest-warung-name").textContent = `${quest.warung_nama} • ${locLabel}`;

  const totalHarga = (quest.menu_harga || 0) + (quest.drink_harga || 0);
  document.getElementById("quest-harga").textContent = formatRupiah(totalHarga);

  const drinkRow = document.getElementById("quest-drink-row");
  if (quest.mode === "paket_komplit" && quest.drink_nama) {
    drinkRow.classList.remove("hidden");
    const fallbackNote = quest.drink_is_fallback
      ? ` (dari ${quest.drink_warung_nama})`
      : " (warung sama)";
    document.getElementById("quest-drink-info").textContent = `${quest.drink_nama}${fallbackNote}`;
  } else {
    drinkRow.classList.add("hidden");
  }

  document.getElementById("quest-repeat-badge").classList.toggle("hidden", !quest.is_repeat_menu);
  document.getElementById("quest-newfac-badge").classList.toggle("hidden", !quest.is_new_faculty);

  const cfg = appState.config || {};
  const reviewBonus = cfg.poin_review ?? cfg.bonus_review ?? 20;
  const newFacBonus = cfg.poin_fakultas_baru ?? cfg.bonus_fakultas_baru ?? 50;
  const repeatRatio = cfg.rasio_poin_ulangan ?? 0.5;

  const maxPts = quest.base_points + reviewBonus + (quest.is_new_faculty ? newFacBonus : 0);
  const finalMax = quest.is_repeat_menu ? Math.ceil(maxPts * repeatRatio) : maxPts;
  document.getElementById("quest-points-est").textContent = `+${finalMax}`;

  updateArenaLocks();
}

let reviewKantinFilter = "all";
let lastRenderedReviewSignature = "";
let lastKantinOptionsSignature = "";

function getReviewKantinCatalog() {
  const catalog = new Map();

  const faculties = Array.isArray(appState?.faculties) ? appState.faculties : [];
  faculties.forEach((fac) => {
    const label =
      fac.faculty_label ||
      (fac.kantin
        ? `${fac.kantin} - ${fac.singkatan || fac.nama}`
        : fac.singkatan || fac.nama || fac.id);
    const key = String(fac.id || label);

    if (!catalog.has(key)) {
      catalog.set(key, {
        key,
        label,
        aliases: new Set([fac.id, fac.nama, fac.singkatan, fac.faculty_label, label].filter(Boolean).map(String)),
      });
    }
  });

  const allRevs = [
    ...(typeof getAllReviews === "function" ? getAllReviews() : (appState?.reviews || [])),
    ...(typeof getMyReviews === "function" ? getMyReviews() : (appState?.my_reviews || [])),
  ];

  allRevs.forEach((r) => {
    const kLabel = r.faculty_label || r.faculty_nama || r.kantin || "";
    const kRawId = r.faculty_id || kLabel;
    if (!kRawId) return;

    let exists = false;
    for (const item of catalog.values()) {
      if (item.key === String(kRawId) || item.aliases.has(String(kRawId)) || (kLabel && item.aliases.has(String(kLabel)))) {
        exists = true;
        break;
      }
    }

    if (!exists) {
      const kKey = String(kRawId);
      catalog.set(kKey, {
        key: kKey,
        label: kLabel || kKey,
        aliases: new Set([r.faculty_id, r.faculty_label, r.faculty_nama, kLabel].filter(Boolean).map(String)),
      });
    }
  });

  return catalog;
}

function resolveReviewKantinKey(review, catalog) {
  for (const item of catalog.values()) {
    if (
      (review.faculty_id && item.aliases.has(String(review.faculty_id))) ||
      (review.faculty_label && item.aliases.has(String(review.faculty_label))) ||
      (review.faculty_nama && item.aliases.has(String(review.faculty_nama)))
    ) {
      return item.key;
    }
  }
  return String(review.faculty_id || review.faculty_label || review.faculty_nama || "");
}

function populateReviewKantinDropdown(catalog) {
  const kantinSelect = document.getElementById("filter-review-kantin");
  if (!kantinSelect) return;

  const sig = Array.from(catalog.keys()).join("|");
  if (sig !== lastKantinOptionsSignature) {
    const options = [`<option value="all">Semua Kantin</option>`];
    catalog.forEach((item) => {
      options.push(`<option value="${escapeHtml(item.key)}">${escapeHtml(item.label)}</option>`);
    });
    kantinSelect.innerHTML = options.join("");
    lastKantinOptionsSignature = sig;
  }

  if (reviewKantinFilter !== "all" && !catalog.has(reviewKantinFilter)) {
    reviewKantinFilter = "all";
  }
  kantinSelect.value = reviewKantinFilter;
}

function applyReviewKantinFilter() {
  const feed = document.getElementById("polaroid-feed");
  const badge = document.getElementById("review-total-badge");
  if (!feed) return;

  const cards = feed.querySelectorAll(".polaroid-card");
  if (!cards.length) return;

  let visibleCount = 0;
  cards.forEach((card) => {
    const match = reviewKantinFilter === "all" || card.dataset.kantin === reviewKantinFilter;
    card.classList.toggle("hidden", !match);
    if (match) visibleCount += 1;
  });

  if (badge) {
    badge.textContent = `${visibleCount} Review`;
  }

  let filterEmptyEl = document.getElementById("review-filter-empty");
  if (visibleCount === 0) {
    if (!filterEmptyEl) {
      filterEmptyEl = document.createElement("div");
      filterEmptyEl.id = "review-filter-empty";
      filterEmptyEl.className = "empty-state";
      filterEmptyEl.textContent = "Belum ada review untuk Kantin ini.";
      feed.appendChild(filterEmptyEl);
    }
  } else if (filterEmptyEl) {
    filterEmptyEl.remove();
  }
}

function renderPolaroidFeed() {
  const catalog = getReviewKantinCatalog();
  populateReviewKantinDropdown(catalog);

  const feed = document.getElementById("polaroid-feed");
  const badge = document.getElementById("review-total-badge");
  if (!feed) return;

  const rawReviews =
    reviewScope === "mine"
      ? (typeof getMyReviews === "function"
          ? getMyReviews()
          : (appState.my_reviews || (appState.reviews || []).filter((r) => r.is_mine)))
      : (typeof getAllReviews === "function"
          ? getAllReviews()
          : (appState.reviews || []));

  if (!rawReviews.length) {
    lastRenderedReviewSignature = `${reviewScope}|0`;
    if (badge) badge.textContent = "0 Review";
    feed.innerHTML = `
      <div class="empty-state">
        ${
          reviewScope === "mine"
            ? "Kamu belum memiliki review. Selesaikan quest pertamamu di Arena Spin!"
            : "Belum ada bukti makan siang yang diunggah. Ayo spin di Arena dan taklukkan kantin pertamamu!"
        }
      </div>
    `;
    return;
  }

  const sig = `${reviewScope}|${rawReviews.length}|${rawReviews[0]?.id ?? ""}|${rawReviews[rawReviews.length - 1]?.id ?? ""}`;
  if (sig !== lastRenderedReviewSignature) {
    const myId = getCurrentUser().id;
    feed.innerHTML = rawReviews
      .map((r) => {
        const ratingVal = Math.min(5, Math.max(1, Number(r.rating) || 5));
        const stars = "★".repeat(ratingVal) + "☆".repeat(5 - ratingVal);
        const visual = r.photo
          ? `<img class="polaroid-photo" src="${r.photo}" alt="${escapeHtml(r.menu_nama)}" loading="lazy" />`
          : `<div class="polaroid-photo">${escapeHtml(r.menu_ikon || "🍽️")}</div>`;
        const isMine = Boolean(r.is_mine || (myId != null && String(r.user_id) === String(myId)));
        const authorName = r.author_name || r.username || "Mahasiswa";
        const kantinKey = resolveReviewKantinKey(r, catalog);

        return `
          <article class="polaroid-card" data-kantin="${escapeHtml(kantinKey)}">
            ${visual}
            <div class="polaroid-author">
              <span>👤 ${escapeHtml(authorName)}</span>
              ${isMine ? `<span class="author-you-tag">Kamu</span>` : ""}
            </div>
            <div class="polaroid-title">${escapeHtml(r.menu_nama)}</div>
            <div class="polaroid-meta">${escapeHtml(r.warung_nama)} • ${escapeHtml(r.faculty_singkatan || r.faculty_nama)} • ${escapeHtml(r.date)}</div>
            <div class="polaroid-stars">${stars}</div>
            ${r.review ? `<p class="polaroid-comment">"${escapeHtml(r.review)}"</p>` : ""}
          </article>
        `;
      })
      .join("");
    lastRenderedReviewSignature = sig;
  }

  applyReviewKantinFilter();
}

const renderReviews = renderPolaroidFeed;

document.addEventListener("change", (e) => {
  if (e.target && e.target.id === "filter-review-kantin") {
    reviewKantinFilter = e.target.value || "all";
    applyReviewKantinFilter();
  }
});

function renderPokedex() {
  const container = document.getElementById("pokedex-container");

  container.innerHTML = (appState.faculties || [])
    .map((fac) => {
      const warungs = fac.warung || [];
      const unlockedCount = warungs.filter((w) => isWarungUnlocked(w)).length;
      const pct = warungs.length ? Math.round((unlockedCount / warungs.length) * 100) : 0;

      const filteredWarungs = warungs.filter((w) => {
        const unlocked = isWarungUnlocked(w);
        if (dexFilter === "unlocked") return unlocked;
        if (dexFilter === "locked") return !unlocked;
        return true;
      });

      const cardsHtml = filteredWarungs.length
        ? filteredWarungs
            .map((w) => {
              const prog = getWarungProgress(w);

              if (!prog.unlocked) {
                return `
                  <button
                    type="button"
                    class="dex-item locked warung-card-btn"
                    data-faculty-id="${escapeHtml(fac.id)}"
                    data-warung-id="${escapeHtml(w.id)}"
                    data-unlocked="false"
                  >
                    <div class="dex-visual"><span class="dex-icon">🏪</span></div>
                    <div class="dex-name">???</div>
                    <div class="dex-sub">${prog.total} Menu Tersembunyi</div>
                    <span class="dex-status-badge">🔒 Misteri</span>
                  </button>
                `;
              }

              const fallbackIcon = w.ikon || w.menu?.[0]?.ikon || "🏪";
              const visual = prog.coverPhoto
                ? `<img src="${prog.coverPhoto}" alt="${escapeHtml(w.nama)}" />`
                : `<span class="dex-icon">${escapeHtml(fallbackIcon)}</span>`;

              return `
                <button
                  type="button"
                  class="dex-item mastered warung-card-btn"
                  data-faculty-id="${escapeHtml(fac.id)}"
                  data-warung-id="${escapeHtml(w.id)}"
                  data-unlocked="true"
                >
                  <div class="dex-visual">${visual}</div>
                  <div class="dex-name">${escapeHtml(w.nama)}</div>
                  <div class="dex-sub">${prog.tried}/${prog.total} Menu Dicoba</div>
                  <span class="dex-status-badge">✅ Lihat Menu</span>
                </button>
              `;
            })
            .join("")
        : `<div class="empty-state">Tidak ada warung di kategori filter ini.</div>`;

      const locHeading = formatFacultyLocation(fac.kantin, fac.nama);

      return `
        <div class="surface-card faculty-journal-card">
          <div class="journal-header">
            <h3>${escapeHtml(fac.ikon || "🏛️")} ${escapeHtml(locHeading)}</h3>
            <strong class="mono">${unlockedCount} / ${warungs.length} Warung</strong>
          </div>
          <div class="progress-bar-bg">
            <div class="progress-bar-fill" style="width: ${pct}%"></div>
          </div>
          <div class="pokedex-grid">${cardsHtml}</div>
        </div>
      `;
    })
    .join("");
}

function openWarungModal(facultyId, warungId) {
  const fac = (appState.faculties || []).find((f) => String(f.id) === String(facultyId));
  const warung = fac?.warung?.find((w) => String(w.id) === String(warungId));
  if (!fac || !warung) return;

  const prog = getWarungProgress(warung);
  const statusMap = appState.menu_status || {};
  const locHeading = formatFacultyLocation(fac.kantin, fac.singkatan || fac.nama);

  document.getElementById("warung-modal-title").textContent = prog.unlocked
    ? warung.nama
    : "??? (Warung Misteri)";

  document.getElementById("warung-modal-sub").textContent = prog.unlocked
    ? `${locHeading} • ${prog.tried}/${prog.total} Menu Dicoba`
    : `${locHeading} • Kunjungi lewat Arena Spin untuk membuka (${prog.total} menu)`;

  const kategoriLabel = {
    makanan_berat: "Makanan Berat",
    snack: "Snack / Jajanan",
    dessert: "Dessert",
    minuman: "Minuman",
  };

  const fragment = document.createDocumentFragment();

  (warung.menu || []).forEach((m) => {
    const entry = statusMap[m.id];
    const isRevealed = prog.unlocked && entry?.status === "mastered";

    const row = document.createElement("div");
    row.className = `warung-menu-row ${isRevealed ? "tried" : "mystery"}`;

    if (isRevealed) {
      const stars = entry.rating ? ` • ${"★".repeat(entry.rating)}` : "";
      const katText = kategoriLabel[m.kategori] || m.kategori || "Menu";

      row.innerHTML = `
        <div class="warung-menu-left">
          <span class="warung-menu-icon">${escapeHtml(m.ikon || "🍽️")}</span>
          <div>
            <div class="warung-menu-name">${escapeHtml(m.nama)}</div>
            <div class="warung-menu-meta">${escapeHtml(katText)}${stars}</div>
          </div>
        </div>
        <div class="warung-menu-right">
          <span class="warung-menu-price mono">${formatRupiah(m.harga)}</span>
          <span class="warung-menu-badge is-tried">✅ Dicoba</span>
        </div>
      `;
    } else {
      row.innerHTML = `
        <div class="warung-menu-left">
          <span class="warung-menu-icon mystery-icon">❓</span>
          <div>
            <div class="warung-menu-name">???</div>
            <div class="warung-menu-meta">Menu belum dicoba</div>
          </div>
        </div>
        <div class="warung-menu-right">
          <span class="warung-menu-price mono">Rp???</span>
          <span class="warung-menu-badge">🔒 Misteri</span>
        </div>
      `;
    }

    fragment.appendChild(row);
  });

  document.getElementById("warung-modal-menus").replaceChildren(fragment);
  document.getElementById("warung-modal").classList.remove("hidden");
}

function renderPassport() {
  const passport = appState.passport || {};
  const { unlocked: unlockedWarungs } = countUnlockedWarungs();

  document.getElementById("stat-stamps").textContent = `${Object.keys(passport).length}`;
  document.getElementById("stat-mastered").textContent = unlockedWarungs;
  document.getElementById("stat-missions").textContent = getMyReviews().length;

  const grid = document.getElementById("passport-stamps-grid");
  grid.innerHTML = (appState.faculties || [])
    .map((fac) => {
      const stamp = passport[fac.id];
      const locHeading = formatFacultyLocation(fac.kantin, fac.nama);
      return `
        <div class="stamp-card ${stamp ? "unlocked" : ""}">
          <div class="stamp-seal">${escapeHtml(fac.ikon || "🏛️")}</div>
          <div class="stamp-title">${escapeHtml(locHeading)}</div>
          <div class="stamp-date mono">
            ${stamp ? `✅ ${escapeHtml(stamp.visited_date)} • ${stamp.visits}x` : "🔒 BELUM DIKUNJUNGI"}
          </div>
        </div>
      `;
    })
    .join("");
}

function updateAuthModeUI(mode) {
  authMode = mode;
  document.querySelectorAll("#auth-mode-tabs .filter-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.authMode === mode);
  });
  const hint = document.getElementById("auth-mode-hint");
  const submitBtn = document.getElementById("btn-auth-submit");
  if (mode === "login") {
    hint.textContent = "Masuk ke akun yang sudah ada untuk memuat ulang progres dan koleksimu.";
    submitBtn.textContent = "🔑 Masuk";
  } else {
    hint.textContent = "Progres, poin, dan review dari sesi ini akan langsung tersimpan ke username barumu.";
    submitBtn.textContent = "💾 Simpan Akun";
  }
}

function openAuthModal() {
  const user = getCurrentUser();
  const loggedInView = document.getElementById("auth-logged-in-view");
  const guestView = document.getElementById("auth-guest-view");

  if (!user.is_guest) {
    loggedInView.classList.remove("hidden");
    guestView.classList.add("hidden");
    document.getElementById("auth-current-username").textContent = `@${user.username}`;
  } else {
    loggedInView.classList.add("hidden");
    guestView.classList.remove("hidden");
    document.getElementById("auth-form").reset();
    updateAuthModeUI("register");
  }

  document.getElementById("auth-modal").classList.remove("hidden");
}

function renderAll() {
  renderSidebar();
  renderArenaLayout();
  renderPartyPanel();
  renderActiveQuest();
  renderPolaroidFeed();
  renderPokedex();
  renderPassport();
}

// ------------------------------------------------------------------------------
// 5. EVENT LISTENERS
// ------------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", async () => {
  lastKnownPartySpinKey = getPartySpinKey(appState);

  try {
    await syncWithServer({ animateIfNewPartySpin: false });
  } catch (_) {}

  // Buka otomatis tab Team Quest jika user sudah tergabung di Party
  setArenaTab(isInParty() ? "team" : "solo");
  managePartyPolling();

  // Navigasi 4 Halaman Utama
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.tab;
      const targetPanel = document.getElementById(targetId);
      if (!targetPanel || btn.classList.contains("active")) return;

      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      targetPanel.classList.add("active");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  // 2 Sub-Tab Arena Spin (Solo Quest / Team Quest)
  document.querySelectorAll("#arena-mode-tabs .filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetTab = btn.dataset.arenaTab;
          const { hasSoloQuest, hasPartyQuest } = getActiveQuestLocks();

          if (targetTab === "team" && hasSoloQuest) {
            showToast("Selesaikan Quest Solo aktif dulu sebelum pindah ke Team Quest!", "error");
            return;
          }
          if (targetTab === "solo" && hasPartyQuest) {
            showToast("Selesaikan Team Quest aktif dulu sebelum pindah ke Solo Quest!", "error");
            return;
          }
      if (isSpinning) return;
      setArenaTab(btn.dataset.arenaTab);
    });
  });

  document.getElementById("btn-goto-team-tab").addEventListener("click", () => {
    setArenaTab("team");
  });
  document.getElementById("btn-solo-leave-party").addEventListener("click", leaveParty);

  // 2-Tab Tembok Review (Semua Review / Review Saya)
  document.querySelectorAll("#review-scope-tabs .filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      reviewScope = btn.dataset.scope || "all";
      document.querySelectorAll("#review-scope-tabs .filter-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      renderPolaroidFeed();
    });
  });

  // Filter bertingkat Tembok Review (Kantin -> Warung)
  document.getElementById("filter-review-kantin")?.addEventListener("change", (e) => {
    reviewKantinFilter = e.target.value || "all";
    reviewWarungFilter = "all"; // Reset warung setiap kali ganti kantin
    renderReviews();
  });

  document.getElementById("btn-reset-review-filter")?.addEventListener("click", () => {
    reviewKantinFilter = "all";
    reviewWarungFilter = "all";
    renderReviews();
  });

  // Filter Pokédex Warung
  document.querySelectorAll("#dex-filters .filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      dexFilter = btn.dataset.filter;
      document.querySelectorAll("#dex-filters .filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderPokedex();
    });
  });

  // Klik Kartu Warung di Pokédex
  document.getElementById("pokedex-container").addEventListener("click", (e) => {
    const cardBtn = e.target.closest(".warung-card-btn");
    if (!cardBtn) return;
    openWarungModal(cardBtn.dataset.facultyId, cardBtn.dataset.warungId);
  });

  // Tutup Modal Detail Warung
  const warungModal = document.getElementById("warung-modal");
  document.getElementById("btn-close-warung-modal").addEventListener("click", () => {
    warungModal.classList.add("hidden");
  });
  warungModal.addEventListener("click", (e) => {
    if (e.target === warungModal) warungModal.classList.add("hidden");
  });

  // Party Controls
  document.getElementById("btn-party-create").addEventListener("click", createParty);
  document.getElementById("btn-party-join").addEventListener("click", joinParty);
  document.getElementById("btn-party-leave").addEventListener("click", leaveParty);
  document.getElementById("btn-copy-party-code").addEventListener("click", copyPartyCode);

  const partyCodeInput = document.getElementById("input-party-code");
  partyCodeInput.addEventListener("input", (e) => {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  });
  partyCodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      joinParty();
    }
  });

  // Pemilih Mode Spin
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const { hasSoloQuest, hasPartyQuest } = getActiveQuestLocks();
          if (hasSoloQuest || hasPartyQuest) {
            showToast("Mode terkunci selama masih ada quest aktif!", "error");
            return;
          }      
      if (isSpinning) return;
      if (arenaTab === "team" && !isPartyHost()) return;
      updateModeUI(btn.dataset.mode);
    });
  });

  // Tombol Spin, Reroll, & Warung Tutup
  document.getElementById("btn-spin").addEventListener("click", () => triggerSpin(false));
  document.getElementById("btn-reroll").addEventListener("click", () => triggerSpin(true));
  document.getElementById("btn-report-closed").addEventListener("click", triggerReportClosed);

  // Modal Penyelesaian Quest
  const modal = document.getElementById("complete-modal");
  document.getElementById("btn-open-complete").addEventListener("click", () => {
    const q = appState.active_quest;
    if (!q) return;
    compressedPhotoBase64 = null;
    updateStarButtons(5);
    document.getElementById("complete-form").reset();
    document.getElementById("photo-preview-box").classList.add("hidden");
    document.getElementById("review-char-counter").textContent = "0 / 15 karakter (opsional)";
    document.getElementById("modal-quest-label").textContent = `${q.menu_nama} • ${q.warung_nama}`;
    modal.classList.remove("hidden");
    syncCompleteModalForParty();
  });

  document.getElementById("btn-close-modal").addEventListener("click", () => {
    modal.classList.add("hidden");
  });
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.add("hidden");
  });

  // Modal Akun Pemain
  const authModal = document.getElementById("auth-modal");
  document.getElementById("btn-open-auth").addEventListener("click", openAuthModal);
  document.getElementById("btn-close-auth-modal").addEventListener("click", () => {
    authModal.classList.add("hidden");
  });
  authModal.addEventListener("click", (e) => {
    if (e.target === authModal) authModal.classList.add("hidden");
  });

  document.querySelectorAll("#auth-mode-tabs .filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => updateAuthModeUI(btn.dataset.authMode));
  });

  document.getElementById("auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("btn-auth-submit");
    if (submitBtn.disabled) return;

    const username = document.getElementById("auth-username").value.trim();
    const password = document.getElementById("auth-password").value;
    const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/register";

    submitBtn.disabled = true;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          client_date: getLocalDateString(),
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(data.error || "Gagal memproses akun.");
        return;
      }

      authModal.classList.add("hidden");
      appState = data.state;
      lastKnownPartySpinKey = getPartySpinKey(appState);
      setArenaTab(isInParty() ? "team" : "solo");
      managePartyPolling();
      showToast(
        authMode === "login"
          ? `👋 Selamat datang kembali, @${getCurrentUser().username}!`
          : `✅ Akun @${getCurrentUser().username} berhasil disimpan!`
      );
    } catch (_) {
      showToast("Gagal menghubungi server saat memproses akun.");
    } finally {
      submitBtn.disabled = false;
    }
  });

  document.getElementById("btn-auth-logout").addEventListener("click", async () => {
    const btn = document.getElementById("btn-auth-logout");
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_date: getLocalDateString() }),
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(data.error || "Gagal keluar dari akun.");
        return;
      }
      authModal.classList.add("hidden");
      appState = data.state;
      lastKnownPartySpinKey = null;
      setArenaTab("solo");
      managePartyPolling();
      showToast("Berhasil keluar. Kamu sekarang dalam mode Tamu.");
    } catch (_) {
      showToast("Gagal menghubungi server.");
    } finally {
      btn.disabled = false;
    }
  });

  // Tutup modal dengan Escape
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      modal.classList.add("hidden");
      warungModal.classList.add("hidden");
      authModal.classList.add("hidden");
    }
  });

  // Kompresi foto saat memilih file
  document.getElementById("input-photo").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) {
      compressedPhotoBase64 = null;
      document.getElementById("photo-preview-box").classList.add("hidden");
      return;
    }
    try {
      compressedPhotoBase64 = await compressImageFile(file, 400, 0.7);
      document.getElementById("photo-preview-img").src = compressedPhotoBase64;
      document.getElementById("photo-preview-box").classList.remove("hidden");
    } catch (_) {
      showToast("Gagal memproses file gambar. Coba pilih foto lain.");
    }
  });

  // Star rating picker
  document.querySelectorAll(".star-btn").forEach((btn) => {
    btn.addEventListener("click", () => updateStarButtons(Number(btn.dataset.val)));
  });

  // Penghitung karakter review
  document.getElementById("input-review").addEventListener("input", (e) => {
    const len = e.target.value.trim().length;
    const status = len >= 15 ? "✅ Bonus +20 Poin aktif!" : "(opsional, min. 15 karakter untuk +20 Poin)";
    document.getElementById("review-char-counter").textContent = `${len} / 15 karakter ${status}`;
  });

  // Submit penyelesaian quest
  document.getElementById("complete-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = document.getElementById("btn-submit-mission");
    if (submitBtn.disabled) return;

    const isNonHostParty = Boolean(
      appState &&
        appState.active_quest &&
        appState.active_quest.is_party_quest &&
        appState.party &&
        !appState.party.is_host
    );

    let photoToSend = compressedPhotoBase64;
    if (isNonHostParty) {
      const hostReady = Boolean(appState.party.host_submitted || appState.party.shared_photo);
      if (!hostReady) {
        showToast("Menunggu Host menyelesaikan quest terlebih dahulu!");
        return;
      }
      photoToSend = appState.party.shared_photo || "";
    } 

    submitBtn.disabled = true;
    const reviewText = document.getElementById("input-review").value;

    try {
      const res = await fetch("/api/complete-quest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_date: getLocalDateString(),
          photo: photoToSend,
          rating: selectedRating,
          review: reviewText,
        }),
      });

      const data = await res.json();
      if (!data.ok) {
        showToast(data.error || "Gagal menyelesaikan quest.");
        return;
      }

      modal.classList.add("hidden");
      appState = data.state;
      lastKnownPartySpinKey = getPartySpinKey(appState);
      renderAll();

      const repeatNote = data.summary.is_repeat ? " (Quest Ulangan 50%)" : "";
      showToast("🎉 Quest Selesai! Kamu mendapat +" + data.summary.earned_points + " Poin" + repeatNote + "!");
    } catch (_) {
      showToast("Gagal menghubungi server saat menyelesaikan quest.");
    } finally {
      submitBtn.disabled = false;
    }
  });
})
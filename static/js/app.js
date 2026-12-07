// static/js/app.js
// ==============================================================================
// LOGIKA INTERAKSI BROWSER, ANIMASI SLOT, & KOMPRESI GAMBAR - MYSTERY MUNCH
// ==============================================================================

const bootstrapEl = document.getElementById("app-bootstrap");
let appState = bootstrapEl?.dataset.initialState
  ? JSON.parse(bootstrapEl.dataset.initialState)
  : window.INITIAL_STATE;

let selectedMode = "makan_siang";
let selectedRating = 5;
let dexFilter = "all";
let compressedPhotoBase64 = null;
let isSpinning = false;

function getLocalDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function showToast(message) {
  const toast = document.getElementById("toast-msg");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => toast.classList.add("hidden"), 3500);
}

function formatRupiah(num) {
  return "Rp " + Number(num || 0).toLocaleString("id-ID");
}

function updateStarButtons(val) {
  selectedRating = val;
  document.querySelectorAll(".star-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.val) <= selectedRating);
  });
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
function animateSlotMachine(quest, lockFacultyBox = false) {
  return new Promise((resolve) => {
    isSpinning = true;
    document.getElementById("btn-spin").disabled = true;
    document.getElementById("btn-reroll").disabled = true;

    const isCombo = quest.mode === "paket_komplit";
    const activeReels = isCombo ? [1, 2, 3, 4] : [1, 2, 3];
    const stopTimes = { 1: 1000, 2: 1800, 3: 2500, 4: 3200 };

    const finalTexts = {
      1: `${quest.faculty_singkatan} — ${quest.faculty_nama}`,
      2: quest.warung_nama,
      3: `${quest.menu_ikon} ${quest.menu_nama}`,
      4: quest.drink_nama
        ? `${quest.drink_ikon} ${quest.drink_nama}${quest.drink_is_fallback ? ` (${quest.drink_warung_nama})` : ""}`
        : "Tidak ada minuman",
    };

    const dummyPool = [
      "⚙️ Teknik", "📊 Ekonomi", "🧪 MIPA", "🎭 Budaya", "⚖️ Hukum",
      "🍗 Ayam Geprek", "🍜 Mie Ayam", "🍛 Rice Bowl", "🍲 Soto", "🧋 Es Kopi",
    ];

    const intervals = {};

    activeReels.forEach((idx) => {
      const box = document.getElementById(`reel-${idx}`);
      const valEl = document.getElementById(`reel-val-${idx}`);
      box.classList.remove("locked-pop");

      if (idx === 1 && lockFacultyBox) {
        valEl.textContent = finalTexts[1];
        return;
      }

      box.classList.add("rolling");
      intervals[idx] = setInterval(() => {
        valEl.textContent = dummyPool[Math.floor(Math.random() * dummyPool.length)];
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
async function triggerSpin(isReroll = false) {
  if (isSpinning) return;
  if (!isReroll && appState.active_quest) {
    showToast("Selesaikan misi aktif dulu atau gunakan tombol Reroll!");
    return;
  }
  try {
    const res = await fetch("/api/spin", {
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
    renderAll();
  } catch (err) {
    showToast("Terjadi kesalahan koneksi ke server Python.");
  }
}

async function triggerReportClosed() {
  if (isSpinning) return;
  try {
    const res = await fetch("/api/report-closed", {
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

    showToast("Warung dicoret hari ini! Mengacak ulang warung & menu di fakultas yang sama...");
    document.getElementById("active-quest-card").classList.add("hidden");
    await animateSlotMachine(data.quest, true);
    appState = data.state;
    renderAll();
  } catch (err) {
    showToast("Gagal menghubungi server.");
  }
}

// ------------------------------------------------------------------------------
// 4. RENDER UI (SIDEBAR, MISI AKTIF, POLAROID, POKEDEX, PASPOR)
// ------------------------------------------------------------------------------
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

function renderSidebar() {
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
  document.getElementById("free-reroll-count").textContent = freeLeft;
  document.getElementById("sidebar-reroll-count").textContent = `${freeLeft}x`;
  document.getElementById("sidebar-closed-count").textContent = (appState.closed_warungs_today || []).length;
  document.getElementById("reroll-cost-label").textContent =
    freeLeft > 0 ? `Gratis ${freeLeft}x` : `-${appState.config.biaya_reroll} Poin`;

  document.getElementById("nav-quest-dot").classList.toggle("hidden", !appState.active_quest);
  document.getElementById("nav-review-count").textContent = (appState.reviews || []).length;

  let totalMenus = 0;
  appState.faculties.forEach((f) => f.warung.forEach((w) => (totalMenus += w.menu.length)));
  const unlockedMenus = Object.keys(appState.menu_status || {}).length;
  document.getElementById("nav-dex-count").textContent = `${unlockedMenus}/${totalMenus}`;
  document.getElementById("nav-stamp-count").textContent =
    `${Object.keys(appState.passport || {}).length}/${appState.faculties.length}`;
}

function renderActiveQuest() {
  const quest = appState.active_quest;
  const card = document.getElementById("active-quest-card");
  const rerollBtn = document.getElementById("btn-reroll");
  const spinBtn = document.getElementById("btn-spin");

  if (!quest) {
    card.classList.add("hidden");
    rerollBtn.classList.add("hidden");
    spinBtn.disabled = isSpinning;
    spinBtn.textContent = "🎲 Spin Sekarang";
    return;
  }

  spinBtn.disabled = true;
  spinBtn.textContent = "🎯 Misi Sedang Berjalan";
  updateModeUI(quest.mode);
  card.classList.remove("hidden");
  rerollBtn.classList.remove("hidden");

  document.getElementById("reel-val-1").textContent = `${quest.faculty_singkatan} — ${quest.faculty_nama}`;
  document.getElementById("reel-val-2").textContent = quest.warung_nama;
  document.getElementById("reel-val-3").textContent = `${quest.menu_ikon} ${quest.menu_nama}`;
  if (quest.mode === "paket_komplit") {
    document.getElementById("reel-val-4").textContent = quest.drink_nama
      ? `${quest.drink_ikon} ${quest.drink_nama}`
      : "-";
  }

  document.getElementById("quest-icon-badge").textContent = quest.menu_ikon || "🍽️";
  document.getElementById("quest-menu-name").textContent = quest.menu_nama;
  document.getElementById("quest-warung-name").textContent = `${quest.warung_nama} • ${quest.faculty_nama}`;

  const totalHarga = quest.menu_harga + (quest.drink_harga || 0);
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

  const maxPts = quest.base_points + 40 + 20 + (quest.is_new_faculty ? 50 : 0);
  const finalMax = quest.is_repeat_menu ? Math.ceil(maxPts * 0.5) : maxPts;
  document.getElementById("quest-points-est").textContent = `Hingga +${finalMax} Poin`;
}

function renderPolaroidFeed() {
  const feed = document.getElementById("polaroid-feed");
  const reviews = appState.reviews || [];
  document.getElementById("review-total-badge").textContent = `${reviews.length} Review`;

  if (!reviews.length) {
    feed.innerHTML = `<div class="empty-state">Belum ada bukti makan siang yang diunggah. Ayo spin di Arena dan taklukkan kantin pertamamu!</div>`;
    return;
  }

  feed.innerHTML = reviews
    .map((r) => {
      const stars = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
      const visual = r.photo
        ? `<img class="polaroid-photo" src="${r.photo}" alt="${r.menu_nama}" />`
        : `<div class="polaroid-photo">${r.menu_ikon || "🍽️"}</div>`;
      return `
        <article class="polaroid-card">
          ${visual}
          <div class="polaroid-title">${r.menu_nama}</div>
          <div class="polaroid-meta">${r.warung_nama} • ${r.faculty_singkatan} • ${r.date}</div>
          <div class="polaroid-stars">${stars}</div>
          ${r.review ? `<p class="polaroid-comment">"${r.review}"</p>` : ""}
        </article>
      `;
    })
    .join("");
}

function renderPokedex() {
  const container = document.getElementById("pokedex-container");
  const statusMap = appState.menu_status || {};

  container.innerHTML = appState.faculties
    .map((fac) => {
      const allItems = [];
      fac.warung.forEach((w) => {
        w.menu.forEach((m) => allItems.push({ ...m, warung_nama: w.nama }));
      });

      const unlockedCount = allItems.filter((m) => statusMap[m.id]).length;
      const pct = allItems.length ? Math.round((unlockedCount / allItems.length) * 100) : 0;

      const filteredItems = allItems.filter((item) => {
        const entry = statusMap[item.id];
        const st = !entry ? "locked" : entry.status;
        return dexFilter === "all" || dexFilter === st;
      });

      const cardsHtml = filteredItems.length
        ? filteredItems
            .map((item) => {
              const entry = statusMap[item.id];
              if (!entry) {
                return `
                  <div class="dex-item locked">
                    <div class="dex-visual"><span class="dex-icon">${item.ikon}</span></div>
                    <div class="dex-name">???</div>
                    <div class="dex-sub">Warung ???</div>
                    <span class="dex-status-badge">🔒 Misteri</span>
                  </div>
                `;
              }

              if (entry.status === "discovered") {
                return `
                  <div class="dex-item discovered">
                    <div class="dex-visual"><span class="dex-icon">${item.ikon}</span></div>
                    <div class="dex-name">${item.nama}</div>
                    <div class="dex-sub">${item.warung_nama}</div>
                    <span class="dex-status-badge">👀 Belum Dikunjungi</span>
                  </div>
                `;
              }

              const visual = entry.photo
                ? `<img src="${entry.photo}" alt="${item.nama}" />`
                : `<span class="dex-icon">${item.ikon}</span>`;
              const stars = "★".repeat(entry.rating || 5);

              return `
                <div class="dex-item mastered">
                  <div class="dex-visual">${visual}</div>
                  <div class="dex-name">${item.nama}</div>
                  <div class="dex-sub">${item.warung_nama} • ${stars}</div>
                  <span class="dex-status-badge">✅ Terbuka Penuh</span>
                </div>
              `;
            })
            .join("")
        : `<div class="empty-state">Tidak ada menu di kategori filter ini.</div>`;

      return `
        <div class="surface-card faculty-journal-card">
          <div class="journal-header">
            <h3>${fac.ikon} ${fac.nama}</h3>
            <strong class="mono">${unlockedCount} / ${allItems.length}</strong>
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

function renderPassport() {
  const passport = appState.passport || {};
  const statusMap = appState.menu_status || {};
  const masteredCount = Object.values(statusMap).filter((s) => s.status === "mastered").length;

  document.getElementById("stat-stamps").textContent = `${Object.keys(passport).length} / ${appState.faculties.length}`;
  document.getElementById("stat-mastered").textContent = masteredCount;
  document.getElementById("stat-missions").textContent = (appState.reviews || []).length;

  const grid = document.getElementById("passport-stamps-grid");
  grid.innerHTML = appState.faculties
    .map((fac) => {
      const stamp = passport[fac.id];
      return `
        <div class="stamp-card ${stamp ? "unlocked" : ""}">
          <div class="stamp-seal">${fac.ikon}</div>
          <div class="stamp-title">${fac.nama}</div>
          <div class="stamp-date mono">
            ${stamp ? `✅ ${stamp.visited_date} • ${stamp.visits}x` : "🔒 BELUM DIKUNJUNGI"}
          </div>
        </div>
      `;
    })
    .join("");
}

function renderAll() {
  renderSidebar();
  renderActiveQuest();
  renderPolaroidFeed();
  renderPokedex();
  renderPassport();
}

// ------------------------------------------------------------------------------
// 5. EVENT LISTENERS
// ------------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_date: getLocalDateString() }),
    });
    const data = await res.json();
    if (data.ok) appState = data.state;
  } catch (_) {}

  renderAll();

  // Navigasi 4 Tab
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.add("active");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  // Filter Pokédex
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      dexFilter = btn.dataset.filter;
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderPokedex();
    });
  });

  // Pemilih Mode Spin
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!isSpinning) updateModeUI(btn.dataset.mode);
    });
  });

  // Tombol Spin, Reroll, & Warung Tutup
  document.getElementById("btn-spin").addEventListener("click", () => triggerSpin(false));
  document.getElementById("btn-reroll").addEventListener("click", () => triggerSpin(true));
  document.getElementById("btn-report-closed").addEventListener("click", triggerReportClosed);

  // Modal Penyelesaian Misi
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
  });

  document.getElementById("btn-close-modal").addEventListener("click", () => {
    modal.classList.add("hidden");
  });

  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.add("hidden");
  });

  // Kompresi foto saat user memilih file
  document.getElementById("input-photo").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) {
      compressedPhotoBase64 = null;
      document.getElementById("photo-preview-box").classList.add("hidden");
      return;
    }
    compressedPhotoBase64 = await compressImageFile(file, 400, 0.7);
    document.getElementById("photo-preview-img").src = compressedPhotoBase64;
    document.getElementById("photo-preview-box").classList.remove("hidden");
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

  // Submit penyelesaian misi ke Python
  document.getElementById("complete-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const reviewText = document.getElementById("input-review").value;

    const res = await fetch("/api/complete-quest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_date: getLocalDateString(),
        photo: compressedPhotoBase64,
        rating: selectedRating,
        review: reviewText,
      }),
    });

    const data = await res.json();
    if (!data.ok) {
      showToast(data.error || "Gagal menyelesaikan misi.");
      return;
    }

    modal.classList.add("hidden");
    appState = data.state;
    renderAll();

    const repeatNote = data.summary.is_repeat ? " (Misi Ulangan 50%)" : "";
    showToast(`🎉 Misi Selesai! Kamu mendapat +${data.summary.earned_points} Poin${repeatNote}!`);
  });
});
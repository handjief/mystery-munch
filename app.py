# app.py
# ==============================================================================
# SERVER UTAMA & MESIN LOGIKA PERMAINAN - MYSTERY MUNCH UI
# ==============================================================================

import json
import math
import os
import random
from datetime import datetime
from flask import Flask, jsonify, render_template, request
from data import FACULTIES, GAME_CONFIG, LEVELS

app = Flask(__name__)
PROGRESS_FILE = "progress.json"


# ------------------------------------------------------------------------------
# 1. HELPER FORMAT & MANAJEMEN PENYIMPANAN PROGRES (progress.json)
# ------------------------------------------------------------------------------
def format_faculty_label(kantin, singkatan, fallback_nama=""):
    """Membentuk label seragam: [nama kantin] - [singkatan fakultas]."""
    if kantin and singkatan:
        return f"{kantin} - {singkatan}"
    return singkatan or fallback_nama


def get_default_progress():
    today_str = datetime.now().strftime("%Y-%m-%d")
    return {
        "points": 0,
        "last_active_date": today_str,
        "free_rerolls_used_today": 0,
        "closed_warungs_today": [],
        "recent_menu_ids": [],
        "menu_status": {},       # menu_id -> {"status": "discovered"|"mastered", "photo": ..., "rating": ..., "review": ..., "completed_count": 0}
        "visited_warungs": {},   # warung_id -> {"first_visited_date": "YYYY-MM-DD", "last_visited_date": "YYYY-MM-DD", "visits": 0}
        "passport": {},          # faculty_id -> {"visited_date": "YYYY-MM-DD", "visits": 0}
        "reviews": [],           # daftar kartu Polaroid (terbaru di paling atas)
        "active_quest": None,
    }


def backfill_visited_warungs(progress):
    """Memastikan warung yang menunya sudah mastered ikut tercatat di visited_warungs (kompatibel dengan progress.json lama)."""
    visited_warungs = progress.setdefault("visited_warungs", {})
    menu_status = progress.get("menu_status", {})
    fallback_date = progress.get("last_active_date") or datetime.now().strftime("%Y-%m-%d")

    for fac in FACULTIES:
        for wrg in fac["warung"]:
            wrg_id = wrg["id"]
            if wrg_id in visited_warungs:
                continue

            total_completed = 0
            has_mastered = False
            for mnu in wrg["menu"]:
                st = menu_status.get(mnu["id"])
                if st and (st.get("status") == "mastered" or st.get("completed_count", 0) > 0):
                    has_mastered = True
                    total_completed += max(1, st.get("completed_count", 0))

            if has_mastered:
                visited_warungs[wrg_id] = {
                    "first_visited_date": fallback_date,
                    "last_visited_date": fallback_date,
                    "visits": total_completed,
                }
    return progress


def load_progress():
    if not os.path.exists(PROGRESS_FILE):
        data = get_default_progress()
        save_progress(data)
        return data
    with open(PROGRESS_FILE, "r", encoding="utf-8") as f:
        data = json.load(f)
    return backfill_visited_warungs(data)


def save_progress(data):
    with open(PROGRESS_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def sync_daily_reset(progress, client_date=None):
    """Reset jatah reroll harian & daftar warung tutup jika tanggal lokal berganti."""
    today = client_date or datetime.now().strftime("%Y-%m-%d")
    if progress.get("last_active_date") != today:
        progress["last_active_date"] = today
        progress["free_rerolls_used_today"] = 0
        progress["closed_warungs_today"] = []
    return progress


def get_current_level(points):
    current = LEVELS[0]
    next_level = None
    for idx, lvl in enumerate(LEVELS):
        if points >= lvl["min_poin"]:
            current = lvl
            next_level = LEVELS[idx + 1] if idx + 1 < len(LEVELS) else None
    return current, next_level


def get_base_points_for_mode(mode):
    if mode == "paket_komplit":
        return GAME_CONFIG["poin_paket_komplit"]
    if mode == "makan_siang":
        return GAME_CONFIG["poin_makan_berat"]
    return GAME_CONFIG["poin_jajan"]


def record_warung_visit(progress, warung_id, visit_date):
    """Mencatat kunjungan warung untuk Pokédex Warung."""
    if not warung_id:
        return
    visited_warungs = progress.setdefault("visited_warungs", {})
    if warung_id not in visited_warungs:
        visited_warungs[warung_id] = {
            "first_visited_date": visit_date,
            "last_visited_date": visit_date,
            "visits": 1,
        }
    else:
        visited_warungs[warung_id]["last_visited_date"] = visit_date
        visited_warungs[warung_id]["visits"] = visited_warungs[warung_id].get("visits", 0) + 1


# ------------------------------------------------------------------------------
# 2. MESIN GACHA BERBOBOT, ANTI-REPEAT, & FALLBACK MINUMAN
# ------------------------------------------------------------------------------
def collect_candidates(mode, closed_warungs, locked_faculty_id=None):
    """Mengumpulkan daftar kandidat menu sesuai mode spin & filter warung buka."""
    allowed_categories = (
        {"makanan_berat"}
        if mode in ("makan_siang", "paket_komplit")
        else {"snack", "dessert", "minuman"}
    )

    candidates = []
    for fac in FACULTIES:
        if locked_faculty_id and fac["id"] != locked_faculty_id:
            continue
        for wrg in fac["warung"]:
            if wrg["id"] in closed_warungs:
                continue
            for mnu in wrg["menu"]:
                if mnu["kategori"] in allowed_categories:
                    candidates.append((fac, wrg, mnu))
    return candidates


def pick_weighted_candidate(candidates, progress):
    """Memilih 1 kandidat dengan anti-repeat + bobot 80% Misteri / 20% Terbuka."""
    recent_ids = set(progress.get("recent_menu_ids", []))
    non_recent = [c for c in candidates if c[2]["id"] not in recent_ids]
    pool = non_recent if non_recent else candidates

    menu_status = progress.get("menu_status", {})
    mystery_pool = [c for c in pool if c[2]["id"] not in menu_status]
    known_pool = [c for c in pool if c[2]["id"] in menu_status]

    if mystery_pool and known_pool:
        use_mystery = random.random() < GAME_CONFIG["bobot_gacha_misteri"]
        chosen_pool = mystery_pool if use_mystery else known_pool
    elif mystery_pool:
        chosen_pool = mystery_pool
    else:
        chosen_pool = known_pool

    return random.choice(chosen_pool)


def pick_drink_for_combo(faculty, warung, closed_warungs):
    """Aturan Minuman Paket Komplit: cek warung sama dulu, jika kosong ambil dari warung lain di fakultas yang sama."""
    same_warung_drinks = [m for m in warung["menu"] if m["kategori"] == "minuman"]
    if same_warung_drinks:
        drink = random.choice(same_warung_drinks)
        return drink, warung["id"], warung["nama"], False

    # Fallback Rule: cari minuman di warung lain dalam fakultas yang sama
    fallback_drinks = []
    for other_wrg in faculty["warung"]:
        if other_wrg["id"] == warung["id"] or other_wrg["id"] in closed_warungs:
            continue
        for m in other_wrg["menu"]:
            if m["kategori"] == "minuman":
                fallback_drinks.append((m, other_wrg["id"], other_wrg["nama"]))

    if fallback_drinks:
        drink, other_warung_id, other_warung_name = random.choice(fallback_drinks)
        return drink, other_warung_id, other_warung_name, True

    return None, None, None, False


def build_quest_from_roll(mode, fac, wrg, mnu, progress):
    """Membentuk objek Quest Aktif & menandai item sebagai 'discovered' di Pokédex."""
    closed_warungs = set(progress.get("closed_warungs_today", []))

    drink_id = None
    drink_nama = None
    drink_harga = 0
    drink_ikon = None
    drink_warung_id = None
    drink_warung_nama = None
    drink_is_fallback = False

    if mode == "paket_komplit":
        drink, d_warung_id, d_warung_nama, is_fb = pick_drink_for_combo(fac, wrg, closed_warungs)
        if drink:
            drink_id = drink["id"]
            drink_nama = drink["nama"]
            drink_harga = drink["harga"]
            drink_ikon = drink["ikon"]
            drink_warung_id = d_warung_id
            drink_warung_nama = d_warung_nama
            drink_is_fallback = is_fb

    # Simpan ke riwayat anti-repeat (maksimal N terakhir)
    recent = progress.get("recent_menu_ids", [])
    recent.append(mnu["id"])
    progress["recent_menu_ids"] = recent[-GAME_CONFIG["batas_riwayat_anti_repeat"]:]

    # Tandai menu (dan minuman jika paket komplit) sebagai 'discovered' jika masih terkunci
    menu_status = progress.setdefault("menu_status", {})
    for item_id in [mnu["id"], drink_id]:
        if item_id and item_id not in menu_status:
            menu_status[item_id] = {
                "status": "discovered",
                "photo": None,
                "rating": 0,
                "review": "",
                "completed_count": 0,
            }

    existing_entry = menu_status.get(mnu["id"], {})
    is_repeat_menu = existing_entry.get("completed_count", 0) > 0
    is_new_faculty = fac["id"] not in progress.get("passport", {})
    base_points = get_base_points_for_mode(mode)
    faculty_kantin = fac.get("kantin", "")
    faculty_label = format_faculty_label(faculty_kantin, fac["singkatan"], fac["nama"])

    quest = {
        "mode": mode,
        "faculty_id": fac["id"],
        "faculty_nama": fac["nama"],
        "faculty_singkatan": fac["singkatan"],
        "faculty_kantin": faculty_kantin,
        "faculty_label": faculty_label,
        "warung_id": wrg["id"],
        "warung_nama": wrg["nama"],
        "menu_id": mnu["id"],
        "menu_nama": mnu["nama"],
        "menu_kategori": mnu["kategori"],
        "menu_harga": mnu["harga"],
        "menu_ikon": mnu["ikon"],
        "drink_id": drink_id,
        "drink_nama": drink_nama,
        "drink_harga": drink_harga,
        "drink_ikon": drink_ikon,
        "drink_warung_id": drink_warung_id,
        "drink_warung_nama": drink_warung_nama,
        "drink_is_fallback": drink_is_fallback,
        "is_repeat_menu": is_repeat_menu,
        "is_new_faculty": is_new_faculty,
        "base_points": base_points,
    }
    progress["active_quest"] = quest
    return quest


def build_state_payload(progress):
    """Menyiapkan seluruh data state terkini untuk dikirim ke browser."""
    level, next_level = get_current_level(progress["points"])
    free_left = max(0, GAME_CONFIG["jatah_reroll_harian"] - progress["free_rerolls_used_today"])
    return {
        "faculties": FACULTIES,
        "config": GAME_CONFIG,
        "points": progress["points"],
        "level": level,
        "next_level": next_level,
        "free_rerolls_left": free_left,
        "closed_warungs_today": progress["closed_warungs_today"],
        "menu_status": progress["menu_status"],
        "visited_warungs": progress.get("visited_warungs", {}),
        "passport": progress["passport"],
        "reviews": progress["reviews"],
        "active_quest": progress["active_quest"],
    }


# ------------------------------------------------------------------------------
# 3. ROUTE HALAMAN & ENDPOINT API
# ------------------------------------------------------------------------------
@app.route("/")
def index():
    progress = sync_daily_reset(load_progress())
    save_progress(progress)
    return render_template("index.html", initial_state=build_state_payload(progress))


@app.route("/api/sync", methods=["POST"])
def api_sync():
    payload = request.get_json(silent=True) or {}
    progress = sync_daily_reset(load_progress(), payload.get("client_date"))
    save_progress(progress)
    return jsonify({"ok": True, "state": build_state_payload(progress)})


@app.route("/api/spin", methods=["POST"])
def api_spin():
    payload = request.get_json(silent=True) or {}
    mode = payload.get("mode", "makan_siang")
    is_reroll = bool(payload.get("is_reroll", False))
    progress = sync_daily_reset(load_progress(), payload.get("client_date"))

    # Cek aturan Reroll (1x gratis/hari, berikutnya potong sesuai GAME_CONFIG["biaya_reroll"])
    if is_reroll:
        if progress["free_rerolls_used_today"] < GAME_CONFIG["jatah_reroll_harian"]:
            progress["free_rerolls_used_today"] += 1
        else:
            cost = GAME_CONFIG["biaya_reroll"]
            if progress["points"] < cost:
                return jsonify({
                    "ok": False,
                    "error": f"Jatah reroll gratis habis dan poinmu kurang dari {cost} Poin!",
                }), 400
            progress["points"] -= cost

    candidates = collect_candidates(mode, set(progress["closed_warungs_today"]))
    if not candidates:
        return jsonify({
            "ok": False,
            "error": "Semua warung yang sesuai mode ini sedang ditandai tutup hari ini!",
        }), 400

    fac, wrg, mnu = pick_weighted_candidate(candidates, progress)
    quest = build_quest_from_roll(mode, fac, wrg, mnu, progress)
    save_progress(progress)

    return jsonify({"ok": True, "quest": quest, "state": build_state_payload(progress)})


@app.route("/api/report-closed", methods=["POST"])
def api_report_closed():
    """Tombol darurat Warung Tutup: tidak potong poin, kunci fakultas sama, acak ulang warung & menu."""
    payload = request.get_json(silent=True) or {}
    progress = sync_daily_reset(load_progress(), payload.get("client_date"))
    active = progress.get("active_quest")

    if not active:
        return jsonify({"ok": False, "error": "Tidak ada quest aktif."}), 400

    closed_list = progress.setdefault("closed_warungs_today", [])
    if active["warung_id"] not in closed_list:
        closed_list.append(active["warung_id"])

    candidates = collect_candidates(
        active["mode"],
        set(closed_list),
        locked_faculty_id=active["faculty_id"],
    )

    if not candidates:
        progress["active_quest"] = None
        save_progress(progress)
        kantin_label = active.get("faculty_label") or format_faculty_label(
            active.get("faculty_kantin", ""),
            active.get("faculty_singkatan", ""),
            active.get("faculty_nama", ""),
        )
        return jsonify({
            "ok": False,
            "error": f"Semua warung di {kantin_label} sudah ditandai tutup hari ini. Silakan spin ulang untuk kantin lain!",
            "state": build_state_payload(progress),
        }), 400

    fac, wrg, mnu = pick_weighted_candidate(candidates, progress)
    quest = build_quest_from_roll(active["mode"], fac, wrg, mnu, progress)
    save_progress(progress)

    return jsonify({"ok": True, "quest": quest, "state": build_state_payload(progress)})


@app.route("/api/complete-quest", methods=["POST"])
def api_complete_quest():
    """Menyelesaikan quest aktif, menghitung poin (termasuk aturan quest ulangan), & update Pokédex Warung/paspor."""
    payload = request.get_json(silent=True) or {}
    client_date = payload.get("client_date") or datetime.now().strftime("%Y-%m-%d")
    progress = sync_daily_reset(load_progress(), client_date)
    active = progress.get("active_quest")

    if not active:
        return jsonify({"ok": False, "error": "Tidak ada quest aktif untuk diselesaikan."}), 400

    photo_base64 = payload.get("photo")  # Boleh None jika user tidak upload foto
    rating = int(payload.get("rating") or 5)
    rating = max(1, min(5, rating))
    review_text = (payload.get("review") or "").strip()

    # Hitung Rincian Poin
    base_pts = get_base_points_for_mode(active["mode"])
    photo_pts = GAME_CONFIG["poin_foto"] if photo_base64 else 0
    review_pts = GAME_CONFIG["poin_review"] if len(review_text) >= GAME_CONFIG["min_karakter_review"] else 0

    passport = progress.setdefault("passport", {})
    is_new_faculty = active["faculty_id"] not in passport
    faculty_bonus_pts = GAME_CONFIG["poin_fakultas_baru"] if is_new_faculty else 0

    raw_total = base_pts + photo_pts + review_pts + faculty_bonus_pts

    # Cek apakah menu ini sudah pernah diselesaikan sebelumnya
    menu_status = progress.setdefault("menu_status", {})
    prev_entry = menu_status.get(active["menu_id"], {})
    is_repeat = prev_entry.get("completed_count", 0) > 0

    earned_points = (
        math.ceil(raw_total * GAME_CONFIG["rasio_poin_ulangan"])
        if is_repeat
        else raw_total
    )

    progress["points"] += earned_points

    # Update Paspor Fakultas
    if is_new_faculty:
        passport[active["faculty_id"]] = {"visited_date": client_date, "visits": 1}
    else:
        passport[active["faculty_id"]]["visits"] += 1

    # Update Kunjungan Warung (Pokédex Warung)
    record_warung_visit(progress, active["warung_id"], client_date)
    if (
        active.get("drink_is_fallback")
        and active.get("drink_warung_id")
        and active["drink_warung_id"] != active["warung_id"]
    ):
        record_warung_visit(progress, active["drink_warung_id"], client_date)

    # Update Pokédex (Menu Utama)
    new_count = prev_entry.get("completed_count", 0) + 1
    menu_status[active["menu_id"]] = {
        "status": "mastered",
        "photo": photo_base64 or prev_entry.get("photo"),
        "rating": rating,
        "review": review_text or prev_entry.get("review", ""),
        "completed_count": new_count,
    }

    # Jika Paket Komplit, buka juga status minuman pasangannya
    if active.get("drink_id"):
        d_prev = menu_status.get(active["drink_id"], {})
        menu_status[active["drink_id"]] = {
            "status": "mastered",
            "photo": d_prev.get("photo"),
            "rating": rating,
            "review": d_prev.get("review", ""),
            "completed_count": d_prev.get("completed_count", 0) + 1,
        }

    faculty_label = active.get("faculty_label") or format_faculty_label(
        active.get("faculty_kantin", ""),
        active.get("faculty_singkatan", ""),
        active.get("faculty_nama", ""),
    )

    # Tambahkan ke Tembok Review (Polaroid Feed)
    review_card = {
        "id": f"rev_{int(datetime.now().timestamp() * 1000)}",
        "menu_nama": active["menu_nama"],
        "menu_ikon": active["menu_ikon"],
        "warung_id": active["warung_id"],
        "warung_nama": active["warung_nama"],
        "faculty_nama": active["faculty_nama"],
        "faculty_singkatan": active["faculty_singkatan"],
        "faculty_kantin": active.get("faculty_kantin", ""),
        "faculty_label": faculty_label,
        "photo": photo_base64,
        "rating": rating,
        "review": review_text,
        "date": client_date,
        "earned_points": earned_points,
    }
    progress.setdefault("reviews", []).insert(0, review_card)

    # Kosongkan quest aktif setelah selesai
    progress["active_quest"] = None
    save_progress(progress)

    return jsonify({
        "ok": True,
        "summary": {
            "earned_points": earned_points,
            "is_repeat": is_repeat,
            "is_new_faculty": is_new_faculty,
            "base_pts": base_pts,
            "photo_pts": photo_pts,
            "review_pts": review_pts,
            "faculty_bonus_pts": faculty_bonus_pts,
        },
        "state": build_state_payload(progress),
    })


if __name__ == "__main__":
    app.run(debug=True)
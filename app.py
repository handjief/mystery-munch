# app.py
# ==============================================================================
# SERVER UTAMA & MESIN LOGIKA PERMAINAN - MYSTERY MUNCH (MULTI-USER + PARTY)
# ==============================================================================

import json
import math
import os
import random
import string
from datetime import datetime, timezone
from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request, session
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash
from data import FACULTIES, GAME_CONFIG, LEVELS

load_dotenv()

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "dev-mystery-munch-secret-change-me")
app.config["MAX_CONTENT_LENGTH"] = 8 * 1024 * 1024  # 8 MB limit for base64 photos

# Otomatis gunakan PostgreSQL saat online (DATABASE_URL), fallback ke SQLite saat lokal
database_url = os.environ.get("DATABASE_URL", "sqlite:///mystery_munch.db")
if database_url.startswith("postgres://"):
    database_url = database_url.replace("postgres://", "postgresql://", 1)

app.config["SQLALCHEMY_DATABASE_URI"] = database_url
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

db = SQLAlchemy(app)

MAX_PARTY_SIZE = 6


# ------------------------------------------------------------------------------
# 1. MODEL DATABASE (USER, REVIEW, PARTY, PARTY MEMBER)
# ------------------------------------------------------------------------------
class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(40), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(256), nullable=True)  # None jika akun guest
    is_guest = db.Column(db.Boolean, default=True, nullable=False)
    progress_json = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    reviews = db.relationship("Review", backref="author", lazy=True)


class Review(db.Model):
    __tablename__ = "reviews"

    id = db.Column(db.String(64), primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    author_name = db.Column(db.String(40), nullable=False)
    menu_nama = db.Column(db.String(120), nullable=False)
    menu_ikon = db.Column(db.String(32), default="🍽️")
    warung_id = db.Column(db.String(80), nullable=False)
    warung_nama = db.Column(db.String(120), nullable=False)
    faculty_nama = db.Column(db.String(120), nullable=False)
    faculty_singkatan = db.Column(db.String(40), nullable=False)
    faculty_kantin = db.Column(db.String(120), default="")
    faculty_label = db.Column(db.String(160), nullable=False)
    photo = db.Column(db.Text, nullable=True)
    rating = db.Column(db.Integer, default=5)
    review = db.Column(db.Text, default="")
    date = db.Column(db.String(20), nullable=False)
    earned_points = db.Column(db.Integer, default=0)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), index=True)

    def to_dict(self, current_user_id=None):
        return {
            "id": self.id,
            "user_id": self.user_id,
            "author_name": self.author_name,
            "is_mine": (self.user_id == current_user_id),
            "menu_nama": self.menu_nama,
            "menu_ikon": self.menu_ikon,
            "warung_id": self.warung_id,
            "warung_nama": self.warung_nama,
            "faculty_nama": self.faculty_nama,
            "faculty_singkatan": self.faculty_singkatan,
            "faculty_kantin": self.faculty_kantin,
            "faculty_label": self.faculty_label,
            "photo": self.photo,
            "rating": self.rating,
            "review": self.review,
            "date": self.date,
            "earned_points": self.earned_points,
        }


class Party(db.Model):
    __tablename__ = "parties"

    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(10), unique=True, nullable=False, index=True)
    host_user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False)
    mode = db.Column(db.String(40), default="makan_siang")
    status = db.Column(db.String(20), default="waiting")  # waiting | spun
    current_faculty_id = db.Column(db.String(80), nullable=True)
    current_faculty_label = db.Column(db.String(160), nullable=True)
    current_warung_id = db.Column(db.String(80), nullable=True)
    current_warung_nama = db.Column(db.String(120), nullable=True)
    spin_version = db.Column(db.Integer, default=0, nullable=False)
    closed_warungs_json = db.Column(db.Text, default="[]", nullable=False)
    created_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    shared_photo = db.Column(db.Text, nullable=True)
    host_submitted = db.Column(db.Boolean, default=False, nullable=False)

    members = db.relationship(
        "PartyMember",
        backref="party",
        lazy=True,
        cascade="all, delete-orphan",
        order_by="PartyMember.joined_at.asc()",
    )


class PartyMember(db.Model):
    __tablename__ = "party_members"

    id = db.Column(db.Integer, primary_key=True)
    party_id = db.Column(db.Integer, db.ForeignKey("parties.id"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), unique=True, nullable=False, index=True)
    assigned_quest_json = db.Column(db.Text, nullable=True)
    joined_at = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))

    user = db.relationship("User", lazy=True)


with app.app_context():
    db.create_all()


# ------------------------------------------------------------------------------
# 2. HELPER FORMAT, SESI USER, & MANAJEMEN PROGRES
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
        "menu_status": {},
        "visited_warungs": {},
        "passport": {},
        "active_quest": None,
    }


def generate_guest_username():
    while True:
        suffix = "".join(random.choices(string.digits, k=4))
        name = f"Player_{suffix}"
        if not User.query.filter_by(username=name).first():
            return name


def generate_party_code(length=6):
    chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # Hindari O/0 dan I/1 agar mudah dibaca
    while True:
        code = "".join(random.choices(chars, k=length))
        if not Party.query.filter_by(code=code).first():
            return code


def get_or_create_current_user():
    """Mengambil user dari sesi saat ini, atau otomatis membuat akun Guest agar bisa langsung bermain."""
    user_id = session.get("user_id")
    if user_id:
        user = db.session.get(User, user_id)
        if user:
            return user

    user = User(
        username=generate_guest_username(),
        password_hash=None,
        is_guest=True,
        progress_json=json.dumps(get_default_progress(), ensure_ascii=False),
    )
    db.session.add(user)
    db.session.commit()
    session["user_id"] = user.id
    return user


def load_user_progress(user):
    try:
        data = json.loads(user.progress_json)
    except Exception:
        data = get_default_progress()

    # Pastikan semua key standar tersedia
    defaults = get_default_progress()
    for k, v in defaults.items():
        data.setdefault(k, v)
    return data


def save_user_progress(user, progress):
    user.progress_json = json.dumps(progress, ensure_ascii=False)
    db.session.commit()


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
# 3. MESIN GACHA SOLO & PARTY (1 WARUNG SAMA, MENU BERBEDA-BEDA)
# ------------------------------------------------------------------------------
def get_allowed_categories(mode):
    return (
        {"makanan_berat"}
        if mode in ("makan_siang", "paket_komplit")
        else {"snack", "dessert", "minuman"}
    )


def collect_candidates(mode, closed_warungs, locked_faculty_id=None):
    """Mengumpulkan daftar kandidat menu sesuai mode spin & filter warung buka."""
    allowed_categories = get_allowed_categories(mode)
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


def pick_drink_for_combo(faculty, warung, closed_warungs, exclude_drink_ids=None):
    """Aturan Minuman Paket Komplit: cek warung sama dulu, jika kosong ambil dari warung lain di fakultas yang sama."""
    exclude_drink_ids = exclude_drink_ids or set()

    same_warung_drinks = [m for m in warung["menu"] if m["kategori"] == "minuman"]
    if same_warung_drinks:
        unique_drinks = [d for d in same_warung_drinks if d["id"] not in exclude_drink_ids]
        drink = random.choice(unique_drinks or same_warung_drinks)
        return drink, warung["id"], warung["nama"], False

    fallback_drinks = []
    for other_wrg in faculty["warung"]:
        if other_wrg["id"] == warung["id"] or other_wrg["id"] in closed_warungs:
            continue
        for m in other_wrg["menu"]:
            if m["kategori"] == "minuman":
                fallback_drinks.append((m, other_wrg["id"], other_wrg["nama"]))

    if fallback_drinks:
        unique_fb = [item for item in fallback_drinks if item[0]["id"] not in exclude_drink_ids]
        drink, other_warung_id, other_warung_name = random.choice(unique_fb or fallback_drinks)
        return drink, other_warung_id, other_warung_name, True

    return None, None, None, False


def build_quest_from_roll(mode, fac, wrg, mnu, progress, exclude_drink_ids=None, is_party_quest=False):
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
        drink, d_warung_id, d_warung_nama, is_fb = pick_drink_for_combo(
            fac, wrg, closed_warungs, exclude_drink_ids=exclude_drink_ids
        )
        if drink:
            drink_id = drink["id"]
            drink_nama = drink["nama"]
            drink_harga = drink["harga"]
            drink_ikon = drink["ikon"]
            drink_warung_id = d_warung_id
            drink_warung_nama = d_warung_nama
            drink_is_fallback = is_fb

    recent = progress.get("recent_menu_ids", [])
    recent.append(mnu["id"])
    progress["recent_menu_ids"] = recent[-GAME_CONFIG["batas_riwayat_anti_repeat"]:]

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
            "is_party_quest": is_party_quest,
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


def roll_party_warung_and_menus(party, mode, closed_warungs, locked_faculty_id=None):
    """
    Memilih 1 warung untuk seluruh party, lalu membagikan N menu berbeda
    (1 menu unik per anggota party, maks 6 orang).
    """
    members = party.members
    member_count = len(members)
    allowed_categories = get_allowed_categories(mode)

    exact_fit_warungs = []  # Warung dengan jumlah menu sesuai mode >= jumlah anggota
    fallback_warungs = []   # Cadangan jika tidak ada warung yang cukup menunya

    for fac in FACULTIES:
        if locked_faculty_id and fac["id"] != locked_faculty_id:
            continue
        for wrg in fac["warung"]:
            if wrg["id"] in closed_warungs:
                continue
            eligible_menus = [m for m in wrg["menu"] if m["kategori"] in allowed_categories]
            if len(eligible_menus) >= member_count:
                exact_fit_warungs.append((fac, wrg, eligible_menus))
            elif eligible_menus:
                fallback_warungs.append((fac, wrg, eligible_menus))

    if exact_fit_warungs:
        fac, wrg, eligible_menus = random.choice(exact_fit_warungs)
        chosen_menus = random.sample(eligible_menus, member_count)
    elif fallback_warungs:
        # Ambil warung dengan variasi menu terbanyak
        max_len = max(len(item[2]) for item in fallback_warungs)
        best_warungs = [item for item in fallback_warungs if len(item[2]) == max_len]
        fac, wrg, eligible_menus = random.choice(best_warungs)

        # Coba tambahkan menu lain dari warung yang sama agar tetap beda sebelum terpaksa mengulang
        extra_menus = [m for m in wrg["menu"] if m not in eligible_menus]
        combined_pool = eligible_menus + extra_menus
        if len(combined_pool) >= member_count:
            chosen_menus = list(eligible_menus) + random.sample(extra_menus, member_count - len(eligible_menus))
            random.shuffle(chosen_menus)
        else:
            chosen_menus = list(combined_pool)
            while len(chosen_menus) < member_count:
                chosen_menus.append(random.choice(combined_pool))
            random.shuffle(chosen_menus)
    else:
        return None, None, None

    return fac, wrg, chosen_menus


# ------------------------------------------------------------------------------
# 4. BUILDER PAYLOAD STATE & PARTY
# ------------------------------------------------------------------------------
def build_party_payload(user):
    membership = PartyMember.query.filter_by(user_id=user.id).first()
    if not membership:
        return None

    party = membership.party
    members_data = []
    my_quest = None

    for m in party.members:
        q = json.loads(m.assigned_quest_json) if m.assigned_quest_json else None
        m_progress = load_user_progress(m.user)
        m_active = m_progress.get("active_quest")
        quest_completed = bool(q and (not m_active or not m_active.get("is_party_quest")))

        if m.user_id == user.id:
            my_quest = q
        members_data.append({
            "user_id": m.user_id,
            "username": m.user.username,
            "is_host": (m.user_id == party.host_user_id),
            "is_me": (m.user_id == user.id),
            "assigned_menu": q["menu_nama"] if q else None,
            "assigned_ikon": q["menu_ikon"] if q else None,
            "assigned_harga": q["menu_harga"] if q else None,
            "assigned_drink": q.get("drink_nama") if q else None,
            "quest_completed": quest_completed,
        })

    return {
        "code": party.code,
        "host_user_id": party.host_user_id,
        "is_host": (party.host_user_id == user.id),
        "mode": party.mode,
        "status": party.status,
        "spin_version": party.spin_version,
        "max_size": MAX_PARTY_SIZE,
        "member_count": len(members_data),
        "current_faculty_id": party.current_faculty_id,
        "current_faculty_label": party.current_faculty_label,
        "current_warung_id": party.current_warung_id,
        "current_warung_nama": party.current_warung_nama,
        "shared_photo": party.shared_photo,
        "host_submitted": bool(party.host_submitted),
        "members": members_data,
        "my_quest": my_quest,
    }


def get_reviews_payload(current_user_id, scope="all", limit=100):
    query = Review.query
    if scope == "mine":
        query = query.filter_by(user_id=current_user_id)
    rows = query.order_by(Review.created_at.desc()).limit(limit).all()
    return [r.to_dict(current_user_id=current_user_id) for r in rows]


def build_state_payload(user, progress):
    """Menyiapkan seluruh data state terkini untuk dikirim ke browser."""
    level, next_level = get_current_level(progress["points"])
    free_left = max(0, GAME_CONFIG["jatah_reroll_harian"] - progress["free_rerolls_used_today"])

    all_reviews = get_reviews_payload(user.id, scope="all")
    my_reviews = [r for r in all_reviews if r["is_mine"]]

    return {
        "current_user": {
            "id": user.id,
            "username": user.username,
            "is_guest": user.is_guest,
        },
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
        "reviews": all_reviews,       # Tab 1: Semua Review (semua pemain)
        "my_reviews": my_reviews,     # Tab 2: Review Saya (pemain saat ini)
        "active_quest": progress["active_quest"],
        "party": build_party_payload(user),
    }


# ------------------------------------------------------------------------------
# 5. ROUTE HALAMAN & ENDPOINT AUTHENTIKASI
# ------------------------------------------------------------------------------
@app.route("/")
def index():
    user = get_or_create_current_user()
    progress = sync_daily_reset(load_user_progress(user))
    save_user_progress(user, progress)
    return render_template("index.html", initial_state=build_state_payload(user, progress))


@app.route("/api/auth/register", methods=["POST"])
def api_auth_register():
    """Upgrade akun guest saat ini menjadi akun permanen (Username + Password)."""
    payload = request.get_json(silent=True) or {}
    username = (payload.get("username") or "").strip()
    password = (payload.get("password") or "").strip()

    if len(username) < 3 or len(username) > 25:
        return jsonify({"ok": False, "error": "Username harus 3–25 karakter."}), 400
    if len(password) < 4:
        return jsonify({"ok": False, "error": "Password minimal 4 karakter."}), 400

    existing = User.query.filter(db.func.lower(User.username) == username.lower()).first()
    if existing:
        return jsonify({"ok": False, "error": "Username sudah dipakai pemain lain."}), 400

    current_user = get_or_create_current_user()
    if current_user.is_guest:
        # Pertahankan progres guest saat ini dan jadikan akun permanen
        current_user.username = username
        current_user.password_hash = generate_password_hash(password)
        current_user.is_guest = False
        # Update nama penulis pada review lama milik guest ini
        Review.query.filter_by(user_id=current_user.id).update({"author_name": username})
        db.session.commit()
        user = current_user
    else:
        user = User(
            username=username,
            password_hash=generate_password_hash(password),
            is_guest=False,
            progress_json=json.dumps(get_default_progress(), ensure_ascii=False),
        )
        db.session.add(user)
        db.session.commit()
        session["user_id"] = user.id

    progress = sync_daily_reset(load_user_progress(user))
    save_user_progress(user, progress)
    return jsonify({"ok": True, "state": build_state_payload(user, progress)})


@app.route("/api/auth/login", methods=["POST"])
def api_auth_login():
    payload = request.get_json(silent=True) or {}
    username = (payload.get("username") or "").strip()
    password = (payload.get("password") or "").strip()

    user = User.query.filter(db.func.lower(User.username) == username.lower()).first()
    if not user or not user.password_hash or not check_password_hash(user.password_hash, password):
        return jsonify({"ok": False, "error": "Username atau password salah."}), 401

    session["user_id"] = user.id
    progress = sync_daily_reset(load_user_progress(user))
    save_user_progress(user, progress)
    return jsonify({"ok": True, "state": build_state_payload(user, progress)})


@app.route("/api/auth/logout", methods=["POST"])
def api_auth_logout():
    session.pop("user_id", None)
    user = get_or_create_current_user()
    progress = sync_daily_reset(load_user_progress(user))
    save_user_progress(user, progress)
    return jsonify({"ok": True, "state": build_state_payload(user, progress)})


# ------------------------------------------------------------------------------
# 6. ENDPOINT SOLO GAME & TEMBOK REVIEW
# ------------------------------------------------------------------------------
@app.route("/api/sync", methods=["POST"])
def api_sync():
    payload = request.get_json(silent=True) or {}
    user = get_or_create_current_user()
    progress = sync_daily_reset(load_user_progress(user), payload.get("client_date"))
    save_user_progress(user, progress)
    return jsonify({"ok": True, "state": build_state_payload(user, progress)})


@app.route("/api/reviews", methods=["GET"])
def api_reviews():
    """Endpoint khusus untuk mengambil review berdasarkan tab: ?scope=all atau ?scope=mine."""
    user = get_or_create_current_user()
    scope = request.args.get("scope", "all")
    if scope not in ("all", "mine"):
        scope = "all"
    return jsonify({
        "ok": True,
        "scope": scope,
        "reviews": get_reviews_payload(user.id, scope=scope),
    })


@app.route("/api/spin", methods=["POST"])
def api_spin():
    payload = request.get_json(silent=True) or {}
    mode = payload.get("mode", "makan_siang")
    is_reroll = bool(payload.get("is_reroll", False))

    user = get_or_create_current_user()
    if PartyMember.query.filter_by(user_id=user.id).first():
        return jsonify({
            "ok": False,
            "error": "Kamu sedang di dalam Party! Buka tab Team Quest atau keluar dari Party dulu untuk main Solo.",
        }), 400

    progress = sync_daily_reset(load_user_progress(user), payload.get("client_date"))

    if is_reroll and progress.get("active_quest"):
            mode = progress["active_quest"]["mode"]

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
    save_user_progress(user, progress)

    return jsonify({"ok": True, "quest": quest, "state": build_state_payload(user, progress)})


@app.route("/api/report-closed", methods=["POST"])
def api_report_closed():
    payload = request.get_json(silent=True) or {}
    user = get_or_create_current_user()
    if PartyMember.query.filter_by(user_id=user.id).first():
        return jsonify({
            "ok": False,
            "error": "Kamu sedang di dalam Party! Hanya Host yang bisa melaporkan warung tutup di tab Team Quest.",
        }), 400

    progress = sync_daily_reset(load_user_progress(user), payload.get("client_date"))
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
        save_user_progress(user, progress)
        kantin_label = active.get("faculty_label") or format_faculty_label(
            active.get("faculty_kantin", ""),
            active.get("faculty_singkatan", ""),
            active.get("faculty_nama", ""),
        )
        return jsonify({
            "ok": False,
            "error": f"Semua warung di {kantin_label} sudah ditandai tutup hari ini. Silakan spin ulang untuk kantin lain!",
            "state": build_state_payload(user, progress),
        }), 400

    fac, wrg, mnu = pick_weighted_candidate(candidates, progress)
    quest = build_quest_from_roll(active["mode"], fac, wrg, mnu, progress)
    save_user_progress(user, progress)

    return jsonify({"ok": True, "quest": quest, "state": build_state_payload(user, progress)})


@app.route("/api/complete-quest", methods=["POST"])
def api_complete_quest():
    payload = request.get_json(silent=True) or {}
    client_date = payload.get("client_date") or datetime.now().strftime("%Y-%m-%d")

    user = get_or_create_current_user()
    progress = sync_daily_reset(load_user_progress(user), client_date)
    active = progress.get("active_quest")

    if not active:
        return jsonify({"ok": False, "error": "Tidak ada quest aktif untuk diselesaikan."}), 400

    photo = (payload.get("photo") or "").strip()

    if active.get("is_party_quest"):
        membership = PartyMember.query.filter_by(user_id=user.id).first()
        if membership:
            party = membership.party
            if user.id == party.host_user_id:
                # Host Party: wajib upload foto bukti
                if not photo:
                    return jsonify({
                        "ok": False,
                        "error": "Host wajib mengupload foto bukti terlebih dahulu sebelum menyelesaikan Team Quest!",
                    }), 400
                party.shared_photo = photo
                if hasattr(party, "host_submitted"):
                    party.host_submitted = True
            else:
                # Anggota Party (non-Host): wajib pakai foto dari Host
                if not party.shared_photo:
                    return jsonify({
                        "ok": False,
                        "error": "Menunggu Host mengupload foto bukti terlebih dahulu sebelum kamu bisa menyelesaikan Team Quest!",
                    }), 400
                photo = party.shared_photo
        else:
            # Fallback jika quest party masih aktif tapi user sudah keluar dari party
            if not photo:
                return jsonify({
                    "ok": False,
                    "error": "Foto bukti makanan wajib diupload sebelum menyelesaikan quest!",
                }), 400
    else:
        # Solo Quest: wajib upload foto bukti
        if not photo:
            return jsonify({
                "ok": False,
                "error": "Foto bukti makanan wajib diupload sebelum menyelesaikan quest!",
            }), 400

    rating = max(1, min(5, int(payload.get("rating") or 5)))
    review_text = (payload.get("review") or "").strip()

    base_pts = get_base_points_for_mode(active["mode"])
    photo_pts = 0
    review_pts = GAME_CONFIG["poin_review"] if len(review_text) >= GAME_CONFIG["min_karakter_review"] else 0

    passport = progress.setdefault("passport", {})
    is_new_faculty = active["faculty_id"] not in passport
    faculty_bonus_pts = GAME_CONFIG["poin_fakultas_baru"] if is_new_faculty else 0

    raw_total = base_pts + photo_pts + review_pts + faculty_bonus_pts

    menu_status = progress.setdefault("menu_status", {})
    prev_entry = menu_status.get(active["menu_id"], {})
    is_repeat = prev_entry.get("completed_count", 0) > 0

    earned_points = (
        math.ceil(raw_total * GAME_CONFIG["rasio_poin_ulangan"])
        if is_repeat
        else raw_total
    )

    progress["points"] += earned_points

    if is_new_faculty:
        passport[active["faculty_id"]] = {"visited_date": client_date, "visits": 1}
    else:
        passport[active["faculty_id"]]["visits"] += 1

    record_warung_visit(progress, active["warung_id"], client_date)
    if (
        active.get("drink_is_fallback")
        and active.get("drink_warung_id")
        and active["drink_warung_id"] != active["warung_id"]
    ):
        record_warung_visit(progress, active["drink_warung_id"], client_date)

    new_count = prev_entry.get("completed_count", 0) + 1
    menu_status[active["menu_id"]] = {
        "status": "mastered",
        "photo": photo or prev_entry.get("photo"),
        "rating": rating,
        "review": review_text or prev_entry.get("review", ""),
        "completed_count": new_count,
    }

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

    # Team Quest: unlock every party member's assigned menu (and drink) in this player's Pokédex
    if active.get("is_party_quest"):
        membership = PartyMember.query.filter_by(user_id=user.id).first()
        if membership:
            party = membership.party
            menu_status = progress.setdefault("menu_status", {})

            for member in party.members:
                if member.user_id == user.id or not member.assigned_quest_json:
                    continue

                teammate_quest = json.loads(member.assigned_quest_json)
                teammate_items = [
                    teammate_quest.get("menu_id"),
                    teammate_quest.get("drink_id"),
                ]

                for item_id in teammate_items:
                    if not item_id:
                        continue

                    existing = menu_status.get(item_id, {})
                    menu_status[item_id] = {
                        "status": "completed",
                        "photo": existing.get("photo") or photo,
                        "rating": existing.get("rating", 0),
                        "review": existing.get("review", ""),
                        "completed_count": existing.get("completed_count", 0) + 1,
                    }

    # Simpan ke tabel Review global agar muncul di tab "Semua Review" & "Review Saya"
    review_row = Review(
        id=f"rev_{user.id}_{int(datetime.now().timestamp() * 1000)}",
        user_id=user.id,
        author_name=user.username,
        menu_nama=active["menu_nama"],
        menu_ikon=active["menu_ikon"],
        warung_id=active["warung_id"],
        warung_nama=active["warung_nama"],
        faculty_nama=active["faculty_nama"],
        faculty_singkatan=active["faculty_singkatan"],
        faculty_kantin=active.get("faculty_kantin", ""),
        faculty_label=faculty_label,
        photo=photo,
        rating=rating,
        review=review_text,
        date=client_date,
        earned_points=earned_points,
    )
    db.session.add(review_row)

    progress["active_quest"] = None
    save_user_progress(user, progress)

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
        "state": build_state_payload(user, progress),
    })


# ------------------------------------------------------------------------------
# 7. ENDPOINT FITUR PARTY (MAKS 6 PEMAIN, 1 WARUNG SAMA, MENU BERBEDA-BEDA)
# ------------------------------------------------------------------------------
def remove_user_from_current_party(user):
    membership = PartyMember.query.filter_by(user_id=user.id).first()
    if not membership:
        return
    party = membership.party
    db.session.delete(membership)
    db.session.flush()

    progress = load_user_progress(user)
    if progress.get("active_quest") and progress["active_quest"].get("is_party_quest"):
        progress["active_quest"] = None
        user.progress_json = json.dumps(progress, ensure_ascii=False)

    remaining = PartyMember.query.filter_by(party_id=party.id).order_by(PartyMember.joined_at.asc()).all()
    if not remaining:
        db.session.delete(party)
    elif party.host_user_id == user.id:
        party.host_user_id = remaining[0].user_id
    db.session.commit()


@app.route("/api/party/create", methods=["POST"])
def api_party_create():
    user = get_or_create_current_user()
    progress = load_user_progress(user)
    active_q = progress.get("active_quest")
    if active_q and not active_q.get("is_party_quest"):
        return jsonify({
            "ok": False,
            "error": "Kamu masih punya Quest Solo aktif! Selesaikan dulu sebelum bermain Team Quest.",
        }), 400
    
    user = get_or_create_current_user()
    remove_user_from_current_party(user)

    party = Party(
        code=generate_party_code(),
        host_user_id=user.id,
        mode="makan_siang",
        status="waiting",
        spin_version=0,
        closed_warungs_json="[]",
    )
    db.session.add(party)
    db.session.flush()

    member = PartyMember(party_id=party.id, user_id=user.id)
    db.session.add(member)
    db.session.commit()

    progress = load_user_progress(user)
    return jsonify({"ok": True, "party": build_party_payload(user), "state": build_state_payload(user, progress)})


@app.route("/api/party/join", methods=["POST"])
def api_party_join():
    user = get_or_create_current_user()
    progress = load_user_progress(user)
    active_q = progress.get("active_quest")
    if active_q and not active_q.get("is_party_quest"):
        return jsonify({
            "ok": False,
            "error": "Kamu masih punya Quest Solo aktif! Selesaikan dulu sebelum bermain Team Quest.",
        }), 400

    payload = request.get_json(silent=True) or {}
    code = (payload.get("code") or "").strip().upper()

    if not code:
        return jsonify({"ok": False, "error": "Masukkan kode party terlebih dahulu."}), 400

    party = Party.query.filter_by(code=code).first()
    if not party:
        return jsonify({"ok": False, "error": f"Party dengan kode '{code}' tidak ditemukan."}), 404

    user = get_or_create_current_user()
    already_in = PartyMember.query.filter_by(party_id=party.id, user_id=user.id).first()
    if already_in:
        progress = load_user_progress(user)
        return jsonify({"ok": True, "party": build_party_payload(user), "state": build_state_payload(user, progress)})

    if len(party.members) >= MAX_PARTY_SIZE:
        return jsonify({"ok": False, "error": f"Party penuh! Maksimal {MAX_PARTY_SIZE} pemain."}), 400

    remove_user_from_current_party(user)
    db.session.add(PartyMember(party_id=party.id, user_id=user.id))
    db.session.commit()

    progress = load_user_progress(user)
    return jsonify({"ok": True, "party": build_party_payload(user), "state": build_state_payload(user, progress)})


@app.route("/api/party/leave", methods=["POST"])
def api_party_leave():
    user = get_or_create_current_user()
    remove_user_from_current_party(user)
    progress = load_user_progress(user)
    return jsonify({"ok": True, "party": None, "state": build_state_payload(user, progress)})


@app.route("/api/party/state", methods=["GET"])
def api_party_state():
    """Di-poll oleh frontend tiap ~2-3 detik saat berada di dalam party agar semua layar tersinkronisasi."""
    user = get_or_create_current_user()
    progress = load_user_progress(user)
    party_payload = build_party_payload(user)
    return jsonify({
        "ok": True,
        "party": party_payload,
        "active_quest": progress.get("active_quest"),
    })


@app.route("/api/party/spin", methods=["POST"])
def api_party_spin():
    """Hanya Host yang bisa menekan Spin Party. Semua anggota dapat 1 warung sama, menu berbeda-beda."""
    payload = request.get_json(silent=True) or {}
    mode = payload.get("mode", "makan_siang")
    is_reroll = bool(payload.get("is_reroll", False))
    client_date = payload.get("client_date")

    user = get_or_create_current_user()
    membership = PartyMember.query.filter_by(user_id=user.id).first()
    if not membership:
        return jsonify({"ok": False, "error": "Kamu tidak sedang berada di dalam party."}), 400

    party = membership.party
    if party.host_user_id != user.id:
        return jsonify({"ok": False, "error": "Hanya Host party yang dapat memutar mesin slot!"}), 403

    if len(party.members) < 2:
            return jsonify({
                "ok": False,
                "error": "Minimal 2 pemain di dalam Party untuk memulai Team Quest!",
            }), 400

    host_progress = sync_daily_reset(load_user_progress(user), client_date)

    if not is_reroll:
        pending_members = []
        for member in party.members:
            m_prog = host_progress if member.user_id == user.id else load_user_progress(member.user)
            m_active = m_prog.get("active_quest")
            if m_active and m_active.get("is_party_quest"):
                pending_members.append(member.user.username)

        if pending_members:
            return jsonify({
                "ok": False,
                "error": f"Belum bisa spin menu baru! Menunggu anggota menyelesaikan quest & review: {', '.join(pending_members)}",
            }), 400
    
    if is_reroll and host_progress.get("active_quest"):
            mode = host_progress["active_quest"]["mode"]

    if is_reroll:
        if host_progress["free_rerolls_used_today"] < GAME_CONFIG["jatah_reroll_harian"]:
            host_progress["free_rerolls_used_today"] += 1
        else:
            cost = GAME_CONFIG["biaya_reroll"]
            if host_progress["points"] < cost:
                return jsonify({
                    "ok": False,
                    "error": f"Jatah reroll gratis habis dan poin Host kurang dari {cost} Poin!",
                }), 400
            host_progress["points"] -= cost

    party_closed = set(json.loads(party.closed_warungs_json or "[]"))
    closed_all = party_closed | set(host_progress.get("closed_warungs_today", []))

    fac, wrg, chosen_menus = roll_party_warung_and_menus(party, mode, closed_all)
    if not fac:
        return jsonify({
            "ok": False,
            "error": "Tidak ada warung buka yang tersedia untuk mode ini!",
        }), 400

    used_drink_ids = set()
    my_quest = None

    for member, mnu in zip(party.members, chosen_menus):
        m_user = member.user
        m_progress = host_progress if m_user.id == user.id else sync_daily_reset(load_user_progress(m_user), client_date)

        quest = build_quest_from_roll(
            mode,
            fac,
            wrg,
            mnu,
            m_progress,
            exclude_drink_ids=used_drink_ids,
            is_party_quest=True,
        )
        if quest.get("drink_id"):
            used_drink_ids.add(quest["drink_id"])

        member.assigned_quest_json = json.dumps(quest, ensure_ascii=False)
        m_user.progress_json = json.dumps(m_progress, ensure_ascii=False)
        if m_user.id == user.id:
            my_quest = quest

    party.mode = mode
    party.status = "spun"
    party.current_faculty_id = fac["id"]
    party.current_faculty_label = format_faculty_label(fac.get("kantin", ""), fac["singkatan"], fac["nama"])
    party.current_warung_id = wrg["id"]
    party.current_warung_nama = wrg["nama"]
    party.spin_version += 1
    party.shared_photo = None
    party.host_submitted = False

    db.session.commit()

    return jsonify({
        "ok": True,
        "quest": my_quest,
        "party": build_party_payload(user),
        "state": build_state_payload(user, host_progress),
    })


@app.route("/api/party/report-closed", methods=["POST"])
def api_party_report_closed():
    """Host melaporkan warung tutup -> acak ulang warung lain di fakultas yang sama untuk seluruh party."""
    payload = request.get_json(silent=True) or {}
    client_date = payload.get("client_date")

    user = get_or_create_current_user()
    membership = PartyMember.query.filter_by(user_id=user.id).first()
    if not membership:
        return jsonify({"ok": False, "error": "Kamu tidak sedang berada di dalam party."}), 400

    party = membership.party
    if party.host_user_id != user.id:
        return jsonify({"ok": False, "error": "Hanya Host yang bisa melaporkan warung tutup untuk party."}), 403
    if not party.current_warung_id or not party.current_faculty_id:
        return jsonify({"ok": False, "error": "Belum ada hasil spin party yang aktif."}), 400

    party_closed = set(json.loads(party.closed_warungs_json or "[]"))
    party_closed.add(party.current_warung_id)
    party.closed_warungs_json = json.dumps(list(party_closed))

    fac, wrg, chosen_menus = roll_party_warung_and_menus(
        party,
        party.mode,
        party_closed,
        locked_faculty_id=party.current_faculty_id,
    )

    if not fac:
        party.status = "waiting"
        party.current_warung_id = None
        party.current_warung_nama = None
        party.spin_version += 1
        party.shared_photo = None
        for member in party.members:
            member.assigned_quest_json = None
            m_progress = load_user_progress(member.user)
            m_progress["active_quest"] = None
            member.user.progress_json = json.dumps(m_progress, ensure_ascii=False)
        db.session.commit()
        host_progress = load_user_progress(user)
        return jsonify({
            "ok": False,
            "error": f"Semua warung di {party.current_faculty_label} sudah tutup hari ini. Silakan spin ulang untuk kantin lain!",
            "party": build_party_payload(user),
            "state": build_state_payload(user, host_progress),
        }), 400

    used_drink_ids = set()
    my_quest = None
    host_progress = None

    for member, mnu in zip(party.members, chosen_menus):
        m_user = member.user
        m_progress = sync_daily_reset(load_user_progress(m_user), client_date)
        if party.current_warung_id not in m_progress["closed_warungs_today"]:
            m_progress["closed_warungs_today"].append(party.current_warung_id)

        quest = build_quest_from_roll(
            party.mode,
            fac,
            wrg,
            mnu,
            m_progress,
            exclude_drink_ids=used_drink_ids,
            is_party_quest=True,
        )
        if quest.get("drink_id"):
            used_drink_ids.add(quest["drink_id"])

        member.assigned_quest_json = json.dumps(quest, ensure_ascii=False)
        m_user.progress_json = json.dumps(m_progress, ensure_ascii=False)
        if m_user.id == user.id:
            my_quest = quest
            host_progress = m_progress

    # Tandai semua menu & minuman anggota party sebagai 'discovered' untuk seluruh anggota
    all_party_item_ids = []
    for member in party.members:
        if member.assigned_quest_json:
            q_data = json.loads(member.assigned_quest_json)
            if q_data.get("menu_id"):
                all_party_item_ids.append(q_data["menu_id"])
            if q_data.get("drink_id"):
                all_party_item_ids.append(q_data["drink_id"])

    for member in party.members:
        m_user = member.user
        m_progress = load_user_progress(m_user)
        m_status = m_progress.setdefault("menu_status", {})
        for item_id in all_party_item_ids:
            if item_id not in m_status:
                m_status[item_id] = {
                    "status": "discovered",
                    "photo": None,
                    "rating": 0,
                    "review": "",
                    "completed_count": 0,
                }
        m_user.progress_json = json.dumps(m_progress, ensure_ascii=False)

    party.current_warung_id = wrg["id"]
    party.current_warung_nama = wrg["nama"]
    party.spin_version += 1
    db.session.commit()

    return jsonify({
        "ok": True,
        "quest": my_quest,
        "party": build_party_payload(user),
        "state": build_state_payload(user, host_progress),
    })

with app.app_context():
    db.create_all()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
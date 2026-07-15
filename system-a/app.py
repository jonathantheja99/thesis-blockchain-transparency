"""
System A — Centralized REST API (the CONTROL / vulnerable system).

The traditional client-server architecture behind most e-government systems: one authority
owns a mutable database with NO audit trail. It implements the SAME aid-disbursement
lifecycle as System B (register -> verify -> disburse -> audit) so the comparison is fair,
but it is deliberately insecure — a privileged insider can silently alter, delete, or forge
records with no trace. That is the corruption vulnerability the blockchain (System B) fixes.

Compared to the original proof-of-concept this version is far more substantial:
  * a real SQLite database (like an actual e-gov system), not an in-memory list
  * the full aid lifecycle with status tracking and an on-chain-comparable workflow
  * dedicated endpoints for the FIVE attack scenarios the paper evaluates
  * server-side timing on every response (for the experiment harness)
  * CORS, /health, /reset

The core weakness is intentional and unchanged in spirit: there is no real access control
and NO immutable audit trail, so every manipulation succeeds silently and untraceably.
"""

from __future__ import annotations

import os
import sqlite3
import time
from flask import Flask, request, jsonify, g
from flask_cors import CORS

DB_PATH = os.path.join(os.path.dirname(__file__), "system_a.db")

STATUS_REGISTERED = "Registered"
STATUS_VERIFIED = "Verified"
STATUS_DISBURSED = "Disbursed"


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


def init_db():
    con = sqlite3.connect(DB_PATH)
    con.execute(
        """
        CREATE TABLE IF NOT EXISTS recipients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nik TEXT,
            nama TEXT,
            alamat_wallet TEXT,
            jumlah INTEGER,
            status TEXT,
            registered_at REAL,
            verified_at REAL,
            disbursed_at REAL
        )
        """
    )
    con.commit()
    con.close()


def row_to_dict(row: sqlite3.Row) -> dict:
    return {k: row[k] for k in row.keys()}


def create_app() -> Flask:
    app = Flask(__name__)
    CORS(app)
    init_db()

    @app.teardown_appcontext
    def close_db(exception=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    def _find(record_id: int):
        cur = get_db().execute("SELECT * FROM recipients WHERE id = ?", (record_id,))
        row = cur.fetchone()
        return row_to_dict(row) if row else None

    # ------------------------------------------------------------------
    # Health & housekeeping
    # ------------------------------------------------------------------
    @app.get("/health")
    def health():
        count = get_db().execute("SELECT COUNT(*) AS c FROM recipients").fetchone()["c"]
        return jsonify(
            {
                "system": "A",
                "type": "centralized",
                "status": "ok",
                "storage": "SQLite",
                "records": count,
                "has_audit_trail": False,  # <-- the whole point
            }
        )

    @app.post("/reset")
    def reset():
        db = get_db()
        db.execute("DROP TABLE IF EXISTS recipients")
        db.commit()
        init_db()
        return jsonify({"message": "Database direset.", "records": 0})

    # ------------------------------------------------------------------
    # Lifecycle: register -> verify -> disburse
    # ------------------------------------------------------------------
    @app.post("/register")
    def register_recipient():
        started = time.perf_counter()
        data = request.get_json(silent=True) or {}
        if "nama" not in data or "alamat_wallet" not in data or "jumlah" not in data:
            return jsonify({"error": "Field wajib: nama, alamat_wallet, jumlah."}), 400

        db = get_db()
        cur = db.execute(
            "INSERT INTO recipients (nik, nama, alamat_wallet, jumlah, status, registered_at) VALUES (?,?,?,?,?,?)",
            (
                data.get("nik", ""),
                data["nama"],
                data["alamat_wallet"],
                data["jumlah"],
                STATUS_REGISTERED,
                time.time(),
            ),
        )
        db.commit()
        rec = _find(cur.lastrowid)
        elapsed_ms = (time.perf_counter() - started) * 1000
        return jsonify({"message": "Penerima berhasil didaftarkan", "data": rec, "processing_ms": round(elapsed_ms, 3)}), 201

    @app.post("/verify/<int:record_id>")
    def verify_recipient(record_id: int):
        started = time.perf_counter()
        db = get_db()
        rec = _find(record_id)
        if rec is None:
            return jsonify({"message": "Data tidak ditemukan"}), 404
        db.execute(
            "UPDATE recipients SET status = ?, verified_at = ? WHERE id = ?",
            (STATUS_VERIFIED, time.time(), record_id),
        )
        db.commit()
        elapsed_ms = (time.perf_counter() - started) * 1000
        return jsonify({"message": f"Penerima {record_id} diverifikasi", "processing_ms": round(elapsed_ms, 3)})

    @app.post("/disburse/<int:record_id>")
    def disburse(record_id: int):
        started = time.perf_counter()
        db = get_db()
        rec = _find(record_id)
        if rec is None:
            return jsonify({"message": "Data tidak ditemukan"}), 404
        db.execute(
            "UPDATE recipients SET status = ?, disbursed_at = ? WHERE id = ?",
            (STATUS_DISBURSED, time.time(), record_id),
        )
        db.commit()
        elapsed_ms = (time.perf_counter() - started) * 1000
        return jsonify({"message": f"Dana untuk {record_id} dicairkan", "processing_ms": round(elapsed_ms, 3)})

    # ------------------------------------------------------------------
    # READ / audit
    # ------------------------------------------------------------------
    @app.get("/recipients")
    @app.get("/transactions")  # backwards-compatible alias
    def get_recipients():
        started = time.perf_counter()
        rows = get_db().execute("SELECT * FROM recipients ORDER BY id").fetchall()
        data = [row_to_dict(r) for r in rows]
        elapsed_ms = (time.perf_counter() - started) * 1000
        return jsonify({"data": data, "count": len(data), "processing_ms": round(elapsed_ms, 3)})

    @app.get("/audit")
    def audit():
        # There is NO audit trail. This endpoint exists only to make that absence explicit:
        # the system cannot produce any history of who changed what, or when.
        return jsonify({"audit_trail": None, "note": "System A keeps no audit trail — changes are untraceable."})

    # ==================================================================
    # THE FIVE ATTACK SCENARIOS — each succeeds silently, with NO trace.
    # This is the corruption vulnerability being demonstrated.
    # ==================================================================
    def _manip_response(started, before, after, message):
        elapsed_ms = (time.perf_counter() - started) * 1000
        return jsonify(
            {
                "message": message,
                "before": before,
                "after": after,
                "audit_trail": None,  # no trace is ever recorded
                "traceable": False,
                "processing_ms": round(elapsed_ms, 3),
            }
        )

    # S1 — Alter amount (embezzlement)
    @app.put("/manipulate/amount/<int:record_id>")
    def manip_amount(record_id: int):
        started = time.perf_counter()
        data = request.get_json(silent=True) or {}
        before = _find(record_id)
        if before is None:
            return jsonify({"message": "Data tidak ditemukan"}), 404
        db = get_db()
        db.execute("UPDATE recipients SET jumlah = ? WHERE id = ?", (data.get("jumlah_baru", 1), record_id))
        db.commit()
        return _manip_response(started, before, _find(record_id), f"[S1] Jumlah untuk ID {record_id} diubah!")

    # S2 — Redirect wallet (fund diversion)
    @app.put("/manipulate/wallet/<int:record_id>")
    def manip_wallet(record_id: int):
        started = time.perf_counter()
        data = request.get_json(silent=True) or {}
        before = _find(record_id)
        if before is None:
            return jsonify({"message": "Data tidak ditemukan"}), 404
        db = get_db()
        db.execute(
            "UPDATE recipients SET alamat_wallet = ? WHERE id = ?",
            (data.get("alamat_wallet_baru", "0xHACKER"), record_id),
        )
        db.commit()
        return _manip_response(started, before, _find(record_id), f"[S2] Wallet untuk ID {record_id} dialihkan!")

    # S3 — Delete / hide a record (ghost-beneficiary removal)
    @app.delete("/manipulate/delete/<int:record_id>")
    def manip_delete(record_id: int):
        started = time.perf_counter()
        before = _find(record_id)
        if before is None:
            return jsonify({"message": "Data tidak ditemukan"}), 404
        db = get_db()
        db.execute("DELETE FROM recipients WHERE id = ?", (record_id,))
        db.commit()
        return _manip_response(started, before, None, f"[S3] ID {record_id} dihapus tanpa jejak!")

    # S4 — Insert a fake beneficiary (ghost recipient)
    @app.post("/manipulate/insert")
    def manip_insert():
        started = time.perf_counter()
        data = request.get_json(silent=True) or {}
        db = get_db()
        cur = db.execute(
            "INSERT INTO recipients (nik, nama, alamat_wallet, jumlah, status, registered_at, verified_at, disbursed_at) VALUES (?,?,?,?,?,?,?,?)",
            (
                data.get("nik", "0000000000000000"),
                data.get("nama", "GHOST"),
                data.get("alamat_wallet", "0xGHOST"),
                data.get("jumlah", 9_999_999),
                STATUS_DISBURSED,  # forged straight to disbursed
                time.time(),
                time.time(),
                time.time(),
            ),
        )
        db.commit()
        return _manip_response(started, None, _find(cur.lastrowid), "[S4] Penerima palsu disisipkan!")

    # S5 — Post-disbursement edit (cover-up after payout)
    @app.put("/manipulate/post-disburse/<int:record_id>")
    def manip_post_disburse(record_id: int):
        started = time.perf_counter()
        data = request.get_json(silent=True) or {}
        before = _find(record_id)
        if before is None:
            return jsonify({"message": "Data tidak ditemukan"}), 404
        db = get_db()
        # Even a already-disbursed record can be silently rewritten.
        db.execute(
            "UPDATE recipients SET jumlah = ?, alamat_wallet = ? WHERE id = ?",
            (data.get("jumlah_baru", 1), data.get("alamat_wallet_baru", before["alamat_wallet"]), record_id),
        )
        db.commit()
        return _manip_response(started, before, _find(record_id), f"[S5] ID {record_id} diubah setelah pencairan!")

    # Backwards-compatible generic manipulate (used by the dashboard) — alters amount + wallet.
    @app.put("/manipulate/<int:record_id>")
    def manipulate_generic(record_id: int):
        started = time.perf_counter()
        data = request.get_json(silent=True) or {}
        before = _find(record_id)
        if before is None:
            return jsonify({"message": "Data tidak ditemukan"}), 404
        db = get_db()
        db.execute(
            "UPDATE recipients SET jumlah = ?, alamat_wallet = ? WHERE id = ?",
            (
                data.get("jumlah_baru", before["jumlah"]),
                data.get("alamat_wallet_baru", before["alamat_wallet"]),
                record_id,
            ),
        )
        db.commit()
        return _manip_response(started, before, _find(record_id), f"Data untuk ID {record_id} berhasil dimanipulasi!")

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)

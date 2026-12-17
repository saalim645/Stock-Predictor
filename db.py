"""Lightweight Supabase PostgREST helper with automatic .env loading and local fallback."""

import os
from pathlib import Path
import requests

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_STUDENT = {
    "id": 1,
    "college_name": "Jaihind Institute of Management and Research",
    "class_name": "FYMCA",
    "student_name": "Mohammad Saalim Mujahid Khan",
    "roll_number": "129",
}
DEFAULT_PIN = "1703"
INITIAL_CASH = 1000000.00


def load_dotenv_file(env_path=None):
    """Load key=value pairs from .env into os.environ without overwriting existing vars."""
    target = Path(env_path) if env_path else BASE_DIR / ".env"
    if not target.exists():
        return

    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


load_dotenv_file()


def get_supabase_config():
    """Return (url, key) if valid Supabase credentials are configured, else (None, None)."""
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    key = (
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        or os.environ.get("SUPABASE_KEY", "").strip()
    )
    if not url or not key:
        return None, None
    if "your-project-ref" in url or "your-service-role" in key:
        return None, None
    return url, key


def is_supabase_enabled():
    url, key = get_supabase_config()
    return bool(url and key)


def _request(method, table, params=None, json_body=None, prefer=None):
    """Execute a REST call against Supabase PostgREST."""
    url, key = get_supabase_config()
    if not url or not key:
        raise RuntimeError("Supabase credentials are not configured.")

    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    # Legacy service_role keys are JWTs (eyJ...) and require Authorization: Bearer,
    # whereas modern sb_secret_ keys must ONLY be sent in the apikey header.
    if not key.startswith("sb_"):
        headers["Authorization"] = f"Bearer {key}"
    if prefer:
        headers["Prefer"] = prefer

    resp = requests.request(
        method,
        f"{url}/rest/v1/{table}",
        headers=headers,
        params=params,
        json=json_body,
        timeout=8,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"Supabase REST {resp.status_code}: {resp.text[:200]}")

    if resp.text.strip():
        return resp.json()
    return None


def verify_student_pin(pin):
    """Validate PIN against Supabase students table, with local fallback if unconfigured."""
    pin = (pin or "").strip()
    if not is_supabase_enabled():
        if pin == DEFAULT_PIN:
            return True, dict(DEFAULT_STUDENT), "local"
        return False, None, "local"

    try:
        rows = _request(
            "GET",
            "students",
            params={
                "select": "id,college_name,class_name,student_name,roll_number,access_pin",
                "roll_number": "eq.129",
                "limit": "1",
            },
        )
        if rows:
            student = rows[0]
            if pin == str(student.get("access_pin", "")).strip():
                student.pop("access_pin", None)
                return True, student, "supabase"
            return False, None, "supabase"
    except Exception as exc:
        print(f"[Supabase] verify_student_pin fallback due to error: {exc}")
        if pin == DEFAULT_PIN:
            return True, dict(DEFAULT_STUDENT), "local-fallback"

    return False, None, "supabase"


def log_prediction(student_id, data):
    """Persist a SARIMAX forecast run to public.predictions (non-blocking)."""
    if not is_supabase_enabled() or not student_id:
        return False

    try:
        forecast = data.get("forecast") or []
        target_7d = float(forecast[-1]) if forecast else float(data["last_close"])
        row = {
            "student_id": int(student_id),
            "symbol": data["symbol"],
            "last_close": round(float(data["last_close"]), 2),
            "target_7d": round(target_7d, 2),
            "signal": data["signal"],
            "confidence": round(float(data["accuracy"]), 2),
            "risk": data["risk"],
            "rsi_14": data.get("rsi_14"),
            "sma_20": data.get("latest_sma20"),
        }
        _request("POST", "predictions", json_body=row, prefer="return=minimal")
        return True
    except Exception as exc:
        print(f"[Supabase] log_prediction skipped: {exc}")
        return False


def _ensure_demo_account(student_id):
    rows = _request(
        "GET",
        "demo_accounts",
        params={"student_id": f"eq.{int(student_id)}", "limit": "1"},
    )
    if rows:
        return rows[0]

    created = _request(
        "POST",
        "demo_accounts",
        json_body={
            "student_id": int(student_id),
            "cash_balance": INITIAL_CASH,
            "realized_pnl": 0.00,
        },
        prefer="return=representation",
    )
    return created[0]


def get_demo_state(student_id):
    """Fetch complete demo trading state from Supabase (or signal local mode)."""
    if not is_supabase_enabled() or not student_id:
        return {"storage": "local"}

    try:
        acct = _ensure_demo_account(student_id)
        pos_rows = _request(
            "GET",
            "demo_positions",
            params={"student_id": f"eq.{int(student_id)}", "order": "symbol.asc"},
        ) or []
        order_rows = _request(
            "GET",
            "demo_orders",
            params={"student_id": f"eq.{int(student_id)}", "order": "created_at.desc"},
        ) or []
        trade_rows = _request(
            "GET",
            "demo_trades",
            params={
                "student_id": f"eq.{int(student_id)}",
                "order": "created_at.desc",
                "limit": "100",
            },
        ) or []

        positions = {}
        prices = {}
        for p in pos_rows:
            sym = p["symbol"]
            positions[sym] = {
                "qty": int(p["qty"]),
                "avgPrice": float(p["avg_price"]),
            }
            prices[sym] = float(p["last_price"])

        pending_orders = [
            {
                "id": o["id"],
                "side": o["side"],
                "symbol": o["symbol"],
                "qty": int(o["qty"]),
                "limitPrice": float(o["limit_price"]),
                "createdAt": o["created_at_label"],
            }
            for o in order_rows
        ]

        trades = [
            {
                "action": t["action"],
                "orderType": t["order_type"],
                "symbol": t["symbol"],
                "qty": int(t["qty"]),
                "price": float(t["price"]),
                "total": float(t["total"]),
                "realizedPnl": float(t["realized_pnl"]) if t["realized_pnl"] is not None else None,
                "time": t["trade_time_label"],
            }
            for t in trade_rows
        ]

        return {
            "storage": "supabase",
            "cash": float(acct["cash_balance"]),
            "realizedPnl": float(acct["realized_pnl"]),
            "positions": positions,
            "pendingOrders": pending_orders,
            "trades": trades,
            "prices": prices,
        }
    except Exception as exc:
        print(f"[Supabase] get_demo_state fallback: {exc}")
        return {"storage": "local"}


def sync_demo_state(student_id, state_payload, latest_trade=None):
    """Persist account balance, positions, orders, and new trade to Supabase."""
    if not is_supabase_enabled() or not student_id:
        return {"storage": "local"}

    sid = int(student_id)
    acct = _ensure_demo_account(sid)

    _request(
        "PATCH",
        "demo_accounts",
        params={"id": f"eq.{acct['id']}"},
        json_body={
            "cash_balance": round(float(state_payload["cash"]), 2),
            "realized_pnl": round(float(state_payload["realizedPnl"]), 2),
        },
        prefer="return=minimal",
    )

    # Replace positions snapshot cleanly for this student
    _request("DELETE", "demo_positions", params={"student_id": f"eq.{sid}"})
    positions = state_payload.get("positions") or {}
    prices = state_payload.get("prices") or {}
    pos_rows = [
        {
            "student_id": sid,
            "symbol": sym,
            "qty": int(pos["qty"]),
            "avg_price": round(float(pos["avgPrice"]), 2),
            "last_price": round(float(prices.get(sym, pos["avgPrice"])), 2),
        }
        for sym, pos in positions.items()
        if pos.get("qty", 0) > 0
    ]
    if pos_rows:
        _request("POST", "demo_positions", json_body=pos_rows, prefer="return=minimal")

    # Replace pending orders snapshot cleanly
    _request("DELETE", "demo_orders", params={"student_id": f"eq.{sid}"})
    order_rows = [
        {
            "id": str(o["id"]),
            "student_id": sid,
            "side": o["side"],
            "symbol": o["symbol"],
            "qty": int(o["qty"]),
            "limit_price": round(float(o["limitPrice"]), 2),
            "created_at_label": str(o["createdAt"]),
        }
        for o in (state_payload.get("pendingOrders") or [])
    ]
    if order_rows:
        _request("POST", "demo_orders", json_body=order_rows, prefer="return=minimal")

    # Append newly executed trade if provided
    if latest_trade:
        _request(
            "POST",
            "demo_trades",
            json_body={
                "student_id": sid,
                "action": latest_trade["action"],
                "order_type": latest_trade["orderType"],
                "symbol": latest_trade["symbol"],
                "qty": int(latest_trade["qty"]),
                "price": round(float(latest_trade["price"]), 2),
                "total": round(float(latest_trade["total"]), 2),
                "realized_pnl": (
                    round(float(latest_trade["realizedPnl"]), 2)
                    if latest_trade.get("realizedPnl") is not None
                    else None
                ),
                "trade_time_label": str(latest_trade["time"]),
            },
            prefer="return=minimal",
        )

    return {"storage": "supabase"}


def reset_demo_state(student_id):
    """Reset Supabase demo account and clear positions, orders, and trade history."""
    if not is_supabase_enabled() or not student_id:
        return {"storage": "local"}

    sid = int(student_id)
    acct = _ensure_demo_account(sid)
    _request(
        "PATCH",
        "demo_accounts",
        params={"id": f"eq.{acct['id']}"},
        json_body={"cash_balance": INITIAL_CASH, "realized_pnl": 0.00},
        prefer="return=minimal",
    )
    _request("DELETE", "demo_positions", params={"student_id": f"eq.{sid}"})
    _request("DELETE", "demo_orders", params={"student_id": f"eq.{sid}"})
    _request("DELETE", "demo_trades", params={"student_id": f"eq.{sid}"})
    return {"storage": "supabase"}

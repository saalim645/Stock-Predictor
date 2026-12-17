from flask import Flask, render_template, request, jsonify, session, redirect, url_for, Response
from functools import wraps
from datetime import datetime, timedelta
import os
import time
import yfinance as yf
import pandas as pd
import numpy as np
from statsmodels.tsa.statespace.sarimax import SARIMAX
import warnings
import db

warnings.filterwarnings("ignore")

app = Flask(__name__)
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "stockcast-fymca-1703-secret")
SESSION_IDLE_TIMEOUT = 900  # 15 minutes
MAX_PIN_ATTEMPTS = 5
LOCKOUT_SECONDS = 60
_FAILED_LOGINS = {}

app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=bool(os.environ.get("VERCEL") or os.environ.get("RENDER")),
    PERMANENT_SESSION_LIFETIME=timedelta(seconds=SESSION_IDLE_TIMEOUT),
)


def _client_key():
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    return forwarded or request.remote_addr or "local"


def _is_session_valid():
    if not session.get("authenticated"):
        return False
    last_active = session.get("last_active")
    if not isinstance(last_active, (int, float)):
        return False
    if (time.time() - last_active) > SESSION_IDLE_TIMEOUT:
        return False
    return True


@app.after_request
def add_security_headers(response):
    """Prevent edge/browser caching of protected pages and add baseline security headers."""
    if not request.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private, max-age=0"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


def login_required(view_func):
    """Redirect unauthenticated or expired visitors to /login (or return 401 for JSON APIs)."""
    @wraps(view_func)
    def wrapped(*args, **kwargs):
        if not _is_session_valid():
            session.clear()
            if (
                request.path.startswith("/predict")
                or request.path.startswith("/live")
                or request.path.startswith("/api/")
                or request.path.startswith("/export-pdf")
            ):
                return jsonify({"error": "Authentication required. Please log in."}), 401
            return redirect(url_for("login"))
        session["last_active"] = time.time()
        return view_func(*args, **kwargs)

    return wrapped


# -------------------------------------------
# 🔐 LOGIN PAGE (PIN Gate)
# -------------------------------------------
@app.route("/login", methods=["GET", "POST"])
def login():
    # Visiting /login explicitly locks any existing session so cutting /login cannot bypass auth
    if request.method == "GET":
        session.clear()
        return render_template("login.html", error=None)

    client_ip = _client_key()
    now = time.time()
    rec = _FAILED_LOGINS.get(client_ip, {"count": 0, "locked_until": 0.0})

    if rec["locked_until"] > now:
        remaining = max(1, int(rec["locked_until"] - now))
        return (
            render_template(
                "login.html",
                error=f"Too many failed attempts. Try again in {remaining}s.",
            ),
            429,
        )

    pin = request.form.get("pin", "").strip()
    ok, student, _mode = db.verify_student_pin(pin)
    if ok and student:
        _FAILED_LOGINS.pop(client_ip, None)
        session.clear()
        session.permanent = True
        session["authenticated"] = True
        session["student_id"] = student["id"]
        session["last_active"] = now
        return redirect(url_for("home"))

    count = rec["count"] + 1
    if count >= MAX_PIN_ATTEMPTS:
        _FAILED_LOGINS[client_ip] = {"count": 0, "locked_until": now + LOCKOUT_SECONDS}
        return (
            render_template(
                "login.html",
                error=f"Too many failed attempts. Locked for {LOCKOUT_SECONDS} seconds.",
            ),
            429,
        )

    _FAILED_LOGINS[client_ip] = {"count": count, "locked_until": 0.0}
    return render_template(
        "login.html",
        error="Incorrect PIN. Please enter the valid 4-digit access PIN.",
    ), 401


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login"))


# -------------------------------------------
# 🏠 HOME PAGE (Prediction Page)
# -------------------------------------------
@app.route("/")
@login_required
def home():
    return render_template("index.html")


def fetch_history(symbol, **history_kwargs):
    """Fetch Yahoo Finance OHLC history with automatic .NS fallback and NaN cleanup."""
    stock = yf.Ticker(symbol)
    df = stock.history(**history_kwargs)

    # Auto-fallback to NSE (.NS) for Indian stocks if default symbol is empty
    if df.empty and "." not in symbol and "^" not in symbol:
        nse_symbol = f"{symbol}.NS"
        nse_stock = yf.Ticker(nse_symbol)
        nse_df = nse_stock.history(**history_kwargs)
        if not nse_df.empty:
            df = nse_df
            symbol = nse_symbol

    if not df.empty:
        df = df.dropna(subset=["Open", "High", "Low", "Close"])

    return symbol, df


# -------------------------------------------
# 📈 STOCK PREDICTION (using SARIMAX)
# -------------------------------------------
@app.route("/predict", methods=["POST"])
@login_required
def predict():
    try:
        payload = request.get_json()
        symbol = payload.get("symbol", "").strip().upper()
        if not symbol:
            return jsonify({"error": "No symbol provided."}), 400

        # Fetch last 180 days of stock data
        symbol, df = fetch_history(symbol, period="180d")

        if df.empty:
            return jsonify({"error": f"No data found for symbol {symbol}."}), 404

        df.index = pd.to_datetime(df.index)
        close_prices = df["Close"]
        last_close = float(close_prices.iloc[-1])

        # Fit SARIMAX model on numerical values to avoid index frequency errors
        values_series = pd.Series(close_prices.values)
        model = SARIMAX(
            values_series,
            order=(1, 1, 1),
            seasonal_order=(1, 1, 1, 5),
            enforce_stationarity=False,
            enforce_invertibility=False,
        )
        model_fit = model.fit(disp=False)

        # Forecast next 7 business days
        steps = 7
        forecast_res = model_fit.get_forecast(steps=steps)
        forecast_mean = forecast_res.predicted_mean
        conf_int = forecast_res.conf_int()

        future_dates = pd.bdate_range(
            start=close_prices.index[-1] + pd.Timedelta(days=1), periods=steps
        )

        forecast_vals = [float(x) for x in forecast_mean.values]
        lower_vals = [float(x) for x in conf_int.iloc[:, 0].values]
        upper_vals = [float(x) for x in conf_int.iloc[:, 1].values]
        future_dates_str = [d.strftime("%Y-%m-%d") for d in future_dates]

        # Signal logic
        pct_change = (forecast_vals[-1] - last_close) / last_close * 100
        if pct_change >= 1.0:
            signal = "BUY"
            color_class = "buy"
        elif pct_change <= -1.0:
            signal = "SELL"
            color_class = "sell"
        else:
            signal = "HOLD"
            color_class = "hold"

        # Accuracy + Risk logic
        ci_width = np.mean(np.array(upper_vals) - np.array(lower_vals))
        accuracy = max(50.0, 100.0 - (ci_width / np.mean(forecast_vals) * 100.0))

        rel = ci_width / np.mean(forecast_vals)
        if rel < 0.02:
            risk = "LOW"
        elif rel < 0.05:
            risk = "MEDIUM"
        else:
            risk = "HIGH"

        # Historical data arrays
        hist_dates = [d.strftime("%Y-%m-%d") for d in df.index]
        hist_open = [float(x) for x in df["Open"].values]
        hist_high = [float(x) for x in df["High"].values]
        hist_low = [float(x) for x in df["Low"].values]
        hist_close = [float(x) for x in df["Close"].values]
        hist_values = [float(x) for x in close_prices.values]  # keep existing

        # Technical indicators (SMA-20, RSI-14, Day Change %, 180D Range)
        sma20_series = close_prices.rolling(window=20, min_periods=1).mean()
        sma_20 = [round(float(x), 2) for x in sma20_series.values]

        delta = close_prices.diff()
        gain = delta.clip(lower=0).rolling(window=14, min_periods=1).mean()
        loss = (-delta.clip(upper=0)).rolling(window=14, min_periods=1).mean()
        rs = gain / loss.replace(0, np.nan)
        rsi_series = 100.0 - (100.0 / (1.0 + rs))
        rsi_val = float(rsi_series.iloc[-1]) if pd.notna(rsi_series.iloc[-1]) else 50.0

        prev_close = float(close_prices.iloc[-2]) if len(close_prices) > 1 else last_close
        day_change_pct = ((last_close - prev_close) / prev_close * 100.0) if prev_close else 0.0

        result = {
            "symbol": symbol,
            "last_close": last_close,
            "prev_close": prev_close,
            "day_change_pct": round(day_change_pct, 2),
            "pct_change_7d": round(float(pct_change), 2),
            "sma_20": sma_20,
            "latest_sma20": sma_20[-1],
            "rsi_14": round(rsi_val, 1),
            "period_high": round(float(df["High"].max()), 2),
            "period_low": round(float(df["Low"].min()), 2),
            "hist_dates": hist_dates,
            "hist_values": hist_values,  # keep for backward compatibility
            "hist_open": hist_open,
            "hist_high": hist_high,
            "hist_low": hist_low,
            "hist_close": hist_close,
            "future_dates": future_dates_str,
            "forecast": forecast_vals,
            "lower": lower_vals,
            "upper": upper_vals,
            "signal": signal,
            "color_class": color_class,
            "accuracy": round(float(accuracy), 1),
            "risk": risk,
        }
        db.log_prediction(session.get("student_id", 1), result)
        return jsonify(result), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# -------------------------------------------
# 📊 LIVE STOCK DATA for Demo Page
# -------------------------------------------
@app.route("/live/<symbol>")
@login_required
def live(symbol):
    try:
        symbol = symbol.strip().upper()
        symbol, df = fetch_history(symbol, period="1mo", interval="1d")

        if df.empty:
            return jsonify({"error": f"No data found for symbol {symbol}."}), 404

        dates = [d.strftime("%Y-%m-%d") for d in df.index]
        hist_open = [float(x) for x in df["Open"].values]
        hist_high = [float(x) for x in df["High"].values]
        hist_low = [float(x) for x in df["Low"].values]
        hist_close = [float(x) for x in df["Close"].values]

        return jsonify({
            "dates": dates,
            "open": hist_open,
            "high": hist_high,
            "low": hist_low,
            "close": hist_close
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500



# -------------------------------------------
# 💹 DEMO TRADING PAGE & SUPABASE API
# -------------------------------------------
@app.route("/demo")
@login_required
def demo():
    symbol = request.args.get("symbol", "AAPL").upper()
    return render_template("demo.html", symbol=symbol)


@app.route("/api/demo/state", methods=["GET", "POST"])
@login_required
def api_demo_state():
    student_id = session.get("student_id", 1)
    if request.method == "GET":
        return jsonify(db.get_demo_state(student_id)), 200

    payload = request.get_json(silent=True) or {}
    state_payload = payload.get("state") or {}
    latest_trade = payload.get("latestTrade")
    try:
        res = db.sync_demo_state(student_id, state_payload, latest_trade=latest_trade)
        return jsonify(res), 200
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/api/demo/reset", methods=["POST"])
@login_required
def api_demo_reset():
    student_id = session.get("student_id", 1)
    try:
        return jsonify(db.reset_demo_state(student_id)), 200
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


def _pdf_escape(text):
    """Escape special characters and coerce to WinAnsi/ASCII-safe text for PDF strings."""
    cleaned = str(text).replace("₹", "INR ").encode("latin-1", "replace").decode("latin-1")
    return cleaned.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_simple_pdf(title, sections):
    """Build a clean multi-page PDF 1.4 document using only Python standard library."""
    lines = [
        ("bold", "Jaihind Institute of Management and Research"),
        ("normal", "Class: FYMCA  |  Student: Mohammad Saalim Mujahid Khan  |  Roll No: 129"),
        ("normal", f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}"),
        ("space", ""),
        ("bold", title),
        ("rule", ""),
    ]

    for heading, rows in sections:
        lines.append(("space", ""))
        lines.append(("bold", heading))
        for row in rows:
            lines.append(("mono", row))

    # Paginate (~48 lines per A4 page)
    pages = []
    current = []
    for item in lines:
        current.append(item)
        if len(current) >= 48:
            pages.append(current)
            current = []
    if current:
        pages.append(current)

    objects = []
    # Obj 1: Catalog, Obj 2: Pages, Obj 3: Helvetica, Obj 4: Helvetica-Bold, Obj 5: Courier
    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    page_obj_nums = []
    content_streams = []

    next_id = 6
    for page_lines in pages:
        page_id = next_id
        content_id = next_id + 1
        next_id += 2
        page_obj_nums.append((page_id, content_id))

        cmds = []
        y = 795
        for kind, text in page_lines:
            if kind == "space":
                y -= 10
                continue
            if kind == "rule":
                cmds.append(f"0.85 0.35 0.15 RG 45 {y + 4} m 550 {y + 4} l S 0 0 0 RG")
                y -= 10
                continue
            font = "/F2" if kind == "bold" else "/F3" if kind == "mono" else "/F1"
            size = 12 if kind == "bold" else 9.5 if kind == "mono" else 10
            escaped = _pdf_escape(text[:98])
            cmds.append(f"BT {font} {size} Tf 45 {y} Td ({escaped}) Tj ET")
            y -= 15

        stream_bytes = "\n".join(cmds).encode("latin-1")
        content_streams.append((page_id, content_id, stream_bytes))

    kids = " ".join(f"{pid} 0 R" for pid, _ in page_obj_nums)
    objects.append(f"<< /Type /Pages /Kids [ {kids} ] /Count {len(page_obj_nums)} >>".encode())
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
    objects.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>")

    for pid, cid, stream in content_streams:
        page_dict = (
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            f"/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> "
            f"/Contents {cid} 0 R >>"
        ).encode()
        content_dict = f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream"
        objects.append(page_dict)
        objects.append(content_dict)

    pdf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for idx, obj in enumerate(objects, start=1):
        offsets.append(len(pdf))
        pdf.extend(f"{idx} 0 obj\n".encode())
        pdf.extend(obj)
        pdf.extend(b"\nendobj\n")

    xref_pos = len(pdf)
    pdf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode())
    pdf.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF".encode()
    )
    return bytes(pdf)


@app.route("/export-pdf", methods=["POST"])
@login_required
def export_pdf():
    """Fallback pure-Python PDF report download endpoint."""
    payload = request.get_json(silent=True) or {}
    title = payload.get("title", "StockCast Studio — System Report")
    sections = payload.get("sections", [])
    pdf_bytes = _build_simple_pdf(title, sections)
    filename = payload.get("filename", "stockcast_system_report.pdf")
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# -------------------------------------------
# 🚀 MAIN ENTRY POINT
# -------------------------------------------
if __name__ == "__main__":
    app.run(debug=True)

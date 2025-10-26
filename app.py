from flask import Flask, render_template, request, jsonify
import yfinance as yf
import pandas as pd
import numpy as np
from statsmodels.tsa.statespace.sarimax import SARIMAX
import warnings

warnings.filterwarnings("ignore")

app = Flask(__name__)

# -------------------------------------------
# 🏠 HOME PAGE (Prediction Page)
# -------------------------------------------
@app.route("/")
def home():
    return render_template("index.html")


# -------------------------------------------
# 📈 STOCK PREDICTION (using SARIMAX)
# -------------------------------------------
@app.route("/predict", methods=["POST"])
def predict():
    try:
        payload = request.get_json()
        symbol = payload.get("symbol", "").strip().upper()
        if not symbol:
            return jsonify({"error": "No symbol provided."}), 400

        # Fetch last 180 days of stock data
        stock = yf.Ticker(symbol)
        df = stock.history(period="180d")

        if df.empty:
            return jsonify({"error": f"No data found for symbol {symbol}."}), 404

        df.index = pd.to_datetime(df.index)
        close_prices = df["Close"].dropna()
        last_close = float(close_prices.iloc[-1])

        # Fit SARIMAX model
        model = SARIMAX(
            close_prices,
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

        return jsonify({
            "symbol": symbol,
            "last_close": last_close,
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
        }), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500


# -------------------------------------------
# 📊 LIVE STOCK DATA for Demo Page
# -------------------------------------------
@app.route("/live/<symbol>")
def live(symbol):
    try:
        symbol = symbol.upper()
        stock = yf.Ticker(symbol)
        df = stock.history(period="1mo", interval="1d")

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
# 💹 DEMO TRADING PAGE (Receives symbol)
# -------------------------------------------
@app.route("/demo")
def demo():
    symbol = request.args.get("symbol", "AAPL").upper()
    return render_template("demo.html", symbol=symbol)


# -------------------------------------------
# 🚀 MAIN ENTRY POINT
# -------------------------------------------
if __name__ == "__main__":
    app.run(debug=True)

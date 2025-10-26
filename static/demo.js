// --------------------
// DOM Elements
// --------------------
const dashboardEl = document.querySelector('.dashboard');
const symbol = dashboardEl.dataset.symbol; // fetch symbol from HTML
const balanceEl = document.getElementById('balance');
const pnlEl = document.getElementById('pnl');
const tradeTableBody = document.querySelector('#tradeTable tbody');
const signalBox = document.getElementById('signalBox');
const quantityInput = document.getElementById('quantity');
const backBtn = document.getElementById('backBtn');

let balance = 1000000;
let portfolio = {};
let pnl = 0;

// === Theme Toggle ===
const themeBtn = document.createElement("button");
themeBtn.id = "themeToggle";
themeBtn.textContent = "🌙 Dark / Light";
document.body.appendChild(themeBtn);

themeBtn.addEventListener("click", () => {
  document.body.classList.toggle("light");
  localStorage.setItem("theme", document.body.classList.contains("light") ? "light" : "dark");
});

// Optional: Load theme from localStorage
if(localStorage.getItem("theme") === "light") {
  document.body.classList.add("light");
}

// --------------------
// Fetch live chart data
// --------------------
async function loadChart() {
  try {
    const res = await fetch(`/live/${symbol}`);
    const data = await res.json();

    if (data.error) {
      document.getElementById("currentPrice").textContent = data.error;
      return;
    }

    // Candlestick chart using real OHLC
    const traceCandlestick = {
      x: data.dates,
      open: data.open,
      high: data.high,
      low: data.low,
      close: data.close,
      type: 'candlestick',
      name: `${symbol} Price`,
      increasing: { line: { color: '#00ff99' }, fillcolor: '#00ff99' },
      decreasing: { line: { color: '#ff4c4c' }, fillcolor: '#ff4c4c' },
      hoverlabel: { bgcolor: "#111827" }
    };

    const layout = {
      title: { text: `${symbol} - Live Candlestick Chart`, x: 0.5, font: { color: "#00ffb3" } },
      plot_bgcolor: "#0f111a",
      paper_bgcolor: "#0f111a",
      font: { color: "#e5e7eb", family: 'Poppins' },
      xaxis: {
        gridcolor: "#374151",
        showspikes: true,
        spikethickness: 1,
        spikecolor: '#00e5ff',
        spikedash: 'dot'
      },
      yaxis: {
        gridcolor: "#374151",
        tickprefix: '₹'
      },
      margin: { l: 50, r: 30, t: 50, b: 40 },
      hovermode: "x unified"
    };

    Plotly.newPlot("liveChart", [traceCandlestick], layout, { responsive: true });

    const latestPrice = data.close[data.close.length - 1].toFixed(2);
    document.getElementById("currentPrice").textContent = `Current Price: ₹${latestPrice}`;
    updateSignal(latestPrice);

  } catch (err) {
    document.getElementById("currentPrice").textContent = "⚠ Error fetching live data.";
    console.error(err);
  }
}

// --------------------
// Update signal box
// --------------------
function updateSignal(price) {
  const signal = price % 2 === 0 ? "BUY" : "SELL";
  signalBox.textContent = `Signal: ${signal}`;
  signalBox.className = `signal-box ${signal.toLowerCase()}`;
}

// --------------------
// Trade functions
// --------------------
function addTrade(action, qty, price) {
  const total = qty * price;
  const time = new Date().toLocaleTimeString();
  const row = `<tr><td>${action}</td><td>${symbol}</td><td>${qty}</td><td>₹${price}</td><td>₹${total.toFixed(2)}</td><td>${time}</td></tr>`;
  tradeTableBody.innerHTML += row;
}

function updateBalanceDisplay() {
  balanceEl.textContent = `₹${balance.toLocaleString()}`;
  pnlEl.textContent = `₹${pnl.toFixed(2)}`;
  pnlEl.style.color = pnl >= 0 ? "#00ffb3" : "#f87171";
}

// --------------------
// Event listeners
// --------------------
document.querySelector('.buy-btn').addEventListener('click', () => {
  const qty = parseInt(quantityInput.value) || 1;
  const price = parseFloat(document.getElementById("currentPrice").textContent.replace(/[^\d.]/g, '')) || 2500;
  const total = qty * price;
  if (total > balance) return alert("Not enough balance!");

  balance -= total;
  portfolio[symbol] = (portfolio[symbol] || 0) + qty;
  addTrade('Buy', qty, price);
  updateBalanceDisplay();
});

document.querySelector('.sell-btn').addEventListener('click', () => {
  const qty = parseInt(quantityInput.value) || 1;
  const price = parseFloat(document.getElementById("currentPrice").textContent.replace(/[^\d.]/g, '')) || 2500;

  if (!portfolio[symbol] || portfolio[symbol] < qty) return alert("Not enough shares to sell!");

  portfolio[symbol] -= qty;
  const total = qty * price;
  balance += total;
  pnl += total * 0.02;
  addTrade('Sell', qty, price);
  updateBalanceDisplay();
});

document.querySelector('.reset-btn').addEventListener('click', () => {
  if (!confirm("Reset your demo account?")) return;
  balance = 1000000;
  pnl = 0;
  portfolio = {};
  tradeTableBody.innerHTML = '';
  updateBalanceDisplay();
});

backBtn.addEventListener('click', () => window.location.href = '/');

// --------------------
// Initialize
// --------------------
loadChart();

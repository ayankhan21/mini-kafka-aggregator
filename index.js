const express = require("express");
const http = require("http");

const app = express();
app.use(express.json());

// CORS for React dashboard
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const PORT = process.env.PORT || 3000;

// Consumer service URLs from ENV, fallback to localhost for local dev
const CONSUMERS = [
  {
    name: "orders-service",
    url: `http://${process.env.ORDERS_HOST || "localhost"}:${process.env.ORDERS_PORT || 8081}/metrics/orders-service`,
  },
  {
    name: "notifications-service",
    url: `http://${process.env.NOTIFICATIONS_HOST || "localhost"}:${process.env.NOTIFICATIONS_PORT || 8082}/metrics/notifications-service`,
  },
  {
    name: "analytics-service",
    url: `http://${process.env.ANALYTICS_HOST || "localhost"}:${process.env.ANALYTICS_PORT || 8083}/metrics/analytics-service`,
  },
];

// Store latest metrics per consumer
const latestMetrics = {};

// Poll all consumers every 2 seconds
async function pollConsumers() {
  for (const consumer of CONSUMERS) {
    try {
      const response = await fetch(consumer.url);
      if (response.ok) {
        const data = await response.json();
        latestMetrics[consumer.name] = data;
      }
    } catch (err) {
      // Consumer might be down, just skip
      latestMetrics[consumer.name] = { error: "unavailable" };
    }
  }
}

// Start polling loop
setInterval(pollConsumers, 500);
pollConsumers(); // immediate first poll

// SSE endpoint — dashboard connects here
app.get("/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  console.log("Dashboard connected to SSE stream");

  // Push latest metrics to dashboard every 2 seconds
  const interval = setInterval(() => {
    const payload = JSON.stringify({
      timestamp: Date.now(),
      consumers: latestMetrics,
    });
    res.write(`data: ${payload}\n\n`);
  }, 2000);

  // Cleanup when dashboard disconnects
  req.on("close", () => {
    clearInterval(interval);
    console.log("Dashboard disconnected from SSE stream");
  });
});

// Health check
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.listen(PORT, () => {
  console.log(`Node aggregator running on port ${PORT}`);
  console.log("Polling consumers every 2 seconds...");
});

import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

// Load environment variables
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON parsing
app.use(cors());
app.use(express.json());

// Serve dashboard static files
app.use(express.static(path.join(__dirname, 'public')));

// Parse target URLs from env
const getTargets = () => {
  const urlsStr = process.env.TARGET_URLS || '';
  return urlsStr
    .split(',')
    .map(url => url.trim())
    .filter(url => {
      try {
        new URL(url);
        return true;
      } catch (err) {
        if (url) console.warn(`⚠️ Invalid target URL ignored: "${url}"`);
        return false;
      }
    });
};

let targets = getTargets();
let pingIntervalMs = parseInt(process.env.PING_INTERVAL, 10) || 30000;

// In-memory data store
const stats = {};
const maxLogHistory = 100;
let pingLogs = [];

// Initialize stats for each target
const initStats = () => {
  targets = getTargets();
  targets.forEach(url => {
    if (!stats[url]) {
      stats[url] = {
        url,
        status: 'unknown', // 'online', 'offline', or 'unknown'
        lastPing: null,
        lastStatus: null,
        totalPings: 0,
        successPings: 0,
        failPings: 0,
        totalResponseTime: 0,
        avgResponseTime: 0,
      };
    }
  });
};

initStats();

// Primary ping function
const pingTarget = async (url) => {
  const targetStats = stats[url];
  if (!targetStats) return;

  targetStats.totalPings++;
  const startTime = performance.now();
  let responseTime = 0;
  let statusText = 'Unknown';
  let statusCode = null;
  let isSuccess = false;

  try {
    // Ternary logic: if url exists, hit it; otherwise do nothing
    const response = url ? await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Render-Keep-Alive/1.0',
      },
      signal: AbortSignal.timeout(10000),
    }) : null;

    if (response) {
      responseTime = Math.round(performance.now() - startTime);
      statusCode = response.status;
      statusText = response.statusText;
      isSuccess = response.status < 500; // Under 500 means server is responding (awake)
    } else {
      statusText = 'No Target';
      statusCode = 400;
      isSuccess = false;
    }
  } catch (error) {
    responseTime = Math.round(performance.now() - startTime);
    statusText = error.name === 'TimeoutError' ? 'Timeout (10s)' : error.message;
    statusCode = error.name === 'TimeoutError' ? 408 : 500;
    isSuccess = false;
  }

  // Update stats
  targetStats.status = isSuccess ? 'online' : 'offline';
  targetStats.lastPing = new Date().toISOString();
  targetStats.lastStatus = statusCode;
  if (isSuccess) {
    targetStats.successPings++;
    targetStats.totalResponseTime += responseTime;
    targetStats.avgResponseTime = Math.round(targetStats.totalResponseTime / targetStats.successPings);
  } else {
    targetStats.failPings++;
  }

  // Append log entry
  const logEntry = {
    id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    timestamp: new Date().toISOString(),
    url,
    success: isSuccess,
    statusCode,
    statusText,
    responseTime,
  };

  pingLogs.unshift(logEntry);
  if (pingLogs.length > maxLogHistory) {
    pingLogs.pop();
  }

  return logEntry;
};

// Ping all targets
const pingAllTargets = async () => {
  if (targets.length === 0) {
    console.log('💤 No valid target URLs configured to ping.');
    return [];
  }
  
  console.log(`⏱️ Starting ping cycle for ${targets.length} targets...`);
  const promises = targets.map(url => pingTarget(url));
  const results = await Promise.all(promises);
  console.log(`✅ Ping cycle complete.`);
  return results;
};

// Start pinging interval
let intervalId = setInterval(pingAllTargets, pingIntervalMs);

// Helper to restart ping interval timer dynamically
const updatePingInterval = (newIntervalMs) => {
  if (!newIntervalMs || isNaN(newIntervalMs) || newIntervalMs < 5000) return false;
  pingIntervalMs = newIntervalMs;
  clearInterval(intervalId);
  intervalId = setInterval(pingAllTargets, pingIntervalMs);
  console.log(`⏱️ Ping interval updated to ${pingIntervalMs / 1000} seconds.`);
  return true;
};

// Trigger initial ping after 2 seconds to allow server to start fully
setTimeout(() => {
  pingAllTargets();
}, 2000);

// API: Health Check Endpoint (for external uptime monitors or keeping this server awake)
app.get(['/health', '/api/health'], (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'PulseKeep Server is healthy & awake!',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// API: Get Status & Statistics
app.get('/api/status', (req, res) => {
  res.json({
    pingIntervalMs,
    targetsCount: targets.length,
    targets: Object.values(stats),
    recentLogs: pingLogs,
    systemUptime: process.uptime(),
  });
});

// API: Trigger Pings Manually
app.post('/api/ping-now', async (req, res) => {
  const results = await pingAllTargets();
  res.json({
    message: 'Manual ping triggered successfully',
    results,
  });
});

// API: Add new target URL dynamically
app.post('/api/targets', (req, res) => {
  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  let formattedUrl = url.trim();
  if (!formattedUrl.startsWith('http://') && !formattedUrl.startsWith('https://')) {
    formattedUrl = 'https://' + formattedUrl;
  }

  try {
    new URL(formattedUrl);
  } catch (err) {
    return res.status(400).json({ error: 'Invalid URL format' });
  }

  if (targets.includes(formattedUrl)) {
    return res.status(400).json({ error: 'Target URL already exists' });
  }

  targets.push(formattedUrl);
  stats[formattedUrl] = {
    url: formattedUrl,
    status: 'unknown',
    lastPing: null,
    lastStatus: null,
    totalPings: 0,
    successPings: 0,
    failPings: 0,
    totalResponseTime: 0,
    avgResponseTime: 0,
  };

  // Ping newly added target immediately
  pingTarget(formattedUrl);

  res.json({
    message: 'Target URL added successfully',
    targets: Object.values(stats),
  });
});

// API: Delete target URL dynamically
app.delete('/api/targets', (req, res) => {
  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  targets = targets.filter(t => t !== url);
  delete stats[url];

  res.json({
    message: 'Target URL deleted successfully',
    targets: Object.values(stats),
  });
});

// API: Update Ping Interval
app.post('/api/settings/interval', (req, res) => {
  const { intervalMs } = req.body;
  const parsedMs = parseInt(intervalMs, 10);
  
  if (isNaN(parsedMs) || parsedMs < 5000) {
    return res.status(400).json({ error: 'Interval must be at least 5000 ms (5 seconds)' });
  }

  const success = updatePingInterval(parsedMs);
  if (success) {
    res.json({
      message: 'Ping interval updated successfully',
      pingIntervalMs,
    });
  } else {
    res.status(500).json({ error: 'Failed to update ping interval' });
  }
});

// Start Express Server
app.listen(PORT, () => {
  console.log(`🚀 Keep-Alive Server is running on http://localhost:${PORT}`);
  console.log(`🔗 Target URLs configured: ${targets.join(', ') || 'None'}`);
  console.log(`⏱️ Ping interval: ${pingIntervalMs / 1000} seconds`);
});

// Clean cleanup on process termination
process.on('SIGTERM', () => {
  clearInterval(intervalId);
  process.exit(0);
});
process.on('SIGINT', () => {
  clearInterval(intervalId);
  process.exit(0);
});


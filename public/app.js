// Set to track which logs have already been printed in the console
const printedLogIds = new Set();

// DOM Elements
const targetsGrid = document.getElementById('targets-grid');
const terminalBody = document.getElementById('terminal-body');
const uptimeVal = document.getElementById('uptime-val');
const targetsCount = document.getElementById('targets-count');
const intervalVal = document.getElementById('interval-val');
const pingBtn = document.getElementById('ping-btn');
const btnLoader = pingBtn.querySelector('.btn-loader');
const btnText = pingBtn.querySelector('.btn-text');

// Formats uptime (seconds) to HH:MM:SS
function formatUptime(seconds) {
  const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
  const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

// Formats UTC timestamp into readable local time
function formatTime(isoString) {
  if (!isoString) return 'Never';
  const date = new Date(isoString);
  return date.toLocaleTimeString(undefined, { hour12: false });
}

// Appends a new line to the terminal emulator
function appendTerminalLine(log) {
  if (printedLogIds.has(log.id)) return;
  printedLogIds.add(log.id);

  const line = document.createElement('div');
  line.className = `terminal-line ${log.success ? 'success' : log.statusCode === 408 ? 'warn' : 'fail'}`;

  const timeSpan = document.createElement('span');
  timeSpan.className = 'time-stamp';
  timeSpan.textContent = `[${formatTime(log.timestamp)}]`;

  const actionText = document.createTextNode(` GET`);

  const urlSpan = document.createElement('span');
  urlSpan.className = 'term-url';
  urlSpan.textContent = log.url;

  const resultText = document.createTextNode(
    ` - Status: ${log.statusCode || 'ERROR'} (${log.statusText}) - Latency: ${log.responseTime}ms`
  );

  line.appendChild(timeSpan);
  line.appendChild(actionText);
  line.appendChild(urlSpan);
  line.appendChild(resultText);

  terminalBody.appendChild(line);

  // Keep scroll at the bottom
  terminalBody.scrollTop = terminalBody.scrollHeight;
}

// Fetches statistics and recent log entries from Express API
async function fetchStatus() {
  try {
    const res = await fetch('/api/status');
    if (!res.ok) throw new Error('API server returned error');
    const data = await res.json();

    // Update stats header
    targetsCount.textContent = data.targetsCount;
    uptimeVal.textContent = formatUptime(data.systemUptime);
    intervalVal.textContent = `${data.pingIntervalMs / 1000}s`;

    // Render target cards
    renderTargetCards(data.targets);

    // Append new logs in chronological order (oldest of the new logs first)
    if (data.recentLogs && data.recentLogs.length > 0) {
      const reversedLogs = [...data.recentLogs].reverse();
      reversedLogs.forEach(log => appendTerminalLine(log));
    }
  } catch (error) {
    console.error('Error fetching dashboard status:', error);
    
    // Add connection warning to terminal (avoid duplicates)
    const errId = `conn-err-${Math.floor(Date.now() / 10000)}`;
    if (!printedLogIds.has(errId)) {
      printedLogIds.add(errId);
      const line = document.createElement('div');
      line.className = 'terminal-line warn';
      line.textContent = `[${new Date().toLocaleTimeString()}] ⚠️ Connecting to PulseKeep server lost. Re-trying...`;
      terminalBody.appendChild(line);
      terminalBody.scrollTop = terminalBody.scrollHeight;
    }
  }
}

// Renders the list of monitored target status cards
function renderTargetCards(targets) {
  if (targets.length === 0) {
    targetsGrid.innerHTML = `
      <div class="loading-state">
        <p>No target URLs specified. Please edit your .env file.</p>
      </div>
    `;
    return;
  }

  // Preserve existing container structure, compile cards html
  let html = '';
  
  targets.forEach(target => {
    const successRate = target.totalPings > 0 
      ? Math.round((target.successPings / target.totalPings) * 100)
      : 100;
      
    const statusClass = target.status;
    const readableStatus = target.status === 'online' ? 'ONLINE' : target.status === 'offline' ? 'OFFLINE' : 'PENDING';
    const lastPingFormatted = target.lastPing ? formatTime(target.lastPing) : 'Never';
    const avgLatency = target.avgResponseTime ? `${target.avgResponseTime}ms` : '--';

    html += `
      <div class="target-card">
        <div class="card-main">
          <div class="card-info">
            <span class="status-indicator ${statusClass}"></span>
            <div class="url-details">
              <span class="target-url" title="${target.url}">${target.url}</span>
              <span class="target-badge">Render API Server</span>
            </div>
          </div>
          <div class="card-stats">
            <div class="stat-box">
              <span class="stat-label">Status</span>
              <span class="stat-val ${statusClass}">${readableStatus}</span>
            </div>
            <div class="stat-box">
              <span class="stat-label">Avg Latency</span>
              <span class="stat-val">${avgLatency}</span>
            </div>
          </div>
        </div>
        
        <div class="card-footer">
          <div class="uptime-tracker">
            <span class="stat-label">Uptime</span>
            <div class="progress-bar">
              <div class="progress-fill" style="width: ${successRate}%"></div>
            </div>
            <span class="uptime-percent">${successRate}%</span>
          </div>
          <span class="last-ping-time">Last checked: ${lastPingFormatted}</span>
        </div>
      </div>
    `;
  });

  targetsGrid.innerHTML = html;
}

// Event listener for manual Ping All triggers
pingBtn.addEventListener('click', async () => {
  // Set loading state
  pingBtn.disabled = true;
  btnLoader.classList.remove('hidden');
  btnText.textContent = 'Pinging...';

  // Log trigger initiation in terminal
  const userTriggerLine = document.createElement('div');
  userTriggerLine.className = 'terminal-line system-msg';
  userTriggerLine.textContent = `[SYSTEM] Manual trigger received. Initiating global ping sequence...`;
  terminalBody.appendChild(userTriggerLine);
  terminalBody.scrollTop = terminalBody.scrollHeight;

  try {
    const res = await fetch('/api/ping-now', { method: 'POST' });
    if (!res.ok) throw new Error('Failed to trigger manual ping');
    
    // Refresh status details immediately
    await fetchStatus();
  } catch (error) {
    console.error(error);
  } finally {
    // Restore button state
    setTimeout(() => {
      pingBtn.disabled = false;
      btnLoader.classList.add('hidden');
      btnText.textContent = 'Ping All Now';
    }, 1000);
  }
});

// Initial load
fetchStatus();

// Poll backend API status every 5 seconds for UI updates
setInterval(fetchStatus, 5000);

// Increment uptime client-side every second for visual smoothness
setInterval(() => {
  const parts = uptimeVal.textContent.split(':');
  if (parts.length === 3) {
    let s = parseInt(parts[2], 10) + 1;
    let m = parseInt(parts[1], 10);
    let h = parseInt(parts[0], 10);
    
    if (s >= 60) {
      s = 0;
      m++;
    }
    if (m >= 60) {
      m = 0;
      h++;
    }
    
    uptimeVal.textContent = [
      h.toString().padStart(2, '0'),
      m.toString().padStart(2, '0'),
      s.toString().padStart(2, '0')
    ].join(':');
  }
}, 1000);

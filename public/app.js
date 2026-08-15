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

// New Control DOM Elements
const addTargetForm = document.getElementById('add-target-form');
const targetUrlInput = document.getElementById('target-url-input');
const saveIntervalBtn = document.getElementById('save-interval-btn');
const intervalInput = document.getElementById('interval-input');
const pillBtns = document.querySelectorAll('.pill-btn');
const healthUrlField = document.getElementById('health-url-field');
const copyHealthUrlBtn = document.getElementById('copy-health-url-btn');
const copyCodeBtn = document.getElementById('copy-code-btn');
const expressCodeSnippet = document.getElementById('express-code-snippet');

// Set dynamic Health URL based on host domain
if (healthUrlField) {
  healthUrlField.value = `${window.location.origin}/health`;
}

// Helper: Formats uptime (seconds) to HH:MM:SS
function formatUptime(seconds) {
  const h = Math.floor(seconds / 3600).toString().padStart(2, '0');
  const m = Math.floor((seconds % 3600) / 60).toString().padStart(2, '0');
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

// Helper: Formats UTC timestamp into readable local time
function formatTime(isoString) {
  if (!isoString) return 'Never';
  const date = new Date(isoString);
  return date.toLocaleTimeString(undefined, { hour12: false });
}

// Helper: Copy text to clipboard with UI feedback
async function copyToClipboard(text, btnElement) {
  try {
    await navigator.clipboard.writeText(text);
    const copyTextSpan = btnElement.querySelector('.copy-text');
    const originalText = copyTextSpan ? copyTextSpan.textContent : 'Copy';
    
    if (copyTextSpan) copyTextSpan.textContent = 'Copied! ✓';
    btnElement.classList.add('copied');
    
    setTimeout(() => {
      if (copyTextSpan) copyTextSpan.textContent = originalText;
      btnElement.classList.remove('copied');
    }, 2000);
  } catch (err) {
    console.error('Failed to copy text: ', err);
  }
}

// Copy Health Endpoint URL
if (copyHealthUrlBtn) {
  copyHealthUrlBtn.addEventListener('click', () => {
    copyToClipboard(healthUrlField.value, copyHealthUrlBtn);
  });
}

// Copy Backend Express Code Snippet
if (copyCodeBtn) {
  copyCodeBtn.addEventListener('click', () => {
    copyToClipboard(expressCodeSnippet.textContent, copyCodeBtn);
  });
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

// Add system message to terminal
function logSystemMessage(message) {
  const line = document.createElement('div');
  line.className = 'terminal-line system-msg';
  line.textContent = `[SYSTEM] ${message}`;
  terminalBody.appendChild(line);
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
    
    // Format interval nicely (seconds or minutes)
    const currentMins = Math.round(data.pingIntervalMs / 60000);
    if (data.pingIntervalMs >= 60000) {
      intervalVal.textContent = `${currentMins}m`;
    } else {
      intervalVal.textContent = `${data.pingIntervalMs / 1000}s`;
    }

    // Sync input and active pill if not currently focused
    if (document.activeElement !== intervalInput) {
      intervalInput.value = currentMins || 4;
      updateActivePill(currentMins);
    }

    // Render target cards
    renderTargetCards(data.targets);

    // Append new logs in chronological order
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

// Highlights matching preset interval pill
function updateActivePill(minutes) {
  pillBtns.forEach(btn => {
    if (parseInt(btn.getAttribute('data-minutes'), 10) === minutes) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

// Renders the list of monitored target status cards
function renderTargetCards(targets) {
  if (targets.length === 0) {
    targetsGrid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🌐</div>
        <h4>No target backend URLs added yet</h4>
        <p>Use the form above to add your Render backend URL (e.g. <code>https://my-app.onrender.com</code>)</p>
      </div>
    `;
    return;
  }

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
              <span class="target-badge">Target Service</span>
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
            <button class="btn-delete-card" data-url="${target.url}" title="Remove target URL">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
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

  // Attach delete handlers to card remove buttons
  document.querySelectorAll('.btn-delete-card').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const urlToRemove = btn.getAttribute('data-url');
      if (confirm(`Remove "${urlToRemove}" from keep-alive monitor?`)) {
        await deleteTargetUrl(urlToRemove);
      }
    });
  });
}

// Add Target Backend URL
addTargetForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = targetUrlInput.value.trim();
  if (!url) return;

  const addBtn = document.getElementById('add-url-btn');
  addBtn.disabled = true;

  try {
    const res = await fetch('/api/targets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Failed to add target URL');
    } else {
      targetUrlInput.value = '';
      logSystemMessage(`Added new target URL: ${url}`);
      await fetchStatus();
    }
  } catch (err) {
    console.error('Error adding target URL:', err);
    alert('Failed to communicate with server');
  } finally {
    addBtn.disabled = false;
  }
});

// Delete Target Backend URL
async function deleteTargetUrl(url) {
  try {
    const res = await fetch('/api/targets', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Failed to remove target URL');
    } else {
      logSystemMessage(`Removed target URL: ${url}`);
      await fetchStatus();
    }
  } catch (err) {
    console.error('Error removing target URL:', err);
  }
}

// Timing Preset Pills click
pillBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const mins = parseInt(btn.getAttribute('data-minutes'), 10);
    intervalInput.value = mins;
    updateActivePill(mins);
    saveIntervalTiming(mins);
  });
});

// Save Custom Timing
saveIntervalBtn.addEventListener('click', () => {
  const mins = parseInt(intervalInput.value, 10);
  if (isNaN(mins) || mins < 1) {
    alert('Please enter a valid interval of at least 1 minute.');
    return;
  }
  updateActivePill(mins);
  saveIntervalTiming(mins);
});

// Sends new interval timing to backend API
async function saveIntervalTiming(minutes) {
  const ms = minutes * 60 * 1000;
  saveIntervalBtn.disabled = true;

  try {
    const res = await fetch('/api/settings/interval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intervalMs: ms })
    });

    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Failed to update ping interval');
    } else {
      logSystemMessage(`Ping interval set to ${minutes} minute(s) (${ms / 1000}s)`);
      await fetchStatus();
    }
  } catch (err) {
    console.error('Error setting interval:', err);
  } finally {
    saveIntervalBtn.disabled = false;
  }
}

// Manual Ping All trigger
pingBtn.addEventListener('click', async () => {
  pingBtn.disabled = true;
  btnLoader.classList.remove('hidden');
  btnText.textContent = 'Pinging...';

  logSystemMessage('Manual trigger received. Initiating global ping sequence...');

  try {
    const res = await fetch('/api/ping-now', { method: 'POST' });
    if (!res.ok) throw new Error('Failed to trigger manual ping');
    await fetchStatus();
  } catch (error) {
    console.error(error);
  } finally {
    setTimeout(() => {
      pingBtn.disabled = false;
      btnLoader.classList.add('hidden');
      btnText.textContent = 'Ping All Now';
    }, 1000);
  }
});

// Initial load
fetchStatus();

// Poll backend API status every 5 seconds
setInterval(fetchStatus, 5000);

// Increment uptime client-side every second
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

// app.js — main SPA logic
// Depends on VoucherSDK global from voucher-sdk.js

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
var state = VoucherSDK.loadState();
var selectedQty = 7;
var selectedExpiry = { seconds: 604800, label: '1 week' };

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', function() {
  applyTheme();
  if (!state.refundCode || !state.termsAccepted) {
    showSetup();
  } else {
    showMainApp();
  }
  bindEvents();
});

// ---------------------------------------------------------------------------
// Theme
// ---------------------------------------------------------------------------
function applyTheme() {
  var theme = localStorage.getItem('spTheme') || 'dark';
  document.documentElement.setAttribute('data-theme', theme);
  var btn = document.getElementById('btn-theme');
  if (btn) btn.textContent = theme === 'dark' ? '☀️' : '🌙';
}

function toggleTheme() {
  var current = document.documentElement.getAttribute('data-theme');
  var next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('spTheme', next);
  var btn = document.getElementById('btn-theme');
  if (btn) btn.textContent = next === 'dark' ? '☀️' : '🌙';
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------
function showSetup() {
  document.getElementById('view-setup').classList.add('active');
  document.getElementById('main-wrap').classList.remove('active');
}

function showMainApp() {
  document.getElementById('view-setup').classList.remove('active');
  document.getElementById('main-wrap').classList.add('active');
  switchTab('create');
  renderBatchList();
}

function switchTab(tab) {
  document.querySelectorAll('.nav-tab').forEach(function(t) {
    t.classList.toggle('active', t.dataset.tab === tab);
  });
  document.querySelectorAll('.view').forEach(function(v) {
    v.classList.toggle('active', v.id === 'view-' + tab);
  });
  if (tab === 'batches') renderBatchList();
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
function handleSetupSubmit() {
  var url  = document.getElementById('setup-server-url').value.trim();
  var code = document.getElementById('setup-refund-code').value.trim();
  var terms = document.getElementById('setup-terms').checked;

  if (!url)   { showSetupError('Please enter the server URL.'); return; }
  if (!code)  { showSetupError('Please enter your refund code.'); return; }
  if (!terms) { showSetupError('Please accept the terms to continue.'); return; }

  document.getElementById('setup-error').style.display = 'none';
  state.serverUrl    = url;
  state.refundCode   = code;
  state.termsAccepted = true;
  VoucherSDK.saveState(state);
  showMainApp();
}

function showSetupError(msg) {
  var el = document.getElementById('setup-error');
  el.textContent = msg;
  el.style.display = 'flex';
}

// ---------------------------------------------------------------------------
// Create vouchers
// ---------------------------------------------------------------------------
function isValidLangCode(s) {
  if (!s) {
    return true;
  }
  return s.length <= 32 && /^[A-Za-z0-9-]+$/.test(s);
}

function printPageUrl(batchId, voucherLang) {
  var hash = '#' + encodeURIComponent(batchId);
  if (voucherLang && isValidLangCode(voucherLang)) {
    return 'print.html?lang=' + encodeURIComponent(voucherLang) + hash;
  }
  return 'print.html' + hash;
}

/** Default batch label when the name field is empty: Batch yyyy/mm/dd (SA-style date). */
function defaultBatchNameFromDate(d) {
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return 'Batch ' + y + '/' + m + '/' + day;
}

function handleCreate() {
  var btn   = document.getElementById('btn-create');
  var errEl = document.getElementById('create-error');
  var name  = document.getElementById('create-name').value.trim()
              || defaultBatchNameFromDate(new Date());
  var claimLang = document.getElementById('create-claim-lang').value.trim();
  var voucherLang = document.getElementById('create-voucher-lang').value.trim();

  if (!isValidLangCode(claimLang)) {
    errEl.textContent = 'Sendsats language code: at most 32 letters, numbers, or dashes only.';
    errEl.style.display = 'flex';
    return;
  }
  if (!isValidLangCode(voucherLang)) {
    errEl.textContent = 'Voucher language code: at most 32 letters, numbers, or dashes only.';
    errEl.style.display = 'flex';
    return;
  }

  errEl.style.display = 'none';
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Creating…';

  VoucherSDK.createVouchers(state.serverUrl, {
    count: selectedQty,
    refundCode: state.refundCode,
    refundAfterSeconds: selectedExpiry.seconds,
  }).then(function(result) {
    var batch = VoucherSDK.saveBatch(
      {
        name: name,
        expiryLabel: selectedExpiry.label,
        refundAfterSeconds: selectedExpiry.seconds,
        claimLang: claimLang,
        voucherLang: voucherLang,
      },
      result.secrets,
      result.pubKeys,
      result.apiVouchers
    );
    state = VoucherSDK.loadState();
    window.open(printPageUrl(batch.id, batch.voucherLang), '_blank');
  }).catch(function(e) {
    errEl.textContent = e.message;
    errEl.style.display = 'flex';
  }).finally(function() {
    btn.disabled = false;
    btn.innerHTML = '⚡ Create Vouchers';
  });
}

// ---------------------------------------------------------------------------
// Batch list
// ---------------------------------------------------------------------------
function renderBatchList() {
  state = VoucherSDK.loadState();
  var container = document.getElementById('batch-list-container');
  if (!state.batches.length) {
    container.innerHTML =
      '<div class="empty-state"><div class="icon">🎫</div>' +
      '<p>No batches yet. Create your first batch on the Create tab.</p></div>';
    return;
  }

  container.innerHTML = state.batches.map(function(batch) {
    var stats = calcStats(batch.vouchers);
    var date  = new Date(batch.createdAt * 1000).toLocaleDateString();
    return (
      '<div class="batch-card" data-id="' + batch.id + '">' +
        '<div class="batch-card-header">' +
          '<div>' +
            '<div class="batch-card-title">' + escHtml(batch.name) + '</div>' +
            '<div class="batch-card-meta">' + date + ' · ' + batch.vouchers.length +
              ' vouchers · expires ' + batch.expiryLabel + ' after funding</div>' +
          '</div>' +
          '<div class="batch-actions">' +
            '<button class="btn btn-sm btn-secondary" onclick="reprinting(\'' + batch.id + '\')">🖨 Reprint</button>' +
            '<button class="btn btn-sm btn-ghost" onclick="refreshStatus(\'' + batch.id + '\')">↻ Status</button>' +
            '<button class="btn btn-sm btn-danger" onclick="confirmDelete(\'' + batch.id + '\')">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="voucher-stats">' +
          '<span class="stat-badge stat-unfunded">' + stats.unfunded + ' unfunded</span>' +
          (stats.funded   ? '<span class="stat-badge stat-funded">'   + stats.funded   + ' funded</span>'   : '') +
          (stats.redeemed ? '<span class="stat-badge stat-redeemed">' + stats.redeemed + ' redeemed</span>' : '') +
          (stats.expired  ? '<span class="stat-badge stat-expired">'  + stats.expired  + ' expired</span>'  : '') +
        '</div>' +
      '</div>'
    );
  }).join('');
}

function calcStats(vouchers) {
  var unfunded = 0, funded = 0, redeemed = 0, expired = 0;
  vouchers.forEach(function(v) {
    if (v.expired || v.refunded)  { expired++;  return; }
    if (!v.active)                { redeemed++; return; }
    if (v.balanceMsat > 0)        { funded++;   return; }
    unfunded++;
  });
  return { unfunded: unfunded, funded: funded, redeemed: redeemed, expired: expired };
}

// ---------------------------------------------------------------------------
// Batch actions (global so inline onclick can reach them)
// ---------------------------------------------------------------------------
function reprinting(batchId) {
  state = VoucherSDK.loadState();
  var batch = state.batches.find(function(b) { return b.id === batchId; });
  var lang = batch && batch.voucherLang ? batch.voucherLang : '';
  window.open(printPageUrl(batchId, lang), '_blank');
}

function refreshStatus(batchId) {
  state = VoucherSDK.loadState();
  var batch = state.batches.find(function(b) { return b.id === batchId; });
  if (!batch) return;
  var pubkeys = batch.vouchers.map(function(v) { return v.pubKey; });
  VoucherSDK.getStatus(state.serverUrl, pubkeys).then(function(statusMap) {
    VoucherSDK.updateBatchStatus(batchId, statusMap);
    state = VoucherSDK.loadState();
    renderBatchList();
  }).catch(function(e) {
    alert('Status refresh failed: ' + e.message);
  });
}

function confirmDelete(batchId) {
  if (confirm('Delete this batch from local storage? Vouchers on the server are not affected.')) {
    VoucherSDK.deleteBatch(batchId);
    state = VoucherSDK.loadState();
    renderBatchList();
  }
}

// ---------------------------------------------------------------------------
// Settings panel
// ---------------------------------------------------------------------------
function openSettings() {
  state = VoucherSDK.loadState();
  document.getElementById('s-refund-code').value = state.refundCode;
  document.getElementById('s-server-url').value  = state.serverUrl;
  document.getElementById('s-frontend-url').value =
    state.frontendUrl || 'https://sendsats.co.za';
  document.getElementById('settings-panel').classList.add('open');
  document.getElementById('settings-overlay').classList.add('open');
  document.getElementById('settings-saved').style.display = 'none';
}

function closeSettings() {
  document.getElementById('settings-panel').classList.remove('open');
  document.getElementById('settings-overlay').classList.remove('open');
}

function saveSettings() {
  var url  = document.getElementById('s-server-url').value.trim();
  var code = document.getElementById('s-refund-code').value.trim();
  var fe   = document.getElementById('s-frontend-url').value.trim();
  if (!url || !code) return;
  if (!fe) {
    fe = 'https://sendsats.co.za';
  }
  state.serverUrl = url;
  state.refundCode = code;
  state.frontendUrl = fe;
  VoucherSDK.saveState(state);
  var saved = document.getElementById('settings-saved');
  saved.style.display = 'flex';
  setTimeout(function() { saved.style.display = 'none'; }, 2500);
}

function clearAllData() {
  if (confirm('This will delete ALL local data including your batch history. Are you sure?')) {
    localStorage.removeItem('satoshiPrint');
    localStorage.removeItem('spTheme');
    location.reload();
  }
}

// ---------------------------------------------------------------------------
// Event binding
// ---------------------------------------------------------------------------
function bindEvents() {
  var setupSubmit = document.getElementById('setup-submit');
  if (setupSubmit) setupSubmit.addEventListener('click', handleSetupSubmit);

  var setupCode = document.getElementById('setup-refund-code');
  if (setupCode) setupCode.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') handleSetupSubmit();
  });

  document.querySelectorAll('.nav-tab').forEach(function(tab) {
    tab.addEventListener('click', function() { switchTab(tab.dataset.tab); });
  });

  var qtyGroup = document.getElementById('qty-group');
  if (qtyGroup) qtyGroup.addEventListener('click', function(e) {
    var pill = e.target.closest('.pill');
    if (!pill) return;
    document.querySelectorAll('#qty-group .pill').forEach(function(p) { p.classList.remove('selected'); });
    pill.classList.add('selected');
    selectedQty = parseInt(pill.dataset.value, 10);
  });

  var expiryGroup = document.getElementById('expiry-group');
  if (expiryGroup) expiryGroup.addEventListener('click', function(e) {
    var pill = e.target.closest('.pill');
    if (!pill) return;
    document.querySelectorAll('#expiry-group .pill').forEach(function(p) { p.classList.remove('selected'); });
    pill.classList.add('selected');
    selectedExpiry = { seconds: parseInt(pill.dataset.value, 10), label: pill.dataset.label };
  });

  var btnCreate = document.getElementById('btn-create');
  if (btnCreate) btnCreate.addEventListener('click', handleCreate);

  var btnTheme = document.getElementById('btn-theme');
  if (btnTheme) btnTheme.addEventListener('click', toggleTheme);

  var btnSettings = document.getElementById('btn-settings');
  if (btnSettings) btnSettings.addEventListener('click', openSettings);

  var btnCloseSettings = document.getElementById('btn-close-settings');
  if (btnCloseSettings) btnCloseSettings.addEventListener('click', closeSettings);

  var overlay = document.getElementById('settings-overlay');
  if (overlay) overlay.addEventListener('click', closeSettings);

  var btnSaveSettings = document.getElementById('btn-save-settings');
  if (btnSaveSettings) btnSaveSettings.addEventListener('click', saveSettings);

  var btnClearData = document.getElementById('btn-clear-data');
  if (btnClearData) btnClearData.addEventListener('click', clearAllData);
}

// ---------------------------------------------------------------------------
// Util
// ---------------------------------------------------------------------------
function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

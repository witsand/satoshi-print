// print.js — print-ready voucher layout
// Depends on VoucherSDK global from voucher-sdk.js and QRCode from qrcodejs

var batchId = location.hash ? decodeURIComponent(location.hash.slice(1)) : null;
var cardTheme = localStorage.getItem('spCardTheme') || 'dark';

// Apply app theme to the page chrome
var appTheme = localStorage.getItem('spTheme') || 'dark';
document.documentElement.setAttribute('data-theme', appTheme);

function getAppBaseUrl() {
  // Works for both file:// and http(s)://
  return location.href.replace(/\/[^/]*(\?.*)?$/, '');
}

function buildClaimUrl(appBase, serverUrl, secret) {
  var lnurl = VoucherSDK.redeemLNURL(serverUrl, secret);
  return 'https://sendsats.co.za/redeem.html?lightning=' + lnurl;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', function() {
  if (!batchId) {
    showError('No batch ID provided. Go back and create vouchers first.');
    return;
  }

  var state = VoucherSDK.loadState();
  var batch = null;
  for (var i = 0; i < state.batches.length; i++) {
    if (state.batches[i].id === batchId) { batch = state.batches[i]; break; }
  }

  if (!batch) {
    console.error('Batch lookup failed. URL batchId:', batchId,
      '| Batches in state:', state.batches.map(function(b){ return b.id; }));
    showError('Batch not found in local storage. It may have been deleted.');
    return;
  }

  var serverUrl = state.serverUrl;
  var appBase   = getAppBaseUrl();

  document.getElementById('toolbar-title').textContent = batch.name;
  document.getElementById('toolbar-meta').textContent  =
    batch.vouchers.length + ' vouchers · expires ' + batch.expiryLabel + ' after funding';

  renderAll(batch, serverUrl, appBase);
  syncCardThemeButtons();
});

// ---------------------------------------------------------------------------
// Render everything
// ---------------------------------------------------------------------------
function renderAll(batch, serverUrl, appBase) {
  var preview = document.getElementById('preview-area');
  var loading = document.getElementById('loading');
  if (loading) loading.remove();

  // Batch fund section (screen only)
  var batchLnurl = VoucherSDK.fundLNURL(serverUrl, batch.id);
  var batchSection = document.createElement('div');
  batchSection.className = 'batch-fund-section no-print';
  batchSection.innerHTML =
    '<div class="fund-qr-wrap" id="batch-fund-qr"></div>' +
    '<div class="batch-fund-info">' +
      '<h2>⚡ Fund All Vouchers</h2>' +
      '<p>Scan this QR to fund all <strong>' + batch.vouchers.length + ' vouchers</strong> at once.</p>' +
      '<div class="copy-lnurl">' +
        '<div class="lnurl-display" id="batch-lnurl-text">' + batchLnurl + '</div>' +
        '<button class="btn btn-sm btn-secondary" onclick="copyText(\'' + escAttr(batchLnurl) + '\', this)">Copy</button>' +
      '</div>' +
    '</div>';
  preview.appendChild(batchSection);
  makeQR('batch-fund-qr', batchLnurl, 120);

  // Voucher card grid (screen)
  var grid = document.createElement('div');
  grid.className = 'voucher-grid';
  grid.id = 'voucher-grid';
  preview.appendChild(grid);

  batch.vouchers.forEach(function(v, i) {
    var fundLnurl = VoucherSDK.fundLNURL(serverUrl, v.fundKey);
    var claimUrl  = buildClaimUrl(appBase, serverUrl, v.secret);
    var card = buildScreenCard(batch, v, i + 1, fundLnurl, claimUrl);
    grid.appendChild(card);
    // Slight stagger so the DOM settles before QR generation
    (function(idx) {
      setTimeout(function() {
        makeQR('fund-qr-' + idx, fundLnurl, 60);
        makeQR('claim-qr-' + idx, claimUrl,  90);
      }, idx * 30);
    })(i);
  });

  // Print-only content
  buildPrintContent(batch, serverUrl, appBase);

  // Before printing: copy the screen batch fund QR (known-good) into the print section
  // using toDataURL so the canvas pixel data is preserved in an <img>
  window.addEventListener('beforeprint', function() {
    var printQr  = document.getElementById('print-batch-qr');
    var screenQr = document.getElementById('batch-fund-qr');
    if (!printQr || !screenQr) return;
    var srcCanvas = screenQr.querySelector('canvas');
    if (srcCanvas) {
      printQr.innerHTML = '';
      var img = document.createElement('img');
      img.src = srcCanvas.toDataURL('image/png');
      printQr.appendChild(img);
    }
  });
}

// ---------------------------------------------------------------------------
// Screen card
// ---------------------------------------------------------------------------
function buildScreenCard(batch, v, num, fundLnurl, claimUrl) {
  var card = document.createElement('div');
  card.className = 'voucher-card-screen theme-' + cardTheme;
  card.dataset.cardEl = 'true';
  card.innerHTML =
    '<span class="voucher-num">#' + num + '</span>' +
    '<div class="vc-qr-zone-screen">' +
      '<div class="qr-wrap" id="fund-qr-' + (num - 1) + '"></div>' +
      '<div class="vc-qr-label-screen">Top up code</div>' +
    '</div>' +
    '<div class="vc-sep-screen"></div>' +
    '<div class="vc-center-screen">' +
      '<span class="vc-bolt-screen">⚡</span>' +
      '<div class="vc-title-screen">BITCOIN VOUCHER</div>' +
      '<div class="vc-batch-name-screen">' + escHtml(batch.name) + '</div>' +
      '<div class="vc-divider-screen"></div>' +
      '<div class="vc-expiry-screen">Valid ' + batch.expiryLabel + ' from funding</div>' +
      '<div class="vc-cta-screen">Scan to claim your sats →</div>' +
    '</div>' +
    '<div class="vc-sep-screen"></div>' +
    '<div class="vc-qr-zone-screen">' +
      '<div class="qr-wrap" id="claim-qr-' + (num - 1) + '"></div>' +
      '<div class="vc-title-screen">VOUCHER</div>' +
    '</div>';
  return card;
}

// ---------------------------------------------------------------------------
// Print content (injected into #print-content, shown only when printing)
// ---------------------------------------------------------------------------
function buildPrintContent(batch, serverUrl, appBase) {
  var container = document.getElementById('print-content');

  var perPage = 4;
  var pages   = Math.ceil(batch.vouchers.length / perPage);
  var lastSheet = null;

  for (var p = 0; p < pages; p++) {
    var pageDiv = document.createElement('div');
    // Only force a page break between voucher pages, not after the last one
    pageDiv.className = (p < pages - 1) ? 'print-page' : 'print-page-last';

    var sheet = document.createElement('div');
    sheet.className = 'voucher-sheet';
    pageDiv.appendChild(sheet);
    lastSheet = sheet;

    var slice = batch.vouchers.slice(p * perPage, (p + 1) * perPage);
    slice.forEach(function(v, localIdx) {
      var globalIdx = p * perPage + localIdx;
      var fundLnurl = VoucherSDK.fundLNURL(serverUrl, v.fundKey);
      var claimUrl  = buildClaimUrl(appBase, serverUrl, v.secret);

      var card = document.createElement('div');
      card.className = 'voucher-card-print theme-' + cardTheme;
      card.dataset.printCard = 'true';
      card.innerHTML =
        '<div class="vc-qr-zone"><div class="qr-wrap" id="pfund-qr-' + globalIdx + '"></div>' +
          '<div class="vc-qr-label">Top up code</div></div>' +
        '<div class="vc-separator"></div>' +
        '<div class="vc-center">' +
          '<span class="vc-bolt">⚡</span>' +
          '<div class="vc-title">BITCOIN VOUCHER</div>' +
          '<div class="vc-batch-name">' + escHtml(batch.name) + '</div>' +
          '<div class="vc-divider"></div>' +
          '<div class="vc-expiry">Valid ' + batch.expiryLabel + ' from funding</div>' +
          '<div class="vc-cta">Scan the voucher to claim your sats →</div>' +
        '</div>' +
        '<div class="vc-separator"></div>' +
        '<div class="vc-qr-zone"><div class="qr-wrap" id="pclaim-qr-' + globalIdx + '"></div>' +
          '<div class="vc-title">VOUCHER</div></div>';
      sheet.appendChild(card);

      (function(fi, ci, fl, cu) {
        setTimeout(function() {
          makeQR('pfund-qr-'  + fi, fl, 120);
          makeQR('pclaim-qr-' + ci, cu, 120);
        }, 60 + fi * 40);
      })(globalIdx, globalIdx, fundLnurl, claimUrl);
    });

    container.appendChild(pageDiv);
  }

  // If voucher count is an exact multiple of 4, the last page is full —
  // add a new page just for the batch fund QR
  var batchLnurl = VoucherSDK.fundLNURL(serverUrl, batch.id);
  if (batch.vouchers.length % perPage === 0) {
    var fundPageDiv = document.createElement('div');
    fundPageDiv.className = 'print-page-last';
    var fundSheet = document.createElement('div');
    fundSheet.className = 'voucher-sheet';
    fundPageDiv.appendChild(fundSheet);
    lastSheet = fundSheet;
    // The previous last page now needs a page break
    container.lastElementChild.className = 'print-page';
    container.appendChild(fundPageDiv);
  }

  // Append batch fund section to the bottom of the last sheet
  var fundSection = document.createElement('div');
  fundSection.className = 'batch-fund-inline';
  fundSection.innerHTML =
    '<div class="batch-fund-inline-qr" id="print-batch-qr"></div>' +
    '<div class="batch-fund-inline-info">' +
      '<div class="batch-fund-inline-title">⚡ Fund All Vouchers</div>' +
      '<div class="batch-fund-inline-sub">Scan to fund all ' + batch.vouchers.length +
        ' vouchers · ' + escHtml(batch.name) + '</div>' +
    '</div>';
  lastSheet.appendChild(fundSection);
  // QR is stamped in via beforeprint (see renderAll) using the already-rendered screen canvas
}

// ---------------------------------------------------------------------------
// Card theme toggle
// ---------------------------------------------------------------------------
function setCardTheme(theme) {
  cardTheme = theme;
  localStorage.setItem('spCardTheme', theme);
  document.querySelectorAll('[data-card-el]').forEach(function(el) {
    el.className = 'voucher-card-screen theme-' + theme;
    el.dataset.cardEl = 'true';
  });
  document.querySelectorAll('[data-print-card]').forEach(function(el) {
    el.className = 'voucher-card-print theme-' + theme;
    el.dataset.printCard = 'true';
  });
  syncCardThemeButtons();
}

function syncCardThemeButtons() {
  var btnDark  = document.getElementById('btn-card-dark');
  var btnLight = document.getElementById('btn-card-light');
  if (btnDark)  btnDark.classList.toggle('selected',  cardTheme === 'dark');
  if (btnLight) btnLight.classList.toggle('selected', cardTheme === 'light');
}

// ---------------------------------------------------------------------------
// QR code helper
// ---------------------------------------------------------------------------
function makeQR(containerId, text, size) {
  var el = document.getElementById(containerId);
  if (!el || el._qrDone) return;
  el._qrDone = true;
  el.innerHTML = '';
  try {
    new QRCode(el, {
      text: text,
      width: size,
      height: size,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M,
    });
  } catch (e) {
    el.textContent = '⚠ QR error';
  }
}

// ---------------------------------------------------------------------------
// Util
// ---------------------------------------------------------------------------
function copyText(text, btn) {
  navigator.clipboard.writeText(text).then(function() {
    var orig = btn.textContent;
    btn.textContent = '✓ Copied';
    setTimeout(function() { btn.textContent = orig; }, 1800);
  });
}

function showError(msg) {
  document.getElementById('preview-area').innerHTML =
    '<div class="alert alert-error" style="margin:2rem auto;max-width:500px;">' + msg + '</div>';
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function escAttr(str) {
  return str.replace(/'/g, '&#39;').replace(/"/g,'&quot;');
}

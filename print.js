// print.js — print-ready voucher layout
// Depends on VoucherSDK global from voucher-sdk.js and QRCode from qrcodejs

var batchId = location.hash ? decodeURIComponent(location.hash.slice(1)) : null;
var cardTheme = localStorage.getItem('spCardTheme') || 'dark';

// Apply app theme to the page chrome
var appTheme = localStorage.getItem('spTheme') || 'dark';
document.documentElement.setAttribute('data-theme', appTheme);

function buildClaimUrl(frontendUrl, serverUrl, secret, lang) {
  var base = (frontendUrl || 'https://sendsats.co.za').trim().replace(/\/+$/, '');
  var lnurl = VoucherSDK.redeemLNURL(serverUrl, secret);
  var url = base + '/redeem.html?lightning=' + lnurl;
  if (lang && typeof lang === 'string') {
    var trimmed = lang.trim();
    if (trimmed && /^[A-Za-z0-9-]+$/.test(trimmed) && trimmed.length <= 32) {
      url += '&lang=' + encodeURIComponent(trimmed);
    }
  }
  return url;
}

function isValidLangCode(s) {
  if (!s) {
    return true;
  }
  return s.length <= 32 && /^[A-Za-z0-9-]+$/.test(s);
}

/** Sendsats claim lang from the print toolbar input (overrides batch.claimLang in localStorage). */
function claimLangFromPrintInput(batch) {
  var el = document.getElementById('print-claim-lang');
  if (el) {
    return el.value.trim();
  }
  if (batch && batch.claimLang) {
    return batch.claimLang;
  }
  return '';
}

function persistBatchLanguageFields(batchId, voucherLangNorm, claimLangTrimmed) {
  if (claimLangTrimmed && !isValidLangCode(claimLangTrimmed)) {
    return;
  }
  var vStore = voucherLangNorm || '';
  if (vStore && !isValidLangCode(vStore)) {
    return;
  }
  var state = VoucherSDK.loadState();
  var b = null;
  for (var i = 0; i < state.batches.length; i++) {
    if (state.batches[i].id === batchId) {
      b = state.batches[i];
      break;
    }
  }
  if (!b) {
    return;
  }
  if (vStore) {
    b.voucherLang = vStore;
  } else {
    delete b.voucherLang;
  }
  if (claimLangTrimmed) {
    b.claimLang = claimLangTrimmed;
  } else {
    delete b.claimLang;
  }
  VoucherSDK.saveState(state);
}

var printClaimLangDebounceTimer = null;

function remakeQR(containerId, text, size) {
  var el = document.getElementById(containerId);
  if (!el) {
    return;
  }
  delete el._qrDone;
  el.innerHTML = '';
  makeQR(containerId, text, size);
}

function refreshClaimQrs(batch, serverUrl, frontendUrl) {
  var sendsatsLang = claimLangFromPrintInput(batch);
  batch.vouchers.forEach(function(v, i) {
    var claimUrl = buildClaimUrl(frontendUrl, serverUrl, v.secret, sendsatsLang);
    remakeQR('claim-qr-' + i, claimUrl, 90);
    remakeQR('pclaim-qr-' + i, claimUrl, 120);
  });
}

function setPrintLangHint(id, text, isError) {
  var el = document.getElementById(id);
  if (!el) {
    return;
  }
  el.textContent = text;
  el.style.color = isError ? 'var(--danger, #c44)' : '';
}

function bindPrintLangControls(batch, serverUrl, frontendUrl) {
  var vEl = document.getElementById('print-voucher-lang');
  var cEl = document.getElementById('print-claim-lang');
  if (!vEl || !cEl) {
    return;
  }

  function flushSendsatsLangToBatch() {
    var c = cEl.value.trim();
    if (c && !isValidLangCode(c)) {
      return;
    }
    refreshClaimQrs(batch, serverUrl, frontendUrl);
    var vRaw = vEl.value.trim();
    if (vRaw && !isValidLangCode(vRaw)) {
      return;
    }
    var vNorm = vRaw && typeof window.spNormalizeLang === 'function' ? window.spNormalizeLang(vRaw) : vRaw;
    persistBatchLanguageFields(batch.id, vNorm || '', c);
  }

  cEl.addEventListener('input', function() {
    var raw = cEl.value.trim();
    if (raw && !isValidLangCode(raw)) {
      setPrintLangHint('print-claim-lang-hint', 'Use letters, numbers, and dashes only (max 32).', true);
      return;
    }
    setPrintLangHint('print-claim-lang-hint', 'Updates claim QR codes; saved with this batch.', false);
    if (printClaimLangDebounceTimer) {
      clearTimeout(printClaimLangDebounceTimer);
    }
    printClaimLangDebounceTimer = setTimeout(function() {
      printClaimLangDebounceTimer = null;
      flushSendsatsLangToBatch();
    }, 350);
  });

  cEl.addEventListener('change', function() {
    if (printClaimLangDebounceTimer) {
      clearTimeout(printClaimLangDebounceTimer);
      printClaimLangDebounceTimer = null;
    }
    flushSendsatsLangToBatch();
  });

  vEl.addEventListener('change', function() {
    var raw = vEl.value.trim();
    if (!isValidLangCode(raw)) {
      alert('Voucher language code: at most 32 letters, numbers, or dashes only.');
      return;
    }
    var norm = typeof window.spNormalizeLang === 'function' ? window.spNormalizeLang(raw) : raw;
    var c = cEl.value.trim();
    if (c && !isValidLangCode(c)) {
      alert('Sendsats language code: at most 32 letters, numbers, or dashes only.');
      return;
    }
    if (norm !== raw) {
      vEl.value = norm;
    }
    persistBatchLanguageFields(batch.id, norm, c);
    var u = new URL(location.href);
    var cur = typeof window.spNormalizeLang === 'function'
      ? window.spNormalizeLang(u.searchParams.get('lang') || '')
      : '';
    if ((norm || '') === (cur || '')) {
      return;
    }
    if (norm) {
      u.searchParams.set('lang', norm);
    } else {
      u.searchParams.delete('lang');
    }
    u.hash = '#' + encodeURIComponent(batchId);
    window.location.replace(u.href);
  });
}

// ---------------------------------------------------------------------------
// Language sidebar (print.html)
// ---------------------------------------------------------------------------
function closePrintLangPanel() {
  var ov = document.getElementById('print-lang-overlay');
  var pan = document.getElementById('print-lang-panel');
  if (ov) {
    ov.classList.remove('open');
  }
  if (pan) {
    pan.classList.remove('open');
  }
}

function openPrintLangPanel() {
  var ov = document.getElementById('print-lang-overlay');
  var pan = document.getElementById('print-lang-panel');
  if (ov) {
    ov.classList.add('open');
  }
  if (pan) {
    pan.classList.add('open');
  }
}

function hidePrintLangUi() {
  var btn = document.getElementById('btn-print-lang');
  if (btn) {
    btn.style.display = 'none';
  }
  closePrintLangPanel();
}

function bindPrintLangPanelToggle() {
  var btn = document.getElementById('btn-print-lang');
  var closeBtn = document.getElementById('btn-close-print-lang');
  var ov = document.getElementById('print-lang-overlay');
  if (btn) {
    btn.addEventListener('click', openPrintLangPanel);
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', closePrintLangPanel);
  }
  if (ov) {
    ov.addEventListener('click', closePrintLangPanel);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', function() {
  bindPrintLangPanelToggle();

  function afterL10n() {
    var expiryRefs = document.getElementById('sp-print-expiry-refs');
    if (expiryRefs && typeof window.applyDomI18n === 'function') {
      window.applyDomI18n(expiryRefs, window.spL10nDict || {});
    }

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
    var frontendUrl = state.frontendUrl;

    document.getElementById('toolbar-title').textContent = batch.name;
    document.getElementById('toolbar-meta').textContent  =
      batch.vouchers.length + ' vouchers · expires ' + formatExpiryLabelForL10n(batch.expiryLabel) + ' after funding';

    var params = new URLSearchParams(window.location.search);
    var urlLang = '';
    if (typeof window.spNormalizeLang === 'function') {
      urlLang = window.spNormalizeLang(params.get('lang') || '') || '';
    }
    var vInput = document.getElementById('print-voucher-lang');
    var cInput = document.getElementById('print-claim-lang');
    if (vInput) {
      vInput.value = urlLang || batch.voucherLang || '';
    }
    if (cInput) {
      cInput.value = batch.claimLang || '';
    }

    renderAll(batch, serverUrl, frontendUrl);
    syncCardThemeButtons();
    bindPrintLangControls(batch, serverUrl, frontendUrl);
  }

  if (typeof window.spInitL10n !== 'function') {
    window.spL10nDict = {};
    window.spL10nT = function (k) { return k; };
    window.spL10nLangActive = false;
    afterL10n();
    return;
  }
  window.spInitL10n().then(function (b) {
    window.spL10nDict = b.dict;
    window.spL10nT = b.t;
    window.spL10nLangActive = Boolean(b.lang);
    afterL10n();
  });
});

// ---------------------------------------------------------------------------
// Render everything
// ---------------------------------------------------------------------------
function renderAll(batch, serverUrl, frontendUrl) {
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
    var claimUrl  = buildClaimUrl(frontendUrl, serverUrl, v.secret, claimLangFromPrintInput(batch));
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
  buildPrintContent(batch, serverUrl, frontendUrl);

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
// Expiry label: "<number> <unit>" with localizable units when lang is set
// ---------------------------------------------------------------------------
var SP_EXPIRY_UNIT_RE = /^(\d+)\s+(day|days|week|weeks|month|months)$/i;

function expiryUnitDisplayWord(unitLower) {
  var refs = document.getElementById('sp-print-expiry-refs');
  if (!refs) {
    return unitLower;
  }
  var el = refs.querySelector('[data-sp-expiry-unit="' + unitLower + '"]');
  return el ? el.textContent.trim() : unitLower;
}

function formatExpiryLabelForL10n(raw) {
  if (!window.spL10nLangActive) {
    return String(raw);
  }
  var m = String(raw).trim().match(SP_EXPIRY_UNIT_RE);
  if (!m) {
    return String(raw);
  }
  var num = m[1];
  var unit = m[2].toLowerCase();
  return num + ' ' + expiryUnitDisplayWord(unit);
}

// ---------------------------------------------------------------------------
// Voucher card l10n: {expiry} in template (applyDomI18n does not substitute)
// ---------------------------------------------------------------------------
function applyExpiryPlaceholder(card, expiryLabel) {
  var sub = formatExpiryLabelForL10n(expiryLabel);
  card.querySelectorAll('[data-i18n="print.voucher.expiryLine"]').forEach(function (el) {
    el.textContent = el.textContent.split('{expiry}').join(sub);
  });
}

// ---------------------------------------------------------------------------
// Screen card
// ---------------------------------------------------------------------------
function buildScreenCard(batch, v, num, fundLnurl, claimUrl) {
  var tpl = document.getElementById('tpl-voucher-card-screen');
  if (!tpl) {
    return document.createElement('div');
  }
  var card = document.importNode(tpl.content, true).querySelector('.voucher-card-screen');
  card.className = 'voucher-card-screen theme-' + cardTheme;
  card.dataset.cardEl = 'true';

  var numEl = card.querySelector('.voucher-num');
  if (numEl) {
    numEl.textContent = '#' + num;
  }
  var fundWrap = card.querySelector('[data-sp-qr="fund"]');
  var claimWrap = card.querySelector('[data-sp-qr="claim"]');
  if (fundWrap) {
    fundWrap.id = 'fund-qr-' + (num - 1);
  }
  if (claimWrap) {
    claimWrap.id = 'claim-qr-' + (num - 1);
  }
  var nameEl = card.querySelector('.vc-batch-name-screen');
  if (nameEl) {
    nameEl.innerHTML = escHtml(batch.name);
  }

  if (typeof window.applyDomI18n === 'function') {
    window.applyDomI18n(card, window.spL10nDict || {});
  }
  applyExpiryPlaceholder(card, batch.expiryLabel);
  return card;
}

// ---------------------------------------------------------------------------
// Print content (injected into #print-content, shown only when printing)
// ---------------------------------------------------------------------------
function buildPrintContent(batch, serverUrl, frontendUrl) {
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
      var claimUrl  = buildClaimUrl(frontendUrl, serverUrl, v.secret, claimLangFromPrintInput(batch));

      var tplPrint = document.getElementById('tpl-voucher-card-print');
      var card = tplPrint
        ? document.importNode(tplPrint.content, true).querySelector('.voucher-card-print')
        : document.createElement('div');
      card.className = 'voucher-card-print theme-' + cardTheme;
      card.dataset.printCard = 'true';

      var pfund = card.querySelector('[data-sp-qr="fund"]');
      var pclaim = card.querySelector('[data-sp-qr="claim"]');
      if (pfund) {
        pfund.id = 'pfund-qr-' + globalIdx;
      }
      if (pclaim) {
        pclaim.id = 'pclaim-qr-' + globalIdx;
      }
      var batchNameEl = card.querySelector('.vc-batch-name');
      if (batchNameEl) {
        batchNameEl.innerHTML = escHtml(batch.name);
      }

      if (typeof window.applyDomI18n === 'function') {
        window.applyDomI18n(card, window.spL10nDict || {});
      }
      applyExpiryPlaceholder(card, batch.expiryLabel);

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
  hidePrintLangUi();
  document.getElementById('preview-area').innerHTML =
    '<div class="alert alert-error" style="margin:2rem auto;max-width:500px;">' + msg + '</div>';
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function escAttr(str) {
  return str.replace(/'/g, '&#39;').replace(/"/g,'&quot;');
}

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
// Print l10n: English pack + lang JSON + per-batch overrides (live edit)
// ---------------------------------------------------------------------------
function fetchPrintEnDict() {
  var base = typeof window.spGetAppBaseUrl === 'function'
    ? window.spGetAppBaseUrl()
    : location.href.replace(/\/[^/]*(\?.*)?$/, '');
  return fetch(base + '/l10n/print/strings.en.json', { cache: 'no-cache' })
    .then(function(r) {
      if (!r.ok) {
        return {};
      }
      return r.json();
    })
    .catch(function() {
      return {};
    })
    .then(function(json) {
      if (!json || typeof json !== 'object' || Array.isArray(json)) {
        return {};
      }
      return json;
    });
}

function cloneL10nPatch(patch) {
  if (patch == null) {
    return null;
  }
  if (typeof patch === 'string') {
    return { text: patch };
  }
  if (typeof patch === 'object') {
    var o = {};
    if (patch.text != null) {
      o.text = String(patch.text);
    }
    if (patch.html != null) {
      o.html = String(patch.html);
    }
    if (Object.keys(o).length) {
      return o;
    }
  }
  return { text: String(patch) };
}

function mergePrintL10nDict(enDict, langDict, overridesFlat) {
  var out = {};
  function layer(d) {
    if (!d || typeof d !== 'object') {
      return;
    }
    Object.keys(d).forEach(function(k) {
      var p = cloneL10nPatch(d[k]);
      if (p) {
        out[k] = p;
      }
    });
  }
  layer(enDict);
  layer(langDict);
  if (overridesFlat && typeof overridesFlat === 'object') {
    Object.keys(overridesFlat).forEach(function(k) {
      var v = overridesFlat[k];
      if (v == null || v === '') {
        return;
      }
      out[k] = { text: String(v) };
    });
  }
  return out;
}

function rebuildMergedL10nDict(batch, urlLangNorm) {
  var overrides = VoucherSDK.getPrintL10nOverrides(batch, urlLangNorm || '');
  window.spL10nDict = mergePrintL10nDict(
    window.spL10nEnDict || {},
    window.spL10nLangDict || {},
    overrides
  );
  if (typeof window.spMakeT === 'function') {
    window.spL10nT = window.spMakeT(window.spL10nDict || {});
  } else {
    window.spL10nT = function(k) {
      return k;
    };
  }
  return window.spL10nDict;
}

function applyPrintI18nToVoucherRoots(batch) {
  var dict = window.spL10nDict || {};
  var refs = document.getElementById('sp-print-expiry-refs');
  if (refs && typeof window.applyDomI18n === 'function') {
    window.applyDomI18n(refs, dict);
  }
  document.querySelectorAll('.voucher-card-screen, .voucher-card-print').forEach(function(card) {
    if (typeof window.applyDomI18n === 'function') {
      window.applyDomI18n(card, dict);
    }
    applyExpiryPlaceholder(card, batch.expiryLabel);
  });
}

function uninstallLiveTranslationDots(root) {
  if (!root) {
    return;
  }
  root.querySelectorAll('.sp-l10n-edit-dot').forEach(function(n) {
    n.remove();
  });
  root.querySelectorAll('.sp-i18n-with-dot').forEach(function(n) {
    n.classList.remove('sp-i18n-with-dot');
  });
}

function installLiveTranslationDots(batch, urlLangNorm) {
  var grid = document.getElementById('voucher-grid');
  if (!grid) {
    return;
  }
  var firstCard = grid.querySelector('.voucher-card-screen');
  if (!firstCard) {
    return;
  }
  uninstallLiveTranslationDots(firstCard);
  var flat = VoucherSDK.getPrintL10nOverrides(batch, urlLangNorm || '');
  firstCard.querySelectorAll('[data-i18n]').forEach(function(el) {
    var i18nKey = el.getAttribute('data-i18n');
    if (!i18nKey) {
      return;
    }
    var dotHost = el.closest('.sp-l10n-dot-host');
    if (!dotHost) {
      dotHost = el;
    }
    dotHost.classList.add('sp-i18n-with-dot');
    var dot = document.createElement('button');
    dot.type = 'button';
    var overridden = flat[i18nKey] != null && String(flat[i18nKey]).trim() !== '';
    dot.className =
      'sp-l10n-edit-dot no-print ' +
      (overridden ? 'sp-l10n-edit-dot--overridden' : 'sp-l10n-edit-dot--default');
    dot.setAttribute('aria-label', 'Edit translation: ' + i18nKey);
    dot.title = 'Edit translation';
    dot.addEventListener('click', function(ev) {
      ev.preventDefault();
      ev.stopPropagation();
      openPrintL10nEditDialog(batch, urlLangNorm, i18nKey);
    });
    dotHost.appendChild(dot);
  });
}

function defaultTemplateTextFromDom(i18nKey) {
  var tpl = document.getElementById('tpl-voucher-card-screen');
  if (!tpl) {
    return '';
  }
  var frag = document.importNode(tpl.content, true);
  var found = null;
  frag.querySelectorAll('[data-i18n]').forEach(function(el) {
    if (el.getAttribute('data-i18n') === i18nKey) {
      found = el;
    }
  });
  return found ? found.textContent : '';
}

function getEditableTemplateString(i18nKey, batch, urlLangNorm) {
  var merged = mergePrintL10nDict(
    window.spL10nEnDict || {},
    window.spL10nLangDict || {},
    VoucherSDK.getPrintL10nOverrides(batch, urlLangNorm || '')
  );
  var p = merged[i18nKey];
  if (p && typeof p === 'object' && p.text != null) {
    return String(p.text);
  }
  if (typeof p === 'string') {
    return p;
  }
  return defaultTemplateTextFromDom(i18nKey);
}

var spL10nEditContext = null;

function closePrintL10nEditDialog() {
  var ov = document.getElementById('sp-l10n-edit-overlay');
  if (ov) {
    ov.style.display = 'none';
    ov.setAttribute('aria-hidden', 'true');
  }
  spL10nEditContext = null;
}

function openPrintL10nEditDialog(batch, urlLangNorm, i18nKey) {
  var overlay = document.getElementById('sp-l10n-edit-overlay');
  if (!overlay) {
    return;
  }
  spL10nEditContext = { batchId: batch.id, urlLangNorm: urlLangNorm || '' };
  overlay.dataset.i18nKey = i18nKey;
  var keyEl = document.getElementById('sp-l10n-edit-key');
  var ta = document.getElementById('sp-l10n-edit-text');
  var hint = document.getElementById('sp-l10n-edit-hint');
  if (keyEl) {
    keyEl.textContent = i18nKey;
  }
  if (ta) {
    ta.value = getEditableTemplateString(i18nKey, batch, urlLangNorm);
  }
  if (hint) {
    hint.style.display = i18nKey === 'print.voucher.expiryLine' ? 'block' : 'none';
  }
  overlay.style.display = 'flex';
  overlay.setAttribute('aria-hidden', 'false');
  if (ta) {
    ta.focus();
    ta.select();
  }
}

/** Set by syncDownloadL10nOverridesButton for the download handler. */
var spL10nExportCtx = { batchId: '', urlLangNorm: '' };

function flatOverridesToPackShape(flat) {
  var out = {};
  if (!flat || typeof flat !== 'object') {
    return out;
  }
  Object.keys(flat).sort().forEach(function(k) {
    var v = flat[k];
    if (v != null && v !== '') {
      out[k] = { text: String(v) };
    }
  });
  return out;
}

function syncDownloadL10nOverridesButton(batch, urlLangNorm) {
  var btn = document.getElementById('btn-download-l10n-overrides');
  if (!btn) {
    return;
  }
  var state = VoucherSDK.loadState();
  var b = state.batches.find(function(x) {
    return x.id === batch.id;
  });
  if (!b) {
    btn.disabled = true;
    spL10nExportCtx = { batchId: '', urlLangNorm: '' };
    return;
  }
  var flat = VoucherSDK.getPrintL10nOverrides(b, urlLangNorm || '');
  var n = Object.keys(flat).filter(function(k) {
    return flat[k] != null && String(flat[k]).trim() !== '';
  }).length;
  if (n === 0) {
    btn.disabled = true;
    spL10nExportCtx = { batchId: '', urlLangNorm: '' };
    return;
  }
  spL10nExportCtx = { batchId: b.id, urlLangNorm: urlLangNorm || '' };
  btn.disabled = false;
}

function downloadSpPrintL10nOverrides() {
  var btn = document.getElementById('btn-download-l10n-overrides');
  if (btn && btn.disabled) {
    return;
  }
  var bid = spL10nExportCtx.batchId;
  var lang = spL10nExportCtx.urlLangNorm;
  if (!bid) {
    return;
  }
  var state = VoucherSDK.loadState();
  var batch = state.batches.find(function(b) {
    return b.id === bid;
  });
  if (!batch) {
    return;
  }
  var flat = VoucherSDK.getPrintL10nOverrides(batch, lang);
  var pack = flatOverridesToPackShape(flat);
  if (Object.keys(pack).length === 0) {
    return;
  }
  var safeLang = (lang || 'default').replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'default';
  var name = 'print-l10n-overrides-' + safeLang + '.json';
  var json = JSON.stringify(pack, null, 2);
  var blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function() {
    URL.revokeObjectURL(url);
  }, 2500);
}

function bindPrintL10nEditDialog() {
  var overlay = document.getElementById('sp-l10n-edit-overlay');
  var dlg = document.getElementById('sp-l10n-edit-dialog');
  var cancel = document.getElementById('sp-l10n-edit-cancel');
  var save = document.getElementById('sp-l10n-edit-save');
  var reset = document.getElementById('sp-l10n-edit-reset');
  if (!overlay || !cancel || !save || !reset) {
    return;
  }
  if (dlg) {
    dlg.addEventListener('click', function(e) {
      e.stopPropagation();
    });
  }
  cancel.addEventListener('click', closePrintL10nEditDialog);
  overlay.addEventListener('click', function(e) {
    if (e.target === overlay) {
      closePrintL10nEditDialog();
    }
  });
  function applyEditFromDialog(clearOverride) {
    if (!spL10nEditContext) {
      return;
    }
    var key = overlay.dataset.i18nKey;
    var ta = document.getElementById('sp-l10n-edit-text');
    var text = clearOverride ? '' : (ta ? ta.value.trim() : '');
    var state = VoucherSDK.loadState();
    var batch = state.batches.find(function(b) {
      return b.id === spL10nEditContext.batchId;
    });
    if (!batch) {
      return;
    }
    if (text === '' || clearOverride) {
      VoucherSDK.updatePrintL10nOverride(batch.id, spL10nEditContext.urlLangNorm, key, null);
    } else {
      VoucherSDK.updatePrintL10nOverride(batch.id, spL10nEditContext.urlLangNorm, key, text);
    }
    batch = VoucherSDK.loadState().batches.find(function(b) {
      return b.id === spL10nEditContext.batchId;
    });
    if (!batch) {
      closePrintL10nEditDialog();
      return;
    }
    var langSnap = spL10nEditContext.urlLangNorm;
    rebuildMergedL10nDict(batch, langSnap);
    applyPrintI18nToVoucherRoots(batch);
    installLiveTranslationDots(batch, langSnap);
    syncDownloadL10nOverridesButton(batch, langSnap);
    closePrintL10nEditDialog();
  }
  save.addEventListener('click', function() {
    applyEditFromDialog(false);
  });
  reset.addEventListener('click', function() {
    applyEditFromDialog(true);
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', function() {
  bindPrintLangPanelToggle();
  bindPrintL10nEditDialog();

  if (!batchId) {
    hidePrintLangUi();
    showError('No batch ID provided. Go back and create vouchers first.');
    return;
  }

  var state = VoucherSDK.loadState();
  var batch = null;
  for (var i = 0; i < state.batches.length; i++) {
    if (state.batches[i].id === batchId) {
      batch = state.batches[i];
      break;
    }
  }

  if (!batch) {
    hidePrintLangUi();
    console.error('Batch lookup failed. URL batchId:', batchId,
      '| Batches in state:', state.batches.map(function(b) { return b.id; }));
    showError('Batch not found in local storage. It may have been deleted.');
    return;
  }

  var serverUrl = state.serverUrl;
  var frontendUrl = state.frontendUrl;

  var params = new URLSearchParams(window.location.search);
  var urlLang = '';
  if (typeof window.spNormalizeLang === 'function') {
    urlLang = window.spNormalizeLang(params.get('lang') || '') || '';
  }
  window.spL10nLangActive = Boolean(urlLang);

  var enP = fetchPrintEnDict();
  var l10nP = typeof window.spInitL10n === 'function'
    ? window.spInitL10n()
    : Promise.resolve({ dict: {}, lang: '' });

  Promise.all([enP, l10nP]).then(function(pair) {
    window.spL10nEnDict = pair[0];
    var b = pair[1];
    window.spL10nLangDict = b.dict || {};

    rebuildMergedL10nDict(batch, urlLang);

    var expiryRefs = document.getElementById('sp-print-expiry-refs');
    if (expiryRefs && typeof window.applyDomI18n === 'function') {
      window.applyDomI18n(expiryRefs, window.spL10nDict || {});
    }

    document.getElementById('toolbar-title').textContent = batch.name;
    document.getElementById('toolbar-meta').textContent =
      batch.vouchers.length + ' vouchers · expires ' + formatExpiryLabelForL10n(batch.expiryLabel) + ' after funding';

    var vInput = document.getElementById('print-voucher-lang');
    var cInput = document.getElementById('print-claim-lang');
    if (vInput) {
      vInput.value = urlLang || batch.voucherLang || '';
    }
    if (cInput) {
      cInput.value = batch.claimLang || '';
    }

    renderAll(batch, serverUrl, frontendUrl);
    installLiveTranslationDots(batch, urlLang);
    syncDownloadL10nOverridesButton(batch, urlLang);
    syncCardThemeButtons();
    bindPrintLangControls(batch, serverUrl, frontendUrl);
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

/**
 * voucher-sdk.js
 * Reusable script for interacting with the satoshi-note voucher server.
 *
 * Works as a plain <script> tag (exposes window.VoucherSDK) so it runs from
 * file:// without a local server. Also compatible with ES module bundlers via
 * the export statements at the bottom.
 */

// ---------------------------------------------------------------------------
// Bech32 (LNURL encoding) — self-contained, no external dependencies
// ---------------------------------------------------------------------------

const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';

function bech32PolymodStep(pre) {
  const b = pre >> 25;
  return (
    ((pre & 0x1ffffff) << 5) ^
    (-((b >> 0) & 1) & 0x3b6a57b2) ^
    (-((b >> 1) & 1) & 0x26508e6d) ^
    (-((b >> 2) & 1) & 0x1ea119fa) ^
    (-((b >> 3) & 1) & 0x3d4233dd) ^
    (-((b >> 4) & 1) & 0x2a1462b3)
  );
}

function bech32HrpExpand(hrp) {
  const result = [];
  for (let i = 0; i < hrp.length; i++) result.push(hrp.charCodeAt(i) >> 5);
  result.push(0);
  for (let i = 0; i < hrp.length; i++) result.push(hrp.charCodeAt(i) & 31);
  return result;
}

function bech32Checksum(hrp, data) {
  const values = bech32HrpExpand(hrp).concat(data).concat([0, 0, 0, 0, 0, 0]);
  let polymod = 1;
  for (const v of values) polymod = bech32PolymodStep(polymod) ^ v;
  polymod ^= 1;
  const result = [];
  for (let i = 5; i >= 0; i--) result.push((polymod >> (5 * i)) & 31);
  return result;
}

function convertBits(data, fromBits, toBits, pad) {
  if (pad === undefined) pad = true;
  let acc = 0, bits = 0;
  const result = [];
  const maxv = (1 << toBits) - 1;
  for (const value of data) {
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      result.push((acc >> bits) & maxv);
    }
  }
  if (pad && bits > 0) result.push((acc << (toBits - bits)) & maxv);
  return result;
}

/**
 * Encode a URL as an LNURL (bech32 with hrp "lnurl").
 * @param {string} url
 * @returns {string} lnurl1...
 */
function encodeLNURL(url) {
  const hrp = 'lnurl';
  const bytes = new TextEncoder().encode(url);
  const data = convertBits(Array.from(bytes), 8, 5);
  const checksum = bech32Checksum(hrp, data);
  const combined = data.concat(checksum);
  return hrp + '1' + combined.map(d => BECH32_CHARSET[d]).join('');
}

/**
 * Decode an LNURL back to a URL.
 * @param {string} lnurl
 * @returns {string}
 */
function decodeLNURL(lnurl) {
  const lower = lnurl.toLowerCase();
  const sep = lower.lastIndexOf('1');
  const data5bit = [];
  for (let i = sep + 1; i < lower.length - 6; i++) {
    const idx = BECH32_CHARSET.indexOf(lower[i]);
    if (idx < 0) throw new Error('Invalid bech32 character: ' + lower[i]);
    data5bit.push(idx);
  }
  const bytes = convertBits(data5bit, 5, 8, false);
  return new TextDecoder().decode(new Uint8Array(bytes));
}

// ---------------------------------------------------------------------------
// Key generation & derivation
//
// Derivation chain (matches satoshi-note server's secretToPubKey in voucher.go):
//   secret   = random bytes — NEVER sent to server until voucher is redeemed
//   pub_key  = SHA256(secret)[:len(secret)]   ← sent to /create, stored on server
//   fund_key = SHA256(pub_key)[:len(pub_key)] ← computed by server, returned in response
//
// At /w/{secret}: server re-derives pub_key = SHA256(secret)[:len] to find the voucher.
// ---------------------------------------------------------------------------

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generate a random 24-byte secret (hex). Keep client-side only.
 * Pass to secretToPubKey() to get the pub_key to send to /create.
 * @returns {string} 48 hex chars
 */
function generateSecret() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Derive pub_key from secret: SHA256(secret)[:len(secret)]
 * Mirrors the server's secretToPubKey() in voucher.go.
 * @param {string} secretHex
 * @returns {Promise<string>}
 */
async function secretToPubKey(secretHex) {
  const bytes = hexToBytes(secretHex);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return bytesToHex(new Uint8Array(hash).slice(0, bytes.length));
}

// ---------------------------------------------------------------------------
// LNURL helpers
// ---------------------------------------------------------------------------

/**
 * Build the fund LNURL for a key (fund_key, pub_key, or batch_id).
 * @param {string} baseUrl
 * @param {string} key
 * @returns {string} lnurl1...
 */
function fundLNURL(baseUrl, key) {
  return encodeLNURL(baseUrl + '/f/' + key);
}

/**
 * Build the redeem LNURL for a voucher.
 * @param {string} baseUrl
 * @param {string} secret  The original random secret — NOT pub_key
 * @returns {string} lnurl1...
 */
function redeemLNURL(baseUrl, secret) {
  return encodeLNURL(baseUrl + '/w/' + secret);
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------

/**
 * GET /config
 * @param {string} baseUrl
 */
async function getConfig(baseUrl) {
  const res = await fetch(baseUrl + '/config');
  if (!res.ok) throw new Error('/config failed: ' + res.status);
  return res.json();
}

/**
 * POST /create — generates secrets, derives pub_keys, calls the server.
 *
 * Secrets are generated client-side and NEVER transmitted. Only pub_keys
 * (SHA256 of secrets) are sent. Returns secrets + pub_keys + server response
 * so the caller can store everything needed for redemption and status checks.
 *
 * @param {string} baseUrl
 * @param {{ count: number, refundCode: string, refundAfterSeconds: number }} opts
 * @returns {Promise<{ secrets: string[], pubKeys: string[], apiVouchers: object[] }>}
 */
async function createVouchers(baseUrl, opts) {
  const secrets = Array.from({ length: opts.count }, generateSecret);
  const pubKeys = await Promise.all(secrets.map(secretToPubKey));

  const res = await fetch(baseUrl + '/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pub_keys: pubKeys,
      refund_code: opts.refundCode,
      refund_after_seconds: opts.refundAfterSeconds,
      single_use: true,
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error('/create failed (' + res.status + '): ' + text);
  }
  const apiVouchers = await res.json();
  return { secrets, pubKeys, apiVouchers };
}

/**
 * POST /status — check balances and status for a list of pub_keys.
 * @param {string}   baseUrl
 * @param {string[]} pubkeys
 */
async function getStatus(baseUrl, pubkeys) {
  const res = await fetch(baseUrl + '/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pubkeys }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error('/status failed (' + res.status + '): ' + text);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// localStorage helpers
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'satoshiPrint';

function loadState() {
  try {
    var state = JSON.parse(localStorage.getItem(STORAGE_KEY)) || _defaultState();
    // Migrate batches that were saved before batch_id was available
    var dirty = false;
    if (state.voucherFrontendUrl !== undefined) {
      if (!state.frontendUrl) {
        state.frontendUrl = state.voucherFrontendUrl;
      }
      delete state.voucherFrontendUrl;
      dirty = true;
    }
    if (!state.frontendUrl) {
      state.frontendUrl = 'https://sendsats.co.za';
      dirty = true;
    }
    state.batches.forEach(function(batch) {
      if (!batch.id) {
        batch.id = 'batch-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
        dirty = true;
      }
    });
    if (dirty) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return state;
  } catch (_) {
    return _defaultState();
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function _defaultState() {
  return {
    serverUrl: 'https://satbase.co.za',
    frontendUrl: 'https://sendsats.co.za',
    refundCode: '',
    termsAccepted: false,
    batches: [],
  };
}

/**
 * Save a newly created batch to localStorage.
 *
 * Per-voucher storage:
 *   secret  — original random bytes → used in /w/{secret} redeem URL
 *   pubKey  — SHA256(secret)[:len]  → used for /status lookups
 *   fundKey — SHA256(pubKey)[:len]  → returned by server, used for /f/{fundKey}
 */
function saveBatch(batchMeta, secrets, pubKeys, apiVouchers) {
  const state = loadState();
  const batch = {
    id: (apiVouchers[0] && apiVouchers[0].batch_id) || ('batch-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)),
    name: batchMeta.name,
    createdAt: Math.floor(Date.now() / 1000),
    expiryLabel: batchMeta.expiryLabel,
    refundAfterSeconds: batchMeta.refundAfterSeconds,
    vouchers: apiVouchers.map(function(v, i) {
      return {
        secret: secrets[i],
        pubKey: pubKeys[i],
        fundKey: v.fund_key,
        batchId: v.batch_id,
        fundUrlPrefix: v.fund_url_prefix,
        withdrawUrlPrefix: v.withdraw_url_prefix,
        balanceMsat: v.balance_msat || 0,
        active: v.active !== false,
        expiresAt: 0,
      };
    }),
  };
  if (batchMeta.claimLang) {
    batch.claimLang = batchMeta.claimLang;
  }
  if (batchMeta.voucherLang) {
    batch.voucherLang = batchMeta.voucherLang;
  }
  state.batches.unshift(batch);
  saveState(state);
  return batch;
}

/**
 * Merge a /status response into the stored batch, then save.
 */
function updateBatchStatus(batchId, statusMap) {
  const state = loadState();
  const batch = state.batches.find(function(b) { return b.id === batchId; });
  if (!batch) return;
  batch.vouchers.forEach(function(v) {
    const s = statusMap[v.pubKey];
    if (s) {
      v.balanceMsat = s.balance_msat || s.raw_balance_msat || 0;
      v.active  = s.active;
      v.expiresAt = s.expires_at || 0;
      v.expired = s.expired;
      v.refunded = s.refunded;
    }
  });
  saveState(state);
  return batch;
}

/**
 * Remove a batch from localStorage (server-side vouchers are unaffected).
 */
function deleteBatch(batchId) {
  const state = loadState();
  state.batches = state.batches.filter(function(b) { return b.id !== batchId; });
  saveState(state);
}

/**
 * Copy of manual print-string overrides for a voucher language code (normalized).
 * Shape: batch.l10nPrintOverrides[langNormOrEmpty][i18nKey] = string.
 */
function getPrintL10nOverrides(batch, langNorm) {
  var key = langNorm || '';
  if (!batch || !batch.l10nPrintOverrides || !batch.l10nPrintOverrides[key]) {
    return {};
  }
  return Object.assign({}, batch.l10nPrintOverrides[key]);
}

/**
 * Set or clear one override; pass null or '' to remove and drop empty buckets.
 */
function updatePrintL10nOverride(batchId, langNorm, i18nKey, newTextOrNull) {
  var state = loadState();
  var batch = state.batches.find(function(b) { return b.id === batchId; });
  if (!batch) {
    return null;
  }
  var key = langNorm || '';
  if (!batch.l10nPrintOverrides) {
    batch.l10nPrintOverrides = {};
  }
  if (!batch.l10nPrintOverrides[key]) {
    batch.l10nPrintOverrides[key] = {};
  }
  var bucket = batch.l10nPrintOverrides[key];
  if (newTextOrNull == null || newTextOrNull === '') {
    delete bucket[i18nKey];
    if (Object.keys(bucket).length === 0) {
      delete batch.l10nPrintOverrides[key];
    }
    if (Object.keys(batch.l10nPrintOverrides).length === 0) {
      delete batch.l10nPrintOverrides;
    }
  } else {
    bucket[i18nKey] = String(newTextOrNull);
  }
  saveState(state);
  return batch;
}

// ---------------------------------------------------------------------------
// Expose as global (works from file:// and any plain <script> tag)
// ---------------------------------------------------------------------------
window.VoucherSDK = {
  encodeLNURL, decodeLNURL,
  generateSecret, secretToPubKey,
  fundLNURL, redeemLNURL,
  getConfig, createVouchers, getStatus,
  loadState, saveState, saveBatch, updateBatchStatus, deleteBatch,
  getPrintL10nOverrides, updatePrintL10nOverride,
};

// redeem.js — recipient landing page
// Depends on VoucherSDK global from voucher-sdk.js and QRCode from qrcodejs

var appTheme = localStorage.getItem('spTheme') || 'dark';
document.documentElement.setAttribute('data-theme', appTheme);

document.addEventListener('DOMContentLoaded', function() {
  var params    = new URLSearchParams(location.search);
  var lightning = params.get('lightning');

  if (!lightning) {
    showError('No Lightning voucher found in this link. Make sure you scanned the correct QR code.');
    return;
  }

  var lnurl = lightning.toLowerCase().startsWith('lnurl') ? lightning : null;
  if (!lnurl) {
    showError('Invalid voucher link. The Lightning parameter is not a valid LNURL.');
    return;
  }

  // Display the LNURL string
  document.getElementById('lnurl-display').textContent = lnurl;

  // Generate QR (uppercase LNURL is conventional for better scanner compatibility)
  try {
    new QRCode(document.getElementById('redeem-qr'), {
      text: lnurl.toUpperCase(),
      width: 220,
      height: 220,
      colorDark: '#000000',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.M,
    });
  } catch (e) {
    document.getElementById('redeem-qr').textContent = '⚠ Could not generate QR';
  }

  // Copy button
  document.getElementById('btn-copy-lnurl').addEventListener('click', function() {
    var btn = this;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(lnurl).then(function() {
        btn.textContent = '✓ Copied!';
        setTimeout(function() { btn.textContent = 'Copy'; }, 2000);
      });
    } else {
      // Fallback for file:// in some browsers
      var ta = document.createElement('textarea');
      ta.value = lnurl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      btn.textContent = '✓ Copied!';
      setTimeout(function() { btn.textContent = 'Copy'; }, 2000);
    }
  });

  // Wallet deep-links
  setWalletLink('wlink-phoenix', 'phoenix:lnurl?uri=' + lnurl);
  setWalletLink('wlink-wos',    'walletofsatoshi:lightning?' + lnurl);
  setWalletLink('wlink-breez',  'breez:' + lnurl);
  setWalletLink('wlink-blink',  'https://pay.blink.sv/' + lnurl);

  // FAQ accordion
  document.querySelectorAll('.faq-question').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var item   = btn.closest('.faq-item');
      var isOpen = item.classList.contains('open');
      document.querySelectorAll('.faq-item').forEach(function(i) { i.classList.remove('open'); });
      if (!isOpen) item.classList.add('open');
    });
  });
});

function setWalletLink(id, href) {
  var el = document.getElementById(id);
  if (el) el.href = href;
}

function showError(msg) {
  document.getElementById('redeem-card').innerHTML =
    '<div class="error-state card">' +
      '<div style="font-size:2rem;margin-bottom:1rem;">⚠️</div>' +
      '<h2 style="margin-bottom:0.5rem;">Voucher Not Found</h2>' +
      '<p>' + msg + '</p>' +
    '</div>';
}

/* global getPluginParameter, setAnswer, html2pdf, fieldProperties */

// Scope every DOM lookup to the plug-in root so we don't collide with other
// plug-ins or form chrome that happen to use short IDs.
var pluginRoot = document.getElementById('pdf-plugin-root');

function $(selector) {
  if (!pluginRoot) return null;
  var el = pluginRoot.querySelector(selector);
  if (!el) {
    console.error('Print PDF Plugin: Missing required element: ' + selector);
    return null;
  }
  return el;
}

var errorContainer = $('#pdf-error');
var resultContainer = $('#pdf-result');
var hintContainer = $('#pdf-hint');
var readonlyNote = $('#pdf-readonly-note');
var unsupportedNote = $('#pdf-unsupported-note');
var buttonGroup = $('#pdf-button-group');
var createButton = $('#pdf-create');
var previewButton = $('#pdf-preview');
var previewModal = $('#pdf-preview-modal');
var previewContainer = $('#pdf-preview-container');
var previewTitleEl = $('#pdf-preview-title');
var closeModalBtn = $('.pdf-close-modal');
var closePreviewBtn = $('#pdf-close-preview');
var downloadFromPreviewBtn = $('#pdf-download-from-preview');

var currentPreviewUrl = null;
var lastFocusedBeforeModal = null;

var isAndroidCollect = document.body.classList.contains('android-collect');
var isIOSCollect = document.body.classList.contains('ios-collect');
var isWebCollect = document.body.classList.contains('web-collect');
// The plug-in only works on web (any browser, including SurveyCTO web forms).
// Inside Collect's Android/iOS WebViews, browser download APIs are silently
// broken and there is no reliable path to surface a PDF to the user, so we
// short-circuit with a clear message instead of pretending to work.
var isUnsupportedPlatform = isAndroidCollect || isIOSCollect;

var isReadOnly = (typeof fieldProperties !== 'undefined' && fieldProperties && fieldProperties.READONLY === true) ||
  document.body.classList.contains('is-read-only');

// --- ES5-safe helpers (older Android System WebView / iOS WKWebView) ------

function isFiniteNumber(n) {
  return typeof n === 'number' && isFinite(n) && !isNaN(n);
}

function endsWithLower(str, suffix) {
  str = String(str).toLowerCase();
  suffix = String(suffix).toLowerCase();
  return str.length >= suffix.length &&
    str.lastIndexOf(suffix) === str.length - suffix.length;
}

function attrsToArray(el) {
  var out = [];
  var attrs = el.attributes;
  for (var i = 0; i < attrs.length; i++) out.push(attrs[i]);
  return out;
}

function forEachNode(nodeList, fn) {
  for (var i = 0; i < nodeList.length; i++) fn(nodeList[i], i);
}

function isTruthyParam(val) {
  if (val === true || val === 1) return true;
  var s = String(val == null ? '' : val).toLowerCase().replace(/^\s+|\s+$/g, '');
  return s === '1' || s === 'true' || s === 'yes' || s === 'on';
}

function paramOr(key, fallback) {
  var v = getPluginParameter(key);
  if (v == null) return fallback;
  v = String(v);
  return v.length ? v : fallback;
}

// --- Validation / sanitization --------------------------------------------

function parseMargin(val, fallback) {
  var n = parseFloat(val);
  return isFiniteNumber(n) && n >= 0 && n <= 100 ? n : fallback;
}

// Strip characters that produce undefined download behavior across browsers.
function sanitizeFilename(name) {
  var cleaned = String(name == null ? '' : name).replace(/[^A-Za-z0-9._\- ]/g, '_');
  if (cleaned.length > 100) cleaned = cleaned.substring(0, 100);
  return cleaned || 'document.pdf';
}

// DOM-based HTML sanitization. The `content` parameter is form-designer-controlled,
// but we sanitize defensively so a hostile ${field} reference can't smuggle script.
// Uses a detached <div> rather than <template> for older WebView support; the div
// is never attached to the live document so <script> inside still won't execute.
function sanitizeHtml(html) {
  if (!html || typeof html !== 'string') return '';

  var holder = document.createElement('div');
  holder.innerHTML = html;

  var dangerousTags = ['script', 'iframe', 'object', 'embed', 'link', 'meta', 'base', 'form', 'input', 'button', 'textarea', 'select'];

  for (var t = 0; t < dangerousTags.length; t++) {
    var nodes = holder.querySelectorAll(dangerousTags[t]);
    for (var n = nodes.length - 1; n >= 0; n--) {
      if (nodes[n].parentNode) nodes[n].parentNode.removeChild(nodes[n]);
    }
  }

  var urlAttrs = ['href', 'src', 'action', 'formaction', 'xlink:href'];

  forEachNode(holder.querySelectorAll('*'), function(el) {
    var attrs = attrsToArray(el);
    for (var i = 0; i < attrs.length; i++) {
      var name = attrs[i].name.toLowerCase();
      var value = (attrs[i].value || '').toLowerCase();
      value = value.replace(/^\s+|\s+$/g, '');

      if (name.indexOf('on') === 0) {
        el.removeAttribute(attrs[i].name);
        continue;
      }

      for (var u = 0; u < urlAttrs.length; u++) {
        if (name === urlAttrs[u] &&
            (value.indexOf('javascript:') === 0 || value.indexOf('data:text/html') === 0)) {
          el.removeAttribute(attrs[i].name);
          break;
        }
      }
    }
  });

  return holder.innerHTML;
}

function validatePaperSize(value) {
  var allowedSizes = ['a4', 'a3', 'a5', 'letter', 'legal', 'tabloid'];
  var normalized = String(value == null ? '' : value).toLowerCase().replace(/^\s+|\s+$/g, '');
  for (var i = 0; i < allowedSizes.length; i++) {
    if (normalized === allowedSizes[i]) return normalized;
  }
  return 'a4';
}

function validateOrientation(value) {
  var normalized = String(value == null ? '' : value).toLowerCase().replace(/^\s+|\s+$/g, '');
  return normalized === 'landscape' ? 'landscape' : 'portrait';
}

// --- Parameters -----------------------------------------------------------

var rawContent = getPluginParameter('content');
var content = sanitizeHtml(rawContent);
var marginslr = parseMargin(getPluginParameter('marginslr'), 10);
var marginstb = parseMargin(getPluginParameter('marginstb'), 15);
var filename = sanitizeFilename(getPluginParameter('filename') || 'document.pdf');
var paperSize = validatePaperSize(getPluginParameter('paperSize'));
var orientation = validateOrientation(getPluginParameter('orientation'));
// Opt-in: when truthy, the plug-in restyles each <section> with a gray boxed
// look (legacy behavior). Default false — pass author HTML through unchanged.
var styleSections = isTruthyParam(getPluginParameter('styleSections'));

// Localization — optional overrides for every user-facing string.
var labels = {
  preview: paramOr('previewLabel', 'Preview'),
  download: paramOr('downloadLabel', 'Download'),
  close: paramOr('closeLabel', 'Close'),
  previewTitle: paramOr('previewTitle', 'PDF Preview'),
  generating: paramOr('generatingLabel', 'Generating…'),
  preparing: paramOr('preparingLabel', 'Preparing preview…'),
  readonly: paramOr('readonlyLabel', 'This field is read-only — PDF generation is disabled.'),
  hint: paramOr('hintLabel', 'Use Preview to check formatting before downloading.'),
  unsupported: paramOr('unsupportedPlatformLabel', 'PDF generation is not supported inside SurveyCTO Collect. Please open this form in a web browser to download the PDF.'),
  previewTooltip: paramOr('previewTooltip', 'Preview the PDF before downloading'),
  downloadTooltip: paramOr('downloadTooltip', 'Generate and download the PDF'),
  closeAriaLabel: paramOr('closeAriaLabel', 'Close preview'),
  actionsAriaLabel: paramOr('actionsAriaLabel', 'PDF actions')
};

if (!endsWithLower(filename, '.pdf')) {
  filename += '.pdf';
}

// --- Wire up labels & static UI text -------------------------------------

function setButtonLabel(btn, text) {
  if (!btn) return;
  var labelEl = btn.querySelector('.pdf-btn-label');
  if (labelEl) labelEl.textContent = text;
  btn.setAttribute('data-default-label', text);
}

setButtonLabel(previewButton, labels.preview);
setButtonLabel(createButton, labels.download);
setButtonLabel(downloadFromPreviewBtn, labels.download);
if (previewButton) previewButton.setAttribute('title', labels.previewTooltip);
if (createButton) createButton.setAttribute('title', labels.downloadTooltip);
if (closeModalBtn) closeModalBtn.setAttribute('aria-label', labels.closeAriaLabel);
if (buttonGroup) buttonGroup.setAttribute('aria-label', labels.actionsAriaLabel);
if (closePreviewBtn) closePreviewBtn.textContent = labels.close;
if (previewTitleEl) previewTitleEl.textContent = labels.previewTitle;
if (hintContainer) hintContainer.textContent = labels.hint;
if (readonlyNote) {
  readonlyNote.textContent = labels.readonly;
  readonlyNote.hidden = !isReadOnly || isUnsupportedPlatform;
}
if (unsupportedNote) {
  unsupportedNote.textContent = labels.unsupported;
  unsupportedNote.hidden = !isUnsupportedPlatform;
}
if (hintContainer && (isReadOnly || isUnsupportedPlatform)) hintContainer.hidden = true;

// --- Audit log via setAnswer ---------------------------------------------
//
// Append-style: read the field's current answer, append a timestamped line per
// attempt, write the whole thing back. Useful when a form needs to know
// whether a respondent actually downloaded the generated PDF.

var currentAnswer = (typeof fieldProperties !== 'undefined' && fieldProperties && fieldProperties.CURRENT_ANSWER) || '';

function timestamp() {
  try { return new Date().toLocaleString(); } catch (e) { return new Date().toISOString(); }
}

function logAttempt(outcome, detail) {
  var line = '[' + timestamp() + '] ' + filename + ' — ' + outcome;
  if (detail) line += ' (' + String(detail).replace(/\s+/g, ' ').substring(0, 200) + ')';
  line += '\n';
  currentAnswer += line;
  if (typeof setAnswer === 'function') setAnswer(currentAnswer);
}

// --- Status / busy helpers ------------------------------------------------

function setStatus(el, text) {
  if (!el) return;
  if (text) {
    el.textContent = text;
    el.hidden = false;
    if (hintContainer) hintContainer.hidden = true;
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

function clearStatuses() {
  setStatus(errorContainer, '');
  setStatus(resultContainer, '');
  if (hintContainer && !isReadOnly && !isUnsupportedPlatform) hintContainer.hidden = false;
}

// `activeButton` = the button that triggered the work (null when idle).
// `busyLabel` = the temporary label to show on the active button while busy.
function setBusy(activeButton, busyLabel) {
  var anyBusy = !!activeButton;
  var allButtons = [createButton, previewButton, downloadFromPreviewBtn];

  if (pluginRoot) {
    if (anyBusy) {
      pluginRoot.setAttribute('aria-busy', 'true');
    } else {
      pluginRoot.removeAttribute('aria-busy');
    }
  }

  for (var i = 0; i < allButtons.length; i++) {
    var btn = allButtons[i];
    if (!btn) continue;
    btn.disabled = anyBusy || isReadOnly || isUnsupportedPlatform;
    var isActive = anyBusy && btn === activeButton;
    btn.setAttribute('aria-busy', isActive ? 'true' : 'false');
    var labelEl = btn.querySelector('.pdf-btn-label');
    if (!labelEl) continue;
    var defaultText = btn.getAttribute('data-default-label');
    if (isActive && busyLabel) {
      labelEl.textContent = busyLabel;
    } else if (defaultText != null) {
      labelEl.textContent = defaultText;
    }
  }
}

function prepareContentForPDF(htmlContent) {
  var wrapper = document.createElement('div');
  wrapper.innerHTML = htmlContent;

  // Always tag the outer container so the @page / pdf-content-container rules
  // below apply, but only mutate inner styles when the caller opts in.
  var mainContainer = wrapper.querySelector('div[style*="box-shadow"]') || wrapper.firstElementChild;
  if (mainContainer) {
    mainContainer.className = (mainContainer.className ? mainContainer.className + ' ' : '') + 'pdf-content-container';
  }

  if (styleSections) {
    if (mainContainer) {
      var currentStyle = mainContainer.getAttribute('style') || '';
      currentStyle = currentStyle
        .replace(/border\s*:[^;]+;/gi, '')
        .replace(/box-shadow\s*:[^;]+;/gi, '')
        .replace(/background-color\s*:[^;]+;/gi, '');
      if (currentStyle.indexOf('padding') === -1) {
        currentStyle += 'padding: 0;';
      }
      mainContainer.setAttribute('style', currentStyle);
    }

    var sections = wrapper.querySelectorAll('section');
    forEachNode(sections, function(section, index) {
      section.style.backgroundColor = '#f9f9f9';
      section.style.border = '1px solid #ddd';
      section.style.padding = '20px';
      section.style.marginBottom = (index < sections.length - 1) ? '30px' : '25px';
      section.style.borderRadius = '4px';
      section.style.pageBreakInside = 'avoid';
      section.style.breakInside = 'avoid';
    });
  }

  var style = document.createElement('style');
  var css = '@page { margin: ' + marginstb + 'mm ' + marginslr + 'mm; background-color: white; }\n' +
    '.pdf-content-container { padding: 0; margin: 0; }\n';
  if (styleSections) {
    css +=
      '.pdf-content-container section { background-color: #f9f9f9 !important; border: 1px solid #ddd !important; padding: 20px !important; margin-bottom: 25px !important; border-radius: 4px; page-break-inside: avoid; break-inside: avoid; display: block; }\n' +
      '.pdf-content-container section:last-child { margin-bottom: 0 !important; }\n' +
      '.pdf-content-container h4 { margin-top: 0; margin-bottom: 15px; page-break-after: avoid; break-after: avoid; }\n' +
      '.pdf-content-container section > div { page-break-inside: avoid; break-inside: avoid; }';
  }
  style.appendChild(document.createTextNode(css));
  wrapper.insertBefore(style, wrapper.firstChild);

  return wrapper;
}

var opt = {
  margin: [marginstb, marginslr, marginstb, marginslr],
  filename: filename,
  jsPDF: {
    format: paperSize,
    orientation: orientation,
    unit: 'mm',
    compress: true
  },
  html2canvas: {
    scale: 2,
    useCORS: true,
    letterRendering: true
  },
  pagebreak: {
    mode: ['css', 'legacy'],
    avoid: ['tr', 'td', 'div[style*="margin-bottom"]']
  }
};

function isInteractive() {
  return !isReadOnly && !isUnsupportedPlatform;
}

if (createButton) {
  createButton.disabled = !isInteractive();
  createButton.addEventListener('click', function() {
    if (!isInteractive()) return;
    generatePDF(true, createButton);
  });
}

if (previewButton) {
  previewButton.disabled = !isInteractive();
  previewButton.addEventListener('click', function() {
    if (!isInteractive()) return;
    generatePDF(false, previewButton);
  });
}

if (closeModalBtn) closeModalBtn.addEventListener('click', closePreview);
if (closePreviewBtn) closePreviewBtn.addEventListener('click', closePreview);

if (downloadFromPreviewBtn) {
  downloadFromPreviewBtn.disabled = !isInteractive();
  downloadFromPreviewBtn.addEventListener('click', function() {
    if (!isInteractive()) return;
    generatePDF(true, downloadFromPreviewBtn);
  });
}

// --- Modal & focus management --------------------------------------------

function getFocusableInModal() {
  if (!previewModal) return [];
  var sel = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  var nodes = previewModal.querySelectorAll(sel);
  var out = [];
  for (var i = 0; i < nodes.length; i++) {
    var el = nodes[i];
    if (el.offsetParent !== null || el === document.activeElement) out.push(el);
  }
  return out;
}

function onModalBackgroundClick(event) {
  if (event.target === previewModal) closePreview();
}

function onModalKeydown(event) {
  if (event.key === 'Escape' || event.keyCode === 27) {
    event.preventDefault();
    closePreview();
    return;
  }
  if (event.key === 'Tab' || event.keyCode === 9) {
    var focusable = getFocusableInModal();
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    var active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || !previewModal.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (active === last || !previewModal.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }
  }
}

function openPreviewModal() {
  if (!previewModal) return;
  lastFocusedBeforeModal = document.activeElement;
  previewModal.classList.add('is-open');
  document.body.classList.add('pdf-modal-open');
  previewModal.addEventListener('click', onModalBackgroundClick);
  document.addEventListener('keydown', onModalKeydown);
  var focusable = getFocusableInModal();
  if (focusable.length) focusable[0].focus();
  else if (closeModalBtn) closeModalBtn.focus();
}

function closePreview() {
  if (previewModal) {
    previewModal.classList.remove('is-open');
    previewModal.removeEventListener('click', onModalBackgroundClick);
  }
  document.body.classList.remove('pdf-modal-open');
  document.removeEventListener('keydown', onModalKeydown);
  if (previewContainer) previewContainer.innerHTML = '';

  if (currentPreviewUrl) {
    URL.revokeObjectURL(currentPreviewUrl);
    currentPreviewUrl = null;
  }

  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
    lastFocusedBeforeModal = null;
  } else if (previewButton) {
    previewButton.focus();
  }
}

// --- Generation (web only) ----------------------------------------------

function generatePDF(isDownload, triggerButton) {
  clearStatuses();

  if (!content || !content.replace(/^\s+|\s+$/g, '')) {
    setStatus(errorContainer, 'No content available to generate a PDF.');
    console.warn('Print PDF Plugin: No content provided');
    return;
  }

  var busyLabel = isDownload ? labels.generating : labels.preparing;
  setBusy(triggerButton || (isDownload ? createButton : previewButton), busyLabel);
  console.log('Print PDF Plugin: Generating PDF...', { isDownload: isDownload, paperSize: paperSize, orientation: orientation });

  try {
    var preparedContent = prepareContentForPDF(content);

    if (isDownload) {
      html2pdf().set(opt)
        .from(preparedContent)
        .save()
        .then(function() {
          var platform = isWebCollect ? ' Check your browser\'s download location.' : '';
          setStatus(resultContainer, 'PDF downloaded successfully!' + platform);
          console.log('Print PDF Plugin: PDF downloaded successfully');
          logAttempt('downloaded');
          setBusy(null);
        })
        ['catch'](function(error) {
          logAttempt('download failed', error && error.message);
          handleError(error);
        });
    } else {
      if (previewContainer) previewContainer.innerHTML = '';
      if (currentPreviewUrl) {
        URL.revokeObjectURL(currentPreviewUrl);
        currentPreviewUrl = null;
      }

      html2pdf().set(opt)
        .from(preparedContent)
        .outputPdf('blob')
        .then(function(pdfBlob) {
          var blobUrl = URL.createObjectURL(pdfBlob);
          currentPreviewUrl = blobUrl;
          showPDFPreview(blobUrl);
        })
        ['catch'](handleError);
    }
  } catch (error) {
    handleError(error);
  }
}

function showPDFPreview(pdfUrl) {
  var iframe = document.createElement('iframe');
  iframe.title = labels.previewTitle;
  iframe.src = pdfUrl;

  if (previewContainer) previewContainer.appendChild(iframe);
  openPreviewModal();

  console.log('Print PDF Plugin: PDF preview displayed');
  setBusy(null);
}

function handleError(error) {
  var message = (error && error.message) ? error.message : String(error || 'Unknown error');
  console.error('Print PDF Plugin: Error -', message, error);
  setStatus(errorContainer, 'Error generating PDF: ' + message + '. Please try again.');
  setBusy(null);
}

// --- Required and optional SurveyCTO plug-in API hooks --------------------

window.clearAnswer = function() {
  clearStatuses();
  if (previewModal && previewModal.classList.contains('is-open')) {
    closePreview();
  }
};

window.setFocus = function() {
  if (!isInteractive()) return;
  if (previewButton) {
    previewButton.focus();
  } else if (createButton) {
    createButton.focus();
  }
};

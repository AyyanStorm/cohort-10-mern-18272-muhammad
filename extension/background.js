const DEFAULT_API = 'http://169.58.108.61:8100';

async function settings() {
  const stored = await chrome.storage.local.get({ apiUrl: DEFAULT_API, token: '' });
  return { apiUrl: String(stored.apiUrl || DEFAULT_API).replace(/\/$/, ''), token: String(stored.token || '') };
}

async function sendCapture(payload) {
  const { apiUrl, token } = await settings();
  if (!token) throw new Error('Add a capture token in MemoSpace Clipper options first.');
  const response = await fetch(`${apiUrl}/api/capture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error?.message || `Capture failed (${response.status})`);
  return body.data;
}

function extractInPage() {
  const meta = (name) => document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.content || '';
  const selection = String(window.getSelection()?.toString() || '').trim();
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, iframe, svg, canvas, nav, footer, header, aside, form, button').forEach((node) => node.remove());
  const articleText = String(clone.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 200000);
  const articleHtml = String(clone.innerHTML || '').slice(0, 400000);
  const images = Array.from(document.images).slice(0, 20).map((image) => ({ src: image.currentSrc || image.src, alt: image.alt || '' })).filter((image) => image.src);
  return {
    title: document.title || location.href,
    url: location.href,
    selection,
    text: articleText,
    html: articleHtml,
    metadata: {
      description: meta('description') || meta('og:description'),
      siteName: meta('og:site_name') || location.hostname,
      author: meta('author') || meta('article:author'),
      image: meta('og:image'),
      favicon: document.querySelector('link[rel~="icon"]')?.href || '',
      images,
      capturedAt: new Date().toISOString(),
    },
  };
}

function buildPayload(type, page, extra = {}) {
  const isYoutube = /(?:youtube\.com\/watch|youtu\.be\/)/i.test(page.url);
  const resolvedType = type === 'page' && isYoutube ? 'youtube' : type;
  const isSelection = resolvedType === 'selection';
  return {
    type: resolvedType,
    title: resolvedType === 'selection' && page.selection ? `${page.title} — selection` : page.title,
    url: page.url,
    selection: isSelection ? page.selection : '',
    excerpt: isSelection ? page.selection : page.metadata.description || '',
    text: isSelection ? page.selection : page.text,
    content: isSelection ? '' : page.html,
    metadata: page.metadata,
    destination: resolvedType === 'screenshot' ? 'note' : (extra.destination || 'inbox'),
    source: 'extension',
    image_data: extra.image_data || null,
  };
}

async function captureFromTab(tab, type, extra = {}) {
  const [{ result: page }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractInPage });
  const payload = buildPayload(type, page, extra);
  await sendCapture(payload);
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'memospace-selection', title: 'Save selection to MemoSpace', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'memospace-page', title: 'Save page to MemoSpace', contexts: ['page'] });
    chrome.contextMenus.create({ id: 'memospace-screenshot', title: 'Capture screenshot to MemoSpace', contexts: ['page'] });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;
  try {
    if (info.menuItemId === 'memospace-selection') {
      await captureFromTab(tab, 'selection', { destination: 'inbox' });
    } else if (info.menuItemId === 'memospace-page') {
      await captureFromTab(tab, 'page', { destination: 'inbox' });
    } else if (info.menuItemId === 'memospace-screenshot') {
      const imageData = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      await captureFromTab(tab, 'screenshot', { destination: 'note', image_data: imageData });
    }
  } catch (error) {
    console.error('MemoSpace capture failed', error);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'MEMOSPACE_CAPTURE') {
    sendCapture(message.payload).then((data) => sendResponse({ ok: true, data })).catch((error) => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === 'MEMOSPACE_EXTRACT') {
    extractInPage();
    return false;
  }
  return false;
});

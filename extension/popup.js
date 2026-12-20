const DEFAULT_API = 'http://169.58.108.61:8100';

function extractInPage() {
  const meta = (name) => document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.content || '';
  const selection = String(window.getSelection()?.toString() || '').trim();
  const clone = document.body.cloneNode(true);
  clone.querySelectorAll('script, style, noscript, iframe, svg, canvas, nav, footer, header, aside, form, button').forEach((node) => node.remove());
  const text = String(clone.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 200000);
  const html = String(clone.innerHTML || '').slice(0, 400000);
  const images = Array.from(document.images).slice(0, 20).map((image) => ({ src: image.currentSrc || image.src, alt: image.alt || '' })).filter((image) => image.src);
  return {
    title: document.title || location.href,
    url: location.href,
    selection,
    text,
    html,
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

let activeTab = null;
let page = null;

async function init() {
  const status = document.getElementById('status');
  const typeSelect = document.getElementById('capture-type');
  const destSelect = document.getElementById('destination');
  const selectionPreview = document.getElementById('selection-preview');
  const { apiUrl = DEFAULT_API, token = '' } = await chrome.storage.local.get({ apiUrl: DEFAULT_API, token: '' });
  document.getElementById('token-state').textContent = token ? 'Token saved' : 'No token';
  document.getElementById('options-link').addEventListener('click', (event) => { event.preventDefault(); chrome.runtime.openOptionsPage(); });
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab;
  if (!tab?.id) { status.textContent = 'No active tab.'; return; }
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractInPage });
    page = result;
    document.getElementById('page-title').textContent = page.title;
    document.getElementById('page-url').textContent = page.url;
    if (page.selection) {
      selectionPreview.textContent = page.selection.slice(0, 400);
      selectionPreview.classList.add('show');
      typeSelect.value = 'selection';
    }
    if (/(?:youtube\.com\/watch|youtu\.be\/)/i.test(page.url)) typeSelect.value = 'youtube';
  } catch (error) {
    status.textContent = 'Cannot read this page (browser-protected pages are not available).';
    status.className = 'error';
  }

  typeSelect.addEventListener('change', () => {
    if (typeSelect.value === 'screenshot') { destSelect.value = 'note'; destSelect.disabled = true; }
    else destSelect.disabled = false;
  });

  document.getElementById('save-btn').addEventListener('click', async () => {
    const button = document.getElementById('save-btn');
    if (!page) return;
    const captureType = typeSelect.value;
    const destination = typeSelect.value === 'screenshot' ? 'note' : destSelect.value;
    button.disabled = true;
    status.textContent = 'Saving…';
    status.className = '';
    try {
      const payload = {
        type: captureType,
        title: captureType === 'selection' && page.selection ? `${page.title} — selection` : page.title,
        url: page.url,
        selection: captureType === 'selection' ? page.selection : '',
        excerpt: captureType === 'selection' ? page.selection : page.metadata.description || '',
        text: captureType === 'selection' ? page.selection : page.text,
        content: captureType === 'selection' ? '' : page.html,
        metadata: page.metadata,
        destination,
        source: 'extension',
        image_data: null,
      };
      if (captureType === 'screenshot') {
        payload.image_data = await chrome.tabs.captureVisibleTab(activeTab.windowId, { format: 'png' });
      }
      const result = await chrome.runtime.sendMessage({ type: 'MEMOSPACE_CAPTURE', payload });
      if (!result?.ok) throw new Error(result?.error || 'Capture failed');
      status.textContent = destination === 'note' ? 'Saved to a new note.' : 'Saved to Universal Inbox.';
      status.className = 'ok';
    } catch (error) {
      status.textContent = error.message || 'Capture failed.';
      status.className = 'error';
    } finally {
      button.disabled = false;
    }
  });
}

init();

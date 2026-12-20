const DEFAULT_API = 'http://169.58.108.61:8100';

async function load() {
  const { apiUrl = DEFAULT_API, token = '' } = await chrome.storage.local.get({ apiUrl: DEFAULT_API, token: '' });
  document.getElementById('api-url').value = apiUrl;
  document.getElementById('api-token').value = token;
}

document.getElementById('options-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const apiUrl = document.getElementById('api-url').value.trim().replace(/\/$/, '');
  const token = document.getElementById('api-token').value.trim();
  const status = document.getElementById('status');
  try {
    if (!/^https?:\/\//i.test(apiUrl)) throw new Error('API URL must start with http:// or https://');
    if (!/^ms_cap_/.test(token)) throw new Error('That does not look like a MemoSpace capture token');
    await chrome.storage.local.set({ apiUrl, token });
    status.textContent = 'Saved. You can close this tab.';
    status.className = 'ok';
  } catch (error) {
    status.textContent = error.message;
    status.className = 'error';
  }
});

load();

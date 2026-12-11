const DEFAULT_SETTINGS = {
  enabled: true,
  blurMedia: true,
  hoverPeek: true,
  externalPrefix: true,
  disguiseTab: true,
  accountEmail: 'work@company.com.tw',
  recipientName: '目前使用者',
  tabTitle: '郵件 - Outlook',
  theme: 'outlook'
};

const BOOL_KEYS = ['enabled', 'blurMedia', 'hoverPeek', 'externalPrefix', 'disguiseTab'];
const TEXT_KEYS = ['accountEmail', 'recipientName', 'tabTitle'];

async function getActiveThreadsTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return null;
  if (/^https:\/\/(www\.)?threads\.(com|net)\//i.test(tab.url)) {
    return tab;
  }
  return null;
}

async function notifyThreadsTabs(patch) {
  const tabs = await chrome.tabs.query({
    url: [
      'https://www.threads.com/*',
      'https://threads.com/*',
      'https://www.threads.net/*',
      'https://threads.net/*'
    ]
  });
  for (const t of tabs) {
    if (t.id) {
      chrome.tabs.sendMessage(t.id, { type: 'SETTINGS_UPDATED', settings: patch }).catch(() => {});
    }
  }
}

async function initPopup() {
  const response = await chrome.runtime.sendMessage({ type: 'GET_SETTINGS' });
  if (!response?.ok) throw new Error('Settings initialization failed');
  const stored = response.settings;
  const settings = { ...DEFAULT_SETTINGS, ...stored };

  for (const k of BOOL_KEYS) {
    const el = document.getElementById(`opt-${k}`);
    if (!el) continue;
    el.checked = Boolean(settings[k]);
    el.addEventListener('change', async () => {
      const patch = { [k]: el.checked };
      await chrome.storage.local.set(patch);
      await notifyThreadsTabs(patch);
    });
  }

  const themeEl = document.getElementById('opt-theme');
  if (themeEl) {
    themeEl.value = settings.theme === 'gmail' ? 'gmail' : 'outlook';
    themeEl.addEventListener('change', async () => {
      const patch = { theme: themeEl.value };
      await chrome.storage.local.set(patch);
      await notifyThreadsTabs(patch);
    });
  }

  for (const k of TEXT_KEYS) {
    let debounceTimer = null;
    const el = document.getElementById(`opt-${k}`);
    if (!el) continue;
    el.value = settings[k] || DEFAULT_SETTINGS[k];
    el.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(async () => {
        const val = el.value.trim() || DEFAULT_SETTINGS[k];
        const patch = { [k]: val };
        await chrome.storage.local.set(patch);
        await notifyThreadsTabs(patch);
      }, 250);
    });
  }

  const statusEl = document.getElementById('status-text');
  const bossBtn = document.getElementById('btn-boss');
  const activeTab = await getActiveThreadsTab();

  if (activeTab?.id) {
    try {
      const res = await chrome.tabs.sendMessage(activeTab.id, { type: 'GET_STATUS' });
      statusEl.textContent = res?.enabled
        ? `運作中 · 已同步 ${res.postCount || 0} 則貼文`
        : '目前為原版 Threads 介面';
    } catch (_) {
      statusEl.textContent = '請重新整理 Threads 分頁以啟用';
    }
  } else {
    statusEl.textContent = '請前往 threads.com 分頁使用';
  }

  bossBtn.addEventListener('click', async () => {
    const tab = await getActiveThreadsTab();
    if (!tab?.id) {
      statusEl.textContent = '目前分頁不是 Threads';
      return;
    }
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_BOSS_MODE' });
      statusEl.textContent = res?.bossMode ? '🛡️ 老闆鍵已啟用' : '已返回郵件同步檢視';
      document.getElementById('opt-enabled').checked = true;
    } catch (_) {
      statusEl.textContent = '請重新整理 Threads 分頁';
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initPopup().catch(() => {
    document.getElementById('status-text').textContent = '設定讀取失敗，請重新載入擴充套件';
  });
});

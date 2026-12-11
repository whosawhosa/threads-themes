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

// Migrate once in the service worker, so all extension views await the same operation.
const MIGRATION_KEY = 'settingsLocalV1';
let migration;
function initializeSettings() {
  if (!migration) {
    migration = (async () => {
      const keys = Object.keys(DEFAULT_SETTINGS);
      const existing = await chrome.storage.local.get([...keys, MIGRATION_KEY]);
      if (!existing[MIGRATION_KEY]) {
        const legacy = await chrome.storage.sync.get(keys);
        await chrome.storage.local.set({ ...DEFAULT_SETTINGS, ...legacy, ...existing, [MIGRATION_KEY]: true });
      }
      // Remove the old synced settings only after the local copy is committed.
      try {
        await chrome.storage.sync.remove(keys);
      } catch (_) {
        // The local settings remain usable; retry on the next worker startup.
      }
    })().catch((error) => {
      migration = null;
      throw error;
    });
  }
  return migration;
}

chrome.runtime.onInstalled.addListener(() => {
  initializeSettings().catch((error) => console.warn('Settings migration failed:', error));
});

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'GET_SETTINGS') return;
  initializeSettings()
    .then(() => chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS)))
    .then((stored) => respond({ ok: true, settings: { ...DEFAULT_SETTINGS, ...stored } }))
    .catch(() => respond({ ok: false }));
  return true;
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-outlook-mode') return;
  await initializeSettings();
  const { enabled = true } = await chrome.storage.local.get(['enabled']);
  const nextEnabled = !enabled;
  await chrome.storage.local.set({ enabled: nextEnabled });

  const tabs = await chrome.tabs.query({
    url: [
      'https://www.threads.com/*',
      'https://threads.com/*',
      'https://www.threads.net/*',
      'https://threads.net/*'
    ]
  });
  for (const tab of tabs) {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'SETTINGS_UPDATED', settings: { enabled: nextEnabled } }).catch(() => {});
    }
  }
});

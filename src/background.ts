import { isSupportedUrl, withBranch } from './url.js';

let work = Promise.resolve();
let ruleRevision = 0;

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ('scope' in changes || 'enabled' in changes || 'lastBranch' in changes)) {
    ruleRevision++;
  }
});

function schedule(task: () => Promise<void>): void {
  work = work.then(task).catch((error: unknown) => {
    console.error('Could not apply the saved override to a matching tab.', error);
  });
}

async function applySavedOverride(tabId: number, url: string): Promise<void> {
  if (!isSupportedUrl(url)) return;
  const revision = ruleRevision;
  const { enabled, lastBranch, scope } = await chrome.storage.local.get(['enabled', 'lastBranch', 'scope']);
  if (scope !== 'all' || enabled !== true) return;
  if (typeof lastBranch !== 'string' || !lastBranch.trim()) {
    throw new Error('Branch override is enabled but no saved branch is available.');
  }
  const target = withBranch(url, lastBranch.trim());
  if (target !== url) {
    const tab = await chrome.tabs.get(tabId);
    if (revision === ruleRevision && (tab.pendingUrl ?? tab.url) === url) {
      await chrome.tabs.update(tabId, { url: target });
    }
  }
}

chrome.tabs.onCreated.addListener((tab) => {
  if (typeof tab.id !== 'number') return;
  const id = tab.id;
  const url = tab.pendingUrl ?? tab.url;
  if (url && isSupportedUrl(url)) schedule(() => applySavedOverride(id, url));
});

chrome.tabs.onUpdated.addListener((id, change) => {
  const url = change.url;
  if (url && isSupportedUrl(url)) schedule(() => applySavedOverride(id, url));
});

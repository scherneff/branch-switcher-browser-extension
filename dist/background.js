// src/url.ts
function isCanvasUrl(url) {
  if (!URL.canParse(url)) return false;
  const target = new URL(url);
  return target.hostname === "da.live" && /^\/canvas(?:\/canvas)?\/?$/.test(target.pathname);
}
function withBranch(url, branch) {
  if (branch === null) return url;
  const target = new URL(url);
  if (target.hostname !== "da.live") {
    return target.toString();
  }
  const isCanvas = /^\/canvas(?:\/canvas)?\/?$/.test(target.pathname);
  if (!isCanvas) {
    return target.toString();
  }
  target.pathname = "/canvas";
  target.searchParams.set("ref", branch);
  return target.toString();
}

// src/background.ts
var work = Promise.resolve();
var ruleRevision = 0;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && ("scope" in changes || "enabled" in changes || "lastBranch" in changes)) {
    ruleRevision++;
  }
});
function schedule(task) {
  work = work.then(task).catch((error) => {
    console.error("Could not apply the saved override to a canvas tab.", error);
  });
}
async function applySavedOverride(tabId, url) {
  if (!isCanvasUrl(url)) return;
  const revision = ruleRevision;
  const { enabled, lastBranch, scope } = await chrome.storage.local.get(["enabled", "lastBranch", "scope"]);
  if (scope !== "all" || enabled !== true) return;
  if (typeof lastBranch !== "string" || !lastBranch.trim()) {
    throw new Error("Branch override is enabled but no saved branch is available.");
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
  if (typeof tab.id !== "number") return;
  const id = tab.id;
  const url = tab.pendingUrl ?? tab.url;
  if (url && isCanvasUrl(url)) schedule(() => applySavedOverride(id, url));
});
chrome.tabs.onUpdated.addListener((id, change) => {
  const url = change.url;
  if (url && isCanvasUrl(url)) schedule(() => applySavedOverride(id, url));
});

// src/url.ts
function isCanvas(target) {
  return target.hostname === "da.live" && /^\/canvas(?:\/canvas)?\/?$/.test(target.pathname);
}
function hasAemHostname(target) {
  return (target.protocol === "https:" || target.protocol === "http:") && target.hostname.indexOf(".") <= 63 && /^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*\.aem\.(?:page|live)$/.test(target.hostname);
}
function isSupportedUrl(url) {
  if (!URL.canParse(url)) return false;
  const target = new URL(url);
  return isCanvas(target) || hasAemHostname(target);
}
function withBranch(url, branch) {
  if (branch === null) return url;
  const target = new URL(url);
  if (isCanvas(target)) {
    target.pathname = "/canvas";
    target.searchParams.set("ref", branch);
    return target.toString();
  }
  if (!hasAemHostname(target)) return url;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(branch)) {
    throw new Error("AEM requires a lowercase Git branch using letters, digits and single internal hyphens. Slashes and other characters cannot be used in AEM hostnames.");
  }
  const hostname = `${branch}${target.hostname.slice(target.hostname.indexOf("--"))}`;
  if (hostname.indexOf(".") > 63) {
    throw new Error("The AEM branch--repository--owner hostname exceeds 63 characters. Choose a shorter Git branch.");
  }
  if (hostname === target.hostname) return url;
  target.hostname = hostname;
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
    console.error("Could not apply the saved override to a matching tab.", error);
  });
}
async function applySavedOverride(tabId, url) {
  if (!isSupportedUrl(url)) return;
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
  if (url && isSupportedUrl(url)) schedule(() => applySavedOverride(id, url));
});
chrome.tabs.onUpdated.addListener((id, change) => {
  const url = change.url;
  if (url && isSupportedUrl(url)) schedule(() => applySavedOverride(id, url));
});

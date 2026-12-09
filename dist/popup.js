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

// src/github.ts
function parseGitHubProject(value) {
  const message = "Enter a public GitHub project URL such as https://github.com/owner/repository.";
  if (!URL.canParse(value.trim())) throw new Error(message);
  const target = new URL(value.trim());
  const match = target.pathname.match(/^\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)\/?$/);
  if (target.protocol !== "https:" || target.hostname !== "github.com" || target.port || target.username || target.password || !match) {
    throw new Error(message);
  }
  const owner = match[1];
  const repo = match[2].replace(/\.git$/, "");
  if (!repo || repo === "." || repo === "..") throw new Error(message);
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}
async function fetchGitHubBranches(project) {
  const branches = /* @__PURE__ */ new Set();
  for (let page = 1; ; page++) {
    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(project.owner)}/${encodeURIComponent(project.repo)}/branches?per_page=100&page=${page}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2026-03-10"
        },
        credentials: "omit",
        signal: AbortSignal.timeout(15e3)
      }
    );
    if (response.status === 404) {
      throw new Error("GitHub project not found or private. Use a public repository.");
    }
    if (response.status === 429 || response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0") {
      throw new Error("GitHub request limit reached. Try refreshing again later.");
    }
    if (!response.ok) {
      throw new Error(`Could not fetch GitHub branches (HTTP ${response.status}). Verify that the project is public.`);
    }
    const result = await response.json();
    if (!Array.isArray(result)) throw new Error("GitHub returned an invalid branch list.");
    const entries = result;
    for (const entry of entries) {
      if (typeof entry !== "object" || entry === null || !("name" in entry) || typeof entry.name !== "string" || !entry.name.trim()) {
        throw new Error("GitHub returned an invalid branch list.");
      }
      branches.add(entry.name);
    }
    const links = response.headers.get("link") ?? "";
    if (!links.split(",").some((link) => /;\s*rel="next"/.test(link))) break;
  }
  return [...branches];
}

// src/popup.ts
var form = document.querySelector("#branch-form");
var branchInput = document.querySelector("#branch");
var branchDisplayLabel = document.querySelector("#branch-label");
var branchList = document.querySelector("#branches");
var branchOptionsToggle = document.querySelector("#branch-options-toggle");
var enabledToggle = document.querySelector("#enabled");
var status = document.querySelector("#status");
var scopeSelect = document.querySelector("#scope");
var savedControls = document.querySelector("#saved-branch-controls");
var savedBranchSelect = document.querySelector("#saved-branch");
var savedNameInput = document.querySelector("#saved-branch-name");
var savedBranchRef = document.querySelector("#saved-branch-ref");
var renameButton = document.querySelector("#rename-branch");
var deleteButton = document.querySelector("#delete-branch");
var projectForm = document.querySelector("#project-form");
var projectControls = document.querySelector("#project-controls");
var projectUrlInput = document.querySelector("#project-url");
var refreshButton = document.querySelector("#refresh-project");
var projectStatus = document.querySelector("#project-status");
if (!form || !branchInput || !branchDisplayLabel || !branchList || !branchOptionsToggle || !enabledToggle || !scopeSelect || !status || !savedControls || !savedBranchSelect || !savedNameInput || !savedBranchRef || !renameButton || !deleteButton || !projectForm || !projectControls || !projectUrlInput || !refreshButton || !projectStatus) {
  throw new Error("Popup controls are missing.");
}
var scope = scopeSelect;
var input = branchInput;
var selectionLabel = branchDisplayLabel;
var picker = branchList;
var pickerToggle = branchOptionsToggle;
var savedBranches = savedBranchSelect;
var savedName = savedNameInput;
var manager = savedControls;
var rename = renameButton;
var remove = deleteButton;
var savedRef = savedBranchRef;
var projectFields = projectControls;
var projectInput = projectUrlInput;
var refresh = refreshButton;
var projectInfo = projectStatus;
var branchEntries = [];
var savedBranchWork = Promise.resolve();
var githubProject = "";
var importing = false;
var branchFilter = "";
var branchChoices = [];
var activeBranchIndex = -1;
var overrideWork = Promise.resolve();
var overrideRevision = 0;
function updateSavedBranches(task) {
  const result = savedBranchWork.then(task);
  savedBranchWork = result.catch(() => {
  });
  return result;
}
var syncManagedBranch = () => {
  const entry = branchEntries.find(({ branch }) => branch === savedBranches.value);
  savedName.value = entry?.label ?? "";
  savedRef.textContent = entry?.branch ?? "";
};
function setActiveBranch(index) {
  activeBranchIndex = index;
  branchChoices.forEach((choice, position) => {
    choice.dataset.active = String(position === index);
    choice.setAttribute("aria-selected", String(index >= 0 ? position === index : choice.value === input.value.trim()));
  });
  const active = branchChoices[index];
  if (active) input.setAttribute("aria-activedescendant", active.id);
  else input.removeAttribute("aria-activedescendant");
}
function setBranchMenu(open) {
  picker.hidden = !open;
  input.setAttribute("aria-expanded", String(open));
  pickerToggle.setAttribute("aria-expanded", String(open));
  if (!open) setActiveBranch(-1);
}
function syncBranchLabel() {
  const entry = branchEntries.find(({ branch }) => branch === input.value.trim());
  selectionLabel.textContent = entry ? `${entry.label} -` : "";
  selectionLabel.hidden = !entry;
  selectionLabel.title = entry?.label ?? "";
}
function renderBranchChoices() {
  syncBranchLabel();
  const query = branchFilter.trim().toLowerCase();
  branchChoices = branchEntries.filter(({ label, branch }) => label.toLowerCase().includes(query) || branch.toLowerCase().includes(query)).map((entry, index) => {
    const option = document.createElement("button");
    option.type = "button";
    option.id = `branch-option-${index}`;
    option.value = entry.branch;
    option.tabIndex = -1;
    const label = document.createElement("span");
    label.className = "branch-option-label";
    label.textContent = entry.label;
    const ref = document.createElement("span");
    ref.className = "branch-option-ref";
    ref.textContent = entry.branch;
    option.append(label, ref);
    option.setAttribute("aria-label", `${entry.label}, Git branch ${entry.branch}`);
    option.setAttribute("role", "option");
    option.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
    option.addEventListener("click", () => {
      input.value = entry.branch;
      syncBranchLabel();
      input.focus();
      branchFilter = "";
      setBranchMenu(false);
      applySelectedBranch();
    });
    return option;
  });
  picker.replaceChildren(...branchChoices);
  if (branchChoices.length === 0) {
    const empty = document.createElement("div");
    empty.className = "branch-empty";
    empty.textContent = "No saved matches. Type a Git branch name.";
    picker.append(empty);
  }
  setActiveBranch(-1);
}
function showBranchMenu(filter = "") {
  branchFilter = filter;
  renderBranchChoices();
  setBranchMenu(true);
}
var setStatus = (message, isError = false) => {
  status.textContent = message;
  status.dataset.error = String(isError);
};
function readBranches(value) {
  if (!Array.isArray(value)) return [];
  const items = value;
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of items) {
    let entry;
    if (typeof item === "string" && item.trim()) {
      entry = { label: item, branch: item };
    } else if (typeof item === "object" && item !== null && "label" in item && typeof item.label === "string" && item.label.trim() && "branch" in item && typeof item.branch === "string" && item.branch.trim()) {
      entry = { label: item.label, branch: item.branch };
    } else {
      continue;
    }
    if (!seen.has(entry.branch)) {
      entries.push(entry);
      seen.add(entry.branch);
    }
  }
  return entries;
}
function rememberBranch(branch) {
  return updateSavedBranches(async () => {
    const result = await chrome.storage.local.get("branches");
    const stored = readBranches(result.branches);
    const entry = stored.find((item) => item.branch === branch) ?? { label: branch, branch };
    const branches = [entry, ...stored.filter((item) => item.branch !== branch)];
    await chrome.storage.local.set({ branches });
    renderBranches(branches);
  });
}
async function importProject(value) {
  if (importing) return;
  importing = true;
  projectFields.disabled = true;
  try {
    const project = parseGitHubProject(value);
    setStatus("Importing GitHub branches. Keep this popup open.");
    const names = await fetchGitHubBranches(project);
    let added = 0;
    await updateSavedBranches(async () => {
      const result = await chrome.storage.local.get("branches");
      const branches = readBranches(result.branches);
      const existing = new Set(branches.map(({ branch }) => branch));
      for (const branch of names) {
        if (existing.has(branch)) continue;
        branches.push({ label: branch, branch });
        existing.add(branch);
        added++;
      }
      await chrome.storage.local.set({ branches, githubProject: project.url });
      renderBranches(branches);
    });
    githubProject = project.url;
    projectInput.value = project.url;
    projectInfo.textContent = `Connected: ${project.owner}/${project.repo}`;
    setStatus(`Imported ${names.length} GitHub branch${names.length === 1 ? "" : "es"} (${added} new). Open tabs unchanged.`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Could not import GitHub branches.", true);
  } finally {
    importing = false;
    projectFields.disabled = false;
    refresh.disabled = !githubProject;
  }
}
projectForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void importProject(projectInput.value);
});
refresh.addEventListener("click", () => {
  void importProject(githubProject);
});
function branchLabel(entry) {
  return entry.label === entry.branch ? entry.label : `${entry.label} (${entry.branch})`;
}
function branchOption(entry) {
  const option = document.createElement("option");
  option.value = entry.branch;
  option.textContent = branchLabel(entry);
  return option;
}
function renderBranches(branches, selected = savedBranches.value) {
  branchEntries = branches;
  renderBranchChoices();
  savedBranches.replaceChildren(...branches.map(branchOption));
  if (branches.some(({ branch }) => branch === selected)) savedBranches.value = selected;
  if (branches.length === 0) {
    const option = document.createElement("option");
    option.textContent = "No saved branches";
    option.value = "";
    savedBranches.append(option);
  }
  savedBranches.disabled = branches.length === 0;
  savedName.disabled = branches.length === 0;
  rename.disabled = branches.length === 0;
  remove.disabled = branches.length === 0;
  syncManagedBranch();
}
async function manageBranch(action) {
  const selected = savedBranches.value;
  const name = savedName.value.trim();
  if (action === "rename" && !name) {
    setStatus("Enter a label first.", true);
    savedName.focus();
    return;
  }
  manager.disabled = true;
  try {
    await updateSavedBranches(async () => {
      const result = await chrome.storage.local.get("branches");
      const stored = readBranches(result.branches);
      if (!stored.some(({ branch }) => branch === selected)) {
        renderBranches(stored);
        throw new Error("That branch is no longer saved. Select another branch.");
      }
      const branches = action === "delete" ? stored.filter(({ branch }) => branch !== selected) : stored.map((entry) => entry.branch === selected ? { ...entry, label: name } : entry);
      await chrome.storage.local.set({ branches });
      renderBranches(branches, selected);
    });
    setStatus(action === "rename" ? "Label saved. Git branch and open tabs unchanged." : "Saved branch deleted. Open tabs unchanged.");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Could not update saved branches.", true);
  } finally {
    manager.disabled = false;
  }
}
savedBranches.addEventListener("change", syncManagedBranch);
rename.addEventListener("click", () => {
  void manageBranch("rename");
});
remove.addEventListener("click", () => {
  void manageBranch("delete");
});
savedName.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    void manageBranch("rename");
  }
});
async function getMatchingTabs(scopeValue) {
  const tabs = scopeValue === "current" ? await chrome.tabs.query({ active: true, currentWindow: true }) : await chrome.tabs.query({});
  return tabs.flatMap((tab) => {
    const url = tab.pendingUrl ?? tab.url;
    return typeof tab.id === "number" && typeof url === "string" && isSupportedUrl(url) ? [{ id: tab.id, url }] : [];
  });
}
function applyBranch(branch) {
  const scopeValue = scope.value === "all" ? "all" : "current";
  const previous = overrideWork;
  const revision = ++overrideRevision;
  const result = (async () => {
    try {
      const tabs = branch === null ? [] : await getMatchingTabs(scopeValue);
      await previous;
      if (revision !== overrideRevision) return;
      if (branch === null) {
        await chrome.storage.local.set({ enabled: false, scope: scopeValue });
        setStatus("Branch override off. URLs are left unchanged.");
        return;
      }
      if (scopeValue === "current") await chrome.storage.local.set({ scope: "current" });
      if (!branch.trim()) throw new Error("Enter or select a branch first.");
      await rememberBranch(branch);
      if (revision !== overrideRevision) return;
      if (tabs.length === 0 && scopeValue === "current") {
        throw new Error("No matching DA Canvas or AEM tab is available.");
      }
      const updates = tabs.flatMap((tab) => {
        const url = withBranch(tab.url, branch);
        return url === tab.url ? [] : [{ id: tab.id, url }];
      });
      await chrome.storage.local.set({ lastBranch: branch, enabled: true, scope: scopeValue });
      if (revision !== overrideRevision) return;
      await Promise.all(updates.map((tab) => chrome.tabs.update(tab.id, { url: tab.url })));
      const message = `${branch} on for ${tabs.length} matching tab${tabs.length === 1 ? "" : "s"}.`;
      setStatus(scopeValue === "all" ? `${message} Future matching tabs follow this setting.` : message);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not update matching tabs.", true);
    }
  })();
  overrideWork = result;
  return result;
}
form.addEventListener("submit", (event) => {
  event.preventDefault();
  setBranchMenu(false);
  const branch = branchInput.value.trim();
  if (!branch) {
    setStatus("Enter a branch name first.", true);
    branchInput.focus();
    return;
  }
  enabledToggle.checked = true;
  void applyBranch(branch);
});
enabledToggle.addEventListener("change", () => {
  if (enabledToggle.checked) {
    const branch = branchInput.value.trim();
    if (!branch) {
      enabledToggle.checked = false;
      setStatus("Enter or select a branch first.", true);
      branchInput.focus();
      return;
    }
    void applyBranch(branch);
  } else {
    void applyBranch(null);
  }
});
var applySelectedBranch = () => {
  if (!enabledToggle.checked) return;
  const branch = branchInput.value.trim();
  if (branch) void applyBranch(branch);
};
pickerToggle.addEventListener("mousedown", (event) => {
  event.preventDefault();
});
pickerToggle.addEventListener("click", () => {
  input.focus();
  if (picker.hidden) showBranchMenu();
  else setBranchMenu(false);
});
selectionLabel.addEventListener("mousedown", (event) => {
  event.preventDefault();
});
selectionLabel.addEventListener("click", () => {
  input.focus();
  showBranchMenu();
});
branchInput.addEventListener("click", () => {
  showBranchMenu();
});
branchInput.addEventListener("input", () => {
  showBranchMenu(input.value);
});
branchInput.addEventListener("blur", () => {
  setBranchMenu(false);
});
branchInput.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (picker.hidden) showBranchMenu();
    if (branchChoices.length === 0) return;
    const step = event.key === "ArrowDown" ? 1 : -1;
    const index = activeBranchIndex < 0 ? step === 1 ? 0 : branchChoices.length - 1 : (activeBranchIndex + step + branchChoices.length) % branchChoices.length;
    setActiveBranch(index);
    branchChoices[index]?.scrollIntoView({ block: "nearest" });
  } else if (event.key === "Enter" && !picker.hidden && activeBranchIndex >= 0) {
    event.preventDefault();
    branchChoices[activeBranchIndex]?.click();
  } else if (event.key === "Escape" || event.key === "Tab" || event.key === "Enter") {
    if (event.key === "Escape" && !picker.hidden) event.preventDefault();
    setBranchMenu(false);
  }
});
branchInput.addEventListener("change", () => {
  const branch = branchInput.value.trim();
  if (!branch) {
    setStatus("Enter a branch name first.", true);
    return;
  }
  if (enabledToggle.checked) {
    applySelectedBranch();
  } else {
    void rememberBranch(branch).then(() => {
      setStatus("Branch saved. Override remains off.");
    }).catch((error) => {
      setStatus(error instanceof Error ? error.message : "Could not save branch.", true);
    });
  }
});
scope.addEventListener("change", () => {
  void applyBranch(enabledToggle.checked ? branchInput.value.trim() : null);
});
void chrome.storage.local.get(["branches", "lastBranch", "enabled", "scope", "githubProject"]).then((result) => {
  const branches = readBranches(result.branches);
  if (typeof result.lastBranch === "string") {
    branchInput.value = result.lastBranch;
  }
  renderBranches(branches);
  manager.disabled = false;
  enabledToggle.checked = result.enabled === true;
  if (result.scope === "all" || result.scope === "current") {
    scope.value = result.scope;
  }
  if (typeof result.githubProject === "string" && result.githubProject) {
    githubProject = result.githubProject;
    projectInput.value = githubProject;
    projectInfo.textContent = `Saved project: ${githubProject}`;
  }
  projectFields.disabled = false;
  refresh.disabled = !githubProject;
}).catch((error) => {
  setStatus(error instanceof Error ? error.message : "Could not load saved branches.", true);
});

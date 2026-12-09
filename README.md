# Branch Switch

A Chrome extension that switches Git branches in DA Canvas and AEM preview/live tab URLs.
It stores a list of recently used branches for quick selection.

Source and updates: [scherneff/branch-switcher-browser-extension](https://github.com/scherneff/branch-switcher-browser-extension).

## Download and install in Chrome

**[Download Branch Switch (ZIP)](https://github.com/scherneff/branch-switcher-browser-extension/raw/refs/heads/main/branch-switch.zip)**

This is the ready-to-install extension. No build tools or GitHub login are required.

1. Download **`branch-switch.zip`** using the link above.
2. Extract it into a permanent folder, such as **`branch-switch`**. The extracted
   folder must contain `manifest.json` directly, alongside the popup files and
   `icons/`; there is no enclosing `dist` folder in this install-only ZIP.
3. Open **`chrome://extensions`** in Google Chrome.
4. Turn on **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select that extracted **`branch-switch`** folder.
   Do not select the ZIP, `icons` or the folder above `branch-switch`.
6. Confirm **Branch Switch** is enabled. Open Chrome's Extensions menu
   (the puzzle-piece icon) and pin it if you want its **BS** button on the toolbar.

Keep the extracted folder in place; Chrome loads the extension from it.
For later updates, replace its extension files with the latest ZIP contents
and click **Reload** at `chrome://extensions`.

**Using GitHub's Code > Download ZIP instead?** That downloads the whole source
project, not the install-only ZIP linked above. After extracting the project,
load **`branch-switcher-browser-extension-main/dist`**, not the source project
root. The included `dist` folder is already built.

## Overview

The popup uses Adobe Spectrum-style native controls and bundled **BS** icons.
It prefers locally installed Adobe Clean fonts, with system font fallbacks;
no remote fonts or UI frameworks are required.

![Branch Switch popup with All tabs selected and a saved Git branch.](docs/images/branch-switch-popup.png)

With **Apply to: All tabs** and **Branch override** on, all currently open matching
DA Canvas and AEM tabs are updated, and future matching tabs and navigations automatically
follow the saved branch, even while the popup is closed. Delayed new-tab
destinations work too.

**Off means no URL changes.** Switching off leaves existing URLs as they are,
including any `ref` or AEM branch hostname already present. While off, new tabs and all navigations
are untouched, regardless of scope; changing scope or managing saved branches
does not rewrite URLs either.

With **Apply to: Current tab**, popup actions update only the currently targeted
matching tab. Automatic background rewriting is disabled: other existing tabs,
new tabs, and subsequent navigations stay untouched. Switching from All tabs to
Current tab stops the global rule without changing unrelated tabs. Other sites
are always left alone.

## Initial setup

Open a matching DA Canvas or AEM page, then click the **BS** extension button.
A fresh installation starts with **Branch override** off and **Current tab**
selected. Later openings remember the saved settings.

Choose **Current tab** for manual changes to the active matching tab only, or
**All tabs** to apply to all open matching tabs and future matching navigations.
Then either import branches from a public GitHub project as described below,
or type a Git branch name manually.

## Usage

1. Open a tab on `da.live/canvas#...`, `da.live/canvas/canvas#...`,
   or `da.live/canvas?ref=...#...` (trailing slashes are also supported),
   or an AEM URL such as `https://main--microsoft-surface--scherneff.aem.page/en-us/windows/shop-pcs/gaming-pcs`.
2. Open the extension.
3. Choose **Current tab** or **All tabs** under **Apply to**.
4. In **Git branch**, open the dropdown to choose a saved branch, or type a new Git branch name.
5. Turn **Branch override** on. DA Canvas uses `da.live/canvas?ref=<branch>#...`;
   AEM replaces the branch at the start of its hostname.
6. Turn it off to stop URL rewriting without changing existing URLs.

Changing the scope while override is on immediately applies the selected branch
to that scope. While off, changing the scope only saves the setting.

The single editable dropdown filters saved entries by label or Git branch as
you type. Click its arrow to show all saved entries. Use Up/Down and Enter to
select with the keyboard, or Escape to close the list.
Every option shows its display label above its actual Git branch in smaller
monospace text, including when both values match. Selection always uses the Git
branch; custom labels remain unchanged.
The selected entry appears side by side in the field as **label - branch**.
Only the Git branch portion is editable; label changes still use **Manage saved
branches**. Unsaved names show just the typed Git branch until saved.

When override is already on, choosing a saved branch applies it immediately to
the selected scope. When override is off, choosing one only fills the branch
field; turn override on or click **Apply branch** to use it.

Entering a new **Git branch** saves it automatically when you leave the field,
press Enter, or click **Apply branch**, even with override off or no matching tab
open. The new entry starts with a matching display label. Re-entering the same
Git branch reuses its saved entry and preserves any custom label.

To save a new ref without changing any tab, keep override off, type the ref and
leave the field. **Apply branch** explicitly turns override on and applies it;
Enter does the same unless you are choosing a highlighted dropdown option.
Manually entered refs are not checked against GitHub.

Expand **Manage saved branches**, choose an entry, and edit **Display label**
then click **Save label** (or press Enter). The Git branch shown below the list
does not change. Click **Delete** to remove the entry. Labels are trimmed and
cannot be empty. Different Git branches may share a label; the dropdown always
shows both the label and the Git branch.

Labels are only for display: selecting a labeled entry always fills and uses its
original Git branch in DA's `ref` or AEM's hostname, never the label. Managing entries leaves the main
branch field, override toggle, and open tab URLs unchanged. Applying a deleted
branch again saves it back to the list.

Existing saved names remain available as matching label/branch pairs and are
converted to the new format on the next save. A Git branch value changed by the
old rename behavior cannot be recovered automatically; enter the correct Git
branch again if needed, then delete the old entry.

## AEM preview and live URLs

Both `https://<branch>--<repo>--<owner>.aem.page/...` and the corresponding
`.aem.live` URLs are supported. Selecting `aem-20261104`, for example, changes:

```text
https://main--microsoft-surface--scherneff.aem.page/en-us/windows/shop-pcs/gaming-pcs
```

to:

```text
https://aem-20261104--microsoft-surface--scherneff.aem.page/en-us/windows/shop-pcs/gaming-pcs
```

Only the hostname's branch changes. Repository, owner, preview/live environment,
path, existing query parameters (including `ref`) and fragments are preserved.
The same scope and On/Off rules apply to both DA Canvas and AEM. **All tabs**
matches all supported projects, not just the repository configured for imports.
Custom domains, extra subdomains, `.hlx.page`/`.hlx.live`, and other hosts are
not matched.

AEM hostname refs must use lowercase letters, digits and single internal hyphens
(for example `feature-next`, not `feature/next`, `Feature-Next` or `feature_next`).
Names cannot contain `--`, and the entire `branch--repo--owner` label must fit
within 63 characters. These restrictions follow AEM's
[naming limits](https://www.aem.live/docs/limits) and
[project URL structure](https://www.aem.live/developer/anatomy-of-a-project).
Branch Switch does not guess replacements, lowercase Git refs or truncate names:
such changes could select a different branch. DA Canvas still accepts the raw
Git ref, including slashes.

If an open AEM tab cannot use the chosen ref, Apply shows an error before
changing any targeted URL or saving a new enabled rule. Choose a compatible ref.
If an incompatible ref was enabled with only DA tabs (or no matching tabs) open,
future AEM tabs are left unchanged and the background service worker logs an
error; DA behavior is unaffected. The Git branch must actually exist and be
available through AEM Code Sync; the extension does not create or deploy branches.

## Import branches from GitHub

Expand **GitHub project**, enter a public repository URL such as
`https://github.com/scherneff/microsoft-surface`, and click **Set project**
(or press Enter). This automatically fetches and saves all branch names,
including projects with more than 100 branches. Each new entry starts with a
label matching its Git branch name. Existing custom labels and manual entries
are preserved, and importing never changes the active override or open tabs.

The connected project is remembered. Click **Refresh branches** to import its
current branch names again; the popup does not fetch automatically on opening.
Refresh adds missing entries but does not delete old ones, so remove unwanted
entries through **Manage saved branches**. Changing projects also keeps saved
entries. Keep the popup open until an import finishes.
An entry deleted locally will be added again by Refresh if it still exists in
the connected repository.

Only public repositories on GitHub.com are supported; no token is needed.
GitHub's unauthenticated API request limits apply. Failed imports show an error
and leave the saved project and branches unchanged.

## Update or reload

1. Extract the new ZIP and replace the contents of the installed folder with
   its extension files, keeping the same installed folder location.
2. Open `chrome://extensions` and find **Branch Switch**.
3. Click its **Reload** button (the circular arrow).
4. Close any open Branch Switch popup and open it again.

Use Reload rather than Remove to retain the existing installation and saved
settings. Read the popup's **Branch override** and **Apply to** settings before
continuing; reloading is not a request to change existing tab URLs.

## Build and update the download

The installation, setup and usage guide is this project-root `README.md`.
It is not copied into `dist` or included in the install-only ZIP.

Download or clone the [GitHub project](https://github.com/scherneff/branch-switcher-browser-extension)
first. To build from source, you need Node.js/npm. Creating a ZIP also requires the
`zip` command, which is included with macOS and available on Linux.
Run these commands from the project root:

```bash
npm ci
npm run package
```

`npm run package` builds a clean `dist` folder, then creates
**`branch-switch.zip` in the project root**. It replaces any previous archive
rather than retaining old entries. The ZIP contains only the built extension
files, not the source, dependencies, this README or the ZIP itself.

The install-only ZIP is tracked in Git so the download link serves the committed
copy on `main`. For each update, run `npm run package`, commit the regenerated
**`branch-switch.zip`** and **`dist`** together with the related source changes,
and push `main`. Building locally alone does not update the hosted download;
no separate GitHub release is required.

To build the unpacked extension without updating the ZIP, run:

```bash
npm run build
```

To extract the install-only ZIP from the command line:

```bash
unzip branch-switch.zip -d branch-switch
```

The result includes `branch-switch/manifest.json` and `branch-switch/icons/`.
Choose **`branch-switch`** for Chrome's Load unpacked action, not `icons`,
the ZIP file or the folder above `branch-switch`.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Chrome cannot load the extension | Extract ZIPs first. Select the folder containing `manifest.json`. If your organization disables Developer mode or unpacked extensions, ask your Chrome administrator. |
| No matching tab | In Current tab mode, make a `da.live/canvas`, `da.live/canvas/canvas` or `<branch>--<repo>--<owner>.aem.page`/`.aem.live` page active before opening the popup. Custom domains and other DA paths are not supported. |
| New tabs are not rewritten | Automatic rewriting requires both **All tabs** and override **On**. Current tab is manual-only; Off intentionally changes nothing. |
| Switching Off leaves a branch in the address | This is intentional. Off stops rewriting; it does not remove existing refs, reset AEM hostnames or restore earlier URLs. |
| An AEM branch is rejected or not rewritten | Use a lowercase AEM-compatible Git ref, not its display label. Slashes and other unsupported characters are not automatically converted; the combined hostname label must fit in 63 characters. See the AEM section above. |
| The URL changes but the content does not | DA must honor `?ref=<branch>`; AEM must have that branch available through Code Sync. The extension only changes URLs; it does not fetch, deploy or inject site code. |
| GitHub import fails | Use an HTTPS repository-root URL such as `https://github.com/owner/repository`, not a `/tree/...` page. Private repositories, GitHub Enterprise, GitLab and other hosts are unsupported. Check connectivity, keep the popup open and retry later if GitHub reports a request limit. |
| A renamed label seems to use an old branch | Labels never change the underlying ref. Enter the correct Git ref as a new entry, then delete the old saved entry if needed. |
| An update is not visible | Re-run `npm run package` if building from source, then extract the new ZIP. Replace files in the original loaded folder, reload Branch Switch at `chrome://extensions`, then reopen the popup. |
| Packaging reports that `zip` is missing | Install the `zip` command for your operating system, then re-run `npm run package`. This is only required by the person creating the ZIP. |

## Permissions and data

- **Tabs / activeTab:** identify open tab URLs and update matching DA Canvas/AEM tabs
  according to the selected scope and enabled state.
- **Storage:** save branch refs, display labels, the connected project and
  override/scope settings locally in this Chrome profile.
- **Access to `https://api.github.com/*`:** fetch public repository branch names.
  Imports require no token and do not support private repositories.

The extension does not send tab URLs or saved display labels to GitHub. Import
requests identify the configured repository; GitHub's unauthenticated API limits
apply. It does not automatically refresh branches when you open the popup.

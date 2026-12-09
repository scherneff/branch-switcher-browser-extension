# Branch Switch

A Chrome extension that applies Git branch overrides to open DA Canvas tabs.
It stores a list of recently used branches for quick selection.

The popup uses Adobe Spectrum-style native controls and bundled **BS** icons.
It prefers locally installed Adobe Clean fonts, with system font fallbacks;
no remote fonts or UI frameworks are required.

With **Apply to: All tabs** and **Branch override** on, all currently open matching
DA Canvas tabs are updated, and future Canvas tabs and navigations automatically
follow the saved branch, even while the popup is closed. Delayed new-tab
destinations work too.

**Off means no URL changes.** Switching off leaves existing URLs as they are,
including any `ref` already present. While off, new tabs and all navigations
are untouched, regardless of scope; changing scope or managing saved branches
does not rewrite URLs either.

With **Apply to: Current tab**, popup actions update only the currently targeted
matching tab. Automatic background rewriting is disabled: other existing tabs,
new tabs, and subsequent navigations stay untouched. Switching from All tabs to
Current tab stops the global rule without changing unrelated tabs. Other sites
are always left alone.

## Install in Chrome

From GitHub, choose **Code > Download ZIP**, extract the download, and locate the
included `dist` folder. This folder is already built and ready to install.

1. Save the provided `dist` folder in a permanent location on your computer.
   If it arrived as a ZIP, extract it first.
2. Open `chrome://extensions` in Google Chrome.
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the `dist` folder itself, not its parent
   folder or a ZIP. The selected folder must contain `manifest.json`.
5. Confirm that **Branch Switch** appears and is enabled.
6. Open Chrome's Extensions menu (the puzzle-piece icon) and pin **Branch
   Switch** if you want its **BS** button on the toolbar.

No build tools or GitHub login are required to install the provided folder.
Keep that folder in place; Chrome loads the extension from it.

## Initial setup

Open a matching DA Canvas page, then click the **BS** extension button.
A fresh installation starts with **Branch override** off and **Current tab**
selected. Later openings remember the saved settings.

Choose **Current tab** for manual changes to the active Canvas tab only, or
**All tabs** to apply to all open matching tabs and future Canvas navigations.
Then either import branches from a public GitHub project as described below,
or type a Git branch name manually.

## Usage

1. Open a tab on `da.live/canvas#...`, `da.live/canvas/canvas#...`,
   or `da.live/canvas?ref=...#...` (trailing slashes are also supported).
2. Open the extension.
3. Choose **Current tab** or **All tabs** under **Apply to**.
4. In **Git branch**, open the dropdown to choose a saved branch, or type a new Git branch name.
5. Turn **Branch override** on to rewrite matching tabs to `da.live/canvas?ref=<branch>#...`.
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
press Enter, or click **Apply branch**, even with override off or no Canvas tab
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
original Git branch in `ref`, never the label. Managing entries leaves the main
branch field, override toggle, and open tab URLs unchanged. Applying a deleted
branch again saves it back to the list.

Existing saved names remain available as matching label/branch pairs and are
converted to the new format on the next save. A Git branch value changed by the
old rename behavior cannot be recovered automatically; enter the correct Git
branch again if needed, then delete the old entry.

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

1. Replace the contents of the installed folder with the new provided files,
   keeping the same folder location.
2. Open `chrome://extensions` and find **Branch Switch**.
3. Click its **Reload** button (the circular arrow).
4. Close any open Branch Switch popup and open it again.

Use Reload rather than Remove to retain the existing installation and saved
settings. Read the popup's **Branch override** and **Apply to** settings before
continuing; reloading is not a request to change existing tab URLs.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Chrome cannot load the extension | Extract ZIPs first. Select the folder containing `manifest.json`. If your organization disables Developer mode or unpacked extensions, ask your Chrome administrator. |
| No matching Canvas tab | In Current tab mode, make the `da.live/canvas` or `da.live/canvas/canvas` page active before opening the popup. Other hosts and DA paths are not supported. |
| New tabs are not rewritten | Automatic rewriting requires both **All tabs** and override **On**. Current tab is manual-only; Off intentionally changes nothing. |
| Switching Off leaves `ref` in the address | This is intentional. Off stops rewriting; it does not remove existing refs or restore earlier URLs. |
| The URL changes but the content does not | The destination site must honor `?ref=<branch>`, and the actual Git ref must exist. The extension only changes URLs; it does not fetch or inject site code. |
| GitHub import fails | Use an HTTPS repository-root URL such as `https://github.com/owner/repository`, not a `/tree/...` page. Private repositories, GitHub Enterprise, GitLab and other hosts are unsupported. Check connectivity, keep the popup open and retry later if GitHub reports a request limit. |
| A renamed label seems to use an old branch | Labels never change the underlying ref. Enter the correct Git ref as a new entry, then delete the old saved entry if needed. |
| An update is not visible | Replace files in the original loaded folder, reload Branch Switch at `chrome://extensions`, then reopen the popup. |

## Permissions and data

- **Tabs / activeTab:** identify open tab URLs and update matching Canvas tabs
  according to the selected scope and enabled state.
- **Storage:** save branch refs, display labels, the connected project and
  override/scope settings locally in this Chrome profile.
- **Access to `https://api.github.com/*`:** fetch public repository branch names.
  Imports require no token and do not support private repositories.

The extension does not send tab URLs or saved display labels to GitHub. Import
requests identify the configured repository; GitHub's unauthenticated API limits
apply. It does not automatically refresh branches when you open the popup.

## Building from source (developers)

Run `npm run build` from the project root to regenerate `dist`. The build copies
this guide to `dist/README.md` so installation and usage instructions remain
included after every rebuild. Edit the project-root `README.md`, not the
generated copy.

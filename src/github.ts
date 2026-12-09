export interface GitHubProject {
  owner: string;
  repo: string;
  url: string;
}

export function parseGitHubProject(value: string): GitHubProject {
  const message = 'Enter a public GitHub project URL such as https://github.com/owner/repository.';
  if (!URL.canParse(value.trim())) throw new Error(message);
  const target = new URL(value.trim());
  const match = target.pathname.match(/^\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)\/?$/);
  if (target.protocol !== 'https:' || target.hostname !== 'github.com'
    || target.port || target.username || target.password || !match) {
    throw new Error(message);
  }
  const owner = match[1];
  const repo = match[2].replace(/\.git$/, '');
  if (!repo || repo === '.' || repo === '..') throw new Error(message);
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

export async function fetchGitHubBranches(project: GitHubProject): Promise<string[]> {
  const branches = new Set<string>();
  for (let page = 1; ; page++) {
    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(project.owner)}/${encodeURIComponent(project.repo)}/branches?per_page=100&page=${page}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2026-03-10',
        },
        credentials: 'omit',
        signal: AbortSignal.timeout(15000),
      },
    );
    if (response.status === 404) {
      throw new Error('GitHub project not found or private. Use a public repository.');
    }
    if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
      throw new Error('GitHub request limit reached. Try refreshing again later.');
    }
    if (!response.ok) {
      throw new Error(`Could not fetch GitHub branches (HTTP ${response.status}). Verify that the project is public.`);
    }
    const result: unknown = await response.json();
    if (!Array.isArray(result)) throw new Error('GitHub returned an invalid branch list.');
    const entries: unknown[] = result;
    for (const entry of entries) {
      if (typeof entry !== 'object' || entry === null
        || !('name' in entry) || typeof entry.name !== 'string' || !entry.name.trim()) {
        throw new Error('GitHub returned an invalid branch list.');
      }
      branches.add(entry.name);
    }
    const links = response.headers.get('link') ?? '';
    if (!links.split(',').some((link) => /;\s*rel="next"/.test(link))) break;
  }
  return [...branches];
}

function isCanvas(target: URL): boolean {
  return target.hostname === 'da.live'
    && /^\/canvas(?:\/canvas)?\/?$/.test(target.pathname);
}

function hasAemHostname(target: URL): boolean {
  return (target.protocol === 'https:' || target.protocol === 'http:')
    && target.hostname.indexOf('.') <= 63
    && /^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*\.aem\.(?:page|live)$/.test(target.hostname);
}

export function isCanvasUrl(url: string): boolean {
  return URL.canParse(url) && isCanvas(new URL(url));
}

export function isSupportedUrl(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const target = new URL(url);
  return isCanvas(target) || hasAemHostname(target);
}

export function withBranch(url: string, branch: string | null): string {
  if (branch === null) return url;
  const target = new URL(url);

  if (isCanvas(target)) {
    target.pathname = '/canvas';
    target.searchParams.set('ref', branch);
    return target.toString();
  }

  if (!hasAemHostname(target)) return url;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(branch)) {
    throw new Error('AEM requires a lowercase Git branch using letters, digits and single internal hyphens. Slashes and other characters cannot be used in AEM hostnames.');
  }
  const hostname = `${branch}${target.hostname.slice(target.hostname.indexOf('--'))}`;
  if (hostname.indexOf('.') > 63) {
    throw new Error('The AEM branch--repository--owner hostname exceeds 63 characters. Choose a shorter Git branch.');
  }
  if (hostname === target.hostname) return url;
  target.hostname = hostname;

  return target.toString();
}

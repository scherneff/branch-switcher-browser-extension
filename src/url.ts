export function isCanvasUrl(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const target = new URL(url);
  return target.hostname === 'da.live'
    && /^\/canvas(?:\/canvas)?\/?$/.test(target.pathname);
}

export function withBranch(url: string, branch: string | null): string {
  if (branch === null) return url;
  const target = new URL(url);

  if (target.hostname !== 'da.live') {
    return target.toString();
  }

  const isCanvas = /^\/canvas(?:\/canvas)?\/?$/.test(target.pathname);
  if (!isCanvas) {
    return target.toString();
  }

  target.pathname = '/canvas';
  target.searchParams.set('ref', branch);

  return target.toString();
}

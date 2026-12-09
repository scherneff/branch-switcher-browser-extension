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
export {
  isCanvasUrl,
  withBranch
};

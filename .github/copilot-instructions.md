# Project Notes

- This is a Manifest V3 Chrome extension built with TypeScript and esbuild.
- Build artifacts are generated into `dist/`; load that directory as an unpacked extension.
- `src/url.ts` owns `ref` query parameter behavior. Preserve all unrelated query parameters and URL fragments.
- The extension only changes the URL. The destination site must honor `?ref=<branch>` for branch-specific content to appear.

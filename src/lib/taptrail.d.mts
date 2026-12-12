// Browser SDK vendored from TapTrail/sdk/web/taptrail.mjs.
export function createTapTrail(config: { appID: string; writeKey: string; endpoint: string }): {
  startPageViews(options: { includePath: (pathname: string) => boolean }): () => void;
  revoke(): void;
};

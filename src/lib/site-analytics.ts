import { routeFor } from '../app/routes';
import { splitLangPath } from '../i18n/path';

export function siteAnalyticsConfig(origin: string, appID?: string, writeKey?: string) {
  if (origin !== 'https://sxxw.site' || !appID || !writeKey) return;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(appID) || !/^tt_web_[\w-]{43}$/.test(writeKey)) return;
  return { appID, writeKey, endpoint: 'https://d1u4uxgoy48nj6.cloudfront.net/tapTrai/api' };
}

export function isPublicPage(pathname: string) {
  const { path } = splitLangPath(pathname);
  return path === '/index.html' || Boolean(routeFor(path));
}

// The SDK reads or creates the visitor ID synchronously. Two fresh tabs must
// finish that step in turn, without waiting for each other's network requests.
export async function withVisitorLock(start: () => void) {
  let entered = false;
  try {
    if (navigator.locks) {
      return await navigator.locks.request('sxxw:analytics:visitor', () => {
        entered = true;
        start();
      });
    }
  } catch (error) {
    if (entered) throw error;
    // Storage restrictions may also block Web Locks. Keep the SDK fallback.
  }
  start();
}

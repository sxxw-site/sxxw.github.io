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

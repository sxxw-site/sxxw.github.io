import { useEffect, useState } from 'react';
import { isPublicPage, siteAnalyticsConfig, withVisitorLock } from '../lib/site-analytics';

const config = siteAnalyticsConfig(window.location.origin, import.meta.env.VITE_TAPTRAIL_APP_ID, import.meta.env.VITE_TAPTRAIL_WRITE_KEY);
const consentKey = 'sxxw:analytics:' + config?.appID;

function pageViewsEnabled() {
  // Keep the choice of visitors who declined in the previous site version.
  try {
    return localStorage.getItem(consentKey) !== 'decline';
  } catch {
    return true;
  }
}

export default function SiteAnalytics() {
  const privacy = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (!config || privacy.globalPrivacyControl || privacy.doNotTrack === '1' || !isPublicPage(location.pathname)) return null;
  return <PageViewTracker />;
}

function PageViewTracker() {
  const [enabled, setEnabled] = useState(pageViewsEnabled);

  useEffect(() => {
    function sync() { setEnabled(pageViewsEnabled()); }
    function onStorage(event: StorageEvent) { if (event.key === consentKey || event.key === null) sync(); }
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !config) return;
    const options = config;
    let cancelled = false;
    let revoke: (() => void) | undefined;
    // Start only after this effect survives StrictMode's initial cleanup.
    void import('../lib/taptrail.mjs').then(({ createTapTrail }) => {
      if (cancelled) return;
      return withVisitorLock(() => {
        if (cancelled || !pageViewsEnabled()) return;
        const tracker = createTapTrail(options);
        revoke = tracker.revoke;
        tracker.startPageViews({ includePath: isPublicPage });
      });
    }).catch(() => { /* A blocked SDK must not interrupt the site. */ });
    return () => { cancelled = true; revoke?.(); };
  }, [enabled]);

  return null;
}

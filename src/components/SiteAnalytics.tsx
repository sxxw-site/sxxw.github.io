import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import { isPublicPage, siteAnalyticsConfig } from '../lib/site-analytics';
import '../styles/site-analytics.css';

const config = siteAnalyticsConfig(window.location.origin, import.meta.env.VITE_TAPTRAIL_APP_ID, import.meta.env.VITE_TAPTRAIL_WRITE_KEY);
const consentKey = 'sxxw:analytics:' + config?.appID;
type Choice = 'allow' | 'decline';

function savedChoice(): Choice | null {
  try {
    const choice = localStorage.getItem(consentKey);
    if (choice === 'allow' || choice === 'decline') return choice;
  } catch { /* Only remember the decision on this page. */ }
  return null;
}

export default function SiteAnalytics() {
  const privacy = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (!config || privacy.globalPrivacyControl || privacy.doNotTrack === '1' || !isPublicPage(location.pathname)) return null;
  return <Consent />;
}

function Consent() {
  const { language } = useI18n();
  const zh = language.normalizedCode.startsWith('zh') || language.normalizedCode === 'yue';
  const [choice, setChoice] = useState(savedChoice);
  const [editing, setEditing] = useState(false);
  const settings = useRef<HTMLButtonElement>(null);
  const decline = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function sync() { setChoice(savedChoice()); }
    function onStorage(event: StorageEvent) { if (event.key === consentKey || event.key === null) sync(); }
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  useEffect(() => {
    if (choice !== 'allow' || !config) return;
    const options = config;
    let cancelled = false;
    let revoke: (() => void) | undefined;
    // Start only after this effect survives StrictMode's initial cleanup.
    void import('../lib/taptrail.mjs').then(({ createTapTrail }) => {
      if (cancelled) return;
      const tracker = createTapTrail(options);
      revoke = tracker.revoke;
      tracker.startPageViews({ includePath: isPublicPage });
    }).catch(() => { /* A blocked SDK must not interrupt the site. */ });
    return () => { cancelled = true; revoke?.(); };
  }, [choice]);

  useEffect(() => { if (editing) decline.current?.focus(); }, [editing]);

  function choose(next: Choice) {
    try { localStorage.setItem(consentKey, next); } catch { /* This page only. */ }
    setChoice(next);
    if (editing) settings.current?.focus();
    setEditing(false);
  }

  const title = zh ? '网站访问统计' : 'Site analytics';
  return <>
    <div className="container analytics-settings">
      <button type="button" ref={settings} aria-expanded={!choice || editing} onClick={() => setEditing(true)}>
        {title} · {choice === 'allow' ? (zh ? '已开启' : 'On') : (zh ? '未开启' : 'Off')}
      </button>
    </div>
    {(!choice || editing) && <section className="analytics-notice" aria-label={title}>
      <div className="container">
        <p lang={zh ? 'zh-Hans' : 'en'}>{zh
          ? '允许我们在浏览器保存随机标识，并用 TapTrail 统计访问页面、来源和设备类型吗？浏览器会向 IPinfo 查询国家或地区。你可以随时在页底更改选择。'
          : 'May we save a random ID in this browser and use TapTrail to count page views, sources and device types? Your browser will ask IPinfo for your country or region. You can change this choice at the bottom of the page.'}</p>
        <div>
          <button ref={decline} type="button" className="btn-ghost" onClick={() => choose('decline')}>{zh ? '不允许' : 'Decline'}</button>
          <button type="button" className="btn-ghost" onClick={() => choose('allow')}>{zh ? '允许' : 'Allow'}</button>
        </div>
      </div>
    </section>}
  </>;
}

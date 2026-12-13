import { useEffect, useRef, useState } from 'react';
import { productNames } from '../i18n/productNames';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { useI18n } from '../i18n/I18nProvider';
import {
  FEEDBACK_GENERIC,
  buildFeedbackBody, buildFeedbackMailto, collectFeedbackDiagnostics, contactsFor, resolveFeedbackApp, resolveFeedbackStrings,
  type Contacts, type FbStrings, type FeedbackApp, type StoreEntry,
} from '../lib/feedback';
import { shareFeedbackFiles } from '../lib/feedback-share';
import '../styles/utility-pages.css';

// 输入框占位符：复用 problem 文案，去掉方括号（[问题或建议] → 问题或建议）
function placeholderFor(t: FbStrings): string { return t.problem.replace(/^[[【]+/, '').replace(/[\]】]+$/, ''); }

// 剪贴板复制：优先 async clipboard，回退 execCommand，适配 App 内 webview。
async function copyText(text: string): Promise<boolean> {
  try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    const ok = document.execCommand('copy'); document.body.removeChild(ta); return ok;
  } catch { return false; }
}

/**
 * 「意见反馈」页 /feedback/ —— 网站与 App 内 H5 共用，embed=1 时隐藏整站外壳。
 * 参考 TraceApp 原生反馈：邮件 + 官方社群（QQ 群直达 / 微信复制号并打开）+ 应用商店评价。
 * App 端打开示例：
 *   /feedback/?app=timetrails&lang=en&appv=1.2.0&build=45&os=iOS%2018&device=iPhone15,2
 *   /feedback/?app=memoria&platform=harmony&lang=zh-Hans   （鸿蒙版 → 华为应用市场评价）
 * 参数：app=memoria|timetrails|traceapp；platform=harmony 或 store=huawei 切到华为商店；
 *       lang 决定文案语言；appv/build/os/device 自动拼进邮件诊断信息。
 */
export default function FeedbackPage() {
  const { t: ui, language } = useI18n();
  const names = productNames(language.normalizedCode);
  const t = resolveFeedbackStrings(language.normalizedCode);
  const [app, setApp] = useState<FeedbackApp>(FEEDBACK_GENERIC);
  const [store, setStore] = useState<StoreEntry | undefined>(undefined);
  const [contacts, setContacts] = useState<Contacts>({});
  const [diag, setDiag] = useState('');
  const [fromApp, setFromApp] = useState(false);
  const [msg, setMsg] = useState('');
  const [rating, setRating] = useState(0);
  const [copied, setCopied] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [canShareFiles, setCanShareFiles] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const resolved = resolveFeedbackApp();
    const collected = collectFeedbackDiagnostics(t);
    setApp(resolved.app); setStore(resolved.store); setContacts(contactsFor(resolved.app));
    setDiag(collected.text); setFromApp(collected.fromApp);
    // 能力探测：系统分享是否支持「带文件」（iOS 15+/Android Chrome）。不支持则不展示附件入口，避免附件被静默丢弃。
    try {
      const probe = new File([''], 'probe.png', { type: 'image/png' });
      setCanShareFiles(typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] }));
    } catch { /* 不支持则保持 false */ }
  }, [t]);

  function onPickFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    if (picked.length) { setFiles((prev) => [...prev, ...picked]); setShareError(false); }
    event.target.value = ''; // 允许再次选择同一文件
  }
  function removeFile(idx: number) { setFiles((prev) => prev.filter((_, i) => i !== idx)); setShareError(false); }

  function showCopyResult(key: string, ok: boolean, detail: string) {
    setCopyStatus(ok ? `${t.copied}${t.colon}${detail}` : ui('support.copyError'));
    if (ok) { setCopied(key); window.setTimeout(() => setCopied((c) => (c === key ? '' : c)), 2500); }
  }

  function copyAnd(key: string, text: string, openUrl?: string) {
    copyText(text).then((ok) => {
      showCopyResult(key, ok, text);
      if (openUrl) window.setTimeout(() => { window.location.href = openUrl; }, 380);
    });
  }

  const ratingLine = rating ? `${'★'.repeat(rating)}${'☆'.repeat(5 - rating)} (${rating}/5)\n\n` : '';
  const subject = `${names[app.id]} · ${t.title}`;
  const mailto = buildFeedbackMailto(app.email, subject, t, fromApp ? diag : '', ratingLine + msg);

  // 有附件时走系统分享；失败后保留草稿与附件，由用户重试或主动选择纯邮件。
  // 注意：Web Share 无「收件人」字段，分享到邮件会新建空收件人邮件——故把反馈邮箱写进正文首行，便于用户复制/知道发往何处。
  async function shareWithFiles() {
    setShareError(false);
    setIsSharing(true);
    const recipient = `${t.emailLabel}${t.colon}${app.email}\n\n`;
    const body = recipient + buildFeedbackBody(t, fromApp ? diag : '', ratingLine + msg);
    // Web Share 无收件人字段：发送时顺手把反馈邮箱复制到剪贴板，用户可直接粘贴到「收件人」。
    // 不 await，保持在用户手势内同步发起 share（clipboard 写入已同步触发）。
    void copyText(app.email).then((ok) => {
      showCopyResult('email', ok, app.email);
    });
    const result = await shareFeedbackFiles({ files, title: subject, text: body }, navigator);
    setIsSharing(false);
    setShareError(result === 'failed');
  }
  const useShare = canShareFiles && files.length > 0;
  const hasContacts = !!((contacts.qq && contacts.qq.length) || contacts.wechat || contacts.telegram);
  const copyMark = (key: string) => (copied === key ? `✓ ${t.copied}` : ui('support.copy'));
  const optional = ui('feedback.optional');
  const openMail = ui('feedback.openMail');
  const openShare = ui('feedback.openShare');

  return <div className="utility-page utility-feedback">
    <SiteHeader active="support" />
    <main className="utility-shell" id="page-content" tabIndex={-1}>
      <header className="utility-intro">
        <p className="utility-eyebrow">{names[app.id]}</p>
        <h1 className="fb-title">{t.title}</h1>
        <p className="fb-intro">{t.intro}</p>
      </header>

      <div className="utility-feedback-grid">
        <section className="utility-compose" aria-labelledby="feedback-message-label">
          <label className="utility-field-label" id="feedback-message-label" htmlFor="feedback-message">{placeholderFor(t)}</label>
          <p className="utility-help" id="feedback-message-help">{ui('feedback.messageHelp')}</p>
          <textarea
            id="feedback-message"
            className="fb-textarea"
            value={msg}
            onChange={(event) => setMsg(event.target.value)}
            placeholder={placeholderFor(t)}
            aria-describedby="feedback-message-help"
            rows={8}
          />

          <fieldset className="utility-rating">
            <legend>{ui('feedback.rating')} <span className="utility-optional">{optional}</span></legend>
            <div className="utility-rating-row">
              <div className="fb-stars">
                {[1, 2, 3, 4, 5].map((n) => <label className={`utility-star${n <= rating ? ' on' : ''}`} key={n}>
                  <input type="radio" name="feedback-rating" value={n} checked={rating === n} aria-label={`${n}/5`} onChange={() => setRating(n)} />
                  <span aria-hidden="true">★</span>
                </label>)}
              </div>
              {rating > 0 && <button type="button" className="utility-text-button" onClick={() => setRating(0)}>{ui('feedback.clearRating')}</button>}
            </div>
          </fieldset>

          {canShareFiles && <section className="fb-attach utility-attachment" aria-labelledby="feedback-attachment-title">
            <h2 className="utility-section-title" id="feedback-attachment-title">{ui('feedback.attachments')} <span className="utility-optional">{optional}</span></h2>
            <p className="utility-help">{ui('feedback.fileHelp')}</p>
            <input ref={fileRef} type="file" accept="image/*,video/*" multiple onChange={onPickFiles} hidden />
            <button type="button" className="fb-attach-btn" onClick={() => fileRef.current?.click()}><span aria-hidden="true">＋</span>{t.attach}</button>
            {files.length > 0 && <ul className="fb-files">
              {files.map((f, i) => <li className="fb-file" key={`${f.name}-${i}`}>
                <span className="fb-file-name">{f.name}</span>
                <button type="button" className="fb-file-x" onClick={() => removeFile(i)} aria-label={`${ui('feedback.removeAttachment')}${t.colon}${f.name}`}>×</button>
              </li>)}
            </ul>}
          </section>}

          <div className="utility-send">
            <p className="utility-help" id="feedback-send-help">{useShare ? ui('feedback.shareHelp') : ui('feedback.mailHelp')}</p>
            {useShare
              ? <button type="button" className="btn-primary fb-send" onClick={shareWithFiles} disabled={isSharing} aria-busy={isSharing} aria-describedby={`feedback-send-help${shareError ? ' feedback-share-error' : ''}`}>{shareError ? ui('feedback.retry') : openShare}<span aria-hidden="true">↗</span></button>
              : <a className="btn-primary fb-send" href={mailto} aria-label={`${t.button} · ${openMail}`} aria-describedby="feedback-send-help">{openMail}<span aria-hidden="true">↗</span></a>}
            {useShare && shareError && <p className="utility-help" id="feedback-share-error" role="alert">{ui('feedback.shareError')}</p>}
            {useShare && <a className="fb-email-only" href={mailto}>{t.emailOnly}</a>}
          </div>
        </section>

        <aside className="utility-feedback-aside">
          <section className="utility-info-block" aria-labelledby="feedback-email-title">
            <h2 className="utility-section-title" id="feedback-email-title">{t.emailLabel}</h2>
            <a className="utility-email-link" href={`mailto:${app.email}`}>{app.email}</a>
            <button type="button" className="fb-copy" onClick={() => copyAnd('email', app.email)} aria-label={`${ui('support.copy')} · ${t.emailLabel}${t.colon}${app.email}`}>{copyMark('email')}</button>
          </section>
          {fromApp && diag && <section className="utility-info-block" aria-labelledby="feedback-diagnostics-title">
            <h2 className="utility-section-title" id="feedback-diagnostics-title">{t.deviceLabel}</h2>
            <p className="utility-help">{ui('feedback.diagnostics')}</p>
            <pre className="fb-diag">{diag}</pre>
          </section>}
          {store && <section className="utility-info-block utility-store-rating" aria-labelledby="feedback-store-title">
            <h2 className="utility-section-title" id="feedback-store-title">{t.rate} <span className="utility-optional">{optional}</span></h2>
            <a className="btn-ghost fb-rate" href={store.url} target="_blank" rel="noreferrer">{store === app.stores.huawei ? names.appGallery : store.name}<span aria-hidden="true">↗</span></a>
          </section>}
        </aside>
      </div>

      <p className="utility-copy-status" role="status" aria-live="polite" aria-atomic="true">{copyStatus}</p>

      {hasContacts ? <section className="fb-community" aria-labelledby="feedback-community-title">
        <h2 className="utility-section-title" id="feedback-community-title">{t.community}</h2>
        <div className="fb-chips">
          {contacts.qq?.map((g, i) => <div className="fb-chip-pair" key={g.label}>
            {g.full
              ? <span className="fb-chip fb-chip-off">{ui('support.g3.qq.name')} · {g.label} · {ui('support.groupFull')}</span>
              : g.joinUrl
                ? <a className="fb-chip" href={g.joinUrl} {...(/^https?:/.test(g.joinUrl) ? { target: '_blank', rel: 'noreferrer' } : {})}>{ui('support.g3.qq.name')} · {g.label} ↗</a>
                : <span className="fb-chip">{ui('support.g3.qq.name')} · {g.label}</span>}
            <button type="button" className="fb-copy-chip" onClick={() => copyAnd(`qq${i}`, g.link || g.label)} aria-label={`${ui('support.copyGroup')}${t.colon}${g.label}`}>{copyMark(`qq${i}`)}</button>
          </div>)}
          {contacts.wechat && <button type="button" className="fb-chip" onClick={() => copyAnd('wechat', contacts.wechat!.id, contacts.wechat!.url)}>{ui('support.g3.wechat.name')} · {contacts.wechat.id} <em>{copyMark('wechat')}</em></button>}
          {contacts.telegram && <div className="fb-chip-pair">
            <a className="fb-chip" href={contacts.telegram.url} target="_blank" rel="noreferrer">Telegram ↗</a>
            <button type="button" className="fb-copy-chip" onClick={() => copyAnd('tg', contacts.telegram!.url)} aria-label={`${ui('support.copyGroup')} · Telegram`}>{copyMark('tg')}</button>
          </div>}
        </div>
      </section> : <a className="fb-support-link" href="/support/">{t.community} →</a>}
    </main>
    <SiteFooter />
  </div>;
}

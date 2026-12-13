import { productNames } from '../i18n/productNames';
import { useI18n } from '../i18n/I18nProvider';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import { TIMETRAILS_APPSTORE_URL, resolveMigrateStrings } from '../lib/migrate';
import { timeTrailsScreenshot } from '../lib/timetrails';
import { previewImage } from '../lib/app-preview';
import '../styles/utility-pages.css';

/**
 * 独立「数据迁移」引导页 /migrate/ —— 引导「出行轨迹」用户把数据迁移到新版「足迹-时光轨迹」。
 * 网站与 App 内 H5 共用，embed=1 时隐藏整站外壳（出行轨迹「更多」里打开）。
 * App 端示例：/migrate/?from=traceapp&lang=zh-Hans&embed=1
 * 纯说明页，不读取任何用户数据；迁移动作在「足迹」App 内完成。
 */
export default function MigratePage() {
  const { t: ui, language } = useI18n();
  const names = productNames(language.normalizedCode);
  const t = resolveMigrateStrings(language.normalizedCode);

  const steps: Array<[string, string]> = [
    [t.s1t, t.s1d],
    [t.s2t, t.s2d],
    [t.s3t, t.s3d],
  ];
  return <div className="utility-page utility-migrate">
    <SiteHeader active="support" />
    <main className="utility-shell" id="page-content" tabIndex={-1}>
      <header className="utility-migrate-hero">
        <div className="utility-intro">
          <p className="utility-eyebrow">{names.traceapp} <span aria-hidden="true">→</span> {names.timetrails}</p>
          <h1 className="fb-title">{t.title}</h1>
          <p className="fb-intro">{t.intro}</p>
          <p className="utility-migrate-label">{ui('migrate.steps')}</p>
        </div>
        <div className="utility-migrate-preview">
          <img {...previewImage(timeTrailsScreenshot(language.normalizedCode === 'yue' ? 'zh-hant' : language.normalizedCode, 'overview'), '(max-width: 520px) 144px, 180px')} alt={ui('migrate.preview')} width={1320} height={2868} />
        </div>
      </header>

      <ol className="mig-steps" aria-label={ui('migrate.steps')}>
        {steps.map(([title, detail], i) => <li className="mig-step" key={title}>
          <span className="mig-num" aria-hidden="true">0{i + 1}</span>
          <div className="mig-body">
            <h2 className="mig-step-title">{title}</h2>
            <p className="mig-step-detail">{detail}</p>
            {i === 0 && <a className="btn-primary utility-migrate-download" href={TIMETRAILS_APPSTORE_URL} target="_blank" rel="noreferrer">{t.getApp}<span aria-hidden="true">↗</span></a>}
            {i === 2 && <p className="utility-folder-path"><code>{ui('migrate.path')} › <bdi>出行轨迹 › db</bdi></code></p>}
          </div>
        </li>)}
      </ol>

      <aside className="mig-notes" aria-labelledby="migration-notes-title">
        <h2 className="utility-section-title" id="migration-notes-title">{t.notesTitle}</h2>
        <ul><li>{t.noteMerge}</li><li>{t.noteLocal}</li></ul>
      </aside>
    </main>
    <SiteFooter />
  </div>;
}

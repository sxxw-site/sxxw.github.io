import { useI18n } from '../i18n/I18nProvider';
import '../styles/site-language-links.css';

/** Plain links keep both official language entrances available without JavaScript. */
export default function SiteLanguageLinks() {
  const { t } = useI18n();
  return <nav className="site-language-links" aria-label={t('ui.language')}>
    <a href="/" hrefLang="zh-Hans" lang="zh-Hans">简体中文</a>
    <a href="/en/" hrefLang="en" lang="en">English</a>
  </nav>;
}

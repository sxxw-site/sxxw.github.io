import { productNames } from '../i18n/productNames';
import timetrails from '../content/apps/timetrails.zh.json';
import traceapp from '../content/apps/traceapp.zh.json';
import memoria from '../content/apps/memoria.zh.json';
import { harborCopy, harborSection } from '../content/apps/harbor';

export type PageMeta = { title: string; description: string };
type T = (key: string) => string;

type Section = 'overview' | 'getting-started' | 'privacy' | 'terms' | 'support';
const sectionOf = (p: string): Section =>
  p.includes('/getting-started/') ? 'getting-started'
    : p.includes('/privacy/') ? 'privacy'
      : p.includes('/terms/') ? 'terms'
        : p.includes('/support/') ? 'support' : 'overview';
const productTitle = (name: string, tagline: string) => tagline.startsWith(name) ? tagline : `${name}·${tagline}`;
const seg = (s: Section) => (s === 'getting-started' ? 'start' : s);
const tab = (t: T, s: Section) => t(`app.tab.${seg(s)}`);

/**
 * 按语言字典计算页面 <title>/<description>（与各页面组件逻辑一致）。
 * 用于按语言预渲染时输出本地化元信息；覆盖主营销页，其余返回 null（回退到 routes.ts 的中文）。
 */
export function pageMeta(pathname: string, t: T, language = 'zh-hans'): PageMeta | null {
  const p = pathname;
  const names = productNames(language);
  if (p.startsWith('/apps/harbor/')) {
    const section = harborSection(p);
    return harborCopy(language, section).meta[section];
  }

  if (p === '/') return { title: t('home.meta.title'), description: t('home.meta.description') };
  if (p === '/search/') return { title: t('search.title'), description: t('search.placeholder') };
  if (p === '/apps/') return { title: t('apps.hero.title'), description: t('apps.hero.desc') };
  if (p === '/support/') return { title: t('support.hero.title'), description: t('support.hero.desc') };
  if (p === '/about/') return { title: `${t('home.nav.about')} | ${t('home.brand.en')}`, description: t('home.about.desc.0') };
  if (p === '/contact/') return { title: `${t('home.nav.contact')} | ${t('home.brand.en')}`, description: t('home.contact.hint') };

  if (p === '/apps/timetrails/gpx-preview/') {
    const chinese = language.startsWith('zh') || language === 'yue';
    return chinese
      ? { title: '轨迹文件预览｜GPX、KML、SQLite · TimeTrails', description: '在浏览器导入 GPX、KML/KMZ、SQLite 数据库、CSV、JSON、TCX 和 FIT 轨迹文件，预览路线、距离、时间与海拔。文件在本机解析，无需上传。' }
      : { title: 'Track preview (GPX, KML, SQLite) | TimeTrails', description: 'Preview GPX, KML/KMZ, SQLite, CSV, JSON, TCX and FIT routes, times and elevation in your browser. Files are processed locally without uploading.' };
  }

  if (p.startsWith('/apps/timetrails/')) {
    const s = sectionOf(p);
    const APP = s === 'privacy' || s === 'terms' ? timetrails.appName : names.timetrails;
    const sectionTitleKey = `tt.meta.${seg(s)}.title`;
    const sectionTitle = t(sectionTitleKey);
    const metaTitle = t('tt.meta.title');
    const metaDescription = t('tt.meta.description');
    return s === 'overview'
      ? {
        title: metaTitle === 'tt.meta.title' ? productTitle(APP, t('tt.tagline')) : metaTitle,
        description: metaDescription === 'tt.meta.description' ? t('tt.desc') : metaDescription,
      }
      : { title: sectionTitle === sectionTitleKey ? `${APP} ${tab(t, s)}` : sectionTitle, description: t(`tt.ui.desc.${seg(s)}`) };
  }
  if (p.startsWith('/apps/traceapp/')) {
    const s = sectionOf(p);
    const APP = s === 'privacy' || s === 'terms' ? traceapp.appName : names.traceapp;
    return s === 'overview'
      ? { title: productTitle(APP, t('trace.tagline')), description: t('trace.desc') }
      : { title: `${APP} ${tab(t, s)}`, description: t(`trace.ui.desc.${seg(s)}`) };
  }
  if (p.startsWith('/apps/memoria/')) {
    if (p === '/apps/memoria/') return { title: t('mem.ui.pc.title'), description: t('mem.ui.pc.desc') };
    const platform: 'ios' | 'harmony' = p.includes('/harmony/') ? 'harmony' : 'ios';
    const product = memoria[platform];
    const displayName = platform === 'harmony' ? names.memoriaHarmony : names.memoria;
    const name = p.includes('/privacy/') || p.includes('/terms/') ? product.displayName : displayName;
    const cp = platform === 'ios' ? 'mem.ios' : 'mem.hm';
    const s = sectionOf(p);
    return s === 'overview'
      ? { title: `${name}·${platform === 'ios' ? 'iOS' : 'HarmonyOS'}`, description: t(`${cp}.desc`) }
      : { title: `${name} ${tab(t, s)}`, description: t(`mem.ui.desc.${seg(s)}`).replace('{app}', name) };
  }

  return null;
}

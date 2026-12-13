import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider';
import '../styles/document-layout.css';

type DocumentSection = { title: string; body: string[] };

export default function DocumentLayout({ title, anchor, eyebrow, meta, intro, sections, children, contentLanguage = 'zh-Hans' }: { title: string; anchor?: string; eyebrow?: string; meta?: ReactNode; intro?: ReactNode; sections: DocumentSection[]; children?: ReactNode; contentLanguage?: string }) {
  const { t, language } = useI18n();
  const [tocOpen, setTocOpen] = useState(true);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px)');
    const update = () => setTocOpen(media.matches);
    update(); media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const sectionId = (index: number) => `${anchor ?? 'document'}-section-${index + 1}`;
  return <article id={anchor} className="document-layout">
    <header className="document-header">{eyebrow && <p className="page-eyebrow">{eyebrow}</p>}<div className="document-title-row"><h2>{title}</h2><button className="document-print" lang={language.htmlLang} dir="auto" type="button" onClick={() => window.print()}>{t('ui.printDocument')}</button></div>{meta && <div className="document-meta" lang={contentLanguage} dir="ltr">{meta}</div>}{intro && <div className="document-intro" lang={contentLanguage} dir="ltr">{typeof intro === 'string' ? <p>{intro}</p> : intro}</div>}</header>
    <div className="document-grid"><aside className="document-sidebar"><details className="document-toc" open={tocOpen} onToggle={(event) => setTocOpen(event.currentTarget.open)}><summary lang={language.htmlLang} dir="auto">{t('ui.contents')}</summary><nav lang={language.htmlLang} aria-label={t('ui.documentSections')}>{sections.map((section, index) => <a lang={contentLanguage} href={`#${sectionId(index)}`} key={index}><span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{section.title}</a>)}</nav></details></aside>
      <div className="document-body" lang={contentLanguage} dir="ltr">{sections.map((section, index) => <section id={sectionId(index)} tabIndex={-1} key={index}><h3>{section.title}</h3>{section.body.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}</section>)}{children && <div className="document-afterword">{children}</div>}</div>
    </div>
  </article>;
}

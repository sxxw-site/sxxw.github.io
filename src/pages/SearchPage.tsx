import { useEffect, useMemo, useRef, useState } from 'react';
import { productNames } from '../i18n/productNames';
import { SiteHeader, SiteFooter } from '../components/SiteChrome';
import { useI18n } from '../i18n/I18nProvider';
import { localizedSiteHref } from '../lib/site-navigation';
import { buildSiteSearchIndex, searchSiteIndex } from '../lib/site-search';
import '../styles/service-pages.css';

function queryFromUrl() {
  return typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('q') ?? '';
}

export default function SearchPage() {
  const { t, language } = useI18n();
  const names = productNames(language.normalizedCode);
  const href = (path: string) => localizedSiteHref(language.normalizedCode, path);
  const [q, setQ] = useState(queryFromUrl);
  const input = useRef<HTMLInputElement>(null);
  const query = q.trim();

  // Initialize from the URL before the first sync so an incoming q is never erased.
  // Update only q; retain language, visual style, hashes and browser history state.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    const next = `${url.pathname}${url.search}${url.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [query]);

  useEffect(() => {
    const onPopState = () => setQ(queryFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const index = useMemo(() => buildSiteSearchIndex(t, language.normalizedCode), [t, language.normalizedCode]);
  const results = useMemo(() => searchSiteIndex(index, query), [query, index]);

  const products = ['memoria', 'timetrails', 'traceapp', 'harbor'] as const;
  const browseGroups = [
    { title: t('search.group.apps'), items: [
      { path: '/apps/', label: t('nav.apps') },
      ...products.map((id) => ({ path: `/apps/${id}/`, label: names[id] })),
    ] },
    { title: t('search.group.support'), items: [
      { path: '/support/', label: t('nav.support') },
      ...products.map((id) => ({ path: `/apps/${id}/support/`, label: `${names[id]} · ${t('app.tab.support')}` })),
    ] },
    { title: t('search.group.company'), items: [
      { path: '/', label: t('home.nav.home') },
      { path: '/about/', label: t('home.nav.about') },
      { path: '/contact/', label: t('home.nav.contact') },
    ] },
  ];

  function clearQuery() { setQ(''); input.current?.focus(); }

  return <>
    <SiteHeader active="search" subtitle={t('nav.search')} />
    <main className="service-page service-search" id="page-content" tabIndex={-1}><div className="container service-container">
      <header className="service-intro service-search-intro">
        <p className="page-eyebrow">sxxw.site · {t('nav.search')}</p>
        <h1 className="page-title">{t('search.title')}</h1>
        <form className="service-search-form" role="search" onSubmit={(event) => event.preventDefault()}>
          <label className="service-search-label" htmlFor="site-search-query">{t('search.label')}</label>
          <div className="service-search-controls"><input ref={input} id="site-search-query" className="service-search-input" type="search" name="q" value={q} onChange={(event) => setQ(event.target.value)} placeholder={t('search.placeholder')} aria-describedby="site-search-hint" />
            {q && <button className="service-search-clear" type="button" onClick={clearQuery}>{t('search.clear')}<span aria-hidden="true">×</span></button>}
          </div>
          <p className="service-search-hint" id="site-search-hint">{t('search.hint')}</p>
        </form>
      </header>
      {query ? <section className="service-search-results" aria-labelledby="search-results-title" aria-live="polite">
        <div className="service-results-heading"><h2 id="search-results-title">{t('search.results')}</h2><p>{t('search.count').replace('{n}', String(results.length))}</p></div>
        {results.length > 0 ? <ul className="service-result-list">{results.map((item) => <li key={item.path}><a href={href(item.path)}>
          <div lang={item.contentLanguage} dir={item.contentLanguage ? item.contentLanguage === 'ar' ? 'rtl' : 'ltr' : undefined}><h3>{item.title}</h3><p>{item.description}</p><span className="service-result-path" dir={item.contentLanguage ? 'ltr' : undefined}>{item.path}</span></div><span className="service-result-arrow" aria-hidden="true">↗</span>
        </a></li>)}</ul> : <div className="service-search-empty"><h3>{t('search.empty')}</h3><p>{t('search.emptyHint')}</p><button className="service-action" type="button" onClick={clearQuery}>{t('search.clearAndBrowse')}<span aria-hidden="true">→</span></button></div>}
      </section> : <section className="service-search-browse" aria-labelledby="search-browse-title">
        <div className="service-results-heading"><h2 id="search-browse-title">{t('search.browse')}</h2><p>{t('search.browseHint')}</p></div>
        <div className="service-browse-groups">{browseGroups.map((group) => <div className="service-browse-group" key={group.title}><h3>{group.title}</h3><ul>{group.items.map((item) => <li key={item.path}><a href={href(item.path)}><span>{item.label}</span><span aria-hidden="true">→</span></a></li>)}</ul></div>)}</div>
      </section>}
    </div></main>
    <SiteFooter />
  </>;
}

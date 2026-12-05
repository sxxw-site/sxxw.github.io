import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { SiteFooter, SiteHeader } from '../components/SiteChrome';
import GpxMap from '../components/GpxMap';
import { useI18n } from '../i18n/I18nProvider';
import { localizedSiteHref } from '../lib/site-navigation';
import { openTrackPreview } from '../lib/track-import';
import { ALL_TRACKS, type OpenTrackPreview, type TrackElevation, type TrackPreviewSession, type TrackSelection, type TrackView } from '../lib/track-preview-types';
import '../styles/product-pages.css';
import '../styles/gpx-preview.css';

const BASE = '/apps/timetrails/';
const PREVIEW = `${BASE}gpx-preview/`;
const copy = {
  zh: {
    title: '轨迹文件预览', lead: '导入轨迹文件，在地图上查看路线、时间与海拔。无需安装应用。',
    home: '首页', apps: '应用中心', app: '足迹-时光轨迹', back: '返回 TimeTrails', guide: 'App 导入指南',
    import: '导入轨迹文件', replace: '更换轨迹文件', drop: '拖放轨迹文件到这里', formats: 'GPX · DB / SQLite · KML / KMZ · CSV · JSON / GeoJSON · TCX · FIT。无固定大小或点数上限。',
    privacy: '文件仅在浏览器本地处理，不上传或保存到网站，刷新页面即可清除。开启底图会向 OpenStreetMap 请求地图瓦片。',
    sample: '查看示例轨迹', clear: '清除轨迹', loading: '正在解析轨迹文件', loaded: '已载入', empty: '导入一份轨迹，看看走过的路', cancel: '取消导入', cancelled: '已取消导入。',
    emptyBody: '选择文件或将它拖到左侧。导入后可缩放地图、切换轨迹，并查看路线数据。',
    all: '全部轨迹', track: '显示轨迹', unnamed: '未命名轨迹', waypoints: '显示航点', points: '轨迹点', waypointCount: '航点', segments: '分段',
    distance: '轨迹距离', duration: '时间跨度', ascent: '累计爬升', elevation: '海拔范围', details: '轨迹信息',
    start: '开始时间', end: '结束时间', localTime: '时间按浏览器所在时区显示；时间跨度包含途中停留。距离按分段内的坐标估算。',
    elevationTitle: '海拔剖面', elevationEmpty: '这份轨迹没有足够的海拔信息。', elevationNote: '横轴为累计轨迹距离，纵轴为海拔（米）。断开的分段与缺失数据保留间隔。',
    noTime: '无时间信息', noElevation: '无海拔信息', noTracks: '仅包含航点', chartLabel: '轨迹海拔随距离变化', chartSampled: '海拔曲线已抽样显示，统计使用全部轨迹点。',
    skipped: '已跳过坐标无效的点：', sampleNote: '当前为演示用的合成轨迹。导入你的文件可替换示例。',
    waypointNames: '航点列表', first50: '仅列出前 50 个航点；地图显示范围见地图提示。', file: '文件',
    errorMultiple: '请一次选择一个轨迹文件。', errorFormat: '未识别出支持的轨迹格式，请选择 GPX、DB、KML/KMZ、CSV、JSON、TCX 或 FIT。',
    errorXml: '无法读取这份轨迹 XML，请检查文件是否完整并重新导出。', errorGpx: '未能识别轨迹内容，请检查文件格式后重试。',
    errorEmpty: '文件中没有有效的轨迹点、路线点或航点，请检查经纬度。', errorRead: '文件读取失败，请重新选择文件。',
    errorDatabase: '数据库无法读取。请选择完整、未加密的 SQLite 数据库文件。', errorSchema: '文件中未找到可识别的经纬度数据。请检查坐标字段，或导出 GPX 后重试。',
    errorCoordinates: '文件声明使用了当前不支持的坐标系。请导出 WGS 84 坐标的轨迹后重试。', errorArchive: '压缩包中未找到可读取的 KML，或文件已损坏。',
    errorJson: 'JSON 轨迹内容无法解析，请检查文件是否完整。', errorCsv: 'CSV 中未找到可读取的经纬度字段，或文件格式有误。', errorFit: 'FIT 活动文件无法解析，请检查文件是否完整。',
    noJs: '请启用 JavaScript，以在浏览器本地读取和预览轨迹文件。',
    controls: '文件与显示设置', collapse: '收起设置', expand: '展开设置', timeFilter: '时间筛选', from: '开始', to: '结束', apply: '应用筛选', reset: '重置筛选',
    timeZone: '按当前浏览器所在时区筛选，可留空一端。', timeInvalid: '请输入有效的开始和结束时间。', timeReversed: '开始时间不能晚于结束时间。',
    filterActive: '已筛选', filterAll: '全部时间', filterUntimed: '应用时间筛选时，不含时间信息的轨迹点和航点会被排除。',
    filterEmpty: '这个时间范围内没有轨迹点或航点。', display: '显示方式', showPoints: '显示轨迹点', showLine: '显示轨迹线', color: '轨迹颜色', defaultColor: '恢复默认颜色',
    keepVisible: '至少保留一种轨迹显示方式。', visible: '可见轨迹点',
    updating: '正在更新筛选，当前结果仍可查看。', cancelSelection: '取消筛选', selectionCancelled: '已取消筛选，保留上次结果。',
    errorSelection: '筛选更新失败，仍显示上次结果。请重试。',
  },
  en: {
    title: 'Track file preview', lead: 'Import a track to explore its route, time and elevation, right in your browser.',
    home: 'Home', apps: 'Apps', app: 'TimeTrails', back: 'Back to TimeTrails', guide: 'Import into the app',
    import: 'Choose a track file', replace: 'Choose another track', drop: 'Drop a track file here', formats: 'GPX · DB / SQLite · KML / KMZ · CSV · JSON / GeoJSON · TCX · FIT. No fixed size or point limit.',
    privacy: 'Files are processed locally and are not uploaded or saved by the site. Reload to clear. Enabling the basemap requests map tiles from OpenStreetMap.',
    sample: 'Explore a sample track', clear: 'Clear track', loading: 'Parsing track file', loaded: 'Loaded', empty: 'Import a track and see where it takes you', cancel: 'Cancel import', cancelled: 'Import cancelled.',
    emptyBody: 'Choose a file or drop it on the left. Zoom the map, switch tracks and explore your route data.',
    all: 'All tracks', track: 'Show track', unnamed: 'Unnamed track', waypoints: 'Show waypoints', points: 'Track points', waypointCount: 'Waypoints', segments: 'Segments',
    distance: 'Track distance', duration: 'Elapsed time', ascent: 'Elevation gain', elevation: 'Elevation range', details: 'Track information',
    start: 'Start time', end: 'End time', localTime: 'Times use your browser’s time zone. Elapsed time includes stops. Distance is estimated within each segment.',
    elevationTitle: 'Elevation profile', elevationEmpty: 'This track has insufficient elevation data.', elevationNote: 'Horizontal: cumulative track distance. Vertical: elevation in metres. Separate segments and missing data remain separate.',
    noTime: 'No time data', noElevation: 'No elevation data', noTracks: 'Waypoints only', chartLabel: 'Track elevation over distance', chartSampled: 'The elevation chart is sampled; statistics use every track point.',
    skipped: 'Skipped points with invalid coordinates: ', sampleNote: 'You are viewing a synthetic sample track. Import your file to replace it.',
    waypointNames: 'Waypoints', first50: 'Only the first 50 waypoints are listed; see the map for its rendering limit.', file: 'File',
    errorMultiple: 'Choose one track file at a time.', errorFormat: 'Format not recognized. Choose GPX, DB, KML/KMZ, CSV, JSON, TCX or FIT.',
    errorXml: 'This track XML could not be read. Check that the file is complete or export it again.', errorGpx: 'The track content could not be recognized. Check the format and try again.',
    errorEmpty: 'No valid track points, route points or waypoints were found. Check the coordinates.', errorRead: 'The file could not be read. Please choose it again.',
    errorDatabase: 'The database could not be read. Choose a complete, unencrypted SQLite database.', errorSchema: 'No supported latitude/longitude data was found. Check the coordinate fields or export a GPX and try again.',
    errorCoordinates: 'This file declares an unsupported coordinate system. Export a track with WGS 84 coordinates and try again.', errorArchive: 'No readable KML was found in the archive, or it is damaged.',
    errorJson: 'This JSON track could not be parsed. Check that the file is complete.', errorCsv: 'No readable latitude/longitude fields were found, or the CSV is malformed.', errorFit: 'This FIT activity could not be parsed. Check that the file is complete.',
    noJs: 'Enable JavaScript to read and preview track files locally in your browser.',
    controls: 'File and display settings', collapse: 'Hide settings', expand: 'Show settings', timeFilter: 'Time range', from: 'From', to: 'To', apply: 'Apply range', reset: 'Reset range',
    timeZone: 'Use your browser’s local time zone. Either bound can be left empty.', timeInvalid: 'Enter a valid start and end time.', timeReversed: 'The start time must not be later than the end time.',
    filterActive: 'Filtered', filterAll: 'All times', filterUntimed: 'Applying a time range excludes track points and waypoints without time data.',
    filterEmpty: 'No track points or waypoints in this time range.', display: 'Display', showPoints: 'Show track points', showLine: 'Show track lines', color: 'Track color', defaultColor: 'Reset color',
    keepVisible: 'Keep at least one track display option enabled.', visible: 'Visible track points',
    updating: 'Updating the selection. The current result is still available.', cancelSelection: 'Cancel selection', selectionCancelled: 'Selection cancelled. The previous result is unchanged.',
    errorSelection: 'The selection could not update. The previous result is still shown. Try again.',
  },
};

export default function TimeTrailsGpxPreviewPage() {
  const { language, t } = useI18n();
  const english = !language.normalizedCode.startsWith('zh') && language.normalizedCode !== 'yue';
  const c = english ? copy.en : copy.zh;
  const contentLanguage = english ? 'en' : 'zh-hans';
  const href = (path: string) => localizedSiteHref(contentLanguage, path);
  const [session, setSession] = useState<TrackPreviewSession | null>(null);
  const [view, setView] = useState<TrackView | null>(null);
  const [filename, setFilename] = useState('');
  const [pendingFilename, setPendingFilename] = useState('');
  const [selectedTrack, setSelectedTrack] = useState('all');
  const [showWaypoints, setShowWaypoints] = useState(true);
  const [sample, setSample] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [showPoints, setShowPoints] = useState(false);
  const [showLine, setShowLine] = useState(true);
  const [trackColor, setTrackColor] = useState<string | undefined>();
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [timeError, setTimeError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const importButton = useRef<HTMLButtonElement>(null);
  const applyButton = useRef<HTMLButtonElement>(null);
  const panelToggle = useRef<HTMLButtonElement>(null);
  const focusPanelAfterLoad = useRef(false);
  const activeSession = useRef<TrackPreviewSession | null>(null);
  const committedView = useRef<TrackView | null>(null);
  const desiredSelection = useRef<TrackSelection>({ ...ALL_TRACKS });
  const pendingImport = useRef<OpenTrackPreview | null>(null);
  const importRequest = useRef(0);
  const selectionRequest = useRef(0);
  useEffect(() => () => {
    importRequest.current += 1; selectionRequest.current += 1;
    pendingImport.current?.cancel(); pendingImport.current = null;
    activeSession.current?.dispose(); activeSession.current = null;
  }, []);
  useEffect(() => {
    if (!panelOpen && focusPanelAfterLoad.current) {
      focusPanelAfterLoad.current = false;
      panelToggle.current?.focus();
    }
  }, [session, panelOpen]);
  const metadata = session?.metadata;
  const timeBounds = metadata?.timeBounds ?? { start: null, end: null };
  const timeFilterActive = view !== null && (view.selection.startTime !== null || view.selection.endTime !== null);
  const number = (value: number, digits = 0) => value.toLocaleString(english ? 'en' : 'zh-CN', { maximumFractionDigits: digits });
  const date = (value: number | null) => value === null ? c.noTime : new Date(value).toLocaleString(english ? 'en' : 'zh-CN', { dateStyle: 'medium', timeStyle: 'medium' });

  function acceptSession(next: TrackPreviewSession, name: string, isSample: boolean) {
    const previous = activeSession.current;
    selectionRequest.current += 1;
    activeSession.current = next; committedView.current = next.initialView;
    desiredSelection.current = next.initialView.selection;
    previous?.dispose();
    setSession(next); setView(next.initialView); setFilename(name); setSelectedTrack('all'); setShowWaypoints(true);
    setSample(isSample); setError(''); setNotice(''); setUpdating(false); setTimeError('');
    setStartInput(localDateTime(next.metadata.timeBounds.start)); setEndInput(localDateTime(next.metadata.timeBounds.end));
    const mobile = window.matchMedia('(max-width: 820px)').matches;
    focusPanelAfterLoad.current = mobile;
    setPanelOpen(!mobile);
  }
  async function loadFiles(files: FileList | File[], isSample = false) {
    const ticket = ++importRequest.current;
    pendingImport.current?.cancel(); pendingImport.current = null;
    setLoading(false); setError(''); setNotice('');
    if (files.length !== 1) { setError(c.errorMultiple); return; }
    const file = files[0];
    setLoading(true); setImportProgress(0); setPendingFilename(file.name);
    try {
      const operation = openTrackPreview(file, progress => { if (ticket === importRequest.current) setImportProgress(progress); });
      pendingImport.current = operation;
      const next = await operation.promise;
      if (ticket !== importRequest.current || pendingImport.current !== operation) { next.dispose(); return; }
      acceptSession(next, file.name, isSample);
    } catch (failure) {
      if (ticket !== importRequest.current) return;
      const code = failure && typeof failure === 'object' && 'code' in failure ? String(failure.code) : '';
      setError(code === 'invalid-xml' ? c.errorXml : code === 'no-points' ? c.errorEmpty : code === 'unsupported-format' ? c.errorFormat
        : code === 'invalid-database' ? c.errorDatabase : code === 'unsupported-schema' ? c.errorSchema : code === 'unsupported-coordinates' ? c.errorCoordinates
          : code === 'archive-error' ? c.errorArchive : code === 'invalid-json' ? c.errorJson : code === 'invalid-csv' ? c.errorCsv : code === 'invalid-fit' ? c.errorFit : code === 'invalid-gpx' ? c.errorGpx : c.errorRead);
    } finally { if (ticket === importRequest.current) { setLoading(false); setPendingFilename(''); pendingImport.current = null; } }
  }
  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault(); setDragging(false);
    void loadFiles(event.dataTransfer.files);
  }
  function clear() {
    importRequest.current += 1; selectionRequest.current += 1;
    pendingImport.current?.cancel(); pendingImport.current = null;
    activeSession.current?.dispose(); activeSession.current = null; committedView.current = null;
    desiredSelection.current = { ...ALL_TRACKS };
    setSession(null); setView(null); setFilename(''); setPendingFilename(''); setError(''); setNotice(''); setLoading(false); setUpdating(false); setSample(false);
    setTimeError(''); setStartInput(''); setEndInput(''); setPanelOpen(true); focusPanelAfterLoad.current = false;
    importButton.current?.focus();
  }
  function cancelImport() {
    importRequest.current += 1; pendingImport.current?.cancel(); pendingImport.current = null;
    setLoading(false); setPendingFilename(''); setError(''); setNotice(c.cancelled);
    (panelOpen ? importButton.current : panelToggle.current)?.focus();
  }
  async function select(nextSelection: TrackSelection) {
    const current = activeSession.current;
    if (!current) return;
    const ticket = ++selectionRequest.current;
    current.cancelSelection();
    desiredSelection.current = nextSelection;
    setSelectedTrack(nextSelection.trackId ?? 'all'); setUpdating(true); setError(''); setNotice('');
    try {
      const next = await current.select(nextSelection);
      if (ticket !== selectionRequest.current || activeSession.current !== current) return;
      committedView.current = next; desiredSelection.current = next.selection;
      setView(next); setSelectedTrack(next.selection.trackId ?? 'all');
    } catch {
      if (ticket !== selectionRequest.current || activeSession.current !== current) return;
      desiredSelection.current = committedView.current?.selection ?? { ...ALL_TRACKS };
      setSelectedTrack(desiredSelection.current.trackId ?? 'all'); setError(c.errorSelection);
    } finally { if (ticket === selectionRequest.current && activeSession.current === current) setUpdating(false); }
  }
  function cancelSelection() {
    selectionRequest.current += 1; activeSession.current?.cancelSelection();
    desiredSelection.current = committedView.current?.selection ?? { ...ALL_TRACKS };
    setSelectedTrack(desiredSelection.current.trackId ?? 'all'); setUpdating(false); setNotice(c.selectionCancelled);
    const focusTarget = panelOpen ? (applyButton.current && !applyButton.current.disabled ? applyButton.current : importButton.current) : panelToggle.current;
    focusTarget?.focus();
  }
  function applyTimeFilter() {
    const start = startInput ? new Date(startInput).getTime() : null;
    const end = endInput ? new Date(endInput).getTime() : null;
    if ((start !== null && !Number.isFinite(start)) || (end !== null && !Number.isFinite(end))) { setTimeError(c.timeInvalid); return; }
    if (start !== null && end !== null && start > end) { setTimeError(c.timeReversed); return; }
    setTimeError('');
    void select({ trackId: desiredSelection.current.trackId, startTime: start, endTime: end });
  }
  function resetTimeFilter() {
    setTimeError(''); setStartInput(localDateTime(timeBounds.start)); setEndInput(localDateTime(timeBounds.end));
    void select({ trackId: desiredSelection.current.trackId, startTime: null, endTime: null });
  }
  function loadSample() {
    void loadFiles([new File([SAMPLE_GPX], 'timetrails-sample.gpx', { type: 'application/gpx+xml' })], true);
  }
  return <>
    <SiteHeader brand="TimeTrails" subtitle={english ? 'Track preview' : '轨迹预览'} active="apps" />
    <main id="page-content" tabIndex={-1} className={`product-page product-editorial gpx-page${session ? ' has-gpx' : ''}`} lang={english ? 'en' : 'zh-Hans'} dir="ltr">
      <div className="container product-editorial-inner">
        <nav className="breadcrumbs" aria-label={english ? 'Breadcrumb' : '当前位置'}><a href={href('/')} hrefLang={english ? 'en' : 'zh-Hans'}>{c.home}</a><span aria-hidden="true">/</span><a href={href(BASE)} hrefLang={english ? 'en' : 'zh-Hans'}>{c.app}</a><span aria-hidden="true">/</span><span aria-current="page">{c.title}</span></nav>
        <header className="gpx-heading" data-enter><div><p className="page-eyebrow">TimeTrails · TRACK PREVIEW</p><h1 className="page-title">{c.title}</h1><p className="page-lead">{c.lead}</p></div><a className="gpx-text-link" href={href(`${BASE}getting-started/#data-import`)} hrefLang={english ? 'en' : 'zh-Hans'}>{c.guide}<span aria-hidden="true"> ↗</span></a></header>
        <div className={`gpx-workspace${!panelOpen ? ' is-panel-collapsed' : ''}`}>
          <div className="gpx-workspace-bar"><div role="status" aria-atomic="true"><span className="gpx-workspace-filename">{filename || c.controls}</span>{view && <span className="gpx-workspace-summary">{c.visible} {number(view.stats.pointCount)} / {number(view.sourcePointCount)} <span aria-hidden="true">·</span> {timeFilterActive ? c.filterActive : c.filterAll}</span>}</div>{session && <button ref={panelToggle} type="button" className="gpx-panel-toggle" aria-controls="gpx-controls" aria-expanded={panelOpen} onClick={() => setPanelOpen(open => !open)}>{panelOpen ? c.collapse : c.expand}<span aria-hidden="true"> {panelOpen ? '−' : '+'}</span></button>}</div>
          {(loading || updating || error || notice) && <div className="gpx-workspace-feedback">
            {loading && <div className="gpx-import-progress"><div><p role="status">{c.loading} · {Math.round(importProgress)}% <span>{pendingFilename}</span></p><progress max={100} value={importProgress} aria-label={c.loading} /></div><button type="button" className="gpx-text-button" onClick={cancelImport}>{c.cancel}</button></div>}
            {updating && <div className="gpx-import-progress"><div><p role="status">{c.updating}</p><progress aria-label={c.updating} /></div><button type="button" className="gpx-text-button" onClick={cancelSelection}>{c.cancelSelection}</button></div>}
            {notice && <p className="gpx-muted" role="status">{notice}</p>}
            {error && <p role="alert" className="gpx-error">{error}</p>}
          </div>}
          <aside id="gpx-controls" className="gpx-sidebar" aria-label={c.controls} hidden={!panelOpen}>
            <div className={`gpx-dropzone${dragging ? ' is-dragging' : ''}`} onDragEnter={event => { event.preventDefault(); setDragging(true); }} onDragOver={event => event.preventDefault()} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }} onDrop={onDrop}>
              <svg className="gpx-file-icon" width="40" height="44" viewBox="0 0 40 44" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M9 3h15l8 8v29H9zM24 3v9h8M15 23l5-5 5 5m-5-5v14" /></svg>
              <p className="gpx-drop-title">{c.drop}</p><p className="gpx-muted">{c.formats}</p>
              <input ref={input} className="gpx-file-input" type="file" accept=".gpx,.db,.sqlite,.sqlite3,.db3,.kml,.kmz,.csv,.tsv,.json,.geojson,.tcx,.fit,.xml,.zip" aria-label={c.import} tabIndex={-1} onChange={event => { if (event.target.files?.length) void loadFiles(event.target.files); event.target.value = ''; }} />
              <button ref={importButton} type="button" className="btn-primary" onClick={() => input.current?.click()}>{session ? c.replace : c.import}<span aria-hidden="true"> ↑</span></button>
              <button type="button" className="gpx-text-button" onClick={loadSample}>{c.sample}</button>
            </div>
            <p role="status" className="gpx-load-status">{session ? `${c.loaded} · ${filename}` : ''}</p>
            {metadata && view && <div className="gpx-file-details">
              <h2>{metadata.name}</h2><p className="gpx-muted gpx-filename">{filename}</p>
              {sample && <p className="gpx-sample-note">{c.sampleNote}</p>}
              {metadata.tracks.length > 0 ? <div className="gpx-field"><label htmlFor="gpx-track">{c.track}</label><select id="gpx-track" value={selectedTrack} onChange={event => { void select({ ...desiredSelection.current, trackId: event.target.value === 'all' ? null : event.target.value }); }}><option value="all">{c.all} ({metadata.tracks.length})</option>{metadata.tracks.map((track, index) => <option key={track.id} value={track.id}>{track.name || `${c.unnamed} ${index + 1}`}</option>)}</select></div> : <p>{c.noTracks}</p>}
              {metadata.waypointCount > 0 && <label className="gpx-checkbox"><input type="checkbox" checked={showWaypoints} onChange={event => setShowWaypoints(event.target.checked)} />{c.waypoints} ({number(metadata.waypointCount)})</label>}
              <form className="gpx-time-filter" onSubmit={event => { event.preventDefault(); applyTimeFilter(); }}>
                <h3>{c.timeFilter}</h3><p className="gpx-muted" id="gpx-time-help">{timeBounds.start === null ? c.noTime : c.timeZone}</p>
                <div className="gpx-field"><label htmlFor="gpx-time-from">{c.from}</label><input id="gpx-time-from" type="datetime-local" step="0.001" value={startInput} onChange={event => setStartInput(event.target.value)} disabled={timeBounds.start === null} aria-describedby="gpx-time-help gpx-time-note" aria-invalid={!!timeError} /></div>
                <div className="gpx-field"><label htmlFor="gpx-time-to">{c.to}</label><input id="gpx-time-to" type="datetime-local" step="0.001" value={endInput} onChange={event => setEndInput(event.target.value)} disabled={timeBounds.start === null} aria-describedby="gpx-time-help gpx-time-note" aria-invalid={!!timeError} /></div>
                {timeError && <p className="gpx-error" role="alert">{timeError}</p>}
                <div className="gpx-filter-actions"><button ref={applyButton} type="submit" className="gpx-panel-toggle" disabled={timeBounds.start === null}>{c.apply}</button><button type="button" className="gpx-text-button" onClick={resetTimeFilter} disabled={timeBounds.start === null}>{c.reset}</button></div>
                <p className="gpx-muted" id="gpx-time-note">{c.filterUntimed}</p>
              </form>
              <fieldset className="gpx-display-options"><legend>{c.display}</legend><label className="gpx-checkbox"><input type="checkbox" checked={showPoints} disabled={showPoints && !showLine} onChange={event => setShowPoints(event.target.checked)} />{c.showPoints}</label><label className="gpx-checkbox"><input type="checkbox" checked={showLine} disabled={showLine && !showPoints} onChange={event => setShowLine(event.target.checked)} />{c.showLine}</label><p className="gpx-muted">{c.keepVisible}</p><div className="gpx-color-control"><label htmlFor="gpx-track-color">{c.color}</label><input id="gpx-track-color" type="color" value={trackColor ?? '#bd542b'} onChange={event => setTrackColor(event.target.value)} /></div><button type="button" className="gpx-text-button" onClick={() => setTrackColor(undefined)} disabled={!trackColor}>{c.defaultColor}</button></fieldset>
              <dl className="gpx-counts"><div><dt>{c.points}</dt><dd>{number(view.stats.pointCount)}</dd></div><div><dt>{c.segments}</dt><dd>{number(view.segmentCount)}</dd></div><div><dt>{c.waypointCount}</dt><dd>{number(view.waypointCount)}</dd></div></dl>
              {metadata.skippedPointCount > 0 && <p className="gpx-sample-note">{c.skipped}{number(metadata.skippedPointCount)}</p>}
              <button type="button" className="gpx-text-button" onClick={clear}>{c.clear}<span aria-hidden="true"> ×</span></button>
            </div>}
            <p className="gpx-privacy"><svg width="16" height="18" viewBox="0 0 16 18" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><rect x="2.5" y="7" width="11" height="9" rx="2" /><path d="M5 7V5a3 3 0 0 1 6 0v2" /></svg>{c.privacy}</p>
          </aside>
          <div className="gpx-viewer" aria-busy={loading || updating}>
            {session && view ? <>
              {timeFilterActive && <div className="gpx-filter-status" role="status"><p>{view.stats.pointCount === 0 && view.waypointCount === 0 ? c.filterEmpty : `${c.filterActive} · ${c.visible} ${number(view.stats.pointCount)} / ${number(view.sourcePointCount)}`}</p><button type="button" className="gpx-text-button" onClick={resetTimeFilter}>{c.reset}</button></div>}
              <GpxMap session={session} view={view} english={english} showPoints={showPoints} showLine={showLine} trackColor={trackColor} showWaypoints={showWaypoints} />
              <dl className="gpx-stats" aria-label={c.details}>
                <div><dt>{c.distance}</dt><dd>{view.stats.pointCount ? <>{number(view.stats.distanceMeters / 1000, 2)}<small> km</small></> : '—'}</dd></div>
                <div><dt>{c.duration}</dt><dd>{view.stats.durationSeconds === null ? '—' : formatDuration(view.stats.durationSeconds)}</dd></div>
                <div><dt>{c.ascent}</dt><dd>{view.stats.ascentMeters === null ? '—' : <>{number(view.stats.ascentMeters)}<small> m</small></>}</dd></div>
                <div><dt>{c.elevation}</dt><dd className="gpx-elevation-range">{view.stats.minElevation === null || view.stats.maxElevation === null ? '—' : <>{number(view.stats.minElevation)}–{number(view.stats.maxElevation)}<small> m</small></>}</dd></div>
              </dl>
              <section className="gpx-elevation" aria-labelledby="gpx-elevation-title"><h2 id="gpx-elevation-title">{c.elevationTitle}</h2><ElevationProfile profile={view.elevation} english={english} /><p className="gpx-muted">{c.elevationNote}</p></section>
              <details className="gpx-details"><summary>{c.details}</summary><dl className="gpx-times"><div><dt>{c.start}</dt><dd>{date(view.stats.startTime)}</dd></div><div><dt>{c.end}</dt><dd>{date(view.stats.endTime)}</dd></div></dl><p className="gpx-muted">{c.localTime}</p></details>
              {view.waypointCount > 0 && <details className="gpx-details"><summary>{c.waypointNames} ({number(view.waypointCount)})</summary><ul className="gpx-waypoint-list">{view.waypointPreview.map((point, i) => <li key={i}><span>{point.name || `${c.waypointCount} ${i + 1}`}</span><span>{point.lat.toFixed(5)}, {point.lon.toFixed(5)}</span></li>)}</ul>{view.waypointCount > view.waypointPreview.length && <p className="gpx-muted">{c.first50}</p>}</details>}
            </> : <div className="gpx-empty"><svg viewBox="0 0 120 100" width="120" height="100" fill="none" stroke="currentColor" aria-hidden="true"><path d="m15 23 30-10 30 10 30-10v64L75 87 45 77 15 87zm30-10v64m30-54v64" strokeWidth="1.5" /><path d="M29 58c14-28 25 29 40-3s17-15 24-18" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 6" /><circle cx="29" cy="58" r="4" fill="currentColor" stroke="none" /><circle cx="93" cy="37" r="4" fill="currentColor" stroke="none" /></svg><h2>{c.empty}</h2><p>{c.emptyBody}</p><span className="gpx-empty-tag">GPX / KML / KMZ / DB / CSV / JSON / TCX / FIT</span></div>}
          </div>
        </div>
        <nav className="gpx-bottom-links" aria-label={english ? 'Related links' : '相关链接'}><a href={href(BASE)} hrefLang={english ? 'en' : 'zh-Hans'}>← {c.back}</a><div><a href={localizedSiteHref('zh-hans', PREVIEW)} lang="zh-Hans" hrefLang="zh-Hans" aria-current={!english ? 'page' : undefined}>简体中文</a><a href={localizedSiteHref('en', PREVIEW)} lang="en" hrefLang="en" aria-current={english ? 'page' : undefined}>English</a></div></nav>
        <noscript>{c.noJs}</noscript>
      </div>
    </main>
    <SiteFooter appName="TimeTrails" links={[{ href: BASE, label: c.app }, { href: `${BASE}getting-started/`, label: t('app.cta.start') }]} />
  </>;
}

function localDateTime(timestamp: number | null) {
  if (timestamp === null) return '';
  const date = new Date(timestamp);
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function formatDuration(seconds: number) {
  const value = Math.floor(seconds);
  return `${Math.floor(value / 3600)}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

/** The worker supplies the exact axes and a small set of display paths. */
function ElevationProfile({ profile, english }: { profile: TrackElevation; english: boolean }) {
  const pathData = useMemo(() => {
    if (profile.minElevation === null || profile.maxElevation === null) return '';
    const range = profile.maxElevation - profile.minElevation || 1;
    return profile.paths.map(path => path.map((point, i) => `${i === 0 ? 'M' : 'L'}${(point.distance / (profile.distanceMeters || 1) * 800).toFixed(2)},${(130 - (point.elevation - profile.minElevation!) / range * 120).toFixed(2)}`).join(' ')).join(' ');
  }, [profile]);
  const c = english ? copy.en : copy.zh;
  if (!profile.paths.some(path => path.length > 1) || profile.minElevation === null || profile.maxElevation === null) return <p className="gpx-profile-empty">{c.elevationEmpty}</p>;
  return <><div className="gpx-profile"><div className="gpx-profile-axis"><span>{Math.round(profile.maxElevation)} m</span><span>{Math.round(profile.minElevation)} m</span></div><svg viewBox="0 0 800 140" role="img" aria-label={c.chartLabel} preserveAspectRatio="none"><path className="gpx-profile-grid" d="M0 10H800M0 70H800M0 130H800" /><path d={pathData} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg><div className="gpx-profile-distance"><span>0 km</span><span>{(profile.distanceMeters / 1000).toFixed(2)} km</span></div></div>{profile.sampled && <p className="gpx-muted">{c.chartSampled}</p>}</>;
}

const SAMPLE_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="TimeTrails sample" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>TimeTrails · GPX demo</name></metadata><wpt lat="30.248" lon="120.145"><name>GPX demo</name></wpt><trk><name>GPX demo</name><trkseg>
<trkpt lat="30.2460" lon="120.1420"><ele>18</ele><time>2026-01-01T01:00:00Z</time></trkpt><trkpt lat="30.2475" lon="120.1430"><ele>22</ele><time>2026-01-01T01:04:00Z</time></trkpt><trkpt lat="30.2490" lon="120.1440"><ele>35</ele><time>2026-01-01T01:08:00Z</time></trkpt><trkpt lat="30.2510" lon="120.1435"><ele>48</ele><time>2026-01-01T01:12:00Z</time></trkpt><trkpt lat="30.2530" lon="120.1450"><ele>42</ele><time>2026-01-01T01:16:00Z</time></trkpt><trkpt lat="30.2535" lon="120.1475"><ele>30</ele><time>2026-01-01T01:20:00Z</time></trkpt><trkpt lat="30.2520" lon="120.1490"><ele>26</ele><time>2026-01-01T01:24:00Z</time></trkpt><trkpt lat="30.2500" lon="120.1495"><ele>24</ele><time>2026-01-01T01:28:00Z</time></trkpt><trkpt lat="30.2480" lon="120.1480"><ele>20</ele><time>2026-01-01T01:32:00Z</time></trkpt><trkpt lat="30.2465" lon="120.1460"><ele>19</ele><time>2026-01-01T01:36:00Z</time></trkpt><trkpt lat="30.2460" lon="120.1420"><ele>18</ele><time>2026-01-01T01:40:00Z</time></trkpt>
</trkseg></trk></gpx>`;

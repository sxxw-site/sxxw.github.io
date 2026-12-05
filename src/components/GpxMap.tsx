import { useEffect, useRef, useState } from 'react';
import type { LatLngBounds, Map as LeafletMap, TileLayer } from 'leaflet';
import { TRACK_PALETTE, type TrackBounds, type TrackMapPacket, type TrackPreviewSession, type TrackView } from '../lib/track-preview-types';
import 'leaflet/dist/leaflet.css';
import '../styles/gpx-map.css';

const OVERSCAN = 192;
const MAX_POINT_MARKERS = 500;
type Props = {
  session: TrackPreviewSession;
  view: TrackView;
  english: boolean;
  showPoints?: boolean;
  showLine?: boolean;
  trackColor?: string;
  showWaypoints?: boolean;
};
type Leaflet = typeof import('leaflet');
type DrawingStyle = { showPoints: boolean; showLine: boolean; showWaypoints: boolean; color?: string };
type PacketCanvas = { setPacket(packet: TrackMapPacket | null): void; setStyle(style: DrawingStyle): void };

function tooltip(text: string) {
  const element = document.createElement('span');
  element.textContent = text.length > 240 ? `${text.slice(0, 237)}…` : text;
  return element;
}

function asLeafletBounds(L: Leaflet, bounds: TrackBounds | null): LatLngBounds | null {
  return bounds ? L.latLngBounds([[bounds.south, bounds.west], [bounds.north, bounds.east]]) : null;
}

export default function GpxMap({ session, view, english, showPoints = false, showLine = true, trackColor, showWaypoints = true }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const leaflet = useRef<Leaflet | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const boundsRef = useRef<LatLngBounds | null>(null);
  const renderer = useRef<PacketCanvas | null>(null);
  const displayedSelection = useRef<{ session: TrackPreviewSession; revision: number } | null>(null);
  const refreshViewport = useRef<(() => void) | null>(null);
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [packet, setPacket] = useState<TrackMapPacket | null>(null);
  const [updating, setUpdating] = useState(false);
  const [viewportError, setViewportError] = useState(false);
  const [baseMap, setBaseMap] = useState(false);
  const [tileError, setTileError] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);
  const customColor = trackColor && /^#[0-9a-f]{6}$/i.test(trackColor) ? trackColor : undefined;
  const hasPoints = view.stats.pointCount > 0 || (showWaypoints && view.waypointCount > 0);

  useEffect(() => {
    setFullscreenAvailable(Boolean(document.fullscreenEnabled && panel.current?.requestFullscreen));
    let frame = 0;
    const onFullscreenChange = () => {
      setFullscreen(document.fullscreenElement === panel.current);
      setFullscreenError(false);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => mapRef.current?.invalidateSize({ pan: true, animate: false }));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => { document.removeEventListener('fullscreenchange', onFullscreenChange); cancelAnimationFrame(frame); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    let currentMap: LeafletMap | undefined;
    setMapError(false);
    void import('leaflet').then((L) => {
      if (cancelled || !container.current) return;
      leaflet.current = L;
      currentMap = L.map(container.current, {
        preferCanvas: true, zoomControl: false, minZoom: 1, maxZoom: 19,
        scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false,
        markerZoomAnimation: false, attributionControl: false,
      }).setView([0, 0], 1);
      mapRef.current = currentMap;
      observer = new ResizeObserver(() => currentMap?.invalidateSize({ pan: true, animate: false }));
      observer.observe(container.current);
      setMap(currentMap);
    }).catch(() => { if (!cancelled) setMapError(true); });
    return () => {
      cancelled = true;
      observer?.disconnect();
      currentMap?.remove();
      mapRef.current = null;
      boundsRef.current = null;
    };
  }, [attempt]);

  useEffect(() => {
    const L = leaflet.current;
    if (!map || !L || map !== mapRef.current) return;
    // The bitmap is redrawn only when a compact viewport packet or display style
    // changes. Leaflet's map pane moves it during dragging without scanning data.
    class ViewportCanvas extends L.Layer {
      private canvas = L!.DomUtil.create('canvas', 'gpx-map-packet-layer') as HTMLCanvasElement;
      private currentMap: LeafletMap | null = null;
      private data: TrackMapPacket | null = null;
      private style: DrawingStyle = { showPoints: false, showLine: true, showWaypoints: true };
      onAdd(currentMap: LeafletMap) {
        this.currentMap = currentMap;
        const pane = currentMap.getPane('gpxViewportPane') ?? currentMap.createPane('gpxViewportPane');
        pane.style.zIndex = '410'; pane.style.pointerEvents = 'none';
        pane.appendChild(this.canvas);
        currentMap.on('zoom viewreset resize', this.position, this);
        this.position();
        return this;
      }
      onRemove(currentMap: LeafletMap) {
        currentMap.off('zoom viewreset resize', this.position, this);
        this.currentMap = null;
        this.canvas.remove();
        return this;
      }
      setPacket(next: TrackMapPacket | null) { this.data = next; this.draw(); }
      setStyle(next: DrawingStyle) { this.style = next; this.draw(); }
      private position() {
        if (!this.currentMap || !this.data) return;
        const viewport = this.data.viewport;
        const scale = this.currentMap.getZoomScale(this.currentMap.getZoom(), viewport.zoom);
        const origin = this.currentMap.getPixelOrigin();
        L!.DomUtil.setTransform(this.canvas, L!.point(viewport.originX * scale - origin.x, viewport.originY * scale - origin.y), scale);
      }
      private draw() {
        const context = this.canvas.getContext('2d');
        if (!context) return;
        const data = this.data;
        if (!data) { context.clearRect(0, 0, this.canvas.width, this.canvas.height); this.canvas.hidden = true; return; }
        this.canvas.hidden = false;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.ceil(data.viewport.width * ratio);
        this.canvas.height = Math.ceil(data.viewport.height * ratio);
        this.canvas.style.width = `${data.viewport.width}px`;
        this.canvas.style.height = `${data.viewport.height}px`;
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        const colors = this.style.color ? [this.style.color] : TRACK_PALETTE;
        context.lineWidth = 4; context.lineCap = 'round'; context.lineJoin = 'round';
        if (this.style.showLine) for (let color = 0; color < colors.length; color++) {
          context.strokeStyle = colors[color]; context.beginPath();
          for (let path = 0; path + 1 < data.lineOffsets.length; path++) {
            if (!this.style.color && data.lineColors[path] % TRACK_PALETTE.length !== color) continue;
            const start = data.lineOffsets[path];
            const end = data.lineOffsets[path + 1];
            if (end - start < 2) continue;
            context.moveTo(data.linePositions[start * 2], data.linePositions[start * 2 + 1]);
            for (let index = start + 1; index < end; index++) context.lineTo(data.linePositions[index * 2], data.linePositions[index * 2 + 1]);
          }
          context.stroke();
        }
        if (this.style.showPoints) for (let color = 0; color < colors.length; color++) {
          context.fillStyle = colors[color]; context.beginPath();
          for (let index = 0; index < data.pointColors.length; index++) {
            if (data.pointColors[index] === 255) continue;
            if (!this.style.color && data.pointColors[index] % TRACK_PALETTE.length !== color) continue;
            const x = data.pointPositions[index * 2]; const y = data.pointPositions[index * 2 + 1];
            context.moveTo(x + 2.4, y); context.arc(x, y, 2.4, 0, Math.PI * 2);
          }
          context.fill();
        }
        if (this.style.showWaypoints) {
          context.fillStyle = '#555e67'; context.beginPath();
          for (let index = 0; index < data.pointColors.length; index++) {
            if (data.pointColors[index] !== 255) continue;
            const x = data.pointPositions[index * 2]; const y = data.pointPositions[index * 2 + 1];
            context.moveTo(x + 2.4, y); context.arc(x, y, 2.4, 0, Math.PI * 2);
          }
          context.fill();
        }
        this.position();
      }
    }
    const layer = new ViewportCanvas().addTo(map);
    renderer.current = layer;
    return () => { renderer.current = null; layer.remove(); };
  }, [map]);

  useEffect(() => { renderer.current?.setStyle({ showPoints, showLine, showWaypoints, color: customColor }); }, [map, showPoints, showLine, showWaypoints, customColor]);
  useEffect(() => { renderer.current?.setPacket(packet); }, [map, packet]);

  // Fit uses exact worker bounds, not simplified display coordinates. Updating a
  // viewport packet or display preference never changes the selected map view.
  useEffect(() => {
    const L = leaflet.current;
    if (L && map) boundsRef.current = asLeafletBounds(L, showWaypoints ? view.bounds : view.trackBounds);
  }, [map, view.bounds, view.trackBounds, showWaypoints]);
  useEffect(() => {
    const L = leaflet.current;
    if (!map || !L || map !== mapRef.current) return;
    const bounds = asLeafletBounds(L, showWaypoints ? view.bounds : view.trackBounds);
    if (bounds?.isValid()) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16, animate: false });
  }, [map, session, view.revision]);

  useEffect(() => {
    if (!map || map !== mapRef.current) return;
    let disposed = false;
    let sequence = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (displayedSelection.current?.session !== session || displayedSelection.current.revision !== view.revision) {
      displayedSelection.current = { session, revision: view.revision };
      setPacket(null);
      renderer.current?.setPacket(null);
    }
    setViewportError(false);
    async function query() {
      if (disposed) return;
      const ticket = ++sequence;
      const size = map!.getSize();
      const topLeft = map!.getPixelOrigin().add(map!.containerPointToLayerPoint([0, 0]));
      setUpdating(true);
      try {
        const next = await session.queryViewport(view.revision, {
          zoom: map!.getZoom(), originX: topLeft.x - OVERSCAN, originY: topLeft.y - OVERSCAN,
          width: size.x + OVERSCAN * 2, height: size.y + OVERSCAN * 2,
        }, showWaypoints);
        if (disposed || ticket !== sequence || next.revision !== view.revision) return;
        setPacket(next); setViewportError(false);
      } catch (error) {
        if (disposed || ticket !== sequence) return;
        if (!(error instanceof Error && error.name === 'AbortError')) setViewportError(true);
      } finally { if (!disposed && ticket === sequence) setUpdating(false); }
    }
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(() => { void query(); }, 70);
    }
    refreshViewport.current = schedule;
    map.on('moveend zoomend resize', schedule);
    timer = setTimeout(() => { void query(); }, 0);
    return () => {
      disposed = true; sequence++;
      clearTimeout(timer);
      map.off('moveend zoomend resize', schedule);
      if (refreshViewport.current === schedule) refreshViewport.current = null;
    };
  }, [map, session, view.revision, showWaypoints]);

  useEffect(() => {
    const L = leaflet.current;
    if (!map || !L || map !== mapRef.current || !packet) return;
    const layer = L.layerGroup().addTo(map);
    const centerLongitude = ((packet.viewport.originX + packet.viewport.width / 2) / (256 * 2 ** packet.viewport.zoom)) * 360 - 180;
    for (const marker of packet.markers.slice(0, MAX_POINT_MARKERS)) {
      if (marker.kind === 'waypoint' && !showWaypoints) continue;
      const longitude = marker.lon + 360 * Math.round((centerLongitude - marker.lon) / 360);
      const color = marker.kind === 'waypoint' ? '#555e67' : customColor ?? TRACK_PALETTE[marker.color % TRACK_PALETTE.length];
      const label = marker.kind === 'start' ? (english ? 'Start' : '起点') : marker.kind === 'end' ? (english ? 'End' : '终点') : (english ? 'Waypoint' : '航点');
      L.circleMarker([marker.lat, longitude], {
        pane: 'markerPane', radius: marker.kind === 'end' ? 7 : 5,
        color, weight: marker.kind === 'end' ? 3 : 2,
        fillColor: marker.kind === 'end' ? '#fffdfa' : color, fillOpacity: 1,
      }).bindTooltip(tooltip(marker.name ? `${marker.name} · ${label}` : label)).addTo(layer);
    }
    return () => { layer.remove(); };
  }, [map, packet, english, customColor, showWaypoints]);

  useEffect(() => {
    const L = leaflet.current;
    setTileError(false);
    if (!map || !L || !baseMap || map !== mapRef.current) return;
    const attribution = L.control.attribution({ prefix: false }).addTo(map);
    const tiles: TileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' });
    const onTileError = () => setTileError(true);
    tiles.on('tileerror', onTileError); tiles.addTo(map);
    return () => { tiles.off('tileerror', onTileError); tiles.remove(); attribution.remove(); };
  }, [map, baseMap]);

  function fitRoute() {
    if (boundsRef.current) mapRef.current?.fitBounds(boundsRef.current, { padding: [36, 36], maxZoom: 16, animate: false });
    refreshViewport.current?.();
  }
  async function toggleFullscreen() {
    setFullscreenError(false);
    try {
      if (document.fullscreenElement === panel.current) await document.exitFullscreen();
      else await panel.current?.requestFullscreen();
    } catch { setFullscreenError(true); }
  }

  return <div ref={panel} className="gpx-map-panel">
    <div className="gpx-map-toolbar">
      <div className="gpx-map-actions">
        <button type="button" className="gpx-map-button" onClick={() => mapRef.current?.zoomIn()} disabled={!map || mapError} aria-label={english ? 'Zoom in' : '放大地图'}>+</button>
        <button type="button" className="gpx-map-button" onClick={() => mapRef.current?.zoomOut()} disabled={!map || mapError} aria-label={english ? 'Zoom out' : '缩小地图'}>−</button>
        <button type="button" className="gpx-map-button gpx-map-fit" onClick={fitRoute} disabled={!map || mapError || !hasPoints}>{english ? 'Fit route' : '显示全程'}</button>
      </div>
      <div className="gpx-map-options"><label className="gpx-map-toggle"><input type="checkbox" checked={baseMap} onChange={(event) => setBaseMap(event.target.checked)} disabled={mapError} />{english ? 'Online base map' : '在线底图'}</label><button type="button" className="gpx-map-button gpx-map-fullscreen" onClick={() => { void toggleFullscreen(); }} disabled={!fullscreenAvailable || !map || mapError} aria-pressed={fullscreen} title={!fullscreenAvailable ? (english ? 'Fullscreen is unavailable in this browser' : '当前浏览器不支持全屏') : undefined}>{fullscreen ? (english ? 'Exit fullscreen' : '退出全屏') : (english ? 'Fullscreen' : '全屏地图')}</button></div>
    </div>
    <div className="gpx-map-frame">
      <div ref={container} className="gpx-map-canvas" role="region" aria-busy={updating} aria-label={english ? 'Track map. Use arrow keys to pan and plus or minus to zoom.' : '轨迹地图。使用方向键移动，加号或减号缩放。'} />
      {!map && !mapError && <p className="gpx-map-loading" role="status">{english ? 'Preparing map…' : '正在准备地图…'}</p>}
      {map && !mapError && !hasPoints && <p className="gpx-map-empty" role="status">{english ? 'No visible track points or waypoints.' : '当前没有可显示的轨迹点或航点。'}</p>}
      {map && updating && hasPoints && <span className="gpx-map-updating">{english ? 'Updating map detail…' : '正在更新地图细节…'}</span>}
      {mapError && <div className="gpx-map-loading" role="alert"><p>{english ? 'The map could not load. Your track details are still available.' : '地图加载失败，仍可查看轨迹数据。'}</p><button className="btn-ghost" type="button" onClick={() => { setMap(null); setAttempt((value) => value + 1); }}>{english ? 'Retry map' : '重试地图'}</button></div>}
    </div>
    <div className="gpx-map-details">
      <p className="gpx-map-key">{view.stats.pointCount > 0 && <><span className="gpx-map-key-start" aria-hidden="true" />{english ? 'Start' : '起点'}<span className="gpx-map-key-end" aria-hidden="true" />{english ? 'End' : '终点'}</>}{showWaypoints && view.waypointCount > 0 && <><span className="gpx-map-key-waypoint" aria-hidden="true" />{english ? 'Waypoint' : '航点'}</>}</p>
      <p>{baseMap ? (english ? 'Map tiles are requested from OpenStreetMap for the visible area. Track files stay in this browser.' : '底图向 OpenStreetMap 请求当前区域的地图瓦片，轨迹文件仍留在本浏览器。') : (english ? 'Offline route view. Enable the online base map to see roads and place names.' : '当前显示离线路线。打开在线底图可查看道路和地名。')}</p>
      {packet?.simplified && <p>{english ? 'Overlapping points and routes are simplified for this view. Zoom in for detail; statistics use all selected points.' : '当前视野已合并重叠点并简化线路。放大可查看细节，统计使用全部选中轨迹点。'}</p>}
      {packet && packet.markers.length >= MAX_POINT_MARKERS && <p>{english ? `Showing up to ${MAX_POINT_MARKERS} start, end and waypoint markers in this view.` : `当前视野最多显示 ${MAX_POINT_MARKERS} 个起终点与航点标记。`}</p>}
      {tileError && <p role="status" className="gpx-map-notice">{english ? 'Some map tiles could not load. You can still pan and zoom the track.' : '部分底图未能加载，仍可移动和缩放轨迹。'}</p>}
      {viewportError && <p role="status" className="gpx-map-notice">{english ? 'Map detail could not update. Move the map or choose Fit route to retry.' : '地图细节未能更新，可移动地图或点击“显示全程”重试。'}</p>}
      {fullscreenError && <p className="gpx-map-notice" role="status">{english ? 'Fullscreen could not open. You can continue using the map here.' : '未能进入全屏，仍可在当前页面操作地图。'}</p>}
    </div>
  </div>;
}

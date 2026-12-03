import { useEffect, useMemo, useRef, useState } from 'react';

type View = {
  id: string; label: string; bounds: number[][]; x: number[]; y: number[]; z: number[][];
  plotType?: string; gridKind?: string; xEdges?: number[]; yEdges?: number[];
};
type Slice = View & { value: number; optimumOnSlice: boolean };
type Grid = {
  id: string; dimension: number; defaultViewId: string; bounds: number[][];
  x: number[]; y: number[]; z: number[][]; views: View[]; slices?: Slice[];
  optimum: { point: number[]; value: number } | null;
};
type Props = { id: string; name: string; base: string; compact?: boolean; dark?: boolean };
let plotlyPromise: Promise<any> | undefined;
const loadPlotly = () => plotlyPromise ||= import('plotly.js-dist-min').then((m) => m.default);
const fmt = (n: number) => Number.isFinite(n) ? Number(n.toPrecision(7)).toString() : 'Unavailable';
const colors = [[0, '#102b56'], [.24, '#1f668c'], [.48, '#239baf'], [.7, '#79c9b0'], [.88, '#d7e6a1'], [1, '#f3dc76']];

export default function Landscape({ id, name, base, compact = false, dark = false }: Props) {
  const [data, setData] = useState<Grid | null>(null);
  const [viewId, setViewId] = useState('');
  const [mode, setMode] = useState<'surface' | 'contour'>('surface');
  const [sliceIndex, setSliceIndex] = useState(0);
  const [reset, setReset] = useState(0);
  const [error, setError] = useState('');
  const [rendered, setRendered] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [ix, setIx] = useState(0);
  const [iy, setIy] = useState(0);
  const plot = useRef<HTMLDivElement>(null);
  const renderer = useRef<any>(null);
  const uid = `plot-${compact ? 'hero-' : ''}${id}`;

  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(''); setRendered(false); setInspect(false);
    fetch(`${base}/data/${id}.json`, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error('Data could not be loaded.'); return r.json(); })
      .then((d: Grid) => {
        setData(d); setViewId(d.defaultViewId);
        setSliceIndex(d.slices?.findIndex((s) => s.optimumOnSlice) ?? 0);
        setMode(id === 'step' || window.matchMedia('(max-width: 640px)').matches ? 'contour' : 'surface');
      }).catch((e) => { if (e.name !== 'AbortError') setError('The interactive plot is unavailable. You can still read the definition and download the Python code.'); });
    return () => controller.abort();
  }, [id, base]);

  const view = useMemo(() => {
    if (!data) return null;
    const selected = data.views.find((v) => v.id === viewId) || data.views[0];
    return data.slices ? { ...selected, ...data.slices[Math.max(0, sliceIndex)] } : selected;
  }, [data, viewId, sliceIndex]);

  useEffect(() => { if (view) { setIx(Math.floor(view.x.length / 2)); setIy(Math.floor(view.y.length / 2)); } }, [view]);

  useEffect(() => {
    if (!view || !data || !plot.current) return;
    let cancelled = false;
    const el = plot.current;
    const ink = dark ? '#cedee8' : '#445c69';
    const gridColor = dark ? '#284452' : '#dce5e9';
    const isStep = id === 'step';
    const surface = mode === 'surface' && !isStep;
    const safeX = Math.min(ix, view.x.length - 1);
    const safeY = Math.min(iy, view.y.length - 1);
    const traces: any[] = [{
      type: surface ? 'surface' : isStep ? 'heatmap' : 'contour',
      x: isStep ? view.xEdges || view.x : view.x,
      y: isStep ? view.yEdges || view.y : view.y,
      z: view.z, colorscale: colors, showscale: !compact,
      hovertemplate: 'x₁ = %{x:.5g}<br>x₂ = %{y:.5g}<br>f(x) = %{z:.7g}<extra></extra>',
      colorbar: { title: { text: 'f(x)', side: 'top' }, thickness: 10, len: .7, outlinewidth: 0, tickfont: { size: 11, color: ink } },
      ...(surface ? { lighting: { ambient: .75, diffuse: .8, roughness: .9 }, contours: { z: { show: false } } } : isStep ? { zsmooth: false, hoverongaps: false } : { ncontours: 18, contours: { coloring: 'heatmap', showlines: true }, line: { width: .45, color: 'rgba(255,255,255,.4)' } }),
    }];
    const optimum = data.optimum;
    const slice = data.slices?.[Math.max(0, sliceIndex)];
    const inView = optimum?.point && optimum.point[0] >= Math.min(...view.x) && optimum.point[0] <= Math.max(...view.x) && optimum.point[1] >= Math.min(...view.y) && optimum.point[1] <= Math.max(...view.y);
    if (optimum?.point && inView && (!slice || slice.optimumOnSlice)) {
      traces.push({ type: surface ? 'scatter3d' : 'scatter', mode: 'markers', x: [optimum.point[0]], y: [optimum.point[1]], ...(surface ? { z: [optimum.value] } : {}), marker: { color: '#fa785c', size: surface ? 4 : 8, line: { width: 1.5, color: dark ? '#fff' : '#102b3a' } }, hovertemplate: `Reference optimum<br>f(x) = ${fmt(optimum.value)}<extra></extra>`, showlegend: false });
    }
    if (inspect) {
      traces.push({ type: surface ? 'scatter3d' : 'scatter', mode: 'markers', x: [view.x[safeX]], y: [view.y[safeY]], ...(surface ? { z: [view.z[safeY][safeX]] } : {}), marker: { size: surface ? 5 : 10, color: '#ffffff', line: { width: 2, color: '#102b3a' }, symbol: 'circle' }, hovertemplate: 'Selected grid point<extra></extra>', showlegend: false });
    }
    const axis = (title: string) => ({ title: { text: title, font: { size: 13 } }, color: ink, gridcolor: gridColor, zerolinecolor: gridColor, showbackground: false, tickfont: { size: 11 }, exponentformat: 'e', showexponent: 'all' });
    loadPlotly().then(async (p) => {
      if (cancelled) return;
      renderer.current = p;
      await p.react(el, traces, {
        autosize: true, margin: surface ? { l: 0, r: compact ? 0 : 35, t: 12, b: 10 } : { l: 58, r: compact ? 22 : 55, t: 18, b: 50 },
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
        font: { family: 'system-ui, sans-serif', color: ink }, showlegend: false,
        uirevision: `${id}-${viewId}-${mode}-${reset}`,
        scene: { xaxis: axis('x₁'), yaxis: axis('x₂'), zaxis: axis('f(x)'), bgcolor: 'rgba(0,0,0,0)', camera: { eye: { x: 1.05, y: -1.18, z: .88 } }, aspectmode: 'manual', aspectratio: { x: 1, y: 1, z: .65 } },
        xaxis: { ...axis('x₁'), constrain: 'domain' },
        yaxis: { ...axis('x₂'), scaleanchor: 'x', scaleratio: 1, constrain: 'domain' },
        dragmode: surface ? 'orbit' : 'zoom',
      }, { responsive: true, displayModeBar: false, displaylogo: false, scrollZoom: false });
      if (!cancelled) setRendered(true);
    }).catch(() => { if (!cancelled) setError('This device could not draw the plot. Try the contour view, or use the image and data below.'); });
    return () => { cancelled = true; };
  }, [view, data, mode, dark, compact, reset, ix, iy, inspect]);

  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const observer = new ResizeObserver(() => { if (renderer.current && el.childElementCount) renderer.current.Plots.resize(el).catch(() => {}); });
    observer.observe(el);
    return () => { observer.disconnect(); if (renderer.current) renderer.current.purge(el); };
  }, []);

  const value = view?.z[Math.min(iy, view.y.length - 1)]?.[Math.min(ix, view.x.length - 1)];
  return <div className={`landscape ${compact ? 'compact' : ''} ${dark ? 'dark' : ''}`}>
    <div className="plot-toolbar">
      <div className="segmented" aria-label="Plot view">
        {id !== 'step' && <button type="button" aria-pressed={mode === 'surface'} onClick={() => { setError(''); setMode('surface'); }}>3D surface</button>}
        <button type="button" aria-pressed={mode === 'contour'} onClick={() => { setError(''); setMode('contour'); }}>{id === 'step' ? 'Discrete cells' : 'Contour'}</button>
      </div>
      <button className="reset-button" type="button" onClick={() => setReset((r) => r + 1)} aria-label="Reset plot camera and zoom">Reset view</button>
    </div>
    {!compact && data && <div className="domain-controls">
      {data.views.length > 1 && !data.slices && <label htmlFor={`${uid}-domain`}>Display window<select id={`${uid}-domain`} value={viewId} onChange={(e) => setViewId(e.target.value)}>{data.views.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>}
      {data.slices && <label className="slice-control" htmlFor={`${uid}-slice`}>Fixed coordinate x₃ <output>{fmt(data.slices[Math.max(0, sliceIndex)].value)}</output><input id={`${uid}-slice`} type="range" min="0" max={data.slices.length - 1} step="1" value={sliceIndex} onChange={(e) => setSliceIndex(Number(e.target.value))} /><span>Two-coordinate slice of a three-dimensional function.</span></label>}
      {!data.slices && view && <span className="window-label">{`x₁ ∈ [${fmt(view.xEdges?.[0] ?? view.x[0])}, ${fmt(view.xEdges?.at(-1) ?? view.x.at(-1)!)}]; x₂ ∈ [${fmt(view.yEdges?.[0] ?? view.y[0])}, ${fmt(view.yEdges?.at(-1) ?? view.y.at(-1)!)}]`}</span>}
    </div>}
    <div className="plot-canvas-wrap">
      {(!rendered || error) && <div className="plot-fallback"><img src={`${base}/images/${id}.svg`} alt={`${name} landscape overview`} /><p role="status">{error || 'Loading interactive landscape…'}</p></div>}
      <div ref={plot} id={uid} className="plot-canvas" role="img" aria-label={`${name}: ${id === 'step' ? 'discrete cells' : mode === 'surface' ? 'rotatable three-dimensional surface' : 'contour plot'}. Coordinates are x one and x two. Objective values are shown by colour. ${compact ? 'Open the function page for keyboard-accessible values.' : 'Use the grid inspector below for keyboard-accessible values.'}`} />
    </div>
    <div className="plot-footnote"><span>{mode === 'surface' && id !== 'step' ? 'Drag to rotate. Hover to inspect.' : 'Drag to zoom. Hover to inspect.'}</span>{!compact && view && <span>{view.x.length} × {view.y.length} {id === 'step' ? 'cells' : 'grid'} · Linear values</span>}</div>
    {!compact && view && <>
      <p className="sampling-note">{id === 'step' ? 'Cells show constant values. Jumps occur at half-integers. No interpolation is used.' : 'This finite grid can miss narrow features. The formula and Python code define the function.'}{data?.slices && (data.slices[Math.max(0, sliceIndex)].optimumOnSlice ? ' The marked reference optimum lies in this slice.' : ' The full-function reference optimum lies outside this slice.')}</p>
      <details className="grid-inspector" onToggle={(e) => setInspect(e.currentTarget.open)}>
        <summary>Inspect a grid point <span>Keyboard-accessible values</span></summary>
        <div className="inspector-fields">
          <label htmlFor={`${uid}-x`}>x₁ = {fmt(view.x[Math.min(ix, view.x.length - 1)])}<input id={`${uid}-x`} type="range" min="0" max={view.x.length - 1} value={ix} onChange={(e) => setIx(Number(e.target.value))} /></label>
          <label htmlFor={`${uid}-y`}>x₂ = {fmt(view.y[Math.min(iy, view.y.length - 1)])}<input id={`${uid}-y`} type="range" min="0" max={view.y.length - 1} value={iy} onChange={(e) => setIy(Number(e.target.value))} /></label>
          <output className="point-value" aria-live="polite">f(x) = {value === undefined ? 'Unavailable' : fmt(value)}</output>
        </div>
        <p>Values are evaluated by the book’s Python implementation at the sampled coordinates.</p>
      </details>
      <a className="plot-data-link" href={`${base}/data/${id}.json`} download>Download plot data (JSON)</a>
    </>}
  </div>;
}

import { useEffect, useMemo, useRef, useState } from 'react';

type Region = { id: string; x: number[]; y: number[]; z: (number | null)[][] };
type View = Region & {
  label: string; bounds: number[][]; note?: string; regions?: Region[];
  axisIndices: number[]; axisLabels: string[]; fixedCoordinates: Record<string, number>;
  plotType?: string; gridKind?: string; xEdges?: number[]; yEdges?: number[];
};
type Slice = View & { value: number; optimumOnSlice: boolean };
type Grid = {
  id: string; dimension: number; defaultViewId: string; bounds: number[][];
  x: number[]; y: number[]; z: number[][]; views: View[]; slices?: Slice[];
  optimum: { point: number[]; value: number } | null;
  optima: number[][] | null; optimumValue: number | null;
  optimumSet?: unknown; plotTarget: 'objective' | 'expectation';
};
type Props = { id: string; name: string; base: string; compact?: boolean; dark?: boolean };
let plotlyPromise: Promise<any> | undefined;
const loadPlotly = () => plotlyPromise ||= import('plotly.js-dist-min').then((m) => m.default);
const fmt = (n: number | null | undefined) => typeof n === 'number' && Number.isFinite(n) ? Number(n.toPrecision(8)).toString() : 'Unavailable';
const coordinate = (i: number) => `x${String(i + 1).replace(/[0-9]/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)])}`;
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
    const slice = data.slices?.[Math.max(0, sliceIndex)];
    return slice ? { ...selected, ...slice, fixedCoordinates: { ...selected.fixedCoordinates, x3: slice.value } } : selected;
  }, [data, viewId, sliceIndex]);

  const referencePoints = useMemo(() => {
    if (!view || !data?.optima) return [];
    const [a, b] = view.axisIndices;
    return data.optima.filter((p) => p[a] >= view.bounds[0][0] && p[a] <= view.bounds[0][1] && p[b] >= view.bounds[1][0] && p[b] <= view.bounds[1][1] && Object.entries(view.fixedCoordinates).every(([key, value]) => Math.abs(p[Number(key.slice(1)) - 1] - value) < 1e-12));
  }, [view, data]);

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
    const [a, b] = view.axisIndices;
    const [axisX, axisY] = [coordinate(a), coordinate(b)];
    const target = data.plotTarget === 'expectation' ? 'E[Y(x)]' : 'f(x)';
    const finite = view.z.flat().filter((v): v is number => v !== null && Number.isFinite(v));
    const low = Math.min(...finite), high = Math.max(...finite);
    const traces: any[] = (view.regions || [view]).map((region, regionIndex) => ({
      type: surface ? 'surface' : isStep ? 'heatmap' : 'contour',
      x: isStep ? view.xEdges || region.x : region.x,
      y: isStep ? view.yEdges || region.y : region.y,
      z: region.z, colorscale: colors, showscale: !compact && regionIndex === 0,
      cmin: low, cmax: high, zmin: low, zmax: high, connectgaps: false, hoverongaps: false,
      hovertemplate: `${axisX} = %{x:.5g}<br>${axisY} = %{y:.5g}<br>${target} = %{z:.7g}<extra></extra>`,
      colorbar: { title: { text: target, side: 'top' }, thickness: 10, len: .7, outlinewidth: 0, tickfont: { size: 11, color: ink } },
      ...(surface ? { lighting: { ambient: .75, diffuse: .8, roughness: .9 }, contours: { z: { show: false } } } : isStep ? { zsmooth: false } : { autocontour: false, contours: { start: low, end: high, size: (high - low) / 18 || 1, coloring: 'heatmap', showlines: true }, line: { width: .45, color: 'rgba(255,255,255,.4)' } }),
    }));
    if (referencePoints.length && data.optimumValue !== null) {
      traces.push({ type: surface ? 'scatter3d' : 'scatter', mode: 'markers', x: referencePoints.map((p) => p[a]), y: referencePoints.map((p) => p[b]), ...(surface ? { z: referencePoints.map(() => data.optimumValue) } : {}), marker: { color: '#fa785c', size: surface ? 4 : 8, line: { width: 1.5, color: dark ? '#fff' : '#102b3a' } }, hovertemplate: `Reference optimum<br>${target} = ${fmt(data.optimumValue)}<extra></extra>`, showlegend: false });
    }
    if (inspect && view.z[safeY][safeX] !== null) {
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
        scene: { xaxis: axis(axisX), yaxis: axis(axisY), zaxis: axis(target), bgcolor: 'rgba(0,0,0,0)', camera: { eye: { x: 1.05, y: -1.18, z: .88 } }, aspectmode: 'manual', aspectratio: { x: 1, y: 1, z: .65 } },
        xaxis: { ...axis(axisX), constrain: 'domain' },
        yaxis: { ...axis(axisY), scaleanchor: 'x', scaleratio: 1, constrain: 'domain' },
        dragmode: surface ? 'orbit' : 'zoom',
      }, { responsive: true, displayModeBar: false, displaylogo: false, scrollZoom: false });
      if (!cancelled) setRendered(true);
    }).catch(() => { if (!cancelled) setError('This device could not draw the plot. Try the contour view, or use the image and data below.'); });
    return () => { cancelled = true; };
  }, [view, data, mode, dark, compact, reset, ix, iy, inspect, referencePoints]);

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
      {data.views.length > 1 && !data.slices && <label htmlFor={`${uid}-domain`}>{data.dimension > 2 ? 'Slice' : 'Display window'}<select id={`${uid}-domain`} value={viewId} onChange={(e) => setViewId(e.target.value)}>{data.views.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>}
      {data.slices && <label className="slice-control" htmlFor={`${uid}-slice`}>Fixed coordinate x₃ <output>{data.slices[Math.max(0, sliceIndex)].value}</output><input id={`${uid}-slice`} type="range" min="0" max={data.slices.length - 1} step="1" value={sliceIndex} onChange={(e) => setSliceIndex(Number(e.target.value))} /><span>Two-coordinate slice of a three-dimensional function.</span></label>}
      {!data.slices && view && <span className="window-label">{`x₁ ∈ [${fmt(view.xEdges?.[0] ?? view.x[0])}, ${fmt(view.xEdges?.at(-1) ?? view.x.at(-1)!)}]; x₂ ∈ [${fmt(view.yEdges?.[0] ?? view.y[0])}, ${fmt(view.yEdges?.at(-1) ?? view.y.at(-1)!)}]`}</span>}
      {!data.slices && view && data.dimension > 2 && <p className="fixed-coordinates">Fixed coordinates: {Object.entries(view.fixedCoordinates).map(([key, value]) => `${coordinate(Number(key.slice(1)) - 1)} = ${value}`).join('; ')}.</p>}
      {data.plotTarget === 'expectation' && <p className="target-note">This plot shows the expected objective. The Python file also provides random observations with an explicit random generator.</p>}
    </div>}
    <div className="plot-canvas-wrap">
      {(!rendered || error) && <div className="plot-fallback"><img src={`${base}/images/${id}.png`} alt={`${name}: default reference preview`} /><p role="status">{error ? `${error} The image shows the default reference preview.` : 'Default reference preview. Loading interactive landscape…'}</p></div>}
      <div ref={plot} id={uid} className="plot-canvas" role="img" aria-label={`${name}: ${id === 'step' ? 'discrete cells' : mode === 'surface' ? 'rotatable three-dimensional surface' : 'contour plot'}. Coordinates are x one and x two. Objective values are shown by colour. ${compact ? 'Open the function page for keyboard-accessible values.' : 'Use the grid inspector below for keyboard-accessible values.'}`} />
    </div>
    <div className="plot-footnote"><span>{mode === 'surface' && id !== 'step' ? 'Drag to rotate. Hover to inspect.' : 'Drag to zoom. Hover to inspect.'}</span>{!compact && view && <span>{view.x.length} × {view.y.length} {id === 'step' ? 'cells' : 'grid'} · Linear values</span>}</div>
    {!compact && view && <>
      <p className="sampling-note">{id === 'step' ? 'Cells show constant values. Jumps occur at half-integers. No interpolation is used.' : 'This finite grid can miss narrow features. The formula and Python code define the function.'}{data?.slices && (data.slices[Math.max(0, sliceIndex)].optimumOnSlice ? ' The marked reference optimum lies in this slice.' : ' The full-function reference optimum lies outside this slice.')}</p>
      {view.note && <p className="sampling-note">{view.note}</p>}
      {id === 'helical_valley' && <p className="sampling-note">The excluded axis and branch cut separate the plotted regions. The surface does not bridge these gaps.</p>}
      {data?.optimumValue === null ? <p className="sampling-note">No certified global minimum is supplied for this instance. No optimum marker is shown.</p> : data?.optima && <p className="sampling-note">{referencePoints.length} supplied reference {referencePoints.length === 1 ? 'point lies' : 'points lie'} in this view. A marker need not coincide with a grid sample.</p>}
      <details className="grid-inspector" onToggle={(e) => setInspect(e.currentTarget.open)}>
        <summary>Inspect a grid point <span>Keyboard-accessible values</span></summary>
        <div className="inspector-fields">
          <label htmlFor={`${uid}-x`}>x₁ = {fmt(view.x[Math.min(ix, view.x.length - 1)])}<input id={`${uid}-x`} type="range" min="0" max={view.x.length - 1} value={ix} onChange={(e) => setIx(Number(e.target.value))} /></label>
          <label htmlFor={`${uid}-y`}>x₂ = {fmt(view.y[Math.min(iy, view.y.length - 1)])}<input id={`${uid}-y`} type="range" min="0" max={view.y.length - 1} value={iy} onChange={(e) => setIy(Number(e.target.value))} /></label>
          <output className="point-value" aria-live="polite">{data?.plotTarget === 'expectation' ? 'E[Y(x)]' : 'f(x)'} = {value === null ? 'Unavailable (excluded point)' : fmt(value)}</output>
        </div>
        <p>Values are evaluated by the book’s Python implementation at the sampled coordinates.</p>
      </details>
    </>}
    {!compact && <a className="plot-data-link" href={`${base}/data/${id}.json`} download>Download plot data (JSON)</a>}
  </div>;
}

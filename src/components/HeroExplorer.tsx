import { useState } from 'react';
import Landscape from './Landscape';

const presets = [
  { id: 'rastrigin', name: 'Rastrigin', type: 'Many local minima', domain: 'x₁, x₂ ∈ [−5.12, 5.12]', formula: '20 + ∑ᵢ₌₁² [xᵢ² − 10 cos(2πxᵢ)]' },
  { id: 'sphere', name: 'Sphere', type: 'One smooth basin', domain: 'x₁, x₂ ∈ [−100, 100]', formula: 'x₁² + x₂²' },
  { id: 'rosenbrock', name: 'Rosenbrock', type: 'A narrow curved valley', domain: 'Local display window; full domain on function page', formula: '100(x₂ − x₁²)² + (x₁ − 1)²' },
];
export default function HeroExplorer({ base }: { base: string }) {
  const [selected, setSelected] = useState(0);
  const p = presets[selected];
  return <div className="hero-explorer">
    <div className="hero-explorer-top"><span className="eyebrow">A landscape to explore</span><span className="small-label">LIVE VIEW</span></div>
    <div className="hero-presets" aria-label="Choose a function">{presets.map((v, i) => <button key={v.id} type="button" aria-pressed={i === selected} onClick={() => setSelected(i)}>{v.name}</button>)}</div>
    <Landscape key={p.id} id={p.id} name={p.name} base={base} compact dark />
    <div className="hero-plot-caption"><div><strong>{p.type}</strong><span>{p.domain}</span><span className="hero-formula">f(x) = {p.formula}</span></div><a href={`${base}/functions/${p.id}/`}>Open function</a></div>
  </div>;
}

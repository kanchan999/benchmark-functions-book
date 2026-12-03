import generated from '../data/generated.json';
import chapter57 from '../data/editorial-ch5-7.json';
import chapter6 from '../data/editorial-ch6.json';

export interface Editorial {
  tagline: string; description: string; chapter: number; section: string;
  formula: string; domainLatex: string; properties: string[]; categories: string[];
  optimumText: string; insightTitle: string; insight: string; exercise: string;
  technicalNote: string; references: { label: string; url: string }[];
}
export interface GeneratedBenchmark {
  id: string; name: string; dimension: number; bounds: number[][];
  optima: number[][] | null; optimumValue: number | null; notes: string;
  pythonFilename: string; pythonSource: string; sourceHash: string; sourceFile: string;
  dataUrl: string; thumbnailUrl: string; featuresUrl: string; defaultViewId: string;
  plotTarget: 'objective' | 'expectation'; samplePythonAPI?: string;
  featureSummary: Record<string, { mean: number | null; sd: number | null; valid_replicates: number }>;
  featureProtocol: { python: string; packages: Record<string, string>; [key: string]: unknown };
  featureDiagnostics: { seed?: number; family?: string; warning?: string }[];
  featureScope: string;
}
export type Benchmark = GeneratedBenchmark & Editorial;
const editorial: Record<string, Editorial> = { ...chapter57, ...chapter6 };
export const catalog: Benchmark[] = (generated as GeneratedBenchmark[]).map((entry) => {
  if (!editorial[entry.id]) throw new Error(`Missing editorial entry: ${entry.id}`);
  return { ...entry, ...editorial[entry.id] };
});
export const release = '0.2';

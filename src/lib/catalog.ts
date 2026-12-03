import generated from '../data/generated.json';
import editorial from '../data/editorial.json';

export const catalog = generated.map((entry) => ({
  ...entry,
  ...editorial[entry.id as keyof typeof editorial],
}));
export type Benchmark = (typeof catalog)[number];

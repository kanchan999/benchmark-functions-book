#!/usr/bin/env node
/** Verify all 68 scientific exports and the static site. No network or Python is required.
 * --exports-only validates public exports before a site build; it makes no route/link claim.
 * In-memory corruption probes run in both modes and never modify the checked artifacts.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import katex from 'katex';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const exportsOnly = process.argv.includes('--exports-only');
const assets = exportsOnly ? path.join(root, 'public') : dist;
const base = process.env.BASE_PATH || '/';
const origin = new URL(process.env.SITE_URL || 'http://localhost:4321').origin;
// Explicit registry scope. Do not infer completeness from whichever exports happen to exist.
const chapterIds = {
  5: ['sphere', 'axis_parallel_ellipse', 'cubic_sum', 'powell_sum', 'schumer_steiglitz', 'sum_of_squares', 'brown', 'chung_reynolds', 'dixon_price', 'perm', 'rosenbrock', 'schwefel_12', 'trid', 'zakharov', 'quartic_noise', 'schwefel_221', 'schwefel_222', 'step', 'bartels_conn', 'booth', 'eavd', 'leon', 'matyas', 'powell_singular', 'quadratic_asymmetric'],
  6: ['ackley', 'csendes', 'griewank', 'stretched_v', 'alpine2', 'cosine_mixture', 'levy', 'rastrigin', 'salomon', 'weierstrass', 'alpine1', 'deb1', 'mishra1', 'mishra2', 'mishra7', 'mishra11', 'parsopoulos', 'periodic', 'schaffer_f7', 'schwefel226', 'adjiman', 'biggs_exp5', 'bird', 'bohachevsky1', 'branin', 'bukin6', 'cross_in_tray', 'deb3', 'deckkers_aarts', 'egg_crate', 'egg_holder', 'goldstein_price', 'hartmann3', 'hartmann6', 'hosaki', 'keane', 'langerman', 'schaffer_f6', 'shubert', 'six_hump_camel', 'vincent'],
  7: ['absolute_value_sum', 'helical_valley'],
};
const expectedIds = Object.values(chapterIds).flat();
const pilotIds = ['sphere', 'rosenbrock', 'rastrigin', 'ackley', 'griewank', 'step', 'absolute_value_sum', 'hartmann3'];
const expectedDimensions = { 2: 62, 3: 2, 4: 1, 5: 2, 6: 1 };
const nativeDimensions = { hartmann3: 3, helical_valley: 3, powell_singular: 4, biggs_exp5: 5, langerman: 5, hartmann6: 6 };
const withoutPointOptima = new Set(['step', 'mishra1', 'mishra7', 'mishra11', 'langerman']);
const countKeys = ['parityPoints', 'gridPoints', 'finiteGridPoints', 'maskedGridPoints', 'views', 'slices', 'referenceOptimaChecked', 'invalidInputChecks'];
const counts = { catalogCount: 68, dimensionCounts: {}, routes: 0, compatibilityRedirects: 0, localLinks: 0, anchors: 0, cssReferences: 0, moduleImports: 0, editorialEntries: 0, mathExpressions: 0, pythonDownloads: 0, featureRecords: 0, incompleteFeatureFields: 0, plotViews: 0, hartmannSlices: 0, gridPoints: 0, finiteGridValues: 0, maskedGridValues: 0, helicalRegions: 0, negativeChecks: 0 };
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const close = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b));
const requireValue = (condition, message) => assert.ok(condition, message);
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
const sorted = (values) => [...values].sort();
const chapterOf = (id) => Number(Object.keys(chapterIds).find((chapter) => chapterIds[chapter].includes(id)));
const targetOf = (id) => id === 'quartic_noise' ? 'expectation' : 'objective';

function finiteTree(value, context) {
  if (typeof value === 'number') requireValue(Number.isFinite(value), `${context}: nonfinite number`);
  else if (Array.isArray(value)) value.forEach((item, i) => finiteTree(item, `${context}[${i}]`));
  else if (value && typeof value === 'object') Object.entries(value).forEach(([key, item]) => finiteTree(item, `${context}.${key}`));
}

async function json(file) {
  const value = JSON.parse(await readFile(file, 'utf8'));
  finiteTree(value, path.relative(root, file));
  return value;
}

async function inventory(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix + entry.name;
    requireValue(!entry.isSymbolicLink(), `Build contains a symbolic link: ${relative}`);
    if (entry.isDirectory()) files.push(...await inventory(path.join(directory, entry.name), `${relative}/`));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

function validBounds(bounds, dimension, context) {
  requireValue(Array.isArray(bounds) && bounds.length === dimension, `${context}: wrong bounds dimension`);
  bounds.forEach((pair) => requireValue(Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite) && pair[0] < pair[1], `${context}: invalid bounds`));
}

function validPoint(point, bounds, context) {
  requireValue(Array.isArray(point) && point.length === bounds.length && point.every((v, i) => Number.isFinite(v) && v >= bounds[i][0] && v <= bounds[i][1]), `${context}: invalid point`);
}

function fixedCoordinates(view, entry, context, labels = true) {
  assert.deepEqual(view.axisIndices, [0, 1], `${context}: incorrect displayed axes`);
  if (labels) assert.deepEqual(view.axisLabels, ['x1', 'x2'], `${context}: incorrect axis labels`);
  const fixed = view.fixedCoordinates;
  requireValue(fixed && typeof fixed === 'object' && !Array.isArray(fixed), `${context}: missing fixed coordinates`);
  const keys = Array.from({ length: entry.dimension - 2 }, (_, i) => `x${i + 3}`);
  assert.deepEqual(sorted(Object.keys(fixed)), sorted(keys), `${context}: incomplete or extra fixed coordinates`);
  for (const key of keys) {
    const i = Number(key.slice(1)) - 1;
    requireValue(Number.isFinite(fixed[key]) && fixed[key] >= entry.bounds[i][0] && fixed[key] <= entry.bounds[i][1], `${context}: fixed ${key} leaves its bounds`);
  }
}

function onSlice(point, view) {
  return point[0] >= view.bounds[0][0] && point[0] <= view.bounds[0][1]
    && point[1] >= view.bounds[1][0] && point[1] <= view.bounds[1][1]
    && Object.entries(view.fixedCoordinates).every(([key, value]) => close(point[Number(key.slice(1)) - 1], value));
}

function optimumMetadata(entry) {
  const { id, optimumValue, optima } = entry;
  requireValue(id === 'langerman' ? optimumValue === null : Number.isFinite(optimumValue), `${id}: reference value must remain nullable only for Langerman`);
  if (withoutPointOptima.has(id)) requireValue(optima === null, `${id}: do not invent isolated optimum markers for a set or unknown target`);
  else {
    requireValue(Array.isArray(optima) && optima.length > 0, `${id}: missing finite optimum set`);
    optima.forEach((point) => validPoint(point, entry.bounds, id));
    requireValue(new Set(optima.map((point) => JSON.stringify(point))).size === optima.length, `${id}: duplicate reference points`);
  }
  const set = entry.optimumSet;
  requireValue(set && nonempty(set.kind), `${id}: missing optimum-set metadata`);
  if (id === 'step') assert.deepEqual(set, { kind: 'box', bounds: [[-0.5, 0.5], [-0.5, 0.5]], lowerClosed: true, upperClosed: false, value: 0 }, 'Step optimum-set boundary convention differs');
  else if (id === 'langerman') requireValue(set.kind === 'unknown' && !Object.hasOwn(set, 'value') && nonempty(set.description), 'Langerman: unknown target was replaced by a numerical value');
  else if (withoutPointOptima.has(id)) requireValue(set.kind === 'manifold' && set.value === optimumValue && nonempty(set.description), `${id}: missing manifold description/value`);
  else requireValue(set.kind === 'finite' && set.count === optima.length && nonempty(set.description), `${id}: incorrect finite target count`);
  if (id === 'perm') assert.deepEqual(optima, [[1, 2], [1903 / 1639, 2794 / 1639]], 'Perm: both two-dimensional optima must be preserved');
  if (id === 'dixon_price') {
    requireValue(optima.length === 2 && optima[0][0] === 1 && optima[1][0] === 1 && close(optima[0][1], 1 / Math.sqrt(2)) && close(optima[1][1], -1 / Math.sqrt(2)), 'Dixon–Price: both signed optima must be preserved');
  }
  if (id === 'helical_valley') {
    assert.deepEqual(optima, [[1, 0, 0]], 'Helical Valley: invalid reference point');
    requireValue(entry.domainExclusion === 'x1=x2=0' && nonempty(entry.angleConvention), 'Helical Valley: missing axis exclusion or angle convention');
  }
}

function featureSummary(summary, context) {
  requireValue(summary && typeof summary === 'object' && !Array.isArray(summary), `${context}: missing feature summary`);
  for (const key of ['audit.quad_full.adj_r2', 'fdc', 'ela_distr.skewness']) requireValue(Object.hasOwn(summary, key), `${context}: displayed feature ${key} is absent`);
  let incomplete = 0;
  for (const [key, item] of Object.entries(summary)) {
    requireValue(item && Number.isInteger(item.valid_replicates) && item.valid_replicates >= 0 && item.valid_replicates <= 20, `${context}/${key}: missing or invalid replicate count`);
    // Saved summaries report a statistic only when all 20 replications are valid.
    // In particular, 15 valid runs do not authorize coercing a null mean to zero.
    if (item.valid_replicates === 20) requireValue(Number.isFinite(item.mean) && Number.isFinite(item.sd) && item.sd >= 0, `${context}/${key}: complete replications require finite mean and standard deviation`);
    else {
      requireValue(item.mean === null && item.sd === null, `${context}/${key}: incomplete replications must retain null mean and standard deviation`);
      incomplete++;
    }
  }
  return incomplete;
}

function grid(view, bounds, entry, context, cells = false) {
  for (const [axis, limits] of [['x', bounds[0]], ['y', bounds[1]]]) {
    const values = view[axis];
    requireValue(Array.isArray(values) && values.length > 1 && values.every((v, i) => Number.isFinite(v) && v >= limits[0] && v <= limits[1] && (i === 0 || v > values[i - 1])), `${context}: invalid ${axis} coordinates`);
    if (cells) {
      const edges = view[`${axis}Edges`];
      requireValue(Array.isArray(edges) && edges.length === values.length + 1 && close(edges[0], limits[0]) && close(edges.at(-1), limits[1]), `${context}: invalid ${axis} cell edges`);
      edges.forEach((edge, i) => {
        requireValue(Number.isFinite(edge) && (i === 0 || edge > edges[i - 1]), `${context}: unordered cell edges`);
        if (i > 0 && i < edges.length - 1) requireValue(close(edge - Math.floor(edge), 0.5), `${context}: Step boundary is not a half-integer`);
      });
      values.forEach((v, i) => requireValue(close(v, (edges[i] + edges[i + 1]) / 2), `${context}: cell centre differs from its edges`));
    } else requireValue(close(values[0], limits[0]) && close(values.at(-1), limits[1]), `${context}: grid does not cover its stated bounds`);
  }
  requireValue(Array.isArray(view.z) && view.z.length === view.y.length, `${context}: wrong number of grid rows`);
  let finite = 0;
  let masked = 0;
  view.z.forEach((row, iy) => {
    requireValue(Array.isArray(row) && row.length === view.x.length, `${context}: wrong grid row width`);
    row.forEach((value, ix) => {
      const excluded = entry.id === 'helical_valley' && view.x[ix] === 0 && view.y[iy] === 0;
      if (excluded) {
        requireValue(value === null, `${context}: excluded-axis point must be null, never evaluated`);
        masked++;
      } else {
        requireValue(Number.isFinite(value), `${context}: unexpected null or nonfinite value away from the excluded axis`);
        if (entry.optimumValue !== null) requireValue(value >= entry.optimumValue - 1e-8 * Math.max(1, Math.abs(entry.optimumValue)), `${context}: value below the supplied reference minimum`);
        if (cells) requireValue(value === Math.floor(view.x[ix] + 0.5) ** 2 + Math.floor(view.y[iy] + 0.5) ** 2, `${context}: Step cell value disagrees with floor(x+0.5)`);
        finite++;
      }
    });
  });
  return { gridPoints: finite + masked, finiteGridPoints: finite, maskedGridPoints: masked };
}

function helicalRegions(view, context, masked) {
  assert.deepEqual(view.masks, [{ reason: 'excluded_axis', condition: 'x1=0 and x2=0', count: masked }], `${context}: missing or incorrect excluded-axis mask`);
  requireValue(Array.isArray(view.nonfiniteReasons) && view.nonfiniteReasons.length > 0 && view.nonfiniteReasons.every(nonempty), `${context}: missing null-cell explanation`);
  requireValue(Array.isArray(view.discontinuities) && view.discontinuities.some((d) => d.condition === 'x1=0 and x2<0' && d.rendering === 'separate-regions'), `${context}: missing branch-cut rendering rule`);
  requireValue(Array.isArray(view.regions) && view.regions.length === 3, `${context}: branch cut needs three separate trace regions`);
  assert.deepEqual(sorted(view.regions.map((region) => region.id)), ['lower-left', 'lower-right', 'upper'], `${context}: invalid trace region IDs`);
  for (const region of view.regions) {
    const xs = view.x.map((_, i) => i).filter((i) => region.id === 'lower-left' ? view.x[i] < 0 : region.id === 'lower-right' ? view.x[i] >= 0 : true);
    const ys = view.y.map((_, i) => i).filter((i) => region.id === 'upper' ? view.y[i] >= 0 : view.y[i] <= 0);
    assert.deepEqual(region.x, xs.map((i) => view.x[i]), `${context}/${region.id}: region crosses the branch cut or drops required coordinates`);
    assert.deepEqual(region.y, ys.map((i) => view.y[i]), `${context}/${region.id}: invalid half-plane coverage`);
    assert.deepEqual(region.z, ys.map((iy) => xs.map((ix) => view.z[iy][ix])), `${context}/${region.id}: region values or axis masks differ from the grid`);
  }
}

function plotTargets(data, entry) {
  for (const key of ['bounds', 'optima', 'optimumValue', 'optimumSet', 'plotTarget']) assert.deepEqual(data[key], entry[key], `${entry.id}: plot ${key} differs from catalog`);
  assert.deepEqual(data.optimum, entry.optima === null ? null : { point: entry.optima[0], value: entry.optimumValue }, `${entry.id}: legacy first-optimum field differs`);
}

function plotChecks(data, entry) {
  const id = entry.id;
  requireValue(data.schemaVersion === 2 && data.id === id && data.dimension === entry.dimension && data.objectiveSense === 'minimize', `${id}: invalid plot identity/schema`);
  plotTargets(data, entry);
  requireValue(data.sourceHash === entry.sourceHash && data.pythonHash === entry.pythonHash, `${id}: plot provenance differs`);
  requireValue(Array.isArray(data.views) && data.views.length > 0 && new Set(data.views.map((v) => v.id)).size === data.views.length, `${id}: missing or duplicate views`);
  const defaultView = data.views.find((v) => v.id === data.defaultViewId);
  requireValue(defaultView && entry.defaultViewId === data.defaultViewId, `${id}: missing default view`);
  const totals = { gridPoints: 0, finiteGridPoints: 0, maskedGridPoints: 0 };
  const addGrid = (stats) => Object.keys(totals).forEach((key) => { totals[key] += stats[key]; });
  for (const view of data.views) {
    const context = `${id}/${view.id}`;
    requireValue(nonempty(view.id) && nonempty(view.label) && nonempty(view.note), `${context}: missing view description`);
    fixedCoordinates(view, entry, context);
    validBounds(view.bounds, 2, context);
    view.bounds.forEach((b, i) => requireValue(b[0] >= entry.bounds[i][0] && b[1] <= entry.bounds[i][1], `${context}: view leaves the declared domain`));
    const cells = id === 'step';
    requireValue(view.gridKind === (cells ? 'cells' : 'nodes') && view.plotType === (cells ? 'heatmap' : 'surface'), `${context}: plot interpolation convention differs`);
    requireValue(view.plotTarget === targetOf(id), `${context}: objective/expectation target differs`);
    const stats = grid(view, view.bounds, entry, context, cells);
    requireValue(view.sampleCount === stats.gridPoints && view.validSampleCount === stats.finiteGridPoints, `${context}: sample/valid-sample count differs`);
    if (id === 'helical_valley') helicalRegions(view, context, stats.maskedGridPoints);
    else for (const key of ['masks', 'nonfiniteReasons', 'regions', 'discontinuities']) requireValue(view[key] === undefined, `${context}: unexpected excluded-domain metadata`);
    if (view.id === 'reference-slice' || view.id.startsWith('reference-')) requireValue(entry.optima?.some((point) => onSlice(point, view)), `${context}: claimed reference slice misses every reference optimum`);
    addGrid(stats);
  }
  // The top-level arrays are compatibility aliases of the declared default view.
  for (const key of ['x', 'y', 'z', 'plotType', 'gridKind', 'axisIndices', 'axisLabels', 'fixedCoordinates', 'xEdges', 'yEdges', 'masks', 'nonfiniteReasons', 'regions']) assert.deepEqual(data[key], defaultView[key], `${id}: default ${key} differs`);
  if (id === 'hartmann3') {
    requireValue(Array.isArray(data.slices) && data.slices.length === 22 && data.sliceAxis === 'x3', 'Hartmann: expected 22 x3 slices');
    requireValue(data.defaultSliceValue === data.optimum.point[2] && defaultView.fixedCoordinates.x3 === data.defaultSliceValue, 'Hartmann: default slice misses its reference optimum');
    const referenceSlices = data.slices.filter((slice) => slice.optimumOnSlice);
    requireValue(referenceSlices.length === 1 && referenceSlices[0].value === data.defaultSliceValue, 'Hartmann: incorrect optimum marker assignment');
    assert.deepEqual(referenceSlices[0].z, defaultView.z, 'Hartmann: default/reference grid values differ');
    data.slices.forEach((slice, i) => {
      const context = `hartmann3/slice-${i}`;
      requireValue(Number.isFinite(slice.value) && slice.value >= 0 && slice.value <= 1 && (i === 0 || slice.value > data.slices[i - 1].value), `${context}: invalid ordering`);
      fixedCoordinates(slice, entry, context, false);
      requireValue(slice.fixedCoordinates.x3 === slice.value, `${context}: coordinate and value differ`);
      requireValue(slice.optimumOnSlice === (slice.value === data.defaultSliceValue), `${context}: optimum marker appears on the wrong slice`);
      assert.deepEqual(slice.x, defaultView.x, `${context}: x coordinates differ`);
      assert.deepEqual(slice.y, defaultView.y, `${context}: y coordinates differ`);
      addGrid(grid(slice, entry.bounds.slice(0, 2), entry, context));
    });
    requireValue(data.slices[0].value === 0 && data.slices.at(-1).value === 1, 'Hartmann: slice range is incomplete');
  } else requireValue(data.slices === undefined, `${id}: unexpected legacy Hartmann slice list`);
  return totals;
}

async function editorialChecks(catalog) {
  const ch57 = await json(path.join(root, 'src/data/editorial-ch5-7.json'));
  const ch6 = await json(path.join(root, 'src/data/editorial-ch6.json'));
  assert.deepEqual(sorted(Object.keys(ch57)), sorted([...chapterIds[5], ...chapterIds[7]]), 'Chapter 5/7 editorial coverage differs');
  assert.deepEqual(sorted(Object.keys(ch6)), sorted(chapterIds[6]), 'Chapter 6 editorial coverage differs');
  const editorial = { ...ch57, ...ch6 };
  const categories = new Set(['smooth', 'multimodal', 'nonsmooth', 'discontinuous', 'convex', 'separable', 'coupled', 'slice', 'expectation']);
  for (const entry of catalog) {
    const e = editorial[entry.id];
    requireValue(e.chapter === entry.chapter && new RegExp(`^${entry.chapter}\\.\\d+(?:\\.\\d+)?$`).test(e.section), `${entry.id}: invalid book section`);
    for (const key of ['tagline', 'description', 'formula', 'domainLatex', 'optimumText', 'insightTitle', 'insight', 'exercise', 'technicalNote']) requireValue(nonempty(e[key]), `${entry.id}: missing editorial ${key}`);
    requireValue(Array.isArray(e.properties) && e.properties.length > 0 && e.properties.every(nonempty), `${entry.id}: missing properties`);
    requireValue(Array.isArray(e.categories) && e.categories.length > 0 && e.categories.every((c) => categories.has(c)) && new Set(e.categories).size === e.categories.length, `${entry.id}: unsupported or duplicate categories`);
    requireValue(Array.isArray(e.references) && e.references.every((r) => nonempty(r.label) && typeof r.url === 'string' && new URL(r.url).protocol === 'https:'), `${entry.id}: invalid reference link`);
    for (const key of ['formula', 'domainLatex']) {
      katex.renderToString(e[key], { displayMode: true, throwOnError: true, strict: 'error' });
      counts.mathExpressions++;
    }
    counts.editorialEntries++;
  }
}

async function scientificChecks(catalog, files) {
  const report = await json(path.join(assets, 'data/verification.json'));
  requireValue(report.schemaVersion === 2 && report.status === 'passed' && report.canonicalDefinitionsUnchanged === true, 'Export verification report is missing or failed');
  requireValue(report.catalogCount === 68, 'Export verification catalog count differs');
  assert.deepEqual(sorted(report.catalogIds), sorted(expectedIds), 'Export verification scope differs');
  assert.deepEqual(sorted(report.pilotIds), sorted(pilotIds), 'Original pilot compatibility scope differs');
  assert.deepEqual(report.dimensions, expectedDimensions, 'Export dimension counts differ');
  assert.deepEqual(sorted(Object.keys(report.canonicalSourceHashes)), ['benchmarks_ch5.py', 'benchmarks_ch6.py', 'benchmarks_ch7.py'], 'Canonical source-hash scope differs');
  requireValue(Object.values(report.canonicalSourceHashes).every((hash) => /^[a-f0-9]{64}$/.test(hash)), 'Invalid canonical source hash');
  requireValue(Array.isArray(report.checks) && report.checks.length === 68, 'Export verification entries differ');
  assert.deepEqual(sorted(report.checks.map((c) => c.id)), sorted(expectedIds), 'Missing or duplicate verification entries');
  const actualDimensions = {};
  const reportTotals = Object.fromEntries(countKeys.map((key) => [key, 0]));
  const datasets = new Map();
  for (const entry of catalog) {
    const id = entry.id;
    requireValue(nonempty(entry.name) && entry.dimension === (nativeDimensions[id] || 2) && entry.chapter === chapterOf(id), `${id}: incorrect name, dimension or chapter`);
    actualDimensions[entry.dimension] = (actualDimensions[entry.dimension] || 0) + 1;
    validBounds(entry.bounds, entry.dimension, id);
    optimumMetadata(entry);
    requireValue(entry.plotTarget === targetOf(id), `${id}: plot target differs`);
    for (const key of ['sourceHash', 'pythonHash']) requireValue(/^[a-f0-9]{64}$/.test(entry[key]), `${id}: invalid ${key}`);
    requireValue(entry.sourceFile === `verification/benchmarks_ch${entry.chapter}.py`, `${id}: invalid definition source`);
    requireValue(report.canonicalSourceHashes[path.posix.basename(entry.sourceFile)] === entry.sourceHash, `${id}: source hash differs from manifest`);
    requireValue(entry.pythonFilename === `${id}.py` && entry.dataUrl === `/data/${id}.json` && entry.featuresUrl === `/data/${id}-features.json` && entry.thumbnailUrl === `/images/${id}.svg`, `${id}: export filenames differ`);
    const python = await readFile(path.join(assets, 'python', entry.pythonFilename));
    const source = python.toString('utf8');
    requireValue(sha256(python) === entry.pythonHash && source === entry.pythonSource, `${id}: Python download differs from catalog source/hash`);
    requireValue(source.includes(`Canonical source: ${entry.sourceFile}\n`) && source.includes(`Canonical source SHA256: ${entry.sourceHash}\n`) && /^def evaluate\(X\):/m.test(source), `${id}: Python API/provenance differs`);
    requireValue(source.includes(`PLOT_TARGET = '${targetOf(id)}'`), `${id}: Python target differs`);
    if (id === 'quartic_noise') requireValue(entry.samplePythonAPI === 'quartic_noise_sample(X, rng)' && /^def quartic_noise_sample\(X, rng\):/m.test(source) && /^def sample_evaluate\(X, rng\):/m.test(source) && /return quartic_noise_sample\(_validated_points\(X\), rng\)/.test(source), 'Quartic: missing explicit-generator observation API');
    else requireValue(entry.samplePythonAPI === null && !/^def sample_evaluate\(/m.test(source), `${id}: unexpected stochastic observation API`);
    counts.pythonDownloads++;
    for (const extension of ['svg', 'png']) requireValue(files.has(`images/${id}.${extension}`), `${id}: missing ${extension} preview`);

    const features = await json(path.join(assets, 'data', `${id}-features.json`));
    requireValue(features.schemaVersion === 1 && features.id === id && features.dimension === entry.dimension && features.sourceHash === entry.sourceHash, `${id}: feature record identity differs`);
    for (const key of ['bounds', 'featureSummary', 'featureProtocol', 'featureDiagnostics', 'featureScope', 'plotTarget']) assert.deepEqual(features[key], entry[key], `${id}: feature record ${key} differs from catalog`);
    const protocol = entry.featureProtocol;
    requireValue(protocol?.sample_size === 1024 && nonempty(protocol.packages?.numpy) && nonempty(protocol.packages?.pflacco) && nonempty(protocol.python), `${id}: missing measurement protocol`);
    for (const key of ['sampler', 'ela_coordinates', 'objective_scale', 'fdc', 'sd', 'random_state', 'full_quadratic']) requireValue(nonempty(protocol[key]), `${id}: missing protocol ${key}`);
    assert.deepEqual(protocol.seeds, Array.from({ length: 20 }, (_, i) => i), `${id}: measurement seeds differ`);
    requireValue(protocol.source_sha256?.[path.posix.basename(entry.sourceFile)] === entry.sourceHash, `${id}: measurement and evaluator source hashes differ`);
    requireValue(Array.isArray(entry.featureDiagnostics) && nonempty(entry.featureScope), `${id}: missing feature diagnostics/scope`);
    counts.incompleteFeatureFields += featureSummary(entry.featureSummary, id);
    if (id === 'langerman' || id === 'mishra7') assert.deepEqual(entry.featureSummary.fdc, { mean: null, sd: null, valid_replicates: 0 }, `${id}: unavailable FDC must remain null`);
    counts.featureRecords++;

    const data = await json(path.join(assets, 'data', `${id}.json`));
    const stats = plotChecks(data, entry);
    datasets.set(id, data);
    counts.plotViews += data.views.length;
    counts.hartmannSlices += data.slices?.length || 0;
    counts.gridPoints += stats.gridPoints;
    counts.finiteGridValues += stats.finiteGridPoints;
    counts.maskedGridValues += stats.maskedGridPoints;
    if (id === 'helical_valley') counts.helicalRegions += data.views.reduce((sum, view) => sum + view.regions.length, 0);
    const check = report.checks.find((item) => item.id === id);
    const expectedParity = 257 + 2 ** entry.dimension + 1 - (id === 'helical_valley' ? 1 : 0);
    requireValue(check.status === 'passed' && check.standaloneMain === 'passed' && check.invalidInputChecks === 4 && check.parityPoints === expectedParity, `${id}: missing download parity/input/main checks`);
    requireValue(check.views === data.views.length && check.slices === (data.slices?.length || 0), `${id}: export view counts differ`);
    for (const key of Object.keys(stats)) requireValue(check[key] === stats[key], `${id}: export ${key} differs; total slots include masked points`);
    requireValue(check.referenceOptimaChecked === (entry.optima?.length || 0), `${id}: reference-point count differs`);
    assert.deepEqual(check.referenceTolerance, { relative: 1e-10, absolute: 1e-9 }, `${id}: reference tolerance differs`);
    if (entry.optima === null) requireValue(check.maxReferenceAbsoluteError === null, `${id}: reference error invented without point optima`);
    else requireValue(Number.isFinite(check.maxReferenceAbsoluteError) && check.maxReferenceAbsoluteError >= 0 && check.maxReferenceAbsoluteError <= 1e-9 + 1e-10 * Math.abs(entry.optimumValue), `${id}: reference error exceeds declared tolerance`);
    for (const key of countKeys) {
      requireValue(Number.isInteger(check[key]) && check[key] >= 0, `${id}: invalid report count ${key}`);
      reportTotals[key] += check[key];
    }
  }
  assert.deepEqual(actualDimensions, expectedDimensions, 'Catalog dimension counts differ');
  assert.deepEqual(report.totals, reportTotals, 'Manifest totals do not match the individual checks');
  requireValue(counts.maskedGridValues === 4 && counts.helicalRegions === 12, 'Helical Valley: expected four excluded-axis cells and twelve branch-safe regions');
  requireValue(counts.incompleteFeatureFields === 8, 'Historical incomplete-feature coverage changed; review missing-data policy');
  counts.dimensionCounts = actualDimensions;
  return datasets;
}

function entities(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt);/gi, (_, entity) => {
    if (entity[0] === '#') return String.fromCodePoint(parseInt(entity.slice(entity[1].toLowerCase() === 'x' ? 2 : 1), entity[1].toLowerCase() === 'x' ? 16 : 10));
    return ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[entity.toLowerCase()];
  });
}

function tags(source) {
  const cleaned = source.replace(/<!--[\s\S]*?-->/g, '').replace(/(<(?:script|style)\b(?:[^>"']|"[^"]*"|'[^']*')*>)[\s\S]*?<\/(?:script|style)\s*>/gi, '$1');
  return [...cleaned.matchAll(/<([a-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)].map((match) => {
    const attributes = {};
    for (const attribute of match[2].matchAll(/([^\s=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) attributes[attribute[1].toLowerCase()] = entities(attribute[2] ?? attribute[3] ?? attribute[4] ?? '');
    return { tag: match[1].toLowerCase(), attributes };
  });
}

async function linkChecks(files) {
  const documents = new Map();
  for (const file of files) if (/\.(html|svg)$/.test(file)) {
    const source = await readFile(path.join(dist, file), 'utf8');
    const elements = tags(source);
    const ids = new Set(elements.flatMap(({ tag, attributes: a }) => [a.id, tag === 'a' ? a.name : undefined].filter(Boolean)));
    documents.set(file, { source, elements, ids });
  }
  const publicPath = (file) => `${base}${file.endsWith('index.html') ? file.slice(0, -10) : file}`;
  function check(value, from, kind, checkAnchor = true) {
    requireValue(typeof value === 'string' && value.length > 0, `${from}: empty ${kind}`);
    if (/^(data|blob|mailto|tel):/i.test(value)) return;
    requireValue(!/[\u0000-\u0020\\]/.test(value) && !/undefined|\[object(?:%20| )Object\]/.test(value), `${from}: malformed ${kind} ${JSON.stringify(value)}`);
    requireValue(!/^javascript:/i.test(value), `${from}: executable URL in ${kind}`);
    const target = new URL(value, origin + publicPath(from));
    if (target.origin !== origin) return;
    requireValue(['http:', 'https:'].includes(target.protocol), `${from}: unsupported local URL protocol`);
    const pathname = decodeURIComponent(target.pathname);
    requireValue(pathname.startsWith(base), `${from}: ${value} escapes BASE_PATH=${base}`);
    const relative = pathname.slice(base.length);
    requireValue(!relative.startsWith('/') && !relative.split('/').includes('..'), `${from}: invalid local path ${value}`);
    const candidate = relative.endsWith('/') || relative === '' ? `${relative}index.html` : relative;
    const resolved = files.has(candidate) ? candidate : files.has(`${candidate}/index.html`) ? `${candidate}/index.html` : null;
    requireValue(resolved, `${from}: missing local target ${value} (resolved ${candidate})`);
    counts.localLinks++;
    if (target.hash && target.hash !== '#' && checkAnchor && documents.has(resolved)) {
      const fragment = decodeURIComponent(target.hash.slice(1)).split(':~:text=')[0];
      if (fragment) requireValue(documents.get(resolved).ids.has(fragment), `${from}: missing anchor ${value}`);
      counts.anchors++;
    }
  }
  function moduleReferences(source, file) {
    const imports = [...source.matchAll(/\b(?:import|export)\s*(?:[\w$\s{},*]*?\bfrom\s*)?["']([^"']+)["']/g), ...source.matchAll(/\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g)];
    for (const match of imports) if (/^(?:\.{1,2}\/|\/|https?:)/.test(match[1])) { check(match[1], file, 'module import', false); counts.moduleImports++; }
    // Vite's preload map contains paths relative to the configured public base.
    const preloadMap = source.match(/\bm\.f=(\["[^\]]*"\])/);
    if (source.includes('__vite__mapDeps') && preloadMap) for (const target of JSON.parse(preloadMap[1])) { check(`${base}${target}`, file, 'module preload', false); counts.moduleImports++; }
  }
  for (const [file, document] of documents) {
    for (const { attributes: a } of document.elements) {
      for (const attribute of ['href', 'src', 'xlink:href', 'component-url', 'renderer-url', 'before-hydration-url']) if (Object.hasOwn(a, attribute)) check(a[attribute], file, attribute);
      if (a.srcset && !a.srcset.startsWith('data:')) for (const item of a.srcset.split(',')) check(item.trim().split(/\s+/)[0], file, 'srcset');
    }
    if (file.endsWith('.html')) for (const script of document.source.matchAll(/<script\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/script\s*>/gi)) moduleReferences(script[1], file);
  }
  for (const file of files) {
    if (file.endsWith('.css')) {
      const source = (await readFile(path.join(dist, file), 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
      for (const match of source.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/g)) { check(match[1] ?? match[2] ?? match[3], file, 'CSS url', false); counts.cssReferences++; }
    }
    if (file.endsWith('.js') || file.endsWith('.mjs')) {
      const source = await readFile(path.join(dist, file), 'utf8');
      moduleReferences(source, file);
    }
  }
}


function compatibilityRedirect(source, files) {
  const compatibilityRoute = 'functions/sphere.html';
  const redirect = tags(source);
  const refreshes = redirect.filter(({ tag, attributes: a }) => tag === 'meta' && a['http-equiv']?.toLowerCase() === 'refresh');
  requireValue(refreshes.length === 1 && /^0\s*;\s*url\s*=\s*\.\/sphere\/$/i.test(refreshes[0].attributes.content?.trim() || ''), 'Legacy Sphere redirect must refresh immediately to ./sphere/');
  const fallbackLinks = redirect.filter(({ tag }) => tag === 'a');
  requireValue(fallbackLinks.length > 0 && fallbackLinks.every(({ attributes: a }) => a.href === './sphere/'), 'Legacy Sphere redirect must link only to ./sphere/');
  requireValue(redirect.every(({ tag, attributes: a }) => !['base', 'script', 'iframe'].includes(tag) && Object.keys(a).every((key) => !/^on/i.test(key))), 'Legacy Sphere redirect contains a competing navigation mechanism');
  const target = new URL('./sphere/', origin + base + compatibilityRoute);
  requireValue(target.pathname === `${base}functions/sphere/` && files.has('functions/sphere/index.html'), 'Legacy Sphere redirect target differs from the canonical Sphere route');
}

function regressionChecks(catalog, datasets) {
  const entries = new Map(catalog.map((entry) => [entry.id, entry]));
  const rejects = (label, action) => {
    assert.throws(action, { name: 'AssertionError' }, `Corruption was not rejected: ${label}`);
    counts.negativeChecks++;
  };
  const corruptPlot = (id, change, label) => {
    const data = structuredClone(datasets.get(id));
    change(data);
    rejects(label, () => plotChecks(data, entries.get(id)));
  };
  corruptPlot('sphere', (d) => { d.views[0].z[0][0] = null; }, 'ordinary null must not become zero');
  corruptPlot('langerman', (d) => { d.optimumValue = 0; }, 'unknown optimum must remain null');
  corruptPlot('perm', (d) => { d.optima = d.optima.slice(0, 1); }, 'do not drop a supplied optimum');
  corruptPlot('sphere', (d) => { d.optimum.point[0] = 1; }, 'legacy reference must match its full target set');
  corruptPlot('helical_valley', (d) => {
    const v = d.views[0]; v.z[v.y.indexOf(0)][v.x.indexOf(0)] = 0;
  }, 'excluded axis must remain a gap');
  corruptPlot('helical_valley', (d) => { d.views[0].z[0][0] = null; }, 'Helical null only on excluded axis');
  corruptPlot('helical_valley', (d) => { delete d.views[0].masks; }, 'excluded points require mask metadata');
  corruptPlot('helical_valley', (d) => { d.views[0].regions[1].x.push(0); }, 'surface regions must not bridge the branch cut');
  corruptPlot('powell_singular', (d) => { delete d.views[0].fixedCoordinates.x4; }, 'all hidden coordinates must be fixed');
  corruptPlot('hartmann6', (d) => { d.views[0].fixedCoordinates.x6 = 2; }, 'fixed coordinates must stay in bounds');
  corruptPlot('hartmann3', (d) => { d.slices[0].optimumOnSlice = true; }, 'reference markers must not move between slices');
  corruptPlot('step', (d) => { d.optimumSet.upperClosed = true; }, 'Step half-open optimum set');
  corruptPlot('step', (d) => { d.views[0].xEdges[1] += 0.1; }, 'Step exact cell boundaries');
  corruptPlot('quartic_noise', (d) => { d.plotTarget = 'objective'; }, 'quartic expected target must remain explicit');
  const incomplete = structuredClone(entries.get('langerman').featureSummary);
  incomplete['ic.eps_ratio'].mean = 0;
  rejects('incomplete mean must not become zero', () => featureSummary(incomplete, 'negative/langerman'));
  const missingCount = structuredClone(entries.get('sphere').featureSummary);
  delete missingCount.fdc.valid_replicates;
  rejects('missing replicate counts must not default', () => featureSummary(missingCount, 'negative/sphere'));
  const valid = '<meta http-equiv="refresh" content="0;url=./sphere/"><a href="./sphere/">Sphere</a>';
  const files = new Set(['functions/sphere/index.html']);
  compatibilityRedirect(valid, files);
  rejects('legacy route must not escape deployment base', () => compatibilityRedirect(valid.replaceAll('./sphere/', '/functions/sphere/'), files));
  rejects('legacy route must have one navigation mechanism', () => compatibilityRedirect(valid + '<script>location="/"</script>', files));
}

async function main() {
  requireValue(process.argv.slice(2).every((arg) => arg === '--exports-only'), 'Supported option: --exports-only');
  requireValue(base.startsWith('/') && base.endsWith('/') && !/[\s?#\\]/.test(base) && !base.includes('//'), 'BASE_PATH must be a path with leading and trailing slashes');
  const catalog = await json(path.join(root, 'src/data/generated.json'));
  requireValue(Array.isArray(catalog) && catalog.length === 68, 'Expected exactly 68 catalog entries');
  assert.deepEqual(sorted(catalog.map((entry) => entry.id)), sorted(expectedIds), 'Catalog IDs differ from the complete canonical registry');
  const files = new Set(await inventory(assets));
  await editorialChecks(catalog);
  const datasets = await scientificChecks(catalog, files);
  regressionChecks(catalog, datasets);
  if (!exportsOnly) {
    const routes = [...files].filter((file) => file.endsWith('.html')).sort();
    const mainRoutes = ['index.html', ...expectedIds.map((id) => `functions/${id}/index.html`)];
    assert.deepEqual(routes, [...mainRoutes, 'functions/sphere.html'].sort(), 'Expected 69 main routes and the legacy Sphere redirect');
    compatibilityRedirect(await readFile(path.join(dist, 'functions/sphere.html'), 'utf8'), files);
    for (const route of mainRoutes) {
      const source = await readFile(path.join(dist, route), 'utf8');
      requireValue(!/class=["'][^"']*katex-error/.test(source), `${route}: visible KaTeX error`);
      requireValue(!/eight-function collection|exactly eight function/i.test(source), `${route}: obsolete pilot coverage text`);
    }
    counts.routes = mainRoutes.length;
    counts.compatibilityRedirects = 1;
    await linkChecks(files);
  }
  console.log(exportsOnly ? 'Verified all 68 public scientific exports (no built-route or link claim).' : `Verified full static build at BASE_PATH=${base}`);
  console.log(JSON.stringify(counts, null, 2));
  console.log('These checks validate exported consistency and local targets. They do not rerun the historical ELA experiments or prove global optimality.');
}

main().catch((error) => { console.error(`Build verification failed: ${error.message}`); process.exitCode = 1; });

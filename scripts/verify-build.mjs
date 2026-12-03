#!/usr/bin/env node
/** Verify committed scientific exports and the generated static site. No network or Python runtime is required. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const base = process.env.BASE_PATH || '/';
const origin = new URL(process.env.SITE_URL || 'http://localhost:4321').origin;
const expectedIds = ['sphere', 'rosenbrock', 'rastrigin', 'ackley', 'griewank', 'step', 'absolute_value_sum', 'hartmann3'];
const counts = { routes: 0, compatibilityRedirects: 0, localLinks: 0, anchors: 0, cssReferences: 0, moduleImports: 0, pythonDownloads: 0, featureRecords: 0, plotViews: 0, hartmannSlices: 0, finiteGridValues: 0 };
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const close = (a, b) => Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b));
const requireValue = (condition, message) => assert.ok(condition, message);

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

function grid(view, bounds, context, optimumValue, cells = false) {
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
  view.z.forEach((row) => requireValue(Array.isArray(row) && row.length === view.x.length && row.every((v) => Number.isFinite(v) && v >= optimumValue - 1e-9 * Math.max(1, Math.abs(optimumValue))), `${context}: invalid values or values below the reference minimum`));
  counts.finiteGridValues += view.x.length * view.y.length;
}

async function scientificChecks(catalog, files) {
  const report = await json(path.join(dist, 'data/verification.json'));
  requireValue(report.schemaVersion === 1 && report.status === 'passed' && report.canonicalDefinitionsUnchanged === true, 'Export verification report is missing or failed');
  assert.deepEqual([...report.pilotIds].sort(), [...expectedIds].sort(), 'Export verification scope differs');
  requireValue(Array.isArray(report.checks) && report.checks.length === 8 && new Set(report.checks.map((c) => c.id)).size === 8, 'Export verification entries differ');
  for (const entry of catalog) {
    const id = entry.id;
    requireValue(typeof entry.name === 'string' && entry.name.length > 0 && [2, 3].includes(entry.dimension), `${id}: missing name or dimension`);
    validBounds(entry.bounds, entry.dimension, id);
    requireValue(Number.isFinite(entry.optimumValue) && (id === 'step' ? entry.optima === null : Array.isArray(entry.optima) && entry.optima.length > 0), `${id}: missing optimum metadata`);
    entry.optima?.forEach((p) => validPoint(p, entry.bounds, id));
    for (const key of ['sourceHash', 'pythonHash']) requireValue(/^[a-f0-9]{64}$/.test(entry[key]), `${id}: invalid ${key}`);
    requireValue(/^verification\/benchmarks_ch[567]\.py$/.test(entry.sourceFile), `${id}: invalid definition source`);
    requireValue(entry.pythonFilename === `${id}.py` && entry.dataUrl === `/data/${id}.json` && entry.featuresUrl === `/data/${id}-features.json` && entry.thumbnailUrl === `/images/${id}.svg`, `${id}: export filenames differ`);
    const python = await readFile(path.join(dist, 'python', entry.pythonFilename));
    requireValue(sha256(python) === entry.pythonHash && python.toString('utf8') === entry.pythonSource, `${id}: Python download differs from catalog source/hash`);
    requireValue(python.toString('utf8').includes(`Canonical source: ${entry.sourceFile}\n`) && python.toString('utf8').includes(`Canonical source SHA256: ${entry.sourceHash}\n`), `${id}: Python provenance header differs`);
    counts.pythonDownloads++;
    for (const extension of ['svg', 'png']) requireValue(files.has(`images/${id}.${extension}`), `${id}: missing ${extension} preview`);

    const features = await json(path.join(dist, 'data', `${id}-features.json`));
    requireValue(features.schemaVersion === 1 && features.id === id && features.dimension === entry.dimension && features.sourceHash === entry.sourceHash, `${id}: feature record identity differs`);
    for (const key of ['bounds', 'featureSummary', 'featureProtocol', 'featureDiagnostics', 'featureScope']) assert.deepEqual(features[key], entry[key], `${id}: feature record ${key} differs from catalog`);
    const protocol = entry.featureProtocol;
    requireValue(protocol.sample_size === 1024 && protocol.packages?.numpy && protocol.packages?.pflacco && protocol.python, `${id}: missing measurement protocol`);
    assert.deepEqual(protocol.seeds, Array.from({ length: 20 }, (_, i) => i), `${id}: measurement seeds differ`);
    requireValue(protocol.source_sha256?.[path.posix.basename(entry.sourceFile)] === entry.sourceHash, `${id}: measurement and evaluator source hashes differ`);
    for (const key of ['audit.quad_full.adj_r2', 'fdc', 'ela_distr.skewness']) requireValue(Object.hasOwn(entry.featureSummary, key), `${id}: displayed feature ${key} is absent`);
    for (const [key, item] of Object.entries(entry.featureSummary)) {
      requireValue(Number.isInteger(item.valid_replicates) && item.valid_replicates >= 0 && item.valid_replicates <= 20, `${id}/${key}: invalid replicate count`);
      requireValue(item.valid_replicates === 0 ? item.mean === null : Number.isFinite(item.mean), `${id}/${key}: missing-value/mean mismatch`);
      requireValue(item.valid_replicates < 2 ? item.sd === null : Number.isFinite(item.sd) && item.sd >= 0, `${id}/${key}: missing-value/standard-deviation mismatch`);
    }
    counts.featureRecords++;

    const data = await json(path.join(dist, 'data', `${id}.json`));
    requireValue(data.schemaVersion === 1 && data.id === id && data.dimension === entry.dimension && data.objectiveSense === 'minimize', `${id}: invalid plot identity/schema`);
    assert.deepEqual(data.bounds, entry.bounds, `${id}: plot bounds differ`);
    requireValue(data.sourceHash === entry.sourceHash && data.pythonHash === entry.pythonHash, `${id}: plot provenance differs`);
    assert.deepEqual(data.optimum, entry.optima === null ? null : { point: entry.optima[0], value: entry.optimumValue }, `${id}: reference optimum differs`);
    requireValue(Array.isArray(data.views) && data.views.length > 0 && new Set(data.views.map((v) => v.id)).size === data.views.length, `${id}: missing or duplicate views`);
    const defaultView = data.views.find((v) => v.id === data.defaultViewId);
    requireValue(defaultView && entry.defaultViewId === data.defaultViewId, `${id}: missing default view`);
    let points = 0;
    for (const view of data.views) {
      requireValue(typeof view.label === 'string' && typeof view.note === 'string', `${id}: missing view description`);
      validBounds(view.bounds, 2, `${id}/${view.id}`);
      view.bounds.forEach((b, i) => requireValue(b[0] >= entry.bounds[i][0] && b[1] <= entry.bounds[i][1], `${id}: view leaves the declared domain`));
      const cells = id === 'step';
      requireValue(view.gridKind === (cells ? 'cells' : 'nodes') && view.plotType === (cells ? 'heatmap' : 'surface'), `${id}: plot interpolation convention differs`);
      grid(view, view.bounds, `${id}/${view.id}`, entry.optimumValue, cells);
      requireValue(view.sampleCount === view.x.length * view.y.length, `${id}: sample count differs`);
      points += view.sampleCount;
      counts.plotViews++;
    }
    for (const key of ['x', 'y', 'z', 'plotType', 'gridKind', ...(id === 'step' ? ['xEdges', 'yEdges'] : [])]) assert.deepEqual(data[key], defaultView[key], `${id}: default ${key} differs`);
    if (id === 'step') assert.deepEqual(data.optimumSet, { kind: 'box', bounds: [[-0.5, 0.5], [-0.5, 0.5]], lowerClosed: true, upperClosed: false, value: 0 }, 'Step optimum-set boundary convention differs');
    if (id === 'hartmann3') {
      requireValue(Array.isArray(data.slices) && data.slices.length === 22 && data.sliceAxis === 'x3', 'Hartmann: expected 22 x3 slices');
      requireValue(data.defaultSliceValue === data.optimum.point[2] && defaultView.fixedCoordinates?.x3 === data.defaultSliceValue, 'Hartmann: default slice misses its reference optimum');
      const referenceSlices = data.slices.filter((slice) => slice.optimumOnSlice);
      requireValue(referenceSlices.length === 1 && referenceSlices[0].value === data.defaultSliceValue, 'Hartmann: incorrect optimum marker assignment');
      assert.deepEqual(referenceSlices[0].z, defaultView.z, 'Hartmann: default/reference grid values differ');
      data.slices.forEach((slice, i) => {
        requireValue(Number.isFinite(slice.value) && slice.value >= 0 && slice.value <= 1 && (i === 0 || slice.value > data.slices[i - 1].value), 'Hartmann: invalid slice ordering');
        requireValue(slice.optimumOnSlice === (slice.value === data.defaultSliceValue), 'Hartmann: optimum marker appears on the wrong slice');
        assert.deepEqual(slice.x, defaultView.x, 'Hartmann: slice x coordinates differ');
        assert.deepEqual(slice.y, defaultView.y, 'Hartmann: slice y coordinates differ');
        grid(slice, entry.bounds, `hartmann3/slice-${i}`, entry.optimumValue);
        points += slice.x.length * slice.y.length;
      });
      requireValue(data.slices[0].value === 0 && data.slices.at(-1).value === 1, 'Hartmann: slice range is incomplete');
      counts.hartmannSlices = data.slices.length;
    } else requireValue(data.slices === undefined, `${id}: unexpected higher-dimensional slices`);
    const check = report.checks.find((item) => item.id === id);
    requireValue(check?.status === 'passed' && check.views === data.views.length && check.slices === (data.slices?.length || 0) && check.gridPoints === points && check.parityPoints > 0, `${id}: export check does not describe these views`);
  }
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

async function main() {
  requireValue(base.startsWith('/') && base.endsWith('/') && !/[\s?#\\]/.test(base) && !base.includes('//'), 'BASE_PATH must be a path with leading and trailing slashes');
  const catalog = await json(path.join(root, 'src/data/generated.json'));
  requireValue(Array.isArray(catalog) && catalog.length === 8, 'Expected exactly eight catalog entries');
  assert.deepEqual(catalog.map((entry) => entry.id).sort(), [...expectedIds].sort(), 'Catalog IDs differ from the pilot scope');
  const files = new Set(await inventory(dist));
  const routes = [...files].filter((file) => file.endsWith('.html')).sort();
  const compatibilityRoute = 'functions/sphere.html';
  const mainRoutes = ['index.html', ...expectedIds.map((id) => `functions/${id}/index.html`)];
  assert.deepEqual(routes, [...mainRoutes, compatibilityRoute].sort(), 'Expected home plus exactly eight function routes and the legacy Sphere redirect');
  const redirect = tags(await readFile(path.join(dist, compatibilityRoute), 'utf8'));
  const refreshes = redirect.filter(({ tag, attributes: a }) => tag === 'meta' && a['http-equiv']?.toLowerCase() === 'refresh');
  requireValue(refreshes.length === 1 && /^0\s*;\s*url\s*=\s*\.\/sphere\/$/i.test(refreshes[0].attributes.content?.trim() || ''), 'Legacy Sphere redirect must refresh immediately to ./sphere/');
  const fallbackLinks = redirect.filter(({ tag }) => tag === 'a');
  requireValue(fallbackLinks.length > 0 && fallbackLinks.every(({ attributes: a }) => a.href === './sphere/'), 'Legacy Sphere redirect must link only to ./sphere/');
  requireValue(redirect.every(({ tag, attributes: a }) => !['base', 'script', 'iframe'].includes(tag) && Object.keys(a).every((key) => !/^on/i.test(key))), 'Legacy Sphere redirect contains a competing navigation mechanism');
  const target = new URL('./sphere/', origin + base + compatibilityRoute);
  requireValue(target.pathname === `${base}functions/sphere/` && files.has('functions/sphere/index.html'), 'Legacy Sphere redirect target differs from the canonical Sphere route');
  counts.routes = mainRoutes.length;
  counts.compatibilityRedirects = 1;
  await scientificChecks(catalog, files);
  await linkChecks(files);
  console.log(`Verified static build at BASE_PATH=${base}`);
  console.log(JSON.stringify(counts, null, 2));
  console.log('These checks validate exported consistency and local targets. They do not rerun the historical ELA experiments or prove global optimality.');
}

main().catch((error) => { console.error(`Build verification failed: ${error.message}`); process.exitCode = 1; });

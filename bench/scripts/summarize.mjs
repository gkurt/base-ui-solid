// Summarizes a results JSON from run.mjs: medians per scenario/step/throttle, React vs Solid.
// The first iteration of each session is a warm-up (cold JIT): it is reported only as "cold mount".
// Usage: node scripts/summarize.mjs [results/latest.json] [--json out.json]
import fs from 'node:fs';

const file = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'results/latest.json';
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const { meta, boots, samples } = JSON.parse(fs.readFileSync(file, 'utf8'));

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length === 0 ? NaN : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const errors = samples.filter((s) => s.error);
const timed = samples.filter((s) => typeof s.ms === 'number');
const mem = samples.filter((s) => typeof s.heapMB === 'number');

const rows = [];
const key = (s) => `${s.throttle}|${s.scenario}|${s.step}`;
const groups = new Map();
for (const s of timed) {
  const warm = s.iteration > 0;
  const step = s.step === 'mount' && !warm ? 'mount (cold, 1st)' : s.step;
  if (!warm && s.step !== 'mount') continue;
  const k = key({ ...s, step });
  if (!groups.has(k)) groups.set(k, { throttle: s.throttle, scenario: s.scenario, step, react: [], solid: [] });
  groups.get(k)[s.framework].push(s);
}
for (const g of groups.values()) {
  const stat = (list, f) => median(list.map((s) => s[f]));
  const r = { ms: stat(g.react, 'ms'), cpu: stat(g.react, 'cpu'), script: stat(g.react, 'script') };
  const so = { ms: stat(g.solid, 'ms'), cpu: stat(g.solid, 'cpu'), script: stat(g.solid, 'script') };
  rows.push({ throttle: g.throttle, scenario: g.scenario, step: g.step, n: [g.react.length, g.solid.length], react: r, solid: so });
}

const memRows = [];
const mgroups = new Map();
for (const s of mem) {
  const k = `${s.throttle}|${s.scenario}|${s.step}`;
  if (!mgroups.has(k)) mgroups.set(k, { throttle: s.throttle, scenario: s.scenario, step: s.step, react: [], solid: [] });
  mgroups.get(k)[s.framework].push(s);
}
for (const g of mgroups.values()) {
  const st = (list, f) => median(list.map((s) => s[f]));
  memRows.push({
    throttle: g.throttle, scenario: g.scenario, step: g.step,
    react: { heapMB: st(g.react, 'heapMB'), nodes: st(g.react, 'nodes'), listeners: st(g.react, 'listeners') },
    solid: { heapMB: st(g.solid, 'heapMB'), nodes: st(g.solid, 'nodes'), listeners: st(g.solid, 'listeners') },
  });
}
const bootRows = ['react', 'solid'].flatMap((fw) =>
  [...new Set(boots.map((b) => b.throttle))].map((t) => {
    const bs = boots.filter((b) => b.framework === fw && b.throttle === t);
    return { framework: fw, throttle: t, ready: median(bs.map((b) => b.ready)), script: median(bs.map((b) => b.script)), heapMB: median(bs.map((b) => b.heapMB)) };
  }),
);

const f = (x) => (Number.isFinite(x) ? (x >= 100 ? x.toFixed(0) : x.toFixed(1)) : '–');
const ratio = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b > 0 ? `${(a / b).toFixed(2)}×` : '–');
let out = `# Results (${meta.date}, Chromium ${meta.chromium})\n\n`;
for (const t of meta.throttles) {
  out += `## CPU ${t}x\n\n| scenario | step | React ms | Solid ms | ms ratio | React CPU | Solid CPU | CPU ratio |\n|---|---|--:|--:|--:|--:|--:|--:|\n`;
  for (const r of rows.filter((r) => r.throttle === t)) {
    out += `| ${r.scenario} | ${r.step} | ${f(r.react.ms)} | ${f(r.solid.ms)} | ${ratio(r.react.ms, r.solid.ms)} | ${f(r.react.cpu)} | ${f(r.solid.cpu)} | ${ratio(r.react.cpu, r.solid.cpu)} |\n`;
  }
  out += '\n';
}
out += `## Memory (CPU ${meta.throttles[0]}x runs)\n\n| scenario | when | React heap MB | Solid heap MB | React nodes | Solid nodes | React listeners | Solid listeners |\n|---|---|--:|--:|--:|--:|--:|--:|\n`;
for (const m of memRows.filter((m) => m.throttle === meta.throttles[0])) {
  out += `| ${m.scenario} | ${m.step.replace('memory:', '')} | ${f(m.react.heapMB)} | ${f(m.solid.heapMB)} | ${f(m.react.nodes)} | ${f(m.solid.nodes)} | ${f(m.react.listeners)} | ${f(m.solid.listeners)} |\n`;
}
out += `\n## Boot\n\n| framework | CPU | ready at ms | script ms | heap MB |\n|---|--:|--:|--:|--:|\n`;
for (const b of bootRows) out += `| ${b.framework} | ${b.throttle}x | ${f(b.ready)} | ${f(b.script)} | ${f(b.heapMB)} |\n`;
if (errors.length) out += `\n## Errors\n\n${errors.map((e) => `- ${e.framework}/${e.scenario} ${e.throttle}x: ${e.error}`).join('\n')}\n`;
console.log(out);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ meta, rows, memRows, bootRows, errors }, null, 1));

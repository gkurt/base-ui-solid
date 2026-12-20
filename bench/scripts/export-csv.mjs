// Turns results/summary.json + results/sizes.json into the CSVs the published report reads.
import fs from 'node:fs';
const s = JSON.parse(fs.readFileSync('results/summary.json', 'utf8'));
const sizes = JSON.parse(fs.readFileSync('results/sizes.json', 'utf8'));
const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : '');
const csv = (cols, rows) => [cols.join(','), ...rows.map((r) => cols.map((c) => { const v = r[c] ?? ''; return /[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v; }).join(','))].join('\n') + '\n';
fs.mkdirSync('results/report', { recursive: true });

const inter = s.rows.filter((r) => r.scenario !== 'micro').map((r) => ({ throttle: r.throttle, scenario: r.scenario, step: r.step, react_ms: r1(r.react.ms), solid_ms: r1(r.solid.ms), react_cpu: r1(r.react.cpu), solid_cpu: r1(r.solid.cpu) }));
fs.writeFileSync('results/report/interactions.csv', csv(['throttle', 'scenario', 'step', 'react_ms', 'solid_ms', 'react_cpu', 'solid_cpu'], inter));

const micro = [];
for (const r of s.rows.filter((r) => r.scenario === 'micro' && r.step.startsWith('mount'))) {
  const component = r.step.split(': ')[1];
  const un = s.rows.find((u) => u.scenario === 'micro' && u.throttle === r.throttle && u.step === `unmount ×300: ${component}`);
  micro.push({ throttle: r.throttle, component, react_mount_cpu: r1(r.react.cpu), solid_mount_cpu: r1(r.solid.cpu), react_unmount_cpu: r1(un.react.cpu), solid_unmount_cpu: r1(un.solid.cpu) });
}
fs.writeFileSync('results/report/micro.csv', csv(['throttle', 'component', 'react_mount_cpu', 'solid_mount_cpu', 'react_unmount_cpu', 'solid_unmount_cpu'], micro));

// Memory: scenario-level rows, plus per-component heap. Read from the run after the port's
// useMergedRefs leak fix (results/leakfix-summary.json) when present: before it, each reading
// also included freeing the previous component's leaked tree.
const memSource = fs.existsSync('results/leakfix-summary.json')
  ? JSON.parse(fs.readFileSync('results/leakfix-summary.json', 'utf8'))
  : s;
const mem = memSource.memRows.filter((m) => m.throttle === 1 && !(m.scenario === 'micro' && !/\(added\)/.test(m.step)) && !/after unmount \(last\)/.test(m.step))
  .filter((m) => !(m.scenario === 'micro' && /^memory:(plain|button)/.test(m.step)))
  .map((m) => ({ scenario: m.scenario, when: m.step.replace('memory:', '').replace(' (added)', ' mounted').replace('after unmount (1st)', 'after unmount'), react_heap_mb: r1(m.react.heapMB), solid_heap_mb: r1(m.solid.heapMB) }));
fs.writeFileSync('results/report/memory.csv', csv(['scenario', 'when', 'react_heap_mb', 'solid_heap_mb'], mem));

const names = [...new Set(sizes.map((x) => x.name))];
const sz = names.map((n) => {
  const r = sizes.find((x) => x.framework === 'react' && x.name === n), so = sizes.find((x) => x.framework === 'solid' && x.name === n);
  return { name: n, react_gzip_kb: r1(r.gzip / 1024), solid_gzip_kb: r1(so.gzip / 1024), react_brotli_kb: r1(r.brotli / 1024), solid_brotli_kb: r1(so.brotli / 1024) };
});
fs.writeFileSync('results/report/sizes.csv', csv(['name', 'react_gzip_kb', 'solid_gzip_kb', 'react_brotli_kb', 'solid_brotli_kb'], sz));

fs.writeFileSync('results/report/boot.csv', csv(['framework', 'throttle', 'ready', 'script'], s.bootRows.map((b) => ({ framework: b.framework, throttle: b.throttle, ready: r1(b.ready), script: r1(b.script) }))));
console.log(fs.readdirSync('results/report'));

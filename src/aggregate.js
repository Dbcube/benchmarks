/**
 * Combines several full runs into one summary: for every operation and every
 * contender it takes the MEDIAN of the per-run medians. One noisy run (a GC pause,
 * a background process) can't move the published number, and no run is hand-picked.
 *
 *   npm run bench            # repeat 3+ times on a quiet machine
 *   npm run bench:summary    # → results/summary.json + results/summary.md
 *
 * Only runs made with the same library versions as the newest run are combined.
 */
const fs = require('fs');
const path = require('path');

const runsDir = path.join(__dirname, '..', 'results', 'runs');
const files = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).filter(f => f.endsWith('.json')).sort() : [];
if (files.length === 0) {
    console.error('No runs in results/runs/. Run `npm run bench` first.');
    process.exit(1);
}

const all = files.map(f => JSON.parse(fs.readFileSync(path.join(runsDir, f), 'utf8')));
const newest = all[all.length - 1];
const sameVersions = r => JSON.stringify(r.meta.versions) === JSON.stringify(newest.meta.versions);
const runs = all.filter(r => r.meta.mode === 'full' && sameVersions(r));

const median = xs => {
    const s = [...xs].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const names = Object.keys(newest.meta.versions);
const results = {};
for (const op of Object.keys(newest.results)) {
    results[op] = {};
    for (const n of names) {
        const vals = runs.map(r => r.results[op]?.[n]?.median).filter(v => typeof v === 'number');
        results[op][n] = { median: median(vals), runs: vals };
    }
}

const meta = { ...newest.meta, date: newest.meta.date, runs: runs.length, aggregation: 'median of per-run medians' };
const out = path.join(__dirname, '..', 'results');
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ meta, results }, null, 2));

const LABELS = {
    selectByPk: 'SELECT by primary key',
    selectList: 'Filtered list (WHERE+ORDER+LIMIT 20)',
    countFiltered: 'COUNT with filter',
    withRelations: 'Relation load: 50 users + orders',
    insertOne: 'INSERT single row',
    updateOne: 'UPDATE by primary key',
    transaction: 'Transaction (2 atomic updates)',
    insertBulk: 'Bulk INSERT 1,000 rows',
    concurrent: '100 concurrent lookups (per round)',
};
let md = `# Benchmark summary\n\n`;
md += `- **Runs combined**: ${runs.length} full runs (median of the per-run medians)\n`;
md += `- **Last run**: ${meta.date}\n- **Database**: ${meta.database}\n- **Node**: ${meta.node} · ${meta.platform}\n`;
md += `- **Versions**: ${names.map(n => `${n} ${meta.versions[n]}`).join(' · ')}\n\n`;
md += `Median latency in ms (lower is better). **Bold** = fastest.\n\n`;
md += `| Operation | ${names.join(' | ')} |\n|---|${names.map(() => '---:').join('|')}|\n`;
for (const op of Object.keys(results)) {
    const best = Math.min(...names.map(n => results[op][n].median));
    const cells = names.map(n => {
        const v = results[op][n].median.toFixed(2);
        return results[op][n].median === best ? `**${v}**` : v;
    });
    md += `| ${LABELS[op] || op} | ${cells.join(' | ')} |\n`;
}
fs.writeFileSync(path.join(out, 'summary.md'), md);
console.log(md);

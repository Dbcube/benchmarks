/**
 * run.js — Dbcube vs Prisma / Drizzle / TypeORM / Knex against a REAL
 * PostgreSQL database (docker-compose, port 30046).
 *
 *     npm run db:up
 *     npm run prepare:db
 *     npx prisma generate
 *     npm run bench            (full)   |   npm run bench:quick
 *
 * Methodology (fair by construction):
 *   - Identical schema, identical seed data (1,000 users / 5,000 orders),
 *     identical operations, same machine, same connection budget (pool ≤ 10).
 *   - Warmup runs excluded from measurement; pools are hot before timing.
 *   - Per operation we report median and p95 latency plus throughput.
 *   - bulk_sink is truncated OUTSIDE the clock so table growth never skews
 *     contenders that run later.
 *   - Order of contenders is interleaved per operation, not sequential.
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const cfg = require('./config');

const QUICK = process.argv.includes('--quick');

// Warmup is generous on purpose: every contender — and especially any engine
// with a warm-up ramp (prepared-statement caches, pool fill, JIT) — must reach
// steady state BEFORE timing, or you're just measuring warmup. Quick mode keeps
// fewer *timed* iterations but the SAME warmup, so quick numbers stay honest.
const OPS = [
    { key: 'selectByPk',    label: 'SELECT by primary key',            n: QUICK ? 150 : 500, warmup: 80 },
    { key: 'selectList',    label: 'Filtered list (WHERE+ORDER+LIMIT 20)', n: QUICK ? 150 : 500, warmup: 80 },
    { key: 'countFiltered', label: 'COUNT with filter',                n: QUICK ? 150 : 500, warmup: 80 },
    { key: 'withRelations', label: 'Relation load: 50 users + orders', n: QUICK ? 80 : 200,  warmup: 40 },
    { key: 'insertOne',     label: 'INSERT single row',                n: QUICK ? 150 : 500, warmup: 80, resetUsers: true },
    { key: 'updateOne',     label: 'UPDATE by primary key',            n: QUICK ? 150 : 500, warmup: 80 },
    { key: 'transaction',   label: 'Transaction (2 atomic updates)',   n: QUICK ? 80 : 200,  warmup: 40 },
    { key: 'insertBulk',    label: 'Bulk INSERT 1,000 rows',           n: QUICK ? 12 : 30,   warmup: 8, truncateSink: true },
];

const CONCURRENCY = 100; // parallel PK lookups
const CONC_ROUNDS = QUICK ? 15 : 30;
const CONC_WARMUP = 12;  // warm the daemon/pool before timing parallel load

const contenders = [
    require('./contenders/dbcube'),
    require('./contenders/prisma'),
    require('./contenders/drizzle'),
    require('./contenders/typeorm'),
    require('./contenders/knex'),
];

let sinkClient;
async function truncateSink() {
    await sinkClient.query('TRUNCATE bulk_sink');
}
// Keeps the users table at its exact seeded size (1,000 rows) so every contender
// runs the single-insert test against an identically-sized, identically-indexed
// table — no accumulation, no contender-order bias. Runs OUTSIDE the timed loop.
async function resetUsers() {
    await sinkClient.query('DELETE FROM users WHERE id > 1000');
}

function stats(durationsMs) {
    const sorted = [...durationsMs].sort((a, b) => a - b);
    const total = durationsMs.reduce((s, d) => s + d, 0);
    return {
        median: sorted[Math.floor(sorted.length / 2)],
        p95: sorted[Math.floor(sorted.length * 0.95)],
        mean: total / durationsMs.length,
        opsPerSec: durationsMs.length / (total / 1000),
    };
}

async function measure(fn, n, warmup, beforeEach) {
    for (let i = 0; i < warmup; i++) {
        if (beforeEach) await beforeEach();
        await fn();
    }
    const durations = [];
    for (let i = 0; i < n; i++) {
        if (beforeEach) await beforeEach();
        const t0 = process.hrtime.bigint();
        await fn();
        durations.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    return stats(durations);
}

function fmt(x, digits = 2) {
    return x >= 100 ? Math.round(x).toLocaleString('en-US') : x.toFixed(digits);
}

async function main() {
    console.log(`\n🏁 Dbcube Benchmarks — PostgreSQL 16 real (docker) · mode: ${QUICK ? 'quick' : 'full'}\n`);
    sinkClient = new Client(cfg.pg);
    await sinkClient.connect();

    console.log('Conectando contenders...');
    for (const c of contenders) {
        await c.setup();
        console.log(`  ✓ ${c.name} ${c.version()}`);
    }

    const results = {}; // op -> contender -> stats

    for (const op of OPS) {
        console.log(`\n━━ ${op.label} (n=${op.n}) ━━`);
        results[op.key] = {};
        // Interleave: cada contender corre la MISMA operación seguido del resto,
        // así condiciones de caché/SO afectan a todos por igual
        for (const c of contenders) {
            if (op.resetUsers) await resetUsers(); // identical table size for every contender
            const beforeEach = op.truncateSink ? truncateSink : null;
            try {
                const s = await measure(() => c.ops[op.key](), op.n, op.warmup, beforeEach);
                results[op.key][c.name] = s;
                console.log(`  ${c.name.padEnd(8)} median ${fmt(s.median)}ms · p95 ${fmt(s.p95)}ms · ${fmt(s.opsPerSec, 0)} ops/s`);
            } catch (e) {
                results[op.key][c.name] = { error: e.message };
                console.log(`  ${c.name.padEnd(8)} ❌ ${e.message.slice(0, 90)}`);
            }
        }
    }

    // Concurrencia
    console.log(`\n━━ ${CONCURRENCY} concurrent PK lookups (${CONC_ROUNDS} rounds) ━━`);
    results.concurrent = {};
    for (const c of contenders) {
        try {
            const s = await measure(() => c.concurrent(CONCURRENCY), CONC_ROUNDS, CONC_WARMUP);
            results.concurrent[c.name] = s;
            console.log(`  ${c.name.padEnd(8)} median ${fmt(s.median)}ms/round · ${fmt(CONCURRENCY * 1000 / s.median, 0)} queries/s efectivas`);
        } catch (e) {
            results.concurrent[c.name] = { error: e.message };
            console.log(`  ${c.name.padEnd(8)} ❌ ${e.message.slice(0, 90)}`);
        }
    }

    for (const c of contenders) {
        try { await c.teardown(); } catch { /* */ }
    }
    await sinkClient.end();

    // ── Export ───────────────────────────────────────────────────────────
    const outDir = path.join(__dirname, '..', 'results');
    fs.mkdirSync(outDir, { recursive: true });
    const meta = {
        date: new Date().toISOString(),
        node: process.version,
        platform: `${process.platform} ${process.arch}`,
        mode: QUICK ? 'quick' : 'full',
        database: `PostgreSQL (${cfg.HOST}:${cfg.PORT}/${cfg.DATABASE})`,
        poolBudget: cfg.POOL_MAX,
        versions: Object.fromEntries(contenders.map(c => [c.name, c.version()])),
    };
    fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify({ meta, results }, null, 2));
    // Every full run is also kept, so `npm run bench:summary` can combine several runs
    if (!QUICK) {
        const runsDir = path.join(outDir, 'runs');
        fs.mkdirSync(runsDir, { recursive: true });
        fs.writeFileSync(path.join(runsDir, `${meta.date.replace(/[:.]/g, '-')}.json`), JSON.stringify({ meta, results }, null, 2));
    }

    // Markdown table
    let md = `# Benchmark results\n\n`;
    md += `- **Date**: ${meta.date}\n- **Database**: ${meta.database}\n- **Node**: ${meta.node} · ${meta.platform}\n`;
    md += `- **Versions**: ${Object.entries(meta.versions).map(([k, v]) => `${k} ${v}`).join(' · ')}\n\n`;
    md += `Median latency in ms (lower is better). **Bold** = fastest.\n\n`;

    const names = contenders.map(c => c.name);
    md += `| Operation | ${names.join(' | ')} |\n`;
    md += `|---|${names.map(() => '---:').join('|')}|\n`;
    const allOps = [...OPS.map(o => ({ key: o.key, label: o.label })), { key: 'concurrent', label: `${CONCURRENCY} concurrent lookups (per round)` }];
    for (const op of allOps) {
        const row = results[op.key];
        const medians = names.map(n => row[n]?.median ?? Infinity);
        const best = Math.min(...medians);
        const cells = names.map(n => {
            const s = row[n];
            if (!s || s.error) return '—';
            const v = fmt(s.median);
            return s.median === best ? `**${v}**` : v;
        });
        md += `| ${op.label} | ${cells.join(' | ')} |\n`;
    }
    fs.writeFileSync(path.join(outDir, 'latest.md'), md);
    console.log(`\n📊 Resultados: results/latest.json + results/latest.md\n`);
}

main().catch(e => { console.error('💥', e); process.exit(1); });

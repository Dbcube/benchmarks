# Dbcube Benchmarks

Reproducible, apples-to-apples benchmarks of **Dbcube** against the most popular
ORMs and query builders in the Node.js ecosystem — **Prisma, Drizzle, TypeORM
and Knex** — running against a **real PostgreSQL 16** database.

> **Run it yourself in 5 commands.** No mocks, no cherry-picking: identical
> schema, identical data, identical operations, same machine, same connection
> budget. The only variable is the library.

```bash
git clone https://github.com/Dbcube/benchmarks && cd benchmarks
npm install
npm run db:up          # PostgreSQL 16 in Docker (port 30046)
npm run prepare:db     # create + seed the bench database
npx prisma generate
npm run bench          # full run (~2 min)   |   npm run bench:quick (~1 min)
npm run bench:summary  # median of all your full runs
```

Results are written to [`results/latest.md`](results/latest.md) (table) and
[`results/latest.json`](results/latest.json) (raw numbers + environment). Tear
the database down with `npm run db:down`.

---

## TL;DR — what we found

December 2026, against the latest version of every library (Dbcube 6.0.0 ·
Prisma 7.10.1 · Drizzle 0.45.4 · TypeORM 1.1.4 · Knex 3.3.0), median of 3 full runs:

- **Fastest in 5 of 9 operations**: primary-key lookups, counts, single inserts,
  single updates and transactions. Two of those (primary-key lookups and single
  inserts) are ties with Knex, within 3%.
- **Transactions, by a wide margin**: `db.batch()` commits begin + writes + commit
  in **one network round-trip**, about 1.9× faster than Prisma here.
- **Faster than Prisma in 7 of 9 operations.**

It is **not** first at everything, and we say exactly where. Knex wins filtered
lists, relation loading and bulk inserts. **Prisma 7 is now clearly ahead under
concurrency** (about 1.9× faster on 100 parallel lookups), and that is our main
performance target. See [Reading the numbers](#reading-the-numbers-the-honest-version),
then **run it on your hardware and check.**

---

## Reference results

Median latency in **milliseconds (lower is better)**. **Bold** = fastest of all five.
Each cell is the **median of 3 full runs** ([`results/summary.md`](results/summary.md),
built by `npm run bench:summary` from the runs in [`results/runs/`](results/runs/)),
so no single run was hand-picked. Measured on: Windows 11 · Node 26 · PostgreSQL 16
(Docker) · pool ≤ 10.

| Operation | Dbcube | Prisma | Drizzle | TypeORM | Knex |
|---|---:|---:|---:|---:|---:|
| SELECT by primary key | **0.64** | 0.83 | 0.70 | 0.75 | 0.65 |
| Filtered list (WHERE+ORDER+LIMIT 20) | 0.88 | 0.95 | 0.93 | 0.94 | **0.85** |
| COUNT with filter | **0.72** | 0.89 | 0.75 | 0.77 | 0.76 |
| Relation load: 50 users + orders | 2.89 | 2.70 | 2.68 | 2.56 | **2.22** |
| INSERT single row | **1.23** | 1.43 | 1.32 | 1.40 | 1.26 |
| UPDATE by primary key | **1.24** | 1.47 | 1.33 | 1.44 | 1.30 |
| Transaction (2 atomic updates) | **1.89** | 3.66 | 3.01 | 3.09 | 3.28 |
| Bulk INSERT 1,000 rows | 12.20 | 31.57 | 21.89 | 11.08 | **6.22** |
| 100 concurrent lookups (per round) | 7.30 | **3.81** | 17.63 | 16.31 | 14.77 |

> **Numbers move with hardware, OS, Docker settings and background load.** These
> are *our* numbers on *our* machine — treat them as a starting point, not gospel.
> The whole reason this repo exists is so you can reproduce them on yours.

---

## What we measure & why

| Operation | Why it matters |
|---|---|
| SELECT by primary key | The single most common query in any app |
| Filtered list (WHERE + ORDER + LIMIT) | Every list/table view in a product |
| COUNT with filter | Dashboards, pagination totals |
| Relation load (50 users + their orders) | The N+1 trap — batched eager loading |
| INSERT single row | Form submissions, API writes |
| UPDATE by primary key | The standard mutation |
| Transaction (2 atomic updates) | Money movement, inventory — the correctness path |
| Bulk INSERT 1,000 rows | Imports, ETL, seeding |
| 100 concurrent PK lookups | Real traffic is parallel, not sequential |

**Reported metrics** (in `results/latest.json`): median latency, p95 latency,
mean, and throughput (ops/s).

---

## Why PostgreSQL only?

Dbcube also supports MySQL, SQLite, MongoDB and Turso — but **Prisma, Drizzle,
TypeORM and Knex do not all support them equally**, so a 5-way comparison on
those engines wouldn't be apples-to-apples. PostgreSQL is the common ground every
contender supports first-class, which is the only fair place to compare. This
suite is a **library comparison**, not a survey of Dbcube's engines — so it ships
one focused PostgreSQL service and nothing you don't actually run.

## Methodology — fair by construction

Every choice below exists to remove an excuse. If you spot a way to make it
fairer, open an issue or a PR — that improves the benchmark for everyone.

1. **Same database.** One PostgreSQL 16 instance (the bundled
   `docker-compose.yml`). One schema, created by `src/prepare-db.js` with plain
   SQL — *not* an ORM-specific migration. Identical tables, identical indexes.

2. **Same data.** 1,000 users + 5,000 orders, seeded deterministically. Every
   contender reads and writes the exact same rows.

3. **Same connection budget.** Every contender is capped at a pool of **10**
   connections — including Prisma, which is explicitly pinned with
   `connection_limit=10` (its default is `num_cpus * 2 + 1`, which would be an
   unfair advantage). Defined once in [`src/config.js`](src/config.js).

4. **Idiomatic code per library.** Each operation is written the way that
   library's own docs recommend — `findUnique` for Prisma, `find()` for Dbcube,
   the query builder for Drizzle/Knex, the repository API for TypeORM. The
   adapters are ~80–120 lines each and live in
   [`src/contenders/`](src/contenders/). **Read them — that's where any bias
   would hide.**

5. **Warm before timing.** Every operation runs a large warmup phase (excluded
   from results) so pools are full, prepared-statement caches are hot and the
   JIT has settled *before* the clock starts. This matters: an engine measured
   cold is an engine measured wrong — for *every* contender.

6. **Steady state, no accumulation.**
   - The bulk-insert table is **truncated outside the timed region** so it never
     grows across iterations or contenders.
   - The single-insert test **resets the `users` table to its seeded 1,000 rows
     before each contender**, so everyone inserts into an identically-sized,
     identically-indexed table — no order bias.

7. **Interleaved, not sequential.** Contenders run the *same* operation
   back-to-back, so OS/cache/thermal conditions affect them equally, before
   moving to the next operation.

8. **Latest stable versions**, recorded in every results file.

9. **Equivalent transaction semantics.** The transaction test uses each
   library's idiomatic atomic-batch form: `db.batch([...])` for Dbcube and
   `prisma.$transaction([...])` for Prisma (both: begin + 2 writes + commit).
   Drizzle/TypeORM/Knex use their interactive `transaction()` callback because
   that is *their* idiomatic equivalent. All of them are real, atomic,
   2-statement transactions against the same rows.

---

## Run it yourself

### Prerequisites
- **Node.js 18+** and **npm**
- **Docker** (for the throwaway PostgreSQL container)

### Steps

```bash
npm install            # install all five libraries + the harness
npm run db:up          # start PostgreSQL 16 on localhost:30046, wait until healthy
npm run prepare:db     # create the `bench` db, build the schema, seed the data
npx prisma generate    # generate Prisma's client (one-time, after install)
npm run bench          # the full benchmark (repeat it 2-3 times)
npm run bench:summary  # median of your full runs → results/summary.md
```

`npm run bench` re-seeds the database first, so every run starts from the exact
same state. Use `npm run bench:quick` for a faster, lower-iteration pass (same
warmup, so it stays representative — just noisier).

### Pointing at your own PostgreSQL

Don't want Docker? Set any of these env vars and skip `db:up`:

```bash
PGHOST=... PGPORT=... PGUSER=... PGPASSWORD=... PGDATABASE=... \
  npm run prepare:db && npm run bench
```

All five contenders read the connection from [`src/config.js`](src/config.js),
so they always hit the same database — there is no per-library connection string
to get out of sync.

---

## Reading the numbers (the honest version)

**Where Dbcube leads:**
- **Transactions**: fastest by a wide margin. `db.batch()` ships begin + writes +
  commit as **one round-trip**; the others pay several.
- **Single-row writes and counts**: fastest on UPDATE and COUNT; INSERT is a tie
  with Knex.
- **Primary-key lookups**: a tie with Knex (0.64 vs 0.65 ms), ahead of the rest.

**Where Dbcube is NOT first — no spin:**
- **Concurrency**: **Prisma 7 wins clearly** (3.81 vs 7.30 ms per round of 100
  lookups). Prisma's new architecture made a big jump here; closing this gap is
  the next engine milestone.
- **Bulk INSERT**: **Knex wins** (~6 ms). It's a thin layer over the raw driver,
  hard to beat in a tight insert loop. Dbcube (~12 ms) still beats Prisma (~32 ms)
  and Drizzle (~22 ms).
- **Relation load and filtered lists**: Knex is ahead; on relations Prisma,
  Drizzle and TypeORM are too. Differences on the list query are within a few
  hundredths of a millisecond.

If your run disagrees with ours, that's expected and useful — hardware differs.
Please share it. This benchmark is part of our engineering loop, not a marketing
asset: every number is produced by the commands above, on code you can read.

---

## Why Dbcube's architecture shows up here

Every other library in this comparison runs query building, SQL generation and
row decoding **in the Node.js event loop**, through a JavaScript driver. Dbcube
moves that work into a **native engine written in Rust**, loaded inside the Node.js
process as an addon — the JS side describes the query, the engine executes it. That's why read latency and
transaction round-trips come out ahead, and why the gap is widest exactly where
per-query overhead dominates.

---

## Repository layout

```
benchmarks/
├── docker-compose.yml         PostgreSQL 16 (port 30046)
├── .env                       DATABASE_URL for `prisma generate`
├── dbcube.config.js           Dbcube connection (pool pinned to 10)
├── prisma/schema.prisma       Prisma model of the SAME schema
├── src/
│   ├── config.js              single source of truth for the connection + pool
│   ├── prepare-db.js          creates + seeds the bench database (plain SQL)
│   ├── run.js                 harness: warmup, timing, stats, md/json export
│   ├── aggregate.js           median of several full runs → results/summary.*
│   └── contenders/            one adapter per library — audit these!
│       ├── dbcube.js
│       ├── prisma.js
│       ├── drizzle.js
│       ├── typeorm.js
│       └── knex.js
└── results/
    ├── latest.md / .json      the last run (regenerated each run)
    ├── runs/                  every full run, kept for the summary
    └── summary.md / .json     median of the full runs (the published numbers)
```

---

## Troubleshooting

- **`database "bench" does not exist`** → run `npm run prepare:db` (the
  container starts empty; this step creates and seeds the database).
- **Port 30046 already in use** → another PostgreSQL is bound to it. Stop it, or
  point the suite elsewhere with the `PG*` env vars above.
- **A `sqlite-engine` download warning at the very end** → harmless. Dbcube
  probes for an optional engine it doesn't need for a PostgreSQL benchmark; it
  prints *after* results are written and does not affect any number.
- **First Dbcube numbers look slow** → make sure you didn't skip the warmup by
  editing `run.js`; the harness needs its warmup phase to reach steady state
  (true for every contender, not just Dbcube).

---

## License

The benchmark code in this repository is MIT — use it, fork it, prove us wrong.

Dbcube itself, native engines included, is open source under the
[Apache License 2.0](https://github.com/Dbcube/Dbcube/blob/main/LICENSE): read the
engine you are benchmarking at
[github.com/Dbcube/Dbcube/tree/main/engines](https://github.com/Dbcube/Dbcube/tree/main/engines).

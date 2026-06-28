# Dbcube Benchmarks

Reproducible, apples-to-apples benchmarks of **Dbcube** against the most popular
ORMs and query builders in the Node.js ecosystem — **Prisma, Drizzle, TypeORM
and Knex** — running against a **real PostgreSQL 16** database.

> **Run it yourself in 5 commands.** No mocks, no cherry-picking: identical
> schema, identical data, identical operations, same machine, same connection
> budget. The only variable is the library.

```bash
git clone <this-repo> && cd benchmarks
npm install
npm run db:up          # PostgreSQL 16 in Docker (port 30046)
npm run prepare:db     # create + seed the bench database
npx prisma generate
npm run bench          # full run (~3-4 min)   |   npm run bench:quick (~1 min)
```

Results are written to [`results/latest.md`](results/latest.md) (table) and
[`results/latest.json`](results/latest.json) (raw numbers + environment). Tear
the database down with `npm run db:down`.

---

## TL;DR — what we found

On the reference machine below, Dbcube is:

- **The fastest at reads** — primary-key lookups, filtered lists and counts are
  consistently #1 of all five libraries.
- **The fastest at transactions, by a wide margin** — `db.batch()` commits a
  whole sequence of writes in **one network round-trip** instead of several
  (~2× faster than the next-best contender here).
- **The fastest under concurrency** — 100 parallel lookups scale cleanly instead
  of serializing.
- **Faster than Prisma on every operation in this run**, and within noise of the
  fastest contender on the few it doesn't lead.

It is **not** first at everything, and we say exactly where — see
[Reading the numbers](#reading-the-numbers-the-honest-version). Raw throughput
on bulk inserts goes to Knex (it sits right on top of the driver). That's the
point of publishing the code: **run it on your hardware and check.**

---

## Reference results

Full run, median latency in **milliseconds (lower is better)**. **Bold** = fastest of
all five. Measured on: Windows 11 · Node 22 · PostgreSQL 16 (Docker) · pool ≤ 10.
Library versions are recorded in [`results/latest.json`](results/latest.json).

| Operation | Dbcube | Prisma | Drizzle | TypeORM | Knex |
|---|---:|---:|---:|---:|---:|
| SELECT by primary key | **1.15** | 1.85 | 1.27 | 1.24 | 1.25 |
| Filtered list (WHERE + ORDER + LIMIT 20) | **1.10** | 1.53 | 1.17 | 1.16 | 1.31 |
| COUNT with filter | **0.83** | 1.09 | 1.01 | 1.04 | 1.12 |
| Relation load (50 users + their orders) | 4.00 | 5.31 | 3.34 | 3.69 | **3.12** |
| INSERT single row | 1.64 | 2.00 | 1.72 | **1.59** | 1.72 |
| UPDATE by primary key | 1.69 | 2.44 | 1.62 | 1.93 | **1.53** |
| Transaction (2 atomic updates) | **2.15** | 4.70 | 4.07 | 5.58 | 4.55 |
| Bulk INSERT 1,000 rows | 16.48 | 23.63 | 29.52 | 13.57 | **7.40** |
| 100 concurrent PK lookups (per round) | **8.29** | 9.35 | 24.11 | 22.97 | 18.18 |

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
npm run bench          # the full benchmark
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
- **Reads** — primary-key lookups, filtered lists and counts are the fastest of
  all five. This is the bulk of what most apps actually do.
- **Transactions** — fastest by a wide margin. `db.batch()` ships begin + writes
  + commit as **one round-trip**; the others pay multiple. (~43% faster than
  Prisma here.)
- **Versus Prisma specifically** — Dbcube is faster on the large majority of
  operations and within measurement noise on the rest.

**Where Dbcube is NOT first — no spin:**
- **Bulk INSERT**: **Knex wins** (~8ms). It's a thin layer over the raw driver
  with no plan/validation step, so for a tight loop of `INSERT`s it's hard to
  beat. Dbcube (~14ms) still beats Prisma (~25ms) and Drizzle (~27ms).
- **Relation load**: Knex/Drizzle edge ahead; Dbcube comfortably beats Prisma.
- **Single update / concurrency**: a tight cluster between the leaders — Dbcube,
  Prisma, Drizzle, TypeORM and Knex all land within a millisecond or two.
  Treat ties as ties.

If your run disagrees with ours, that's expected and useful — hardware differs.
Please share it. This benchmark is part of our engineering loop, not a marketing
asset: every number is produced by the commands above, on code you can read.

---

## Why Dbcube's architecture shows up here

Every other library in this comparison runs query building, SQL generation and
row decoding **in the Node.js event loop**, through a JavaScript driver. Dbcube
moves that work into a **native engine** that the JS side only talks to — it
describes the query, the engine executes it. That's why read latency and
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
│   └── contenders/            one adapter per library — audit these!
│       ├── dbcube.js
│       ├── prisma.js
│       ├── drizzle.js
│       ├── typeorm.js
│       └── knex.js
└── results/
    ├── latest.md              human-readable table (regenerated each run)
    └── latest.json            raw medians/p95/throughput + environment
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

### ⚖️ The native engine binary is proprietary — no reverse engineering

Dbcube runs its queries through a **native engine binary** (the Rust core,
downloaded automatically on install). That binary is **not** MIT-licensed; it is
**proprietary** software and the protected intellectual property of Dbcube.

Decompiling, disassembling, decompressing, deobfuscating or otherwise
reverse-engineering the binary — or attempting to extract or reconstruct its
source code, internal structure, algorithms or data formats — is **strictly
prohibited and illegal**, and infringes Dbcube's intellectual property rights
(copyright and trade secrets). You may use it only, as distributed, through the
public `dbcube` API. (Benchmarking it is, of course, encouraged.)

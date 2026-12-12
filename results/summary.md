# Benchmark summary

- **Runs combined**: 3 full runs (median of the per-run medians)
- **Last run**: 2026-12-12T16:00:59.745Z
- **Database**: PostgreSQL (127.0.0.1:30046/bench)
- **Node**: v26.13.1 · win32 x64
- **Versions**: Dbcube 6.0.0 · Prisma 7.10.1 · Drizzle 0.45.4 · TypeORM 1.1.4 · Knex 3.3.0

Median latency in ms (lower is better). **Bold** = fastest.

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

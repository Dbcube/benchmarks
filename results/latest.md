# Benchmark results

- **Date**: 2026-12-12T16:00:59.745Z
- **Database**: PostgreSQL (127.0.0.1:30046/bench)
- **Node**: v26.13.1 · win32 x64
- **Versions**: Dbcube 6.0.0 · Prisma 7.10.1 · Drizzle 0.45.4 · TypeORM 1.1.4 · Knex 3.3.0

Median latency in ms (lower is better). **Bold** = fastest.

| Operation | Dbcube | Prisma | Drizzle | TypeORM | Knex |
|---|---:|---:|---:|---:|---:|
| SELECT by primary key | **0.64** | 0.83 | 0.70 | 0.82 | 0.64 |
| Filtered list (WHERE+ORDER+LIMIT 20) | **0.88** | 0.95 | 0.93 | 1.01 | 0.92 |
| COUNT with filter | **0.72** | 0.93 | 0.76 | 0.77 | 0.76 |
| Relation load: 50 users + orders | 2.89 | 2.70 | 2.76 | 2.56 | **2.32** |
| INSERT single row | 1.26 | 1.42 | 1.37 | 1.37 | **1.25** |
| UPDATE by primary key | **1.26** | 1.47 | 1.33 | 1.51 | 1.32 |
| Transaction (2 atomic updates) | **1.89** | 3.66 | 3.01 | 3.57 | 3.44 |
| Bulk INSERT 1,000 rows | 12.20 | 31.51 | 21.89 | 11.04 | **6.22** |
| 100 concurrent lookups (per round) | 7.30 | **3.81** | 18.05 | 14.20 | 12.62 |

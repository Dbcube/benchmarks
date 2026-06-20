# Benchmark results

- **Date**: 2026-06-19T02:20:27.185Z
- **Database**: PostgreSQL (127.0.0.1:30046/bench)
- **Node**: v22.14.0 · win32 x64
- **Versions**: Dbcube 5.2.2 · Prisma 6.19.3 · Drizzle 0.45.2 · TypeORM 0.3.30 · Knex 3.2.10

Median latency in ms (lower is better). **Bold** = fastest.

| Operation | Dbcube | Prisma | Drizzle | TypeORM | Knex |
|---|---:|---:|---:|---:|---:|
| SELECT by primary key | **1.15** | 1.85 | 1.27 | 1.24 | 1.25 |
| Filtered list (WHERE+ORDER+LIMIT 20) | **1.10** | 1.53 | 1.17 | 1.16 | 1.31 |
| COUNT with filter | **0.83** | 1.09 | 1.01 | 1.04 | 1.12 |
| Relation load: 50 users + orders | 4.00 | 5.31 | 3.34 | 3.69 | **3.12** |
| INSERT single row | 1.64 | 2.00 | 1.72 | **1.59** | 1.72 |
| UPDATE by primary key | 1.69 | 2.44 | 1.62 | 1.93 | **1.53** |
| Transaction (2 atomic updates) | **2.15** | 4.70 | 4.07 | 5.58 | 4.55 |
| Bulk INSERT 1,000 rows | 16.48 | 23.63 | 29.52 | 13.57 | **7.40** |
| 100 concurrent lookups (per round) | **8.29** | 9.35 | 24.11 | 22.97 | 18.18 |

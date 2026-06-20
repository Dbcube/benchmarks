/**
 * Single source of truth for the benchmark database connection.
 *
 * Every contender and the harness import THIS — so the connection is identical
 * for all of them, and you can point the whole suite at a different PostgreSQL
 * by setting environment variables (no need to edit any source file):
 *
 *   PGHOST=127.0.0.1 PGPORT=5432 PGUSER=postgres PGPASSWORD=secret \
 *   PGDATABASE=bench npm run bench
 *
 * Defaults match the bundled docker-compose.yml.
 */
const env = process.env;

const HOST = env.PGHOST || '127.0.0.1';
const PORT = Number(env.PGPORT || 30046);
const USER = env.PGUSER || 'postgres';
const PASSWORD = env.PGPASSWORD || 'dbcube_test';
const DATABASE = env.PGDATABASE || 'bench';

// Connection pool budget — IDENTICAL for every contender (fairness rule #3).
const POOL_MAX = Number(env.BENCH_POOL_MAX || 10);

module.exports = {
    HOST,
    PORT,
    USER,
    PASSWORD,
    DATABASE,
    POOL_MAX,
    // node-postgres / Knex / Drizzle / TypeORM shaped config
    pg: { host: HOST, port: PORT, user: USER, password: PASSWORD, database: DATABASE },
    // admin connection (to create the bench database itself)
    admin: { host: HOST, port: PORT, user: USER, password: PASSWORD, database: 'postgres' },
    // libpq URL (Prisma datasource). connection_limit pins Prisma to the SAME
    // pool budget as everyone else (by default Prisma would use num_cpus*2+1).
    url: `postgresql://${USER}:${encodeURIComponent(PASSWORD)}@${HOST}:${PORT}/${DATABASE}?connection_limit=${POOL_MAX}`,
};

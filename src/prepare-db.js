/**
 * prepare-db.js — creates the `bench` database and the common schema every
 * contender runs against. Identical tables, identical indexes: the only
 * variable in the benchmark is the ORM.
 */
const { Client } = require('pg');
const cfg = require('./config');

const ADMIN = cfg.admin;          // connects to the 'postgres' db to CREATE the bench db
const BENCH = cfg.pg;             // connects to the bench db to build the schema

async function main() {
    const admin = new Client(ADMIN);
    await admin.connect();
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [cfg.DATABASE]);
    if (exists.rows.length === 0) {
        // identifier can't be parameterized; cfg.DATABASE is operator-controlled
        await admin.query(`CREATE DATABASE "${cfg.DATABASE.replace(/"/g, '')}"`);
        console.log(`✅ database ${cfg.DATABASE} created`);
    } else {
        console.log(`✅ database ${cfg.DATABASE} already exists`);
    }
    await admin.end();

    const db = new Client(BENCH);
    await db.connect();
    await db.query(`DROP TABLE IF EXISTS orders`);
    await db.query(`DROP TABLE IF EXISTS users`);
    await db.query(`CREATE TABLE users (
        id SERIAL PRIMARY KEY,
        uuid TEXT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        age INT,
        status TEXT NOT NULL DEFAULT 'active',
        balance INT NOT NULL DEFAULT 0
    )`);
    await db.query(`CREATE TABLE orders (
        id SERIAL PRIMARY KEY,
        uuid TEXT,
        user_id INT NOT NULL REFERENCES users(id),
        product TEXT NOT NULL,
        total INT NOT NULL DEFAULT 0
    )`);
    await db.query(`CREATE INDEX idx_orders_user ON orders(user_id)`);

    // Sink para bulk inserts: se trunca entre iteraciones (fuera del reloj)
    // para que el tamaño de la tabla no sesgue a los ORMs que corren después
    await db.query(`DROP TABLE IF EXISTS bulk_sink`);
    await db.query(`CREATE TABLE bulk_sink (
        id SERIAL PRIMARY KEY,
        uuid TEXT,
        n INT NOT NULL,
        label TEXT NOT NULL
    )`);

    // Seed: 1,000 users, 5,000 orders — enough for filters/joins to matter
    const users = [];
    for (let i = 1; i <= 1000; i++) {
        users.push(`('u-${i}', 'User ${i}', 'user${i}@bench.dev', ${18 + (i % 60)}, '${i % 10 === 0 ? 'inactive' : 'active'}', ${(i * 37) % 5000})`);
    }
    await db.query(`INSERT INTO users (uuid, name, email, age, status, balance) VALUES ${users.join(',')}`);

    const orders = [];
    for (let i = 1; i <= 5000; i++) {
        const userId = ((i * 7) % 1000) + 1;
        orders.push(`('o-${i}', ${userId}, 'Product ${i % 50}', ${(i * 13) % 1000})`);
    }
    await db.query(`INSERT INTO orders (uuid, user_id, product, total) VALUES ${orders.join(',')}`);

    const u = await db.query('SELECT COUNT(*) FROM users');
    const o = await db.query('SELECT COUNT(*) FROM orders');
    console.log(`✅ seeded: ${u.rows[0].count} users, ${o.rows[0].count} orders`);
    await db.end();
}

main().catch(e => { console.error('❌', e.message); process.exit(1); });

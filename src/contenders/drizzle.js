const { drizzle } = require('drizzle-orm/node-postgres');
const { pgTable, serial, text, integer } = require('drizzle-orm/pg-core');
const { eq, and, gt, desc, sql, count, inArray } = require('drizzle-orm');
const { Pool } = require('pg');
const cfg = require('../config');

const users = pgTable('users', {
    id: serial('id').primaryKey(),
    uuid: text('uuid'),
    name: text('name').notNull(),
    email: text('email').notNull(),
    age: integer('age'),
    status: text('status').notNull(),
    balance: integer('balance').notNull(),
});

const orders = pgTable('orders', {
    id: serial('id').primaryKey(),
    uuid: text('uuid'),
    user_id: integer('user_id').notNull(),
    product: text('product').notNull(),
    total: integer('total').notNull(),
});

const bulkSink = pgTable('bulk_sink', {
    id: serial('id').primaryKey(),
    uuid: text('uuid'),
    n: integer('n').notNull(),
    label: text('label').notNull(),
});

let pool, db;
let seq = 0;

module.exports = {
    name: 'Drizzle',
    version: () => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'node_modules', 'drizzle-orm', 'package.json'), 'utf8')).version,

    async setup() {
        pool = new Pool({ ...cfg.pg, max: cfg.POOL_MAX });
        db = drizzle(pool);
        await db.execute(sql`SELECT 1`);
    },

    async teardown() {
        await pool.end();
    },

    ops: {
        selectByPk: async () => {
            return db.select().from(users).where(eq(users.id, ((seq++) % 1000) + 1));
        },
        selectList: async () => {
            return db.select().from(users)
                .where(and(eq(users.status, 'active'), gt(users.age, 30)))
                .orderBy(desc(users.age))
                .limit(20);
        },
        insertOne: async () => {
            return db.insert(users).values({
                name: 'Bench User', email: `drizzle-${process.pid}-${seq++}@bench.dev`, age: 30,
                status: 'active', balance: 0,
            });
        },
        insertBulk: async () => {
            const rows = Array.from({ length: 1000 }, (_, i) => ({ n: i, label: `row-${i}` }));
            return db.insert(bulkSink).values(rows);
        },
        updateOne: async () => {
            const id = ((seq++) % 1000) + 1;
            return db.update(users).set({ balance: seq }).where(eq(users.id, id));
        },
        transaction: async () => {
            const a = ((seq++) % 999) + 1;
            await db.transaction(async tx => {
                await tx.update(users).set({ balance: sql`${users.balance} + 1` }).where(eq(users.id, a));
                await tx.update(users).set({ balance: sql`${users.balance} - 1` }).where(eq(users.id, a + 1));
            });
        },
        withRelations: async () => {
            // Forma idiomática sin relations API: 2 queries + agrupado (igual que Dbcube hace internamente)
            const us = await db.select().from(users).limit(50);
            const ids = us.map(u => u.id);
            const os = await db.select().from(orders).where(inArray(orders.user_id, ids));
            const grouped = new Map();
            for (const o of os) {
                if (!grouped.has(o.user_id)) grouped.set(o.user_id, []);
                grouped.get(o.user_id).push(o);
            }
            return us.map(u => ({ ...u, orders: grouped.get(u.id) ?? [] }));
        },
        countFiltered: async () => {
            return db.select({ n: count() }).from(users).where(eq(users.status, 'active'));
        },
    },

    async concurrent(n) {
        await Promise.all(Array.from({ length: n }, (_, i) =>
            db.select().from(users).where(eq(users.id, (i % 1000) + 1))
        ));
    },
};

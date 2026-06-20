const { DataSource, EntitySchema, In } = require('typeorm');
const cfg = require('../config');

const User = new EntitySchema({
    name: 'users',
    tableName: 'users',
    columns: {
        id: { type: Number, primary: true, generated: true },
        uuid: { type: String, nullable: true },
        name: { type: String },
        email: { type: String },
        age: { type: Number, nullable: true },
        status: { type: String, default: 'active' },
        balance: { type: Number, default: 0 },
    },
});

const Order = new EntitySchema({
    name: 'orders',
    tableName: 'orders',
    columns: {
        id: { type: Number, primary: true, generated: true },
        uuid: { type: String, nullable: true },
        user_id: { type: Number },
        product: { type: String },
        total: { type: Number, default: 0 },
    },
});

const BulkSink = new EntitySchema({
    name: 'bulk_sink',
    tableName: 'bulk_sink',
    columns: {
        id: { type: Number, primary: true, generated: true },
        uuid: { type: String, nullable: true },
        n: { type: Number },
        label: { type: String },
    },
});

let ds;
let seq = 0;

module.exports = {
    name: 'TypeORM',
    version: () => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'node_modules', 'typeorm', 'package.json'), 'utf8')).version,

    async setup() {
        ds = new DataSource({
            type: 'postgres',
            host: cfg.HOST,
            port: cfg.PORT,
            username: cfg.USER,
            password: cfg.PASSWORD,
            database: cfg.DATABASE,
            entities: [User, Order, BulkSink],
            poolSize: cfg.POOL_MAX,
        });
        await ds.initialize();
        await ds.query('SELECT 1');
    },

    async teardown() {
        await ds.destroy();
    },

    ops: {
        selectByPk: async () => {
            return ds.getRepository('users').findOneBy({ id: ((seq++) % 1000) + 1 });
        },
        selectList: async () => {
            return ds.getRepository('users').createQueryBuilder('u')
                .where('u.status = :s', { s: 'active' })
                .andWhere('u.age > :a', { a: 30 })
                .orderBy('u.age', 'DESC')
                .take(20)
                .getMany();
        },
        insertOne: async () => {
            return ds.getRepository('users').insert({
                name: 'Bench User', email: `typeorm-${process.pid}-${seq++}@bench.dev`, age: 30,
            });
        },
        insertBulk: async () => {
            const rows = Array.from({ length: 1000 }, (_, i) => ({ n: i, label: `row-${i}` }));
            return ds.getRepository('bulk_sink').insert(rows);
        },
        updateOne: async () => {
            const id = ((seq++) % 1000) + 1;
            return ds.getRepository('users').update({ id }, { balance: seq });
        },
        transaction: async () => {
            const a = ((seq++) % 999) + 1;
            await ds.transaction(async em => {
                await em.increment(User, { id: a }, 'balance', 1);
                await em.decrement(User, { id: a + 1 }, 'balance', 1);
            });
        },
        withRelations: async () => {
            const us = await ds.getRepository('users').find({ take: 50 });
            const ids = us.map(u => u.id);
            const os = await ds.getRepository('orders').findBy({ user_id: In(ids) });
            const grouped = new Map();
            for (const o of os) {
                if (!grouped.has(o.user_id)) grouped.set(o.user_id, []);
                grouped.get(o.user_id).push(o);
            }
            return us.map(u => ({ ...u, orders: grouped.get(u.id) ?? [] }));
        },
        countFiltered: async () => {
            return ds.getRepository('users').countBy({ status: 'active' });
        },
    },

    async concurrent(n) {
        const repo = ds.getRepository('users');
        await Promise.all(Array.from({ length: n }, (_, i) =>
            repo.findOneBy({ id: (i % 1000) + 1 })
        ));
    },
};

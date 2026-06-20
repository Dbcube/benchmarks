const knexFactory = require('knex');
const cfg = require('../config');

let knex;
let seq = 0;

module.exports = {
    name: 'Knex',
    version: () => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'node_modules', 'knex', 'package.json'), 'utf8')).version,

    async setup() {
        knex = knexFactory({
            client: 'pg',
            connection: cfg.pg,
            pool: { min: 2, max: cfg.POOL_MAX },
        });
        await knex.raw('SELECT 1');
    },

    async teardown() {
        await knex.destroy();
    },

    ops: {
        selectByPk: async () => {
            return knex('users').where('id', ((seq++) % 1000) + 1).first();
        },
        selectList: async () => {
            return knex('users')
                .where('status', 'active')
                .where('age', '>', 30)
                .orderBy('age', 'desc')
                .limit(20);
        },
        insertOne: async () => {
            return knex('users').insert({
                name: 'Bench User', email: `knex-${process.pid}-${seq++}@bench.dev`, age: 30,
            });
        },
        insertBulk: async () => {
            const rows = Array.from({ length: 1000 }, (_, i) => ({ n: i, label: `row-${i}` }));
            return knex('bulk_sink').insert(rows);
        },
        updateOne: async () => {
            const id = ((seq++) % 1000) + 1;
            return knex('users').where('id', id).update({ balance: seq });
        },
        transaction: async () => {
            const a = ((seq++) % 999) + 1;
            await knex.transaction(async trx => {
                await trx('users').where('id', a).increment('balance', 1);
                await trx('users').where('id', a + 1).decrement('balance', 1);
            });
        },
        withRelations: async () => {
            const us = await knex('users').limit(50);
            const ids = us.map(u => u.id);
            const os = await knex('orders').whereIn('user_id', ids);
            const grouped = new Map();
            for (const o of os) {
                if (!grouped.has(o.user_id)) grouped.set(o.user_id, []);
                grouped.get(o.user_id).push(o);
            }
            return us.map(u => ({ ...u, orders: grouped.get(u.id) ?? [] }));
        },
        countFiltered: async () => {
            return knex('users').where('status', 'active').count();
        },
    },

    async concurrent(n) {
        await Promise.all(Array.from({ length: n }, (_, i) =>
            knex('users').where('id', (i % 1000) + 1).first()
        ));
    },
};

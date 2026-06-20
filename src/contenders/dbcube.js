/**
 * Dbcube adapter. Each `ops.*` is the idiomatic Dbcube way to do that operation.
 * Connection + pool budget come from ../config via dbcube.config.js, so Dbcube
 * hits the same database with the same pool cap (10) as every other contender.
 */
const { dbcube } = require('dbcube');

let db;
let seq = 0; // rotates target ids so we don't hammer one cached row

module.exports = {
    name: 'Dbcube',
    version: () => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'node_modules', 'dbcube', 'package.json'), 'utf8')).version,

    async setup() {
        db = dbcube.database('bench');
        await db.raw('SELECT 1'); // arranca el daemon antes de medir
    },

    async teardown() {
        try { await db.disconnect(); } catch { /* */ }
    },

    ops: {
        selectByPk: async () => {
            return db.table('users').find(((seq++) % 1000) + 1);
        },
        selectList: async () => {
            return db.table('users')
                .where('status', '=', 'active')
                .where('age', '>', 30)
                .orderBy('age', 'DESC')
                .limit(20)
                .get();
        },
        insertOne: async () => {
            return db.table('users').insert([{
                name: 'Bench User',
                email: `dbcube-${process.pid}-${seq++}@bench.dev`,
                age: 30,
            }]);
        },
        insertBulk: async () => {
            const rows = Array.from({ length: 1000 }, (_, i) => ({ n: i, label: `row-${i}` }));
            return db.table('bulk_sink').insert(rows);
        },
        updateOne: async () => {
            const id = ((seq++) % 1000) + 1;
            return db.table('users').where('id', '=', id).update({ balance: seq });
        },
        transaction: async () => {
            // Forma batch idiomática (begin+ops+commit en un round-trip) —
            // el contender de Prisma usa su equivalente: $transaction([...])
            const a = ((seq++) % 999) + 1;
            await db.batch(b => {
                b.table('users').where('id', '=', a).increment('balance', 1);
                b.table('users').where('id', '=', a + 1).decrement('balance', 1);
            });
        },
        withRelations: async () => {
            return db.table('users')
                .with('orders', { table: 'orders', foreignKey: 'user_id', type: 'many' })
                .limit(50)
                .get();
        },
        countFiltered: async () => {
            return db.table('users').where('status', '=', 'active').count();
        },
    },

    async concurrent(n) {
        await Promise.all(Array.from({ length: n }, (_, i) =>
            db.table('users').find((i % 1000) + 1)
        ));
    },
};

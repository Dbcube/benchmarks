/**
 * Prisma adapter. Idiomatic Prisma Client for every operation. The pool is
 * pinned to 10 via connection_limit in cfg.url (Prisma's default is
 * num_cpus*2+1, which would be an unfair edge), matching everyone else.
 */
const { PrismaClient } = require('@prisma/client');
const cfg = require('../config');

let prisma;
let seq = 0;

module.exports = {
    name: 'Prisma',
    version: () => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'node_modules', '@prisma/client', 'package.json'), 'utf8')).version,

    async setup() {
        // datasourceUrl honours the PG* env overrides (same URL as everyone else)
        prisma = new PrismaClient({ datasourceUrl: cfg.url });
        await prisma.$queryRaw`SELECT 1`; // conexión caliente antes de medir
    },

    async teardown() {
        await prisma.$disconnect();
    },

    ops: {
        selectByPk: async () => {
            return prisma.users.findUnique({ where: { id: ((seq++) % 1000) + 1 } });
        },
        selectList: async () => {
            return prisma.users.findMany({
                where: { status: 'active', age: { gt: 30 } },
                orderBy: { age: 'desc' },
                take: 20,
            });
        },
        insertOne: async () => {
            return prisma.users.create({
                data: { name: 'Bench User', email: `prisma-${process.pid}-${seq++}@bench.dev`, age: 30 },
            });
        },
        insertBulk: async () => {
            const rows = Array.from({ length: 1000 }, (_, i) => ({ n: i, label: `row-${i}` }));
            return prisma.bulk_sink.createMany({ data: rows });
        },
        updateOne: async () => {
            const id = ((seq++) % 1000) + 1;
            return prisma.users.update({ where: { id }, data: { balance: seq } });
        },
        transaction: async () => {
            // Forma batch idiomática de Prisma ($transaction con array) —
            // el contender de Dbcube usa su equivalente: db.batch(...)
            const a = ((seq++) % 999) + 1;
            await prisma.$transaction([
                prisma.users.update({ where: { id: a }, data: { balance: { increment: 1 } } }),
                prisma.users.update({ where: { id: a + 1 }, data: { balance: { decrement: 1 } } }),
            ]);
        },
        withRelations: async () => {
            return prisma.users.findMany({ take: 50, include: { orders: true } });
        },
        countFiltered: async () => {
            return prisma.users.count({ where: { status: 'active' } });
        },
    },

    async concurrent(n) {
        await Promise.all(Array.from({ length: n }, (_, i) =>
            prisma.users.findUnique({ where: { id: (i % 1000) + 1 } })
        ));
    },
};

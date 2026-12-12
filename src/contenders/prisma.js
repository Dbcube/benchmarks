/**
 * Prisma adapter. Idiomatic Prisma Client for every operation. Prisma 7 talks to
 * PostgreSQL through the official pg driver adapter; its pool is pinned to the
 * same budget as everyone else (cfg.POOL_MAX).
 */
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const cfg = require('../config');

let prisma;
let seq = 0;

module.exports = {
    name: 'Prisma',
    version: () => JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'node_modules', '@prisma/client', 'package.json'), 'utf8')).version,

    async setup() {
        // Same host/port/credentials and pool budget as every other contender
        const adapter = new PrismaPg({
            host: cfg.HOST, port: cfg.PORT, user: cfg.USER, password: cfg.PASSWORD,
            database: cfg.DATABASE, max: cfg.POOL_MAX,
        });
        prisma = new PrismaClient({ adapter });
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

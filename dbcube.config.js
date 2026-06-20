// DBCube connection for the benchmark. Same host/port/credentials and the SAME
// pool budget (maxConnections) as every other contender — see src/config.js.
const cfg = require('./src/config');

module.exports = function (config) {
    config.set({
        databases: {
            bench: {
                type: "postgres",
                config: {
                    HOST: cfg.HOST,
                    USER: cfg.USER,
                    PASSWORD: cfg.PASSWORD,
                    DATABASE: cfg.DATABASE,
                    PORT: cfg.PORT,
                },
                pool: { maxConnections: cfg.POOL_MAX },
            },
        },
    });
};

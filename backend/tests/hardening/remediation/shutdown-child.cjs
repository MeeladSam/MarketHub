const assert = require('node:assert/strict');
const { assertLabEnvironment } = require('../environment/lab-guard');
assert(process.send && process.env.NODE_ENV === 'test');
assertLabEnvironment();
const pool = require('../../../src/config/database');
pool.on('enqueue',()=>process.send({queued:true}));
require('../../../src/server');

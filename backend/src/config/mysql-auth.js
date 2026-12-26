const { readFileSync } = require('node:fs');

// A trusted, operator-provided key allows cold caching_sha2_password logins
// without enabling unauthenticated server key retrieval.
module.exports = function mysqlAuth(env) {
  const file = env.DB_SERVER_PUBLIC_KEY_FILE;
  if (!file) return {};

  const serverPublicKey = readFileSync(file, 'utf8').trim();
  if (!serverPublicKey.startsWith('-----BEGIN PUBLIC KEY-----')) {
    throw new Error('Expected a MySQL server public key in PEM format');
  }
  return { serverPublicKey };
};

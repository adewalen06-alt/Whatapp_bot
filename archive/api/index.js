const fs = require('fs');
const path = require('path');

function loadApiRoutes(app) {
  const dir = __dirname;
  const files = fs.readdirSync(dir + '/routes').filter(f =>
    f.endsWith('.js') && f !== 'index.js'
  );

  for (const file of files) {
    try {
      const mod = require(path.join(__dirname, 'routes', file));
      if (!mod || !mod.router) {
        console.warn(`⚠️  Skipped ${file} (no { prefix, router } export)`);
        continue;
      }
      const prefix = mod.prefix || '';
      app.use(prefix, mod.router);
      console.log(`   ✅ ${file}  →  ${prefix || '/'}*`);
    } catch (err) {
      console.error(`   ❌ Failed to load ${file}:`, err.message);
    }
  }
}

module.exports = { loadApiRoutes };
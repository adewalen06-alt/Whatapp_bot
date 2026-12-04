const fs = require('fs');
const path = require('path');

/**
 * Auto-load every .js file in this folder (except index.js).
 * Each module must export { prefix, router }.
 */
function loadRoutes(app) {
  const dir = __dirname;
  const files = fs.readdirSync(dir).filter(f =>
    f.endsWith('.js') && f !== 'index.js'
  );

  console.log(`\n🧭 Loading ${files.length} route module(s):`);

  for (const file of files) {
    try {
      const mod = require(path.join(dir, file));
      if (!mod || !mod.router) {
        console.warn(`   ⚠️  Skipped ${file} (no { prefix, router } export)`);
        continue;
      }
      const prefix = mod.prefix || '';
      app.use(prefix, mod.router);
      console.log(`   ✅ ${file}  →  ${prefix || '/'}*`);
    } catch (err) {
      console.error(`   ❌ Failed to load ${file}:`, err.message);
    }
  }
  console.log('');
}

module.exports = { loadRoutes };
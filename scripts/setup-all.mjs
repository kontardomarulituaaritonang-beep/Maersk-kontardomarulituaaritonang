// One-command setup: install, DB push, seed.
// Usage: node scripts/setup-all.mjs
import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
process.chdir(root);

function run(cmd) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: 'inherit' });
}

try {
  run('npx prisma db push --skip-generate');
  run('node prisma/seed.cjs');
  console.log('\n✅ Database is ready. You can start the app:');
  console.log('   1) AI service :  python ai/api.py   (or: cd ai && uvicorn api:app --port 8001)');
  console.log('   2) Web app     :  npm run dev');
} catch (e) {
  console.error('\nSetup failed:', e.message);
  process.exit(1);
}
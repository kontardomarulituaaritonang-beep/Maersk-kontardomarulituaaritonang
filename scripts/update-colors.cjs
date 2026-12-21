const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', 'src');
const files = [];
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p);
    else if (ent.name.endsWith('.tsx')) files.push(p);
  }
}
walk(root);

// Replace `bg-primary <...> text-white` with `bg-primary <...> text-navy`
// so text stays readable on the light cyan #42B0D5 background.
const re = /(bg-primary[^"']*?)text-white/g;

for (const f of files) {
  let c = fs.readFileSync(f, 'utf8');
  const n = c.replace(re, '$1text-navy');
  if (n !== c) {
    fs.writeFileSync(f, n, 'utf8');
    console.log('updated', path.relative(path.resolve(__dirname, '..'), f));
  }
}
console.log('done');
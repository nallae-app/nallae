import { readFileSync, writeFileSync } from 'node:fs';

const data = new URL('../web/data/', import.meta.url);
const target = new URL('../proxy/data/checkin-catalog.json', import.meta.url);
const ids = new Set();
for (const name of ['places.json', 'heritage-restaurants.json']) {
  for (const { id } of JSON.parse(readFileSync(new URL(name, data), 'utf8')).items) {
    if (typeof id !== 'string' || !id || id.length > 100 || id.includes(',')) throw Error('Invalid restaurant ID');
    ids.add(id);
  }
}
const content = JSON.stringify([...ids].sort(), null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (content !== readFileSync(target, 'utf8')) throw Error('Run node scripts/build-checkin-catalog.mjs');
} else {
  writeFileSync(target, content);
}

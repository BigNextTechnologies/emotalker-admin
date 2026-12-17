// Downloads {VITE_API_BASE_URL}/openapi.json into ./openapi.json. Run `npm run api:types` afterwards.
import { writeFile } from 'node:fs/promises';

const base = (process.env.VITE_API_BASE_URL || 'https://api.emotalker.com').replace(/\/$/, '');
const res = await fetch(`${base}/openapi.json`);
if (!res.ok) {
  console.error(`Could not fetch ${base}/openapi.json: HTTP ${res.status}`);
  process.exit(1);
}
await writeFile('openapi.json', JSON.stringify(await res.json(), null, 2) + '\n');
console.warn(`Saved openapi.json from ${base}`);

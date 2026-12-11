// Generates the RS256 keypair identity signs tokens with, a shared secret
// per service that calls another service internally, and writes every
// service's .env from its .env.example. Safe to re-run: it leaves an
// existing .env alone and only fills in missing files.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const publicKeyB64 = Buffer.from(publicKey).toString('base64');
const privateKeyB64 = Buffer.from(privateKey).toString('base64');

// Only services that call another service internally need a client secret.
const CALLER_SERVICES = [
  'scheduling',
  'inventory',
  'booking',
  'sales',
  'finance',
  'pricing',
  'kyc',
  'parcel',
  'search',
  'analytics',
  'data-ops',
  'fleet',
  'procurement',
  // Identity calls itself (via its own /internal/token) to mint a service token, then calls
  // platform-billing to report staff_users usage after creating a membership.
  'identity',
];
const serviceSecrets = Object.fromEntries(CALLER_SERVICES.map((name) => [name, randomBytes(32).toString('base64url')]));

const services = [
  'identity',
  'fleet',
  'network',
  'scheduling',
  'inventory',
  'booking',
  'payment',
  'sales',
  'finance',
  'notification',
  'pricing',
  'platform-billing',
  'compliance',
  'file-storage',
  'kyc',
  'support',
  'parcel',
  'search',
  'procurement',
  'loyalty',
  'approvals',
  'integration',
  'analytics',
  'status-page',
  'data-ops',
  'risk',
];

function writeEnvFor(dir, transform) {
  const envPath = join(dir, '.env');
  const examplePath = join(dir, '.env.example');
  if (existsSync(envPath)) {
    console.log(`skip ${envPath} (already exists)`);
    return;
  }
  if (!existsSync(examplePath)) {
    console.warn(`no .env.example at ${examplePath}, skipping`);
    return;
  }
  let content = readFileSync(examplePath, 'utf8');
  content = transform(content);
  writeFileSync(envPath, content);
  console.log(`wrote ${envPath}`);
}

for (const name of services) {
  const dir = join(root, 'services', name);
  writeEnvFor(dir, (content) => {
    content = content.replace(/^JWT_PUBLIC_KEY=.*$/m, `JWT_PUBLIC_KEY=${publicKeyB64}`);
    if (name === 'identity') {
      content = content.replace(/^JWT_PRIVATE_KEY=.*$/m, `JWT_PRIVATE_KEY=${privateKeyB64}`);
      content = content.replace(/^SERVICE_CLIENT_SECRETS=.*$/m, `SERVICE_CLIENT_SECRETS=${JSON.stringify(serviceSecrets)}`);
    }
    if (CALLER_SERVICES.includes(name)) {
      content = content.replace(/^SERVICE_CLIENT_SECRET=.*$/m, `SERVICE_CLIENT_SECRET=${serviceSecrets[name]}`);
    }
    return content;
  });
}

writeEnvFor(join(root, 'apps', 'gateway'), (content) => content);

console.log('\nDone. Run `pnpm infra:up` then `pnpm migrate:dev` then `pnpm dev`.');

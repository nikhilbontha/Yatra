import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const rootDir = process.cwd();
const apiDir = path.join(rootDir, 'src', 'app', 'api');
const backupDir = path.join(rootDir, '.capacitor-api-backup');
const nextDir = path.join(rootDir, '.next');

try {
  const typesDir = path.join(nextDir, 'types');
  if (fs.existsSync(typesDir)) {
    fs.rmSync(typesDir, { recursive: true, force: true });
  }
  if (fs.existsSync(apiDir)) {
    fs.cpSync(apiDir, backupDir, { recursive: true, force: true });
    fs.rmSync(apiDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  execSync('npx next build', {
    stdio: 'inherit',
    env: { ...process.env, CAPACITOR_BUILD: '1' },
  });
} finally {
  if (fs.existsSync(backupDir)) {
    fs.cpSync(backupDir, apiDir, { recursive: true, force: true });
    fs.rmSync(backupDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

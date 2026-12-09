import { execFileSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import './build.mjs';

const archive = resolve('branch-switch.zip');
await rm(archive, { force: true });
execFileSync('zip', ['-q', '-r', archive, '.'], { cwd: 'dist', stdio: 'inherit' });
console.log(`Created ${archive}`);

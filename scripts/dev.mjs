import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function run(name, args) {
  const child = spawn(npmCmd, args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: isWin,
  });

  const prefix = `[${name}] `;
  child.stdout.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i] || i < lines.length - 1) {
        process.stdout.write(`${prefix}${lines[i]}\n`);
      }
    }
  });
  child.stderr.on('data', (chunk) => {
    const lines = chunk.toString().split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i] || i < lines.length - 1) {
        process.stderr.write(`${prefix}${lines[i]}\n`);
      }
    }
  });
  child.on('exit', (code) => {
    if (code !== null && code !== 0) {
      process.stderr.write(`${prefix}exited with code ${code}\n`);
    }
  });
  return child;
}

const backend = run('backend', ['--prefix', 'backend', 'run', 'dev']);
const frontend = run('frontend', ['--prefix', 'frontend', 'run', 'dev']);

const shutdown = () => {
  backend.kill('SIGINT');
  frontend.kill('SIGINT');
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

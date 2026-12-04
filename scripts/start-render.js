const { spawn } = require('child_process');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const backendDir = path.join(repoRoot, 'backend');
const engineDir = path.join(repoRoot, 'engine');
const tsxCliPath = path.join(engineDir, 'node_modules', 'tsx', 'dist', 'cli.mjs');

const port = process.env.PORT || '5000';
const disableEngine = process.env.DISABLE_EMBEDDED_ENGINE === 'true';

let backendProc = null;
let engineProc = null;
let shuttingDown = false;
let engineRestartTimer = null;

function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (engineRestartTimer) {
    clearTimeout(engineRestartTimer);
    engineRestartTimer = null;
  }
  console.log(`[flowforge] Received ${signal}, stopping processes...`);

  if (engineProc && !engineProc.killed) {
    engineProc.kill('SIGTERM');
  }
  if (backendProc && !backendProc.killed) {
    backendProc.kill('SIGTERM');
  }

  setTimeout(() => process.exit(exitCode), 1500).unref();
}

function startEngineWorker() {
  if (disableEngine || shuttingDown) return;

  engineProc = spawn(process.execPath, [tsxCliPath, path.join('src', 'workerMain.ts')], {
    cwd: engineDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      BACKEND_URL: process.env.BACKEND_URL || `http://127.0.0.1:${port}`,
    },
  });

  engineProc.on('exit', (code, signal) => {
    engineProc = null;
    if (shuttingDown) return;
    console.error(`[flowforge] Engine worker exited (code=${code}, signal=${signal}); restarting in 3s...`);
    engineRestartTimer = setTimeout(startEngineWorker, 3000);
  });
}

function startBackendServer() {
  backendProc = spawn(process.execPath, ['server.js'], {
    cwd: backendDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: port,
    },
  });

  backendProc.on('exit', (code, signal) => {
    backendProc = null;
    if (shuttingDown) return;
    console.error(`[flowforge] Backend exited unexpectedly (code=${code}, signal=${signal})`);
    shutdown('backend-exit', code || 1);
  });
}

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

startBackendServer();
startEngineWorker();

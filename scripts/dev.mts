import { fork, type ChildProcess } from 'node:child_process';
import { watch } from 'node:fs';

let child: ChildProcess | undefined;
let restartPending = false;
let stopping = false;
let restartTimer: NodeJS.Timeout | undefined;

function start() {
  child = fork('src/index.mts', ['--startup-banner'], {
    execArgv: ['--env-file-if-exists=.env', '--import', 'tsx'],
  });
  child.once('exit', (code) => {
    child = undefined;
    if (stopping) {
      process.exitCode = code ?? 0;
    } else if (restartPending) {
      restartPending = false;
      start();
    }
  });
}

function stopChild() {
  if (child?.connected) {
    child.send('shutdown', () => undefined);
  }
}

const watcher = watch('src', { recursive: true }, () => {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    if (child) {
      restartPending = true;
      stopChild();
    } else {
      start();
    }
  }, 150);
});

function stop() {
  stopping = true;
  watcher.close();
  clearTimeout(restartTimer);
  stopChild();
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
start();

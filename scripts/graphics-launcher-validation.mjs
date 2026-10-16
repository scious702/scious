import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const launcherPath = path.join(projectRoot, 'scripts', 'play-graphics.ps1');

async function checkOccupiedPort({ title, expectedExitCode, expectedMessage, name }) {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><html><head><title>${title}</title></head><body>fixture</body></html>`);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const result = await new Promise((resolve, reject) => {
      const child = spawn('powershell.exe', [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        launcherPath,
        '-Port',
        String(port),
        '-NoBrowser',
      ], { cwd: projectRoot, windowsHide: true });
      let stdout = '';
      let stderr = '';
      const timeout = setTimeout(() => child.kill(), 8_000);
      child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
      child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
      child.once('error', reject);
      child.once('close', (status, signal) => {
        clearTimeout(timeout);
        resolve({ status, signal, stdout, stderr });
      });
    });

    assert.equal(result.status, expectedExitCode, `${name}: ${result.stdout}\n${result.stderr}`);
    assert.match(`${result.stdout}\n${result.stderr}`, expectedMessage, name);
    console.log(`PASS ${name}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

await checkOccupiedPort({
  title: '다른 프로젝트 미리보기',
  expectedExitCode: 1,
  expectedMessage: /occupied|different application|다른 앱/i,
  name: 'GRAPHICS_LAUNCHER_REFUSES_UNRELATED_SITE',
});

await checkOccupiedPort({
  title: '지역제압형 전략 시뮬레이션',
  expectedExitCode: 0,
  expectedMessage: /already running|reusing|게임 페이지 확인/i,
  name: 'GRAPHICS_LAUNCHER_REUSES_THIS_GAME',
});

console.log('Graphics launcher validation: 2/2 PASS');

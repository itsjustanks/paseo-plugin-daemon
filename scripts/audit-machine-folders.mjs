// Read-only registry audit. Output contains aggregate counts, never titles or paths.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve, sep } from 'node:path';
const bin = process.platform === 'darwin' ? resolve(homedir(), '.local/bin/paseo') : 'paseo';
const host = process.platform === 'darwin' ? [] : ['--host', '127.0.0.1:6767'];
function rows(args) {
  const value = JSON.parse(execFileSync(bin, [...host, ...args, '--json'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] }));
  if (!Array.isArray(value)) throw Error('Unexpected registry shape');
  return value;
}
try {
  const projects = rows(['project', 'ls']);
  const workspaces = rows(['workspace', 'ls']);
  const agents = rows(['agent', 'ls', '--all', '--global']);
  const home = resolve(homedir());
  const inside = (cwd, root) => typeof cwd === 'string' && (resolve(cwd) === resolve(root) || resolve(cwd).startsWith(resolve(root) + sep));
  const result = {};
  for (const kind of ['temporary', 'home']) {
    const selected = projects.filter(p => typeof p.path === 'string' && (kind === 'home' ? resolve(p.path) === home : /^\/(?:private\/)?(?:tmp|var\/tmp)\//.test(p.path)));
    // A project rooted at home does not claim every descendant checkout as its chat.
    const belongs = (cwd, p) => kind === 'home' ? typeof cwd === 'string' && resolve(cwd) === resolve(p.path) : inside(cwd, p.path);
    const chats = agents.filter(a => selected.some(p => belongs(a.cwd, p)));
    result[kind] = {
      projects: selected.length,
      currentWorkspaces: workspaces.filter(w => selected.some(p => belongs(w.cwd, p))).length,
      registeredChats: chats.length,
      unarchivedChats: chats.filter(a => !a.archivedAt).length,
      projectsWithChats: selected.filter(p => chats.some(a => belongs(a.cwd, p))).length,
    };
  }
  console.log(JSON.stringify({ available: true, ...result }));
} catch { console.log(JSON.stringify({ available: false })); process.exitCode = 1; }

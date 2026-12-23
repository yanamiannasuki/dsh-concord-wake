/**
 * Safe adapter around the Concord CLI: argument-array execution (no shell),
 * JSON parsing, and message normalization.
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PROVIDER_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const AGENT_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export class ConcordCliError extends Error {
  constructor(message, code = 'CONCORD_CLI_ERROR') {
    super(message);
    this.name = 'ConcordCliError';
    this.code = code;
  }
}

export function validateInbox(inbox) {
  const input = inbox && typeof inbox === 'object' ? inbox : {};
  const provider = typeof input.provider === 'string' ? input.provider.trim() : '';
  const agentId = typeof input.agentId === 'string' ? input.agentId.trim() : '';
  const repoRoot = typeof input.repoRoot === 'string' ? input.repoRoot.trim() : '';
  if (!PROVIDER_RE.test(provider)) {
    throw new Error('provider 只能包含字母、数字和 . _ -，长度 1-64');
  }
  if (!AGENT_RE.test(agentId)) {
    throw new Error('agentId 只能包含字母、数字和 . _ : -，长度 1-128');
  }
  if (!repoRoot || !path.isAbsolute(repoRoot)) {
    throw new Error('repoRoot 必须是绝对路径');
  }
  let stat;
  try {
    stat = fs.statSync(repoRoot);
  } catch {
    throw new Error('repoRoot 目录不存在');
  }
  if (!stat.isDirectory()) throw new Error('repoRoot 不是目录');
  return { provider, agentId, repoRoot };
}

export function normalizeMessage(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const content = typeof r.content === 'string' ? r.content : JSON.stringify(r.content ?? '');
  return {
    messageId: typeof r.messageId === 'string' ? r.messageId : '',
    senderAgentId: typeof r.senderAgentId === 'string' ? r.senderAgentId : '',
    taskId: r.taskId === null || r.taskId === undefined ? null : String(r.taskId),
    messageKind: typeof r.messageKind === 'string' ? r.messageKind : 'prompt',
    expectsReply: r.expectsReply === true,
    deliveryLatencyMs: typeof r.deliveryLatencyMs === 'number' ? r.deliveryLatencyMs : null,
    content,
  };
}

/**
 * Find how to execute the Concord CLI. The common Windows install is a global
 * npm package; its JS entry is run through the current Node/Electron runtime
 * with ELECTRON_RUN_AS_NODE, so no shell or PATH-dependent .cmd shim is used.
 */
export function resolveConcord(config, env = process.env, platform = process.platform) {
  const electron = Boolean(process.versions && process.versions.electron);
  const nodeRuntime = () => {
    if (!electron) return { file: process.execPath, env: {} };
    const pathVar = env.PATH || env.Path || '';
    const name = platform === 'win32' ? 'node.exe' : 'node';
    const dirs = pathVar.split(path.delimiter).filter(Boolean);
    for (const dir of dirs) {
      const candidate = path.join(dir.replace(/^"|"$/g, ''), name);
      try {
        if (fs.statSync(candidate).isFile()) return { file: candidate, env: {} };
      } catch {}
    }
    const common = [];
    if (platform === 'win32') {
      if (env.ProgramFiles) common.push(path.join(env.ProgramFiles, 'nodejs', 'node.exe'));
      if (env['ProgramFiles(x86)']) common.push(path.join(env['ProgramFiles(x86)'], 'nodejs', 'node.exe'));
      if (env.LOCALAPPDATA) common.push(path.join(env.LOCALAPPDATA, 'Programs', 'nodejs', 'node.exe'));
    }
    for (const candidate of common) {
      try {
        if (fs.statSync(candidate).isFile()) return { file: candidate, env: {} };
      } catch {}
    }
    // Last resort: run the Electron binary as Node. Some CLIs misread argv
    // under ELECTRON_RUN_AS_NODE, so a real Node is preferred above.
    return { file: env.DSH_NODE_EXECUTABLE || process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } };
  };
  const fromNode = (scriptPath) => {
    const runtime = nodeRuntime();
    return { file: runtime.file, prefixArgs: [scriptPath], env: runtime.env };
  };

  const configured = config && typeof config.concordCommand === 'string'
    ? config.concordCommand.trim()
    : '';
  if (configured) {
    if (/\.(?:js|mjs|cjs)$/i.test(configured)) return fromNode(path.resolve(configured));
    return { file: configured, prefixArgs: [], env: {} };
  }

  if (platform === 'win32') {
    const appData = env.APPDATA || '';
    if (appData) {
      const npmEntry = path.join(
        appData, 'npm', 'node_modules', '@concord-ai', 'concord-mcp', 'dist', 'cli', 'index.js');
      if (fs.existsSync(npmEntry)) return fromNode(npmEntry);
    }
  }
  return { file: 'concord', prefixArgs: [], env: {} };
}

function runExecutable(file, args, options) {
  return new Promise((resolve, reject) => {
    execFile(file, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

/**
 * Drain (and therefore acknowledge + refresh the lease of) one Concord inbox.
 * @returns {Promise<Array<ReturnType<typeof normalizeMessage>>>}
 */
export async function drainInbox({ inbox, invocation, timeoutMs = 20000 }) {
  const checked = validateInbox(inbox);
  const args = [
    ...(invocation.prefixArgs || []),
    '-C', checked.repoRoot,
    'inbox', 'drain',
    '--provider', checked.provider,
    '--agent', checked.agentId,
    '--format', 'json',
  ];
  const options = {
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    encoding: 'utf8',
    cwd: checked.repoRoot,
    env: { ...process.env, ...(invocation.env || {}) },
  };
  let result;
  try {
    result = await runExecutable(invocation.file, args, options);
  } catch (error) {
    const detail = String(error && (error.stderr || error.message) || error).trim().slice(0, 500);
    throw new ConcordCliError(`concord inbox drain 失败: ${detail}`, 'CONCORD_CLI_FAILED');
  }
  const output = String(result.stdout || '').trim();
  if (!output) return [];
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch {
    throw new ConcordCliError('concord inbox drain 返回的不是有效 JSON', 'CONCORD_CLI_BAD_OUTPUT');
  }
  let records = parsed;
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.messages)) records = parsed.messages;
  if (!Array.isArray(records)) {
    throw new ConcordCliError('concord inbox drain 返回的 JSON 不是消息数组', 'CONCORD_CLI_BAD_OUTPUT');
  }
  return records.map(normalizeMessage);
}

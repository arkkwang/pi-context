import { homedir } from 'node:os';
import { resolve } from 'node:path';

function checkedOptions(value, defaults, key) {
  const keys = Object.keys(defaults);
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) {
    throw new Error(`${key} accepts only ${keys.join(', ')}`);
  }
  return { ...defaults, ...value };
}

// Disable lists hold the configured strings verbatim (diagnostics must show what the
// user wrote); comparison keys are derived per match. Entries accept absolute,
// `~/`-prefixed or relative paths — relative entries resolve against the Pi process
// CWD. Separators, `.`/`..`, duplicate/trailing separators and, on Windows, letter
// case are normalized, so only real directory identity decides a match. Matching is
// exact: a listed root does not cover its subdirectories.
export function cwdKey(value) {
  const raw = value.trim();
  const expanded = raw === '~' ? homedir() : raw.replace(/^~(?=[/\\])/, homedir());
  const normalized = resolve(expanded);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

export function cwdDisabled(list, cwd) {
  return Array.isArray(list) && list.length > 0 && typeof cwd === 'string' && cwd.trim() !== ''
    && list.some(entry => cwdKey(entry) === cwdKey(cwd));
}

function cwdDisableList(value, key) {
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || !item.trim())) {
    throw new Error(`${key} must be an array of nonempty path strings`);
  }
  return value;
}

export function idleContextOptions(value = {}) {
  const key = 'contextManagement.idle';
  const result = checkedOptions(value, {
    enabled: false, thresholdSeconds: 270, maxMessages: 6, maxCharsPerMessage: 400, disableForCwd: [],
  }, key);
  if (typeof result.enabled !== 'boolean') throw new Error(`${key}.enabled must be boolean`);
  for (const [name, min, max] of [['thresholdSeconds', 1, 86400], ['maxMessages', 1, 32], ['maxCharsPerMessage', 100, 4000]]) {
    if (!Number.isInteger(result[name]) || result[name] < min || result[name] > max) {
      throw new Error(`${key}.${name} must be an integer ${min}–${max}`);
    }
  }
  result.disableForCwd = cwdDisableList(result.disableForCwd, `${key}.disableForCwd`);
  return result;
}

export function contextOptions(value = {}) {
  const { idle } = checkedOptions(value, { idle: {} }, 'contextManagement');
  return { idle: idleContextOptions(idle) };
}

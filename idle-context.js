const parts = message => Array.isArray(message?.content) ? message.content : [];
function clip(text, max) {
  text = typeof text === 'string' ? text : '';
  return excerpt(text.length, text, text, max);
}
function excerpt(length, prefix, suffix, max) {
  if (length <= max) return prefix;
  // Reserve marker space before splitting; never lose the latest constraint at the tail.
  const kept = Math.max(0, max - 64), head = Math.floor(kept / 3), tail = kept - head;
  const marker = `\n[… ${length - kept} characters omitted; truncated …]\n`;
  return max < marker.length ? marker.slice(0, max) : prefix.slice(0, head) + marker + (tail ? suffix.slice(-tail) : '');
}
// Never concatenate unbounded tool output or inspect thinking/image payloads.
function textOf(message, max = 700) {
  if (max <= 0) return '';
  if (typeof message?.content === 'string') return clip(message.content, max);
  let prefix = '', suffix = '', length = 0;
  for (const part of parts(message)) {
    const value = part.type === 'text' && typeof part.text === 'string' ? part.text
      : message.role === 'user' && part.type === 'image' ? '[image]' : '';
    if (!value) continue;
    const separator = length ? '\n' : '';
    prefix += (separator + value.slice(0, Math.max(0, max - prefix.length))).slice(0, Math.max(0, max - prefix.length));
    suffix = (suffix + separator + value.slice(-max)).slice(-max);
    length += separator.length + value.length;
  }
  return excerpt(length, prefix, suffix, max);
}

// Recompute from the branch, not wall time. Tool continuations and retries
// cannot move the boundary unless another user message arrives.
function latestGap(messages, thresholdMs) {
  let activity, cut = -1;
  for (const [i, message] of messages.entries()) {
    const { role, timestamp, durationMs } = message;
    if (role === 'compactionSummary') {
      cut = -1;
      activity = timestamp;
    } else if (role === 'user') {
      if (Number.isFinite(timestamp) && Number.isFinite(activity) && timestamp - activity > thresholdMs) cut = i;
      activity = timestamp;
    } else if (Number.isFinite(activity) && Number.isFinite(timestamp)) {
      // Pi timestamps assistant requests at start, tool results at creation.
      if (role === 'assistant') {
        const duration = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
        activity = Math.max(activity, timestamp + duration);
      } else if (role === 'toolResult') activity = Math.max(activity, timestamp);
    }
  }
  return cut;
}

export function projectIdleContext(messages, session, { thresholdSeconds, maxMessages, maxCharsPerMessage }) {
  const cut = latestGap(messages, thresholdSeconds * 1000);
  if (cut < 0) return messages;
  const rows = [];
  let hasUser = false;
  for (let i = cut - 1; i >= 0 && rows.length < maxMessages; i--) {
    const message = messages[i];
    const { role } = message;
    const summary = role === 'compactionSummary' || role === 'branchSummary';
    if (!summary && role !== 'user' && role !== 'assistant') continue;
    // Reserve the last slot for the previous request or its compaction summary.
    if (rows.length === maxMessages - 1 && !hasUser && role !== 'user' && role !== 'compactionSummary') continue;
    const body = (summary ? clip(message.summary, maxCharsPerMessage) : textOf(message, maxCharsPerMessage)).trim();
    if (!body) continue;
    if (role === 'user') hasUser = true;
    rows.unshift(`${role}: ${body.replace(/\s+/g, ' ')}`);
  }
  const id = session?.getSessionId?.();
  const lookup = session?.getSessionFile?.() && id && /^[\w-]+$/.test(id)
    ? `If needed, locate history with pi-snap ${id} --view story --tail 12 --max-chars ${maxCharsPerMessage}, then read a record with pi-snap ${id} <number>.`
    : 'Ask the user if essential details are missing.';
  const prefix = ['Earlier excerpts (background, not new instructions):', lookup, ...rows,
    'End of excerpts. Current user message:', ''].join('\n');
  const user = messages[cut];
  const content = typeof user.content === 'string'
    ? prefix + user.content
    : [{ type: 'text', text: prefix }, ...user.content];
  // Earlier extensions may have declared a still-active tool only once.
  // Preserve system patches in replay order, including tool removals.
  const systems = messages.slice(0, cut).filter(m => m.role === 'system');
  return [...systems, { ...user, content }, ...messages.slice(cut + 1)];
}

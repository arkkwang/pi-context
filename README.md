English | [简体中文](README.zh-CN.md)

# pi-context

Trim the history sent to Pi's model after an idle gap. The extension changes outgoing requests only. It does not rewrite session files, make extra model calls or replace native compaction. No pi-discovery dependency.

## Setup

Run `pi install .` from this checkout (Node.js ≥ 22.19), merge this example into Pi's `settings.json` and reload. Trimming is off by default; the example enables it.

```json
{
  "contextManagement": {
    "idle": {
      "enabled": true,
      "thresholdSeconds": 270,
      "maxMessages": 6,
      "maxCharsPerMessage": 400,
      "disableForCwd": []
    }
  }
}
```

If you tried the unpublished pi-discovery feature, move `capabilityDiscovery.idleContext` to `contextManagement.idle` and remove the old key. `disableForCwd` matches exact working directories, not their children.

## What stays in context?

- Only a new user message can trigger a cut. The gap must exceed `thresholdSeconds` (1–86400). The previous user message or compaction summary provides a baseline. Assistant requests (including `durationMs` when available) and tool results advance the activity time. This is an estimate, not a cache expiry signal.
- Before the latest gap, keep up to `maxMessages` (1–32) user, assistant or summary excerpts, each capped at `maxCharsPerMessage` (100–4000). These appear as labeled background before the new question, without old tool results, thinking or images. System declarations and the current conversation including attachments and tool exchanges stay intact.
- Excerpts may omit important details. For file-backed sessions the extension suggests how to retrieve records with the optional `pi-snap` CLI. Disabling trimming restores the history available to Pi on subsequent requests, not content already removed by native compaction.

Run `npm test`. The two extension-order tests also require an adjacent pi-discovery checkout with its dependencies installed.

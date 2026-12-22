[English](README.md) | 简体中文

# pi-context

Pi 的请求级上下文管理扩展。空闲后再提问时，只把近期文字摘录和新问题之后的完整消息发给模型。不会改写会话文件、调用额外模型或接管 Pi 原生压缩。可独立使用，不依赖 pi-discovery。

## 使用

在本仓库目录执行 `pi install .`（Node.js ≥ 22.19），在 Pi 的 `settings.json` 中合并以下配置并重新加载。默认关闭；下面的示例会启用精简。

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

如试用过 pi-discovery 的未发布版本，请把 `capabilityDiscovery.idleContext` 移到 `contextManagement.idle`，删除旧键。`disableForCwd` 精确匹配工作目录，不覆盖子目录。

## 哪些内容会留下？

- 仅在新用户消息到达时判断间隔。上次助手响应结束时间（有 `durationMs` 时）、工具结果时间都会更新活动时间；缺少活动记录时参考上次用户消息或压缩摘要。超过阈值（1–86400 秒）才精简。时间只是估计，不表示缓存一定失效。
- 最近一次超时之前最多摘录 `maxMessages`（1–32）条用户、助手或摘要文字，每条最多 `maxCharsPerMessage`（100–4000）字符。摘录标记为历史背景，放在新问题前，不含旧工具结果、思考或图片。保留系统声明、本轮附件、工具调用及结果。
- 历史细节可能缺失。持久化会话会附带可选的 `pi-snap` 回查提示；需另装该命令。关闭精简后，后续请求恢复 Pi 当前可提供的历史，不撤销原生压缩。

运行 `npm test` 验证。若相邻目录存在 `pi-discovery` 及其依赖，还会测试两个扩展的两种加载顺序。

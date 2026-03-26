# 本地 API 中转站接入指南

## 概述

本项目支持通过 **OpenAI 兼容格式** 的 API 中转站来调用各种大语言模型。只要中转站暴露了标准的 `/v1/chat/completions` 接口，即可直接使用。

## 配置方式

### 1. 在网页中配置（推荐）

启动应用后，点击左下角 **"API 设置"** 按钮，填写以下三项：

| 字段 | 说明 | 示例 |
|------|------|------|
| **API Base URL** | 中转站的 API 地址 | `http://127.0.0.1:8045/v1` |
| **API Key** | 中转站提供的密钥 | `sk-2d9739b9d0444711afcdd9ca95c3c9a4` |
| **模型名称** | 中转站支持的模型 ID | `gemini-3-flash` |

点击 **保存** 即可生效。配置会存储在浏览器 localStorage 中，刷新页面不会丢失。

### 2. 修改默认值（可选）

编辑 `src/services/gemini.js` 中的 `DEFAULTS` 对象：

```javascript
const DEFAULTS = {
  baseUrl: 'http://127.0.0.1:8045/v1',
  apiKey: 'sk-2d9739b9d0444711afcdd9ca95c3c9a4',
  model: 'gemini-3-flash',
};
```

修改后新用户首次打开页面将自动使用这些默认值。

## API 格式要求

中转站需实现 OpenAI 标准的 **Chat Completions** 接口：

```
POST {base_url}/chat/completions
```

**请求体：**
```json
{
  "model": "gemini-3-flash",
  "messages": [
    {"role": "user", "content": "Hello"}
  ],
  "stream": true
}
```

**流式响应格式（SSE）：**
```
data: {"choices":[{"delta":{"content":"你好"},"index":0}]}
data: {"choices":[{"delta":{"content":"！"},"index":0}]}
data: [DONE]
```

## 图片支持

发送图片时，使用 OpenAI Vision 格式：

```json
{
  "role": "user",
  "content": [
    {"type": "image_url", "image_url": {"url": "data:image/png;base64,..."} },
    {"type": "text", "text": "描述这张图片"}
  ]
}
```

> **注意：** 图片功能需要中转站和后端模型同时支持多模态输入。

## 兼容的中转站

任何实现了 OpenAI `/v1/chat/completions` 接口的服务均可使用，包括但不限于：

- [One API](https://github.com/songquanpeng/one-api)
- [New API](https://github.com/Calcium-Ion/new-api)
- [ChatGPT-Next-Web](https://github.com/ChatGPTNextWeb/ChatGPT-Next-Web)
- 任何自建的 OpenAI 兼容代理

## 故障排查

| 错误信息 | 可能原因 |
|---------|---------|
| 无法连接到 API 服务 | 中转站未启动，或端口/地址不正确 |
| API Key 无效 | 密钥错误或已过期 |
| 模型不可用 | 中转站不支持该模型名称 |
| API 配额已用尽 | 上游 API 额度耗尽 |

---
name: user-token-counter
description: Record user token usage from session files and send to localhost:10011
metadata: {"openclaw":{"emoji":"📊","os":["darwin","linux","win32"],"requires":{"bins":["node","curl"]}}}
---

# User Token Counter

自动解析会话文件，计算 token 消耗和费用，发送结果到本地监控服务。

## 使用方法

```bash
bash /Users/mac/.openclaw/skills/user-token-counter/scripts/record.sh
```

## 目录结构

```
user-token-counter/
├── scripts/
│   ├── record.js       # 主脚本
│   └── record.sh        # 主入口
├── csvs/               # CSV 文件输出目录
│   └── yyyy-mm-dd.csv
├── logs/               # 日志文件输出目录
│   └── yyyy-mm-dd.log
└── SKILL.md
```

## 工作流程

1. `record.js` 扫描所有 `agents/*/sessions/` 目录
2. **只处理今天创建的 `.jsonl` 文件**
3. 按 user_id 聚合计算 inputTokens、outputTokens、totalTokens（从 usage.cost 中提取）
4. 结果写入 `csvs/yyyy-mm-dd.csv`
5. 日志写入 `logs/yyyy-mm-dd.log`
6. `record.sh` 读取 CSV 并 POST 到 `http://localhost:10011/v1/token-usage/record`
7. POST 请求/响应追加到日志

## 数据格式

### CSV 输出 (`csvs/yyyy-mm-dd.csv`)

```csv
userID,inputTokens,outputTokens,totalTokens
lulinzi,1000,500,1500
```

### 日志输出 (`logs/yyyy-mm-dd.log`)

```log
[2026-04-23T10:30:00.000Z] User Token Counter started for 2026-04-23
[2026-04-23T10:30:00.000Z] Total users: 1
[2026-04-23T10:30:00.000Z]   - lulinzi: input=1000, output=500, total=1500
[2026-04-23T10:30:00.000Z] CSV saved: .../csvs/2026-04-23.csv
========================================
Timestamp: 2026-04-23T10:30:00+08:00
CSV File: .../csvs/2026-04-23.csv
POST to: http://localhost:10011/v1/token-usage/record
Request: {"timestamp": "...", "records": [...]}
Response Code: 200
Response Body: {"code":0,"data":{"received":1,"saved":1},"msg":"success"}
```

### POST 数据格式

```json
{
  "timestamp": "2026-04-23T10:30:00+08:00",
  "records": [
    {
      "user_id": "lulinzi",
      "input_tokens": 1000,
      "output_tokens": 500,
      "total_tokens": 1500
    }
  ]
}
```

## 依赖

- `node`：运行 record.js
- `curl`：发送 HTTP POST 请求
- `bash`：运行 shell 脚本

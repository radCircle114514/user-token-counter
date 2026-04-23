#!/bin/bash
# User Token Counter - 运行 JS 脚本计算 token 消耗，发送结果到 localhost:10011

SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CSV_DIR="$SKILL_DIR/csvs"
LOG_DIR="$SKILL_DIR/logs"

# 1. 运行 record.js 生成 CSV 和日志
node "$SKILL_DIR/scripts/record.js"

# 2. 获取昨天的日期
YESTERDAY=$(date -v-1d +"%Y-%m-%d")
CSV_FILE="$CSV_DIR/${YESTERDAY}.csv"
LOG_FILE="$LOG_DIR/${YESTERDAY}.log"

# 3. 检查 CSV 是否存在且有内容
if [ ! -f "$CSV_FILE" ] || [ ! -s "$CSV_FILE" ]; then
  echo "No token usage data found" | tee -a "$LOG_FILE"
  exit 0
fi

echo "Using CSV: $CSV_FILE"

# 4. 读取 CSV 数据（跳过表头）
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%S+08:00")

# 使用 awk 解析 CSV，跳过表头
RECORDS=$(awk -F',' 'NR>1 {
  gsub(/\r/, "", $1);
  gsub(/\r/, "", $2);
  gsub(/\r/, "", $3);
  gsub(/\r/, "", $4);
  if ($1 != "") {
    printf "%s{\"user_id\": \"%s\", \"input_tokens\": %s, \"output_tokens\": %s, \"total_tokens\": %s}",
      (NR > 2 ? "," : ""), $1, $2, $3, $4
  }
}' "$CSV_FILE")

# 如果没有数据
if [ -z "$RECORDS" ]; then
  echo "No valid token usage records" | tee -a "$LOG_FILE"
  exit 0
fi

# 5. 构建完整 JSON
JSON_DATA="{\"timestamp\": \"$TIMESTAMP\", \"records\": [$RECORDS]}"

# 6. 追加记录到日志文件
{
  echo "========================================"
  echo "Timestamp: $TIMESTAMP"
  echo "CSV File: $CSV_FILE"
  echo "POST to: http://localhost:10011/v1/token-usage/record"
  echo "Request: $JSON_DATA"
} >> "$LOG_FILE"

# 7. 发送到本地服务
RESPONSE=$(curl -s -w "\n%{http_code}" -X POST "http://localhost:10011/v1/token-usage/record" \
  -H "Content-Type: application/json" \
  -d "$JSON_DATA" \
  --connect-timeout 5 \
  --max-time 10 2>/dev/null)

# 分离 HTTP 状态码和响应体（兼容 macOS）
HTTP_CODE=$(echo "$RESPONSE" | tail -n 1)
BODY=$(echo "$RESPONSE" | sed '$d')

# 8. 记录响应到日志
{
  echo "Response Code: $HTTP_CODE"
  echo "Response Body: $BODY"
  echo ""
} >> "$LOG_FILE"

# 9. 输出到终端
echo "========================================"
echo "POST to http://localhost:10011/v1/token-usage/record"
echo "Response: $HTTP_CODE - $BODY"

if [ "$HTTP_CODE" = "200" ] || [ "$HTTP_CODE" = "201" ]; then
  echo "Token usage recorded and sent successfully"
  exit 0
else
  echo "Failed to send token usage (HTTP $HTTP_CODE)"
  exit 1
fi

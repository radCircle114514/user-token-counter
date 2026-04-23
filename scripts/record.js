const fs = require('fs');
const path = require('path');
const readline = require('readline');

const agentsBaseDir = '/Users/mac/.openclaw/agents';
const SKILL_DIR = path.join(__dirname, '..');
const CSV_DIR = path.join(SKILL_DIR, 'csvs');
const LOG_DIR = path.join(SKILL_DIR, 'logs');

// 创建目录
if (!fs.existsSync(CSV_DIR)) fs.mkdirSync(CSV_DIR, { recursive: true });
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

// 获取昨天的日期字符串 (YYYY-MM-DD)
function getYesterdayDateString() {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const year = yesterday.getFullYear();
  const month = String(yesterday.getMonth() + 1).padStart(2, '0');
  const day = String(yesterday.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// 检查文件是否是昨天创建的
function isFileCreatedYesterday(filePath) {
  try {
    const stats = fs.statSync(filePath);
    const fileDate = new Date(stats.mtime);
    const yesterdayStr = getYesterdayDateString();
    const fileDateStr = `${fileDate.getFullYear()}-${String(fileDate.getMonth() + 1).padStart(2, '0')}-${String(fileDate.getDate()).padStart(2, '0')}`;
    return fileDateStr === yesterdayStr;
  } catch (e) {
    return false;
  }
}

// 获取所有 agents 的 session 目录
function getSessionDirectories() {
  const dirs = [];
  try {
    const agents = fs.readdirSync(agentsBaseDir);
    for (const agent of agents) {
      const sessionsPath = path.join(agentsBaseDir, agent, 'sessions');
      if (fs.existsSync(sessionsPath)) {
        dirs.push({ agent, sessionsPath });
      }
    }
  } catch (e) {
    console.error('Error reading agents directory:', e);
  }
  return dirs;
}

async function processSessionFiles() {
  const userTokenUsage = {};
  const yesterday = getYesterdayDateString();
  const logFilePath = path.join(LOG_DIR, `${yesterday}.log`);

  console.log(`Processing session files for yesterday: ${yesterday}`);

  const sessionDirs = getSessionDirectories();
  console.log(`Found ${sessionDirs.length} agent session directories`);

  // 日志函数
  function log(message) {
    const timestamp = new Date().toISOString();
    const logLine = `[${timestamp}] ${message}`;
    console.log(logLine);
    fs.appendFileSync(logFilePath, logLine + '\n');
  }

  for (const { agent, sessionsPath } of sessionDirs) {
    try {
      const files = fs.readdirSync(sessionsPath).filter(file => file.endsWith('.jsonl'));

      for (const file of files) {
        const filePath = path.join(sessionsPath, file);

        // 只处理昨天创建的文件
        if (!isFileCreatedYesterday(filePath)) {
          continue;
        }

        console.log(`Processing: ${agent}/${file}`);
        const fileStream = fs.createReadStream(filePath);
        const rl = readline.createInterface({
          input: fileStream,
          crlfDelay: Infinity
        });

        let userId = null;

        for await (const line of rl) {
          try {
            const logEntry = JSON.parse(line);

            if (logEntry.type === 'message' && logEntry.message.role === 'user' && !userId) {
              const content = logEntry.message.content[0];
              if (content && content.type === 'text') {
                const match = content.text.match(/"sender_id":\s*"([^"]+)"/);
                if (match && match[1]) {
                  userId = match[1];
                  if (!userTokenUsage[userId]) {
                    userTokenUsage[userId] = {
                      inputTokens: 0,
                      outputTokens: 0,
                      totalTokens: 0
                    };
                  }
                }
              }
            }

            // 从 usage.cost 中获取 input, output, total
            if (userId && logEntry.type === 'message' && logEntry.message.role === 'assistant' && logEntry.message.usage) {
              const usage = logEntry.message.usage;
              console.log(`Found usage for user ${userId}: input=${usage.input}, output=${usage.output}, total=${usage.total}`);
              if (usage) {
                userTokenUsage[userId].inputTokens += usage.input || 0;
                userTokenUsage[userId].outputTokens += usage.output || 0;
                userTokenUsage[userId].totalTokens += usage.totalTokens || 0;
              }
            }
          } catch (e) {
            // Not a valid JSON line, skip
          }
        }
      }
    } catch (e) {
      console.error(`Error processing ${agent}:`, e.message);
    }
  }

  // 清空日志文件
  fs.writeFileSync(logFilePath, '');

  // 生成 CSV
  let csvContent = 'userID,inputTokens,outputTokens,totalTokens\n';
  const userIds = Object.keys(userTokenUsage).sort();
  for (const userId of userIds) {
    const data = userTokenUsage[userId];
    csvContent += `${userId},${data.inputTokens},${data.outputTokens},${data.totalTokens}\n`;
  }

  // 输出到 csvs/yyyy-mm-dd.csv
  const csvPath = path.join(CSV_DIR, `${yesterday}.csv`);
  fs.writeFileSync(csvPath, csvContent);
  console.log(`CSV saved: ${csvPath}`);

  // 输出日志
  log(`User Token Counter started for ${yesterday}`);
  log(`Total users: ${userIds.length}`);
  for (const userId of userIds) {
    const data = userTokenUsage[userId];
    log(`  - ${userId}: input=${data.inputTokens}, output=${data.outputTokens}, total=${data.totalTokens}`);
  }
  log(`CSV saved: ${csvPath}`);

  console.log(`Log saved: ${logFilePath}`);

  return userTokenUsage;
}

processSessionFiles();

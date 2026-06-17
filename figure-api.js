/**
 * ATM Figure Suggestion API
 * 接收用户对图的 prompt 建议，存到队列文件
 *
 * 端点:
 *   POST /api/figure-suggestion   用户提交建议
 *   GET  /api/figure-suggestions  列出所有建议
 *   POST /api/figure-process      标记为已处理（admin 用）
 *
 * 数据: /var/www/atm/figure-suggestions.json
 */

const http = require('http')
const fs = require('fs')
const path = require('path')

const DATA_FILE = path.join(__dirname, 'figure-suggestions.json')
const PORT = 7781

// 读 / 写队列
function read() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'))
  } catch {
    return { suggestions: [] }
  }
}

function write(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2))
}

// CORS headers
function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
}

function json(res, status, body) {
  cors(res)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', chunk => data += chunk)
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'))
      } catch (e) {
        reject(e)
      }
    })
    req.on('error', reject)
  })
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    cors(res)
    res.writeHead(204)
    return res.end()
  }

  // POST /api/figure-suggestion
  if (req.method === 'POST' && req.url === '/api/figure-suggestion') {
    try {
      const body = await readBody(req)
      if (!body.id || !body.prompt) {
        return json(res, 400, { ok: false, error: 'id 和 prompt 必填' })
      }
      const data = read()
      // 合并同 id 的最新建议
      const idx = data.suggestions.findIndex(s => s.id === body.id)
      const item = {
        id: body.id,
        prompt: body.prompt,
        caption: body.caption || '',
        ua: body.ua || '',
        ts: body.ts || Date.now(),
        status: 'pending',  // pending / done / ignored
      }
      if (idx >= 0) {
        data.suggestions[idx] = item
      } else {
        data.suggestions.push(item)
      }
      write(data)
      json(res, 200, { ok: true, total: data.suggestions.length })
    } catch (e) {
      json(res, 400, { ok: false, error: e.message })
    }
    return
  }

  // GET /api/figure-suggestions
  if (req.method === 'GET' && req.url === '/api/figure-suggestions') {
    const data = read()
    return json(res, 200, data)
  }

  // POST /api/figure-process
  if (req.method === 'POST' && req.url === '/api/figure-process') {
    try {
      const body = await readBody(req)
      const data = read()
      const idx = data.suggestions.findIndex(s => s.id === body.id && s.ts === body.ts)
      if (idx >= 0) {
        data.suggestions[idx].status = body.status || 'done'
        data.suggestions[idx].processedAt = Date.now()
        write(data)
        json(res, 200, { ok: true })
      } else {
        json(res, 404, { ok: false, error: 'not found' })
      }
    } catch (e) {
      json(res, 400, { ok: false, error: e.message })
    }
    return
  }

  // GET / (健康检查)
  if (req.method === 'GET' && req.url === '/') {
    return json(res, 200, { ok: true, service: 'atm-figure-api', port: PORT })
  }

  json(res, 404, { ok: false, error: 'not found' })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[atm-figure-api] listening on http://127.0.0.1:${PORT}`)
})

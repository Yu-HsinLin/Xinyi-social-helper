// Vercel Serverless Function：POST /api/chat
// 前端只送「問題 + 檢索到的段落編號」，提示詞與資料內容由這裡從 kb.json 重建，
// 所以別人無法拿這個網址去問與知識庫無關的東西，API 金鑰也不會出現在網頁裡。
import { readFileSync } from 'node:fs';

const KB = JSON.parse(readFileSync(new URL('../kb.json', import.meta.url), 'utf8'));
const CHUNKS = {};
for (const d of KB.docs) for (const c of d.chunks) CHUNKS[c.id] = { d, c };

const MODEL = process.env.OPENAI_MODEL || 'gpt-6.1-terra';
const ALLOW_ORIGIN = process.env.ALLOW_ORIGIN || ''; // 前端放 GitHub Pages 時填 https://你的帳號.github.io

// 很簡單的每個 IP 每分鐘次數限制（同一台函式實例內有效）
const hits = new Map();
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > Number(process.env.RATE_PER_MIN || 15);
}

function buildPrompt(q, ids, history, why) {
  const ctx = ids.map(id => {
    const { d, c } = CHUNKS[id];
    return `[${c.id}]（${d.name}｜${c.sec}${d.updated ? '｜資料更新 ' + d.updated : ''}${d.status ? '｜' + d.status : ''}）\n${c.text}`;
  }).join('\n\n');
  const h = history.map(t => `民眾：${t.q}\n小幫手：${t.a}`).join('\n');
  return `你是「臺北市信義區公所社會課」網站上的服務小幫手。來問問題的大多是長輩，請用很白話、很短的句子回答。

【最重要的規定】
1. 只能根據下面【資料】裡寫的內容回答。資料沒寫的事，一律說查不到，絕對不可以猜，也不可以用你自己知道的知識補充。
2. 金額、日期、年度、電話、分機、條件、文件名稱，要照資料抄，不可以換算、四捨五入或自己加。
3. 把公文用語換成日常說法，例如「應備文件」說成「要帶的東西」、「戶籍所在地」說成「戶口登記的地方」。不要用法條編號當開頭。
4. 資料裡寫「待確認」「頁面未載明」「已失效」「未取得」的部分，要提醒民眾「這部分請先打電話問清楚」。
5. 問題跟社會課業務無關，或【資料】裡找不到答案時：found 填 false，short 說「這個問題我這裡查不到」，並請民眾打總機 02-2723-9777。
6. 如果有【先前對話】，只用來理解「那個」「它」指的是什麼，不能當作資料來源。

【回答格式】只輸出一個 JSON 物件，不要有其他文字：
{"found":true或false,
 "short":"簡單回答：2～3 句、80 字以內，第一句就直接回答問題",
 "detail":["更詳細的說明，3～8 條，每條一句、40 字以內，依『誰可以申請／可以拿到什麼／要帶什麼／去哪裡辦／要注意什麼』順序，資料沒有的項目就不要寫"],
 "contact":"建議民眾打哪支電話或分機，照抄資料，例如：總機 02-2723-9777 轉分機 401",
 "sources":["你用到的資料段落編號，例如 SA-01-04，至少一個"],
 "followups":["2～3 個民眾接著可能想問、而且【資料】裡有答案的問題，每個 15 字以內"]}

${h ? '【先前對話】\n' + h + '\n\n' : ''}【資料】
${ctx}

【民眾的問題】
${q}${why ? '\n\n（上一次的回答被退回，原因：' + why + '。請只照【資料】回答。）' : ''}`;
}

export default async function handler(req, res) {
  if (ALLOW_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ALLOW_ORIGIN);
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: '尚未設定 OPENAI_API_KEY' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0] || 'x';
  if (limited(ip)) return res.status(429).json({ error: 'too many' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  const q = String(body?.q || '').slice(0, 300).trim();
  const ids = (Array.isArray(body?.ids) ? body.ids : []).filter(id => CHUNKS[id]).slice(0, 60);
  const history = (Array.isArray(body?.history) ? body.history : []).slice(-2)
    .map(t => ({ q: String(t?.q || '').slice(0, 300), a: String(t?.a || '').slice(0, 300) }));
  const why = String(body?.why || '').slice(0, 80);
  if (!q || !ids.length) return res.status(400).json({ error: 'bad request' });

  try {
    const r = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        model: MODEL,
        max_output_tokens: 2400,
        store: false,
        reasoning: { effort: 'none' },
        text: { format: { type: 'json_object' } },
        input: [{ role: 'user', content: buildPrompt(q, ids, history, why) }],
      }),
    });
    if (r.status === 429) return res.status(429).json({ error: 'upstream busy' });
    if (!r.ok) return res.status(502).json({ error: 'upstream ' + r.status });
    const data = await r.json();
    if (data.status !== 'completed') throw new Error('incomplete response');
    const text = (data.output || [])
      .filter(item => item.type === 'message')
      .flatMap(item => item.content || [])
      .filter(item => item.type === 'output_text')
      .map(item => item.text || '').join('');
    const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    return res.status(200).json(json);
  } catch (e) {
    return res.status(502).json({ error: 'llm failed' });
  }
}

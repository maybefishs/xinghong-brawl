// Cloudflare Worker：發 TURN 中繼的臨時通行證給遊戲（線上對戰兩台裝置連不通時改走中繼）。
// 金鑰放在 Worker 的環境變數（Secret），網頁永遠拿不到：
//   TURN_KEY_ID         Realtime > TURN Server 建立金鑰時的 Key ID
//   TURN_KEY_API_TOKEN  同一把金鑰的 secret（只在建立時顯示一次）
// 只回應遊戲網址來的請求；通行證 2 小時後失效。
const ALLOW = ['https://maybefishs.github.io', 'http://localhost:8642'];
const TTL = 7200;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const ok = ALLOW.includes(origin);
    const cors = { 'Access-Control-Allow-Origin': ok ? origin : ALLOW[0], Vary: 'Origin', 'Cache-Control': 'no-store' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET' } });
    if (!ok || req.method !== 'GET') return new Response('forbidden', { status: 403, headers: cors });
    // ponytail: Origin 只擋得住瀏覽器；有人用程式偽造仍拿得到通行證。被濫用時在 Cloudflare 加 Rate Limiting 規則
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL }),
    });
    if (!r.ok) return new Response('turn error ' + r.status, { status: 502, headers: cors });
    const { iceServers } = await r.json();
    return Response.json({ iceServers, ttl: TTL }, { headers: cors });
  },
};

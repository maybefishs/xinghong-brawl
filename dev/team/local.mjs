// Local Wrangler entry only. Map exactly this worktree's preview to the existing test origin.
import relay from '../../relay-worker/worker.js';
export { Town, Players, Room } from '../../relay-worker/worker.js';
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (!env.LAB_ORIGIN || origin !== env.LAB_ORIGIN) return relay.fetch(request, env);
    const local = new Request(request);
    local.headers.set('Origin', 'http://localhost:8650');
    const response = await relay.fetch(local, env);
    if (response.status === 101 || !response.headers.has('Access-Control-Allow-Origin')) return response;
    const result = new Response(response.body, response);
    result.headers.set('Access-Control-Allow-Origin', origin);
    return result;
  }
};

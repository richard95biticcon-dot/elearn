// Claude, for the instructor, the examiner, live desks and own-job simulators.
// The key stays on this machine and people reach it only when signed in.

const EFFORT = { quick: 'low', default: 'medium', complex: 'high' };

export function claude({ key, model, fallbacks = true, client = null }) {
  if (!key && !client) return { on: false };
  let ready = null;
  const setUp = () => (ready ||= (async () => {
    const c = client || new (await import('@anthropic-ai/sdk')).default({ apiKey: key });
    let name = model;
    if (!name) {
      const list = await c.models.list({ limit: 1 });
      name = list.data[0]?.id;
      console.log(`CLAUDE_MODEL isn't set, so this server is using ${name}. Set it to choose for yourself.`);
    }
    return { c, name };
  })().catch((e) => { ready = null; throw e; }));

  async function ask({ messages, tools = [], tier = 'default', signal }) {
    const { c, name } = await setUp();
    const request = { model: name, max_tokens: 16000, messages, output_config: { effort: EFFORT[tier] || 'medium' }, ...(tools.length ? { tools } : {}) };
    try {
      const res = fallbacks
        ? await c.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
        : await c.messages.create(request, { signal });
      if (res.stop_reason === 'refusal') throw Object.assign(new Error('Claude declined that one.'), { status: 422, code: 'refused' });
      return { content: res.content, stop_reason: res.stop_reason };
    } catch (e) {
      if (e.code === 'refused') throw e;
      if (e.status === 429 || e.status === 529) throw Object.assign(new Error('Claude is busy. Try again in a few minutes.'), { status: 429, code: 'rate_limited' });
      console.error('Claude:', e.status || '', e.message);
      throw Object.assign(new Error('Claude didn\u2019t answer that time.'), { status: 502, code: 'upstream_error' });
    }
  }
  return { on: true, ask, text: async (prompt, tier) => (await ask({ messages: [{ role: 'user', content: prompt }], tier })).content.filter((b) => b.type === 'text').map((b) => b.text).join('') };
}

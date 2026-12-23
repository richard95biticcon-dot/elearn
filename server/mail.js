// Email, without tying the owner to one provider. Each message is posted as
// JSON to MAIL_HOOK: a Zapier, Make or n8n webhook, or a few lines of your own
// in front of any mail service. With no hook set, nothing is sent and the
// owner's console offers links to copy instead.

export function mailer({ hook, secret, owner, site = 'Checkride', url = '', fetch: post = fetch }) {
  const send = async (to, subject, text) => {
    if (!hook || !to) return false;
    try {
      const res = await post(hook, { method: 'POST', headers: { 'content-type': 'application/json', ...(secret ? { authorization: `Bearer ${secret}` } : {}) }, body: JSON.stringify({ to, subject, text }), signal: AbortSignal.timeout(10000) });
      if (!res.ok) console.error('The mail hook answered', res.status);
      return res.ok;
    } catch (e) { console.error('The mail hook failed:', e.message); return false; }
  };
  const at = (path) => (url ? `\n\n${url}/${path}` : '');
  return {
    on: Boolean(hook),
    reset: (u, token) => send(u.email, `Choose a new ${site} password`, `Hello ${u.name},\n\nUse this link within a day to choose a new password. If you didn\u2019t ask for it, ignore this message.${at(`#account-reset-${token}`)}`),
    placed: (u, p) => send(u.email, `You\u2019re in: ${p.name}`, `Hello ${u.name},\n\n${p.name} is open on your account.${at(p.type === 'certification' ? `#checkride-${p.id}` : p.type === 'bootcamp' ? `#cohort-${p.id}` : `#programme-${p.id}`)}`),
    marked: (u, r) => send(u.email, r.state === 'passed' ? 'You passed your checkride' : 'Your checkride has been marked', `Hello ${u.name},\n\nYour answers have been marked and your result is ready.${at(`#checkride-${r.cert}`)}`),
    asked: (u, p) => send(owner, `${u.name} asked for ${p.name}`, `${u.name} (${u.email}) asked for a place on ${p.name}.${at('#console')}`),
    brief: (b) => send(owner, 'A team brief came in', `From ${b.name || 'somebody'} (${b.email})\n\n${b.text}${at('#console')}`),
    marking: (r) => send(owner, 'Checkride answers are waiting for you', `${r.name} has finished a checkride and needs their answers marked.${at('#console')}`),
  };
}

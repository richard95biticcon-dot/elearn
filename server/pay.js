// Card payments through Stripe Checkout. The buyer types their card on
// Stripe's page and never here. Without Stripe keys, a programme can still be
// sold with any payment link the owner pastes into the console.

import { createHmac, timingSafeEqual } from 'node:crypto';

export function payments({ key, webhookSecret, currency = 'usd', base = 'https://api.stripe.com', fetch: get = fetch }) {
  return {
    on: Boolean(key && webhookSecret),
    async checkout({ product, price, user, cohort, url }) {
      const body = new URLSearchParams({
        mode: 'payment', client_reference_id: user.id, customer_email: user.email,
        success_url: `${url}/#enrol-${product.id}`, cancel_url: `${url}/#programme-${product.id}`,
        'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': currency,
        'line_items[0][price_data][unit_amount]': String(Math.round(price * 100)), 'line_items[0][price_data][product_data][name]': product.name,
        'metadata[user]': user.id, 'metadata[product]': product.id, 'metadata[cohort]': cohort || '',
      });
      const res = await get(`${base}/v1/checkout/sessions`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(15000) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) { console.error('Stripe refused the checkout:', res.status, data.error?.message || ''); throw Object.assign(new Error('Payment isn\u2019t available right now. Nothing was charged.'), { status: 502 }); }
      return data.url;
    },
    // Only believes a message that carries Stripe's signature and is recent.
    read(raw, header, now = Date.now()) {
      const parts = String(header || '').split(',').map((x) => x.split('='));
      const t = Number(parts.find(([k]) => k === 't')?.[1]);
      const want = createHmac('sha256', webhookSecret).update(`${t}.`).update(raw).digest();
      const good = parts.filter(([k]) => k === 'v1').some(([, v]) => { const got = Buffer.from(v || '', 'hex'); return got.length === want.length && timingSafeEqual(got, want); });
      if (!good || !t || Math.abs(now / 1000 - t) > 300) throw Object.assign(new Error('Bad signature'), { status: 400 });
      return JSON.parse(raw.toString('utf8'));
    },
  };
}

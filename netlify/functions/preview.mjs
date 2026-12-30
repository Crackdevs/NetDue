import { handle } from '../preview.mjs';

export const config = {
  path: '/api/preview',
  rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 18 }
};

export default function preview(req) {
  return handle(req, () => Netlify.env.get('NETDUE_NEAR_1CLICK'));
}

import { productionCheckinService, readChange, readIds } from '../lib/checkins.js';

const origin = 'https://nallae-app.github.io';

export function createHandler(getService = productionCheckinService) {
  return async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.headers.origin && req.headers.origin !== origin) return res.status(403).json({ error: 'origin' });
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Access-Control-Max-Age', '600');
      return res.status(204).end();
    }
    if (!['POST', 'GET'].includes(req.method)) {
      res.setHeader('Allow', 'GET, POST, OPTIONS');
      return res.status(405).json({ error: 'method' });
    }
    let change, ids;
    if (req.method === 'POST') {
      if (req.headers.origin !== origin) return res.status(403).json({ error: 'origin' });
      if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return res.status(415).json({ error: 'content-type' });
      let body = req.body;
      if (Number(req.headers['content-length']) > 1024 || (typeof body === 'string' && Buffer.byteLength(body) > 1024)) return res.status(413).json({ error: 'payload-size' });
      try {
        if (typeof body === 'string') body = JSON.parse(body);
        change = readChange(body);
      } catch { /* Body is validated below. */ }
      if (!change) return res.status(400).json({ error: 'invalid-check' });
    } else {
      ids = readIds(req.query.ids);
      if (!ids) return res.status(400).json({ error: 'invalid-ids' });
    }
    // Vercel sets this header from the incoming connection. Do not trust client forwarding headers.
    const ip = String(req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    try {
      const service = getService();
      return res.status(200).json(change ? await service.change(change, ip) : await service.list(ids, ip));
    } catch (error) {
      if (error.message === 'rate-limited') {
        res.setHeader('Retry-After', String(3600 - Math.floor(Date.now() / 1000) % 3600));
        return res.status(429).json({ error: 'rate-limited' });
      }
      return res.status(503).json({ error: 'unavailable' });
    }
  };
}

export default createHandler();

import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { readFileSync } from 'node:fs';

// Vercel builds with proxy/ as its root, so bundle only the public IDs.
const catalog = new Set(JSON.parse(readFileSync(new URL('../data/checkin-catalog.json', import.meta.url))));
const prefix = 'jippi:{restaurant-checks}:';

const limitScript = `
local used = redis.call('INCR', KEYS[1])
if used == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
if used > tonumber(ARGV[2]) then return -1 end
`;
const readScript = limitScript + `
local counts = {}
for i=2,#KEYS do counts[i-1] = redis.call('SCARD', KEYS[i]) end
return counts
`;
const writeScript = limitScript + `
if ARGV[3] == '1' then
  if redis.call('SISMEMBER', KEYS[2], ARGV[4]) == 0 then
    if redis.call('SISMEMBER', KEYS[3], ARGV[4]) == 0 then
      if redis.call('SCARD', KEYS[3]) >= tonumber(ARGV[5]) then return -1 end
      redis.call('SADD', KEYS[3], ARGV[4])
      redis.call('EXPIRE', KEYS[3], ARGV[1])
    end
    redis.call('SADD', KEYS[2], ARGV[4])
  end
else
  redis.call('SREM', KEYS[2], ARGV[4])
end
return redis.call('SCARD', KEYS[2])
`;

export function readIds(value) {
  if (typeof value !== 'string' || !value || value.length > 3000) return null;
  const ids = value.split(',');
  if (ids.length > 30 || !ids.every(id => catalog.has(id))) return null;
  return [...new Set(ids)];
}

export function readChange(body) {
  if (!body || !catalog.has(body.id) || typeof body.checked !== 'boolean' ||
      typeof body.device !== 'string' || !/^[0-9a-f]{64}$/.test(body.device) ||
      Object.keys(body).some(k => !['id', 'device', 'checked'].includes(k))) return null;
  return { id: body.id, device: body.device, checked: body.checked };
}

function networkPrefix(ip) {
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return 'unknown';
  // URL canonicalization also normalizes IPv4-embedded addresses. Bucket IPv6 by /64.
  const normalized = new URL('http://[' + ip + ']').hostname.slice(1, -1);
  const [start, end] = normalized.split('::');
  const left = start ? start.split(':') : [];
  const right = end ? end.split(':') : [];
  const expanded = [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  if (expanded.slice(0, 6).join(':') === '0:0:0:0:0:ffff') {
    const bytes = expanded.slice(6).map(hex => parseInt(hex, 16));
    return [bytes[0] >> 8, bytes[0] & 255, bytes[1] >> 8, bytes[1] & 255].join('.');
  }
  return expanded.slice(0, 4).join(':');
}

export function createCheckinService({ command, secret, now = Date.now }) {
  function limitKey(ip, operation) {
    const hour = Math.floor(now() / 3600000);
    const hash = createHmac('sha256', secret).update(hour + ':' + networkPrefix(ip)).digest('hex');
    return prefix + 'rate:' + operation + ':' + hash;
  }
  const venueKey = id => prefix + 'venue:' + id;
  return {
    async list(ids, ip) {
      const result = await command(['EVAL', readScript, ids.length + 1, limitKey(ip, 'read'), ...ids.map(venueKey), 3600, 900]);
      if (result === -1) throw Error('rate-limited');
      if (!Array.isArray(result) || result.length !== ids.length || !result.every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('unavailable');
      return { counts: Object.fromEntries(ids.map((id, i) => [id, result[i]])) };
    },
    async change({ id, device, checked }, ip) {
      // Per-venue hashes prevent building a cross-restaurant record from stored membership.
      const member = createHash('sha256').update('jippi-check-v1\0' + id + '\0' + device).digest('hex');
      const network = limitKey(ip, 'write');
      const count = await command(['EVAL', writeScript, 3, network, venueKey(id), network + ':venue:' + id,
        3600, 60, checked ? '1' : '0', member, 8]);
      if (count === -1) throw Error('rate-limited');
      if (!Number.isSafeInteger(count) || count < 0) throw Error('unavailable');
      return { id, checked, count };
    }
  };
}

export function productionCheckinService(env = process.env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  if (!url || !token || new URL(url).protocol !== 'https:') throw Error('unavailable');
  return createCheckinService({
    secret: token,
    async command(args) {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(4500)
      });
      if (!response.ok) throw Error('unavailable');
      const data = await response.json();
      if (data.error) throw Error('unavailable');
      return data.result;
    }
  });
}

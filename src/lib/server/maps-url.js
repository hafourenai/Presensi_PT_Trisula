import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

export function validateMapsUrl(input) {
  const url = new URL(input);
  const mapsHost = ['maps.app.goo.gl', 'maps.google.com', 'maps.google.co.id'].includes(url.hostname);
  const mapsPath = ['google.com', 'www.google.com', 'google.co.id', 'www.google.co.id', 'goo.gl'].includes(url.hostname)
    && /^\/maps(?:\/|$)/.test(url.pathname);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port || !(mapsHost || mapsPath)) {
    throw new Error('Tautan harus menggunakan domain Google Maps yang diizinkan.');
  }
  return url;
}

export function isPublicAddress(address) {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113));
  }
  // Accept global unicast only; reject mapped IPv4, local, multicast and transition ranges.
  return isIP(address) === 6 && /^[23]/i.test(address) &&
    !/^(?:2001:(?:0{0,4}:|0?db8:)|2002:|3fff:)/i.test(address);
}

export function createPublicLookup(resolve = lookup) {
  return (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error);
      if (!addresses?.length || addresses.some(({ address }) => !isPublicAddress(address))) {
        return callback(new Error('Alamat jaringan Google Maps tidak diizinkan.'));
      }
      if (options?.all) callback(null, addresses);
      else callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

// Validate every redirect and pin DNS validation to the actual socket lookup.
export async function resolveMapsUrl(input, { requestFor = (url) => url.protocol === 'https:' ? httpsRequest : httpRequest, extractCoords } = {}) {
  let url = validateMapsUrl(input);
  const signal = AbortSignal.timeout(8000);
  for (let hop = 0; hop <= 5; hop++) {
    if (extractCoords?.(url.href)) return { url: url.href, html: '' };
    const result = await new Promise((resolve, reject) => {
      const req = requestFor(url)(url, { agent: false, lookup: createPublicLookup(), signal }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
          res.resume();
          resolve({ location: res.headers.location });
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('Google Maps tidak dapat dibaca.'));
          return;
        }
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > 256 * 1024) {
            reject(new Error('Respons Google Maps terlalu besar.'));
            res.destroy();
          } else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => resolve({ html: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject);
      req.end();
    });
    if ('html' in result) return { url: url.href, html: result.html };
    if (!result.location || hop === 5) throw new Error('Redirect Google Maps tidak valid atau terlalu banyak.');
    url = validateMapsUrl(new URL(result.location, url));
  }
}

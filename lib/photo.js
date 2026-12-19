/*
 * 원본 사진 가져오기 (서버 전용)
 *  - 사진 주소면 그대로 받고, 기사·페이지 주소면 대표 사진(og:image)을 찾아 받는다.
 *  - 브라우저는 다른 사이트의 사진을 바로 읽지 못해서(CORS) 서버가 대신 받는다.
 *  - 권리는 여기서 판단하지 않는다. 사진 이용권 확인·출처 표기는 검수 단계가 막는다.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { parseHTML } from 'linkedom';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
/** 응답 본문 한도(4.5MB) 안에 base64로 들어가야 해서 3MB까지 */
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const OK_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_HTML = 2 * 1024 * 1024;

const privateIp = (ip) =>
  /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip) ||
  /^(::1?$|f[cd][0-9a-f]{2}:|fe80:|::ffff:(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/i.test(ip);

/** 내부망 주소로는 요청하지 않는다 */
async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('http로 시작하는 주소가 아니에요.');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('이 주소에서는 가져올 수 없어요.');
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!ips.length || ips.some(privateIp)) throw new Error('이 주소에서는 가져올 수 없어요.');
  return u;
}

/** 리다이렉트를 직접 따라가며 매번 주소를 확인한다 */
async function get(url, accept) {
  let target = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(target);
    const res = await fetch(target, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': UA, 'Accept-Language': 'ko,en;q=0.8', Accept: accept },
    });
    const loc = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!loc) return { res, url: target };
    target = new URL(loc, target).href;
  }
  throw new Error('주소가 너무 여러 번 넘어가요.');
}

/** tooBig 이 없으면 한도까지만 읽고 자른다 (페이지는 앞부분의 meta 만 필요) */
async function readLimited(res, max, tooBig) {
  const len = Number(res.headers.get('content-length') || 0);
  if (tooBig && len > max) throw new Error(tooBig(len));
  const chunks = [];
  let size = 0;
  for await (const c of res.body) {
    size += c.length;
    if (size > max) {
      if (tooBig) throw new Error(tooBig(size));
      break;
    }
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

const mimeOf = (res) => (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
const host = (u) => new URL(u).hostname.replace(/^www\./, '');
const mb = (n) => (n / 1024 / 1024).toFixed(1);

/** 파일 앞머리로 형식을 다시 확인한다 (서버가 형식을 틀리게 알려 주는 경우) */
function sniff(buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return '';
}

/** 페이지에서 대표 사진 주소와 사이트 이름을 찾는다 */
export function pagePhoto(html, pageUrl) {
  const { document } = parseHTML(html);
  const meta = (...names) => {
    for (const n of names) {
      const v = document.querySelector(`meta[property="${n}"], meta[name="${n}"]`)?.getAttribute('content');
      if (v?.trim()) return v.trim();
    }
    return '';
  };
  const raw = meta('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src') || document.querySelector('link[rel="image_src"]')?.getAttribute('href') || '';
  let image = '';
  try {
    if (raw) image = new URL(raw, pageUrl).href;
  } catch {}
  return { image, site: meta('og:site_name') || host(pageUrl) };
}

const MAX_LIST = 12;
const JUNK = /(logo|icon|sprite|avatar|profile|emoji|badge|banner|placeholder|spacer|pixel|share|button|loading|blank)/i;

/** srcset 에서 가장 큰 것 */
function biggest(srcset) {
  let best = '';
  let bestW = -1;
  for (const part of String(srcset || '').split(',')) {
    const [u, d] = part.trim().split(/\s+/);
    const w = parseFloat(d) || 0;
    if (u && w >= bestW) {
      best = u;
      bestW = w;
    }
  }
  return best;
}

/**
 * 페이지에 있는 사진 주소들: 대표 사진이 먼저, 그다음 본문 사진 (아이콘·로고·작은 그림은 뺀다)
 * @returns {{ images: string[], site: string }}
 */
export function pagePhotos(html, pageUrl) {
  const { image, site } = pagePhoto(html, pageUrl);
  const { document } = parseHTML(html);
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    if (!raw || raw.startsWith('data:')) return;
    let u;
    try {
      u = new URL(raw, pageUrl);
    } catch {
      return;
    }
    if (!/^https?:$/.test(u.protocol) || /\.(svg|gif|ico)$/i.test(u.pathname)) return;
    // 같은 사진의 크기만 다른 주소는 하나로
    const key = u.hostname + u.pathname.replace(/[-_](\d{2,4}x\d{2,4}|\d{3,4}w?)(?=\.\w+$)/, '');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(u.href);
  };
  add(image);
  const scope = document.querySelector('article') || document.querySelector('main') || document.body || document;
  for (const img of scope.querySelectorAll('img')) {
    const w = Number(img.getAttribute('width')) || 0;
    const h = Number(img.getAttribute('height')) || 0;
    if ((w && w < 300) || (h && h < 200)) continue;
    const src = biggest(img.getAttribute('srcset') || img.getAttribute('data-srcset')) || img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original') || img.getAttribute('src') || '';
    if (JUNK.test(src) || JUNK.test(img.getAttribute('class') || '')) continue;
    add(src);
    if (out.length >= MAX_LIST) break;
  }
  return { images: out.slice(0, MAX_LIST), site };
}

/**
 * 주소에 있는 사진 목록 (받지는 않고 주소만). 사진 주소면 그것 하나.
 * @returns {Promise<{ images: string[], site: string, pageUrl: string | null }>}
 */
export async function listPhotos(url) {
  const target = String(url || '').trim();
  if (!/^https?:\/\//.test(target)) throw new Error('http로 시작하는 주소가 아니에요.');
  const { res, url: finalUrl } = await get(target, 'text/html,application/xhtml+xml,image/webp,image/png,image/jpeg;q=0.9,*/*;q=0.5');
  if (res.status === 401 || res.status === 403) throw new Error('이 사이트는 자동으로 가져오는 것을 막아 뒀어요. 사진을 직접 받아 ‘이미지 첨부’로 넣어 주세요.');
  if (!res.ok) throw new Error(`주소가 응답하지 않아요 (HTTP ${res.status}).`);
  if (mimeOf(res).startsWith('image/')) {
    await res.body?.cancel().catch(() => {});
    return { images: [finalUrl], site: host(finalUrl), pageUrl: null };
  }
  if (!/html|xml/.test(mimeOf(res))) throw new Error('사진이나 기사 페이지 주소가 아니에요.');
  const html = (await readLimited(res, MAX_HTML)).toString('utf8');
  const found = pagePhotos(html, finalUrl);
  if (!found.images.length) throw new Error('이 페이지에서 사진을 찾지 못했어요. 사진을 직접 받아 첨부해 주세요.');
  return { ...found, pageUrl: finalUrl };
}

/**
 * @param {string} url 사진 주소 또는 사진이 있는 페이지 주소
 * @returns {Promise<{ data: string, mime: string, imageUrl: string, pageUrl: string | null, site: string, bytes: number }>}
 */
export async function fetchPhoto(url) {
  const target = String(url || '').trim();
  if (!/^https?:\/\//.test(target)) throw new Error('http로 시작하는 주소가 아니에요.');
  if (/(^|\.)instagram\.com$/.test(new URL(target).hostname)) throw new Error('인스타그램 게시물 사진은 주소로 받을 수 없어요. 원래 기사나 공식 사이트 주소를 넣거나, 사진을 직접 받아 첨부해 주세요.');

  const tooBig = (n) => `사진이 ${mb(n)}MB라 한 번에 가져올 수 없어요 (3MB까지). 직접 받아 ‘이미지 첨부’로 넣어 주세요.`;
  let { res, url: finalUrl } = await get(target, 'image/webp,image/png,image/jpeg,text/html;q=0.9,*/*;q=0.5');
  if (res.status === 401 || res.status === 403) throw new Error('이 사이트는 자동으로 가져오는 것을 막아 뒀어요. 사진을 직접 받아 ‘이미지 첨부’로 넣어 주세요.');
  if (!res.ok) throw new Error(`주소가 응답하지 않아요 (HTTP ${res.status}).`);
  let pageUrl = null;
  let site = host(finalUrl);

  if (!mimeOf(res).startsWith('image/')) {
    if (!/html|xml/.test(mimeOf(res))) throw new Error('사진이나 기사 페이지 주소가 아니에요.');
    const html = (await readLimited(res, MAX_HTML)).toString('utf8');
    const found = pagePhoto(html, finalUrl);
    if (!found.image) throw new Error('이 페이지에서 대표 사진을 찾지 못했어요. 사진을 직접 받아 첨부해 주세요.');
    pageUrl = finalUrl;
    site = found.site;
    ({ res, url: finalUrl } = await get(found.image, 'image/webp,image/png,image/jpeg,*/*;q=0.5'));
    if (!res.ok) throw new Error(`사진 주소가 응답하지 않아요 (HTTP ${res.status}).`);
  }

  const buf = await readLimited(res, MAX_PHOTO_BYTES, tooBig);
  const mime = sniff(buf) || mimeOf(res);
  if (!OK_MIME.includes(mime)) throw new Error(`지원하지 않는 사진 형식이에요 (${mime || '알 수 없음'}). 직접 받아 PNG·JPEG로 바꿔 첨부해 주세요.`);
  return { data: buf.toString('base64'), mime, imageUrl: finalUrl, pageUrl, site, bytes: buf.length };
}

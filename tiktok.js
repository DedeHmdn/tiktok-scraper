#!/usr/bin/env node

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const SEC_DIR = process.env.TT_SEC_DIR || path.join(__dirname, 'signer');
const DEX = process.env.TT_DEX || path.join(SEC_DIR, 'classes.dex');
const SIGNER_APK = process.env.TT_APK || path.join(SEC_DIR, 'base.apk');
const SIGNER_LIB = process.env.TT_LIB_DIR || path.join(SEC_DIR, 'lib');
const SIGNER_CERT = process.env.TT_CERT || path.join(SEC_DIR, 'cert.der');
const WORK_DIR = process.env.TT_WORK_DIR || path.join(os.tmpdir(), 'tiktok-signer');
const RUNTIME_LIB = path.join(WORK_DIR, 'lib');
const APP_PROCESS = process.env.TT_APP_PROCESS || '/system/bin/app_process64';
const REQUEST_TIMEOUT_ENV = Number(process.env.TT_TIMEOUT_MS || 120000);
const REQUEST_TIMEOUT_MS = Number.isFinite(REQUEST_TIMEOUT_ENV) && REQUEST_TIMEOUT_ENV > 0
  ? REQUEST_TIMEOUT_ENV
  : 120000;

const APP_UA =
  'com.zhiliaoapp.musically/2024800040 (Linux; U; Android 15; en_US; I2213; ' +
  'Build/AP3A.240905.015.A2; Cronet/TTNetVersion:61c46069 2026-11-11 ' +
  'QuicVersion:11b0c8c6 2026-10-27)';

const HOSTS = {
  challengeSearch: [
    'api16-normal-c-alisg.tiktokv.com',
    'api16-normal-c-useast1a.tiktokv.com',
    'search16-normal-c-alisg.tiktokv.com',
  ],
  challengeFresh: [
    'api-va.tiktokv.com',
    'api16-normal-c-alisg.tiktokv.com',
    'api-normal.tiktokv.com',
  ],
  musicSearch: [
    'search16-normal-c-alisg.tiktokv.com',
    'search16-normal-c-useast1a.tiktokv.com',
    'api16-normal-c-alisg.tiktokv.com',
  ],
  musicFresh: [
    'api-va.tiktokv.com',
    'api16-normal-c-alisg.tiktokv.com',
    'api-normal.tiktokv.com',
  ],
  feed: [
    'api-normal.tiktokv.com',
    'api-va.tiktokv.com',
    'api16-normal-c-alisg.tiktokv.com',
    'api22-normal-c-useast1a.tiktokv.com',
  ],
};

const EXTRA_HEADERS = [
  'sdk-version=2',
  'passport-sdk-version=6031490',
  'x-vc-bdturing-sdk-version=2.3.8.i18n',
  'x-metasec-event-source=native',
  'x-tt-request-tag=n=0;nr=011;bg=0',
  'x-tt-pba-enable=1',
  'x-tt-dm-status=login=0;ct=1;rt=7',
  'rpc-persist-pyxis-policy-v-tnc=1',
].join('|');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function log(...args) {
  process.stderr.write(`[tiktok] ${args.join(' ')}\n`);
}

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  const text = fs.readFileSync(file, 'utf8');
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    let value = m[2];
    if (
      (value.startsWith("'") && value.endsWith("'")) ||
      (value.startsWith('"') && value.endsWith('"'))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    out[m[1]] = value;
  }
  return out;
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

function loadIdentity() {
  const env = {
    ...parseEnvFile(path.join(SEC_DIR, 'register.env')),
    ...parseEnvFile(path.join(SEC_DIR, 'current.env')),
  };
  if (!env.DID || !env.IID) {
    throw new Error(`device identity not found in ${path.join(SEC_DIR, 'current.env')}`);
  }
  if (!env.OPENUDID && env.CDID) env.OPENUDID = env.CDID;

  let cookie = env.CON || '';
  const addCookie = (name, value) => {
    if (!value) return;
    const re = new RegExp(`(?:^|;\\s*)${name}=`);
    if (!re.test(cookie)) cookie += `; ${name}=${value}`;
  };
  addCookie('odin_tt', readText(path.join(SEC_DIR, 'odin_tt.txt')));
  addCookie('ttwid', readText(path.join(SEC_DIR, 'ttwid.txt')));

  return {
    DID: env.DID,
    IID: env.IID,
    CDID: env.CDID || env.OPENUDID,
    OPENUDID: env.OPENUDID || env.CDID,
    CON: cookie,
  };
}

let IDENTITY = null;
function identity() {
  if (!IDENTITY) IDENTITY = loadIdentity();
  return IDENTITY;
}

function baseParams() {
  const id = identity();
  const nowSec = Math.floor(Date.now() / 1000);
  const nowMs = Date.now();
  return [
    ['aid', '1233'],
    ['app_name', 'musical_ly'],
    ['version_code', '2024800040'],
    ['version_name', '48.0.4'],
    ['manifest_version_code', '2024800040'],
    ['update_version_code', '2024800040'],
    ['device_platform', 'android'],
    ['os', 'android'],
    ['ssmix', 'a'],
    ['channel', 'googleplay'],
    ['device_type', 'I2213'],
    ['device_brand', 'iQOO'],
    ['os_api', '35'],
    ['os_version', '15'],
    ['resolution', '1080*2400'],
    ['dpi', '420'],
    ['language', 'en'],
    ['locale', 'en-US'],
    ['region', 'ID'],
    ['sys_region', 'ID'],
    ['carrier_region', 'ID'],
    ['op_region', 'ID'],
    ['app_language', 'en'],
    ['device_id', id.DID],
    ['iid', id.IID],
    ['openudid', id.OPENUDID],
    ['uuid', id.CDID],
    ['cdid', id.CDID],
    ['_rticket', String(nowMs)],
    ['ts', String(nowSec)],
  ];
}

function buildUrl(host, pathname, params = []) {
  const all = [...params, ...baseParams()];
  const qs = new URLSearchParams();
  for (const [k, v] of all) {
    if (v !== undefined && v !== null && v !== '') qs.append(k, String(v));
  }
  return `https://${host}${pathname}${pathname.includes('?') ? '&' : '?'}${qs.toString()}`;
}

function extractJson(stdout) {
  if (!stdout) return null;
  const start = stdout.indexOf('{');
  if (start < 0) return null;
  const end = stdout.lastIndexOf('}');
  if (end <= start) return null;
  try {
    return JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return null;
  }
}

function parseNativeMeta(stderr) {
  const text = String(stderr || '');
  const http = text.match(/(?:^|\n)HTTP\s+(\d+)/);
  return {
    http: http ? Number(http[1]) : null,
    orcas: /tt_orcas_res/i.test(text),
  };
}

let runtimeReady = false;
function ensureRuntime() {
  if (runtimeReady) return;
  fs.mkdirSync(path.join(WORK_DIR, 'dexopt'), { recursive: true });
  fs.mkdirSync(RUNTIME_LIB, { recursive: true });
  for (const name of fs.readdirSync(SIGNER_LIB)) {
    if (!name.endsWith('.so')) continue;
    const src = path.join(SIGNER_LIB, name);
    const dst = path.join(RUNTIME_LIB, name);
    let same = false;
    try {
      same = fs.statSync(src).size === fs.statSync(dst).size;
    } catch {
      same = false;
    }
    if (same) continue;
    fs.copyFileSync(src, dst);
    try {
      fs.chmodSync(dst, 0o755);
    } catch {
    }
  }
  runtimeReady = true;
}

function runNative(url) {
  return new Promise((resolve, reject) => {
    ensureRuntime();
    const id = identity();
    const env = {
      ...process.env,
      ANDROID_ROOT: '/system',
      ANDROID_DATA: '/data',
      CLASSPATH: DEX,
      TT_APK: SIGNER_APK,
      TT_LIB_DIR: RUNTIME_LIB,
      TT_CERT: SIGNER_CERT,
      TT_WORK_DIR: WORK_DIR,
      TT_DEXOPT_DIR: path.join(WORK_DIR, 'dexopt'),
      TT_METHOD: 'GET',
      TT_COOKIE: id.CON,
      TT_REGION: 'id',
      TT_DEVICE_ID: id.DID,
      TT_INSTALL_ID: id.IID,
      TT_EXTRA_HEADERS: process.env.TT_EXTRA_HEADERS || EXTRA_HEADERS,
      TT_DUMP_HEADERS: process.env.TT_DEBUG_HEADERS ? '1' : '',
    };

    const child = spawn(APP_PROCESS, ['/system/bin', 'ApiFetch', url], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`native request timed out after ${REQUEST_TIMEOUT_MS} ms`));
    }, REQUEST_TIMEOUT_MS);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.length > 20 * 1024 * 1024) stdout = stdout.slice(-20 * 1024 * 1024);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (stderr.length > 2 * 1024 * 1024) stderr = stderr.slice(-2 * 1024 * 1024);
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`cannot run ${APP_PROCESS}: ${err.message}`));
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, meta: parseNativeMeta(stderr) });
    });
  });
}

const stats = {
  api_calls: 0,
  failed_calls: 0,
  duplicates_removed: 0,
};

async function apiGet(pathname, params, { hosts, label = pathname, allowStatuses = null } = {}) {
  let lastError = null;
  for (const host of hosts) {
    const url = buildUrl(host, pathname, params);
    if (process.env.TT_DEBUG) {
      log('GET', url);
      if (process.env.TT_DEBUG_COOKIE) log('COOKIE', identity().CON);
    }
    stats.api_calls++;
    try {
      const result = await runNative(url);
      const body = extractJson(result.stdout);
      if (body && typeof body === 'object') {
        const status = body.status_code;
        if (allowStatuses && !allowStatuses.includes(status)) {
          lastError = new Error(`${label}: status_code=${status} from ${host}`);
        } else {
          log(`${label}: ok via ${host}`);
          return { body, host, url };
        }
      } else {
        const text = String(result.stdout || '').replace(/\s+/g, ' ').trim();
        const rateLimited =
          result.meta.http === 429 || /ratelimit|rate limit|too many request/i.test(text);
        const extra = result.meta.orcas ? ' (orcas gate)' : '';
        lastError = new Error(
          `${label}: empty/invalid response from ${host}` +
            (result.meta.http ? ` HTTP ${result.meta.http}` : '') +
            extra +
            (text && text.length < 160 ? ` "${text}"` : '')
        );
        if (rateLimited) lastError.rateLimited = true;
      }
    } catch (err) {
      lastError = new Error(`${label}: ${err.message}`);
    }

    stats.failed_calls++;
    log(`${lastError.message}; trying next host`);
    const pause = lastError.rateLimited
      ? Number(process.env.TT_RATE_LIMIT_HOST_WAIT_MS || 600)
      : 250;
    await sleep(pause);
  }
  throw lastError || new Error(`${label}: all hosts failed`);
}

function makeLimiter(max) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= max || queue.length === 0) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active--;
        next();
      });
  };
  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}

const limited = makeLimiter(2);

function toArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function allUrls(obj) {
  if (!obj) return [];
  if (typeof obj === 'string') return /^https?:\/\//i.test(obj) ? [obj] : [];
  if (Array.isArray(obj)) {
    const out = [];
    for (const item of obj) for (const u of allUrls(item)) if (!out.includes(u)) out.push(u);
    return out;
  }
  if (typeof obj !== 'object') return [];
  const lists = [];
  for (const key of ['url_list', 'urlList', 'url_list_v2', 'urlListV2']) {
    for (const item of toArray(obj[key])) {
      if (typeof item === 'string' && /^https?:\/\//i.test(item)) lists.push(item);
      else for (const u of allUrls(item)) lists.push(u);
    }
  }
  return [...new Set(lists)];
}

function firstUrl(obj) {
  return allUrls(obj)[0] || null;
}

function imageUrlRank(url) {
  if (/\.(?:jpe?g|png|webp|avif)(?:\?|$)/i.test(url)) return 0;
  if (/\.heic(?:\?|$)/i.test(url)) return 2;
  return 1;
}

function imageObject(obj) {
  if (!obj) return null;
  if (typeof obj === 'string') return /^https?:\/\//i.test(obj) ? { url: obj, urls: [obj] } : null;
  const urls = allUrls(obj);
  if (!urls.length) return null;
  urls.sort((a, b) => imageUrlRank(a) - imageUrlRank(b));
  return {
    url: urls[0],
    urls,
    uri: obj.uri || obj.uri_str || null,
    width: numberOrNull(obj.width),
    height: numberOrNull(obj.height),
  };
}

function numberOrNull(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function numberOrZero(value) {
  const n = numberOrNull(value);
  return n === null ? 0 : n;
}

function uniqueBy(items, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    if (!item) continue;
    const key = keyFn(item);
    if (key === undefined || key === null || key === '') continue;
    if (seen.has(key)) {
      stats.duplicates_removed++;
      continue;
    }
    seen.add(key);
    out.push(item);
  }
  return out;
}

function normalizeAuthor(author) {
  if (!author) return null;
  return {
    uid: author.uid || author.uid_str || null,
    sec_uid: author.sec_uid || null,
    unique_id: author.unique_id || null,
    nickname: author.nickname || null,
    signature: author.signature || null,
    verified: !!author.custom_verify || !!author.verified,
    custom_verify: author.custom_verify || null,
    region: author.region || null,
    language: author.language || null,
    private_account: !!author.secret,
    avatar: imageObject(author.avatar_larger || author.avatar_300x300 || author.avatar_medium),
    avatar_thumb: imageObject(author.avatar_thumb || author.avatar_168x168),
    follower_count: numberOrZero(author.follower_count),
    following_count: numberOrZero(author.following_count),
    aweme_count: numberOrZero(author.aweme_count),
    total_favorited: numberOrZero(author.total_favorited),
    favoriting_count: numberOrZero(author.favoriting_count),
  };
}

function normalizeMusic(music) {
  if (!music || typeof music !== 'object' || Object.keys(music).length === 0) return null;
  const id = music.id_str || (typeof music.id === 'string' ? music.id : null) ||
    (music.id !== undefined ? String(music.id) : null);
  if (!id && !music.title && !music.play_url) return null;
  return {
    id,
    title: music.title || music.music_name || null,
    author: music.author || music.owner_nickname || null,
    album: music.album || null,
    duration: numberOrNull(music.duration),
    is_original: music.is_original_sound ?? music.is_original ?? null,
    is_commerce_music: music.is_commerce_music ?? null,
    play_url: firstUrl(music.play_url),
    play_urls: allUrls(music.play_url),
    strong_beat_url: firstUrl(music.strong_beat_url),
    cover: imageObject(music.cover_large || music.cover_medium || music.cover_thumb),
    owner_handle: music.owner_handle || null,
    owner_nickname: music.owner_nickname || null,
    user_count: numberOrZero(music.user_count),
    artists: toArray(music.artists).map((a) => ({
      nickname: a.nick_name || a.nickname || null,
      handle: a.handle || null,
      uid: a.uid || null,
      sec_uid: a.sec_uid || null,
      avatar: imageObject(a.avatar),
    })),
  };
}

function normalizeHashtags(aweme) {
  const out = [];
  const push = (name, cid, extra = {}) => {
    if (!name) return;
    const key = cid || name.toLowerCase();
    if (out.some((h) => (h.cid || h.name.toLowerCase()) === key)) return;
    out.push({
      name,
      cid: cid ? String(cid) : null,
      view_count: numberOrZero(extra.view_count),
      use_count: numberOrZero(extra.use_count),
      user_count: numberOrZero(extra.user_count),
    });
  };

  for (const item of toArray(aweme.text_extra)) push(item.hashtag_name, item.hashtag_id, item);
  for (const ch of toArray(aweme.cha_list)) {
    push(ch.cha_name, ch.cid, ch);
  }
  return out;
}

function normalizeQualities(video) {
  const variants = [];
  const seen = new Set();

  const add = (addr, extra = {}) => {
    if (!addr) return;
    const urls = allUrls(addr);
    if (!urls.length) return;
    const key = addr.url_key || urls[0].split('?')[0] || addr.uri;
    if (seen.has(key)) return;
    seen.add(key);
    variants.push({
      name: extra.gear_name || extra.name || null,
      codec: extra.codec || null,
      quality_type: extra.quality_type ?? null,
      bitrate: numberOrNull(extra.bitrate),
      fps: numberOrNull(extra.fps),
      width: numberOrNull(addr.width) ?? numberOrNull(video.width),
      height: numberOrNull(addr.height) ?? numberOrNull(video.height),
      data_size: numberOrNull(addr.data_size),
      file_hash: addr.file_hash || null,
      url_key: addr.url_key || null,
      uri: addr.uri || null,
      url: urls[0],
      urls,
    });
  };

  for (const br of toArray(video.bit_rate)) {
    add(br.play_addr, {
      gear_name: br.gear_name,
      codec: br.is_bytevc1 ? 'bytevc1' : 'h264',
      quality_type: br.quality_type,
      bitrate: br.bit_rate,
      fps: br.fps,
    });
  }
  add(video.play_addr, { gear_name: 'default', codec: video.is_bytevc1 ? 'bytevc1' : 'h264' });
  add(video.play_addr_h264, { gear_name: 'h264', codec: 'h264' });
  add(video.play_addr_bytevc1, { gear_name: 'bytevc1', codec: 'bytevc1' });

  variants.sort((a, b) => (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0));
  return variants;
}

function normalizeImages(aweme) {
  const candidates = [];
  const post = aweme.image_post_info || {};
  for (const img of toArray(post.images)) {
    candidates.push(
      img.display_image || img.thumbnail || img.owner_watermark_image ||
        img.user_watermark_image || img
    );
  }
  for (const img of toArray(aweme.image_infos)) {
    candidates.push(img.display_image || img.thumbnail || img);
  }
  return candidates.map(imageObject).filter(Boolean);
}

function normalizeAweme(aweme, source) {
  if (!aweme || !aweme.aweme_id) return null;
  const id = String(aweme.aweme_id);
  const video = aweme.video || {};
  const statsObj = aweme.statistics || {};
  const author = normalizeAuthor(aweme.author);
  const music = normalizeMusic(aweme.music);
  const addedMusic = normalizeMusic(aweme.added_sound_music_info);
  const qualities = normalizeQualities(video);
  const direct = firstUrl(video.play_addr) || qualities[0]?.url || null;
  const shareUrl =
    aweme.share_url ||
    aweme.share_info?.share_url ||
    (author?.unique_id
      ? `https://www.tiktok.com/@${author.unique_id}/video/${id}`
      : `https://www.tiktok.com/video/${id}`);

  return {
    id,
    aweme_id: id,
    desc: aweme.desc || '',
    create_time: numberOrNull(aweme.create_time),
    create_time_iso: aweme.create_time
      ? new Date(aweme.create_time * 1000).toISOString()
      : null,
    share_url: shareUrl,
    region: aweme.region || null,
    is_ads: !!aweme.is_ads,
    is_photo: !!(aweme.image_post_info || (aweme.image_infos && aweme.image_infos.length)),
    author,
    statistics: {
      play_count: numberOrZero(statsObj.play_count),
      digg_count: numberOrZero(statsObj.digg_count),
      comment_count: numberOrZero(statsObj.comment_count),
      share_count: numberOrZero(statsObj.share_count),
      collect_count: numberOrZero(statsObj.collect_count),
      download_count: numberOrZero(statsObj.download_count),
      repost_count: numberOrZero(statsObj.repost_count),
      forward_count: numberOrZero(statsObj.forward_count),
      whatsapp_share_count: numberOrZero(statsObj.whatsapp_share_count),
    },
    duration_ms: numberOrNull(video.duration),
    duration_sec: video.duration ? Number((video.duration / 1000).toFixed(3)) : null,
    video: {
      width: numberOrNull(video.width),
      height: numberOrNull(video.height),
      ratio: video.ratio || null,
      duration_ms: numberOrNull(video.duration),
      has_watermark: video.has_watermark ?? null,
      direct_url: direct,
      stream_url: direct,
      direct_urls: allUrls(video.play_addr),
      h264_url: firstUrl(video.play_addr_h264),
      bytevc1_url: firstUrl(video.play_addr_bytevc1),
      cover: imageObject(video.origin_cover || video.cover),
      origin_cover: imageObject(video.origin_cover),
      cover_square: imageObject(video.cover),
      dynamic_cover: imageObject(video.dynamic_cover),
      animated_cover: imageObject(video.animated_cover),
      qualities,
    },
    music,
    added_music: addedMusic,
    hashtags: normalizeHashtags(aweme),
    images: normalizeImages(aweme),
    music_begin_time_in_ms: numberOrNull(aweme.music_begin_time_in_ms),
    music_end_time_in_ms: numberOrNull(aweme.music_end_time_in_ms),
    collected_from: source,
  };
}

function normalizeChallenge(item) {
  const info = item.challenge_info || item;
  const cid = info.cid !== undefined ? String(info.cid) : null;
  const name = info.cha_name || info.challenge_name || null;
  if (!cid && !name) return null;
  return {
    cid,
    name,
    desc: info.desc || '',
    view_count: numberOrZero(info.view_count),
    use_count: numberOrZero(info.use_count),
    user_count: numberOrZero(info.user_count),
    is_commerce: !!info.is_commerce,
    share_url:
      info.share_info?.share_url ||
      (name ? `https://www.tiktok.com/tag/${encodeURIComponent(name)}` : null),
    cover: imageObject(info.cover),
  };
}

async function discoverHashtags(keyword, count = 20) {
  const result = await apiGet(
    '/aweme/v1/challenge/search/',
    [
      ['keyword', keyword],
      ['count', String(count)],
      ['cursor', '0'],
      ['search_source', 'challenge'],
    ],
    { hosts: HOSTS.challengeSearch, label: 'challenge/search', allowStatuses: [0] }
  );

  let hashtags = uniqueBy(
    toArray(result.body.challenge_list).map(normalizeChallenge),
    (h) => h.cid || h.name.toLowerCase()
  );

  if (!hashtags.length) {
    try {
      const sug = await apiGet(
        '/aweme/v1/search/challengesug/',
        [
          ['keyword', keyword],
          ['count', String(count)],
        ],
        { hosts: HOSTS.challengeSearch, label: 'search/challengesug' }
      );
      hashtags = uniqueBy(
        toArray(sug.body.sug_list)
          .map((s) => normalizeChallenge({ challenge_info: { cid: s.cid, cha_name: s.cha_name, view_count: s.view_count, use_count: s.use_count } }))
          .filter(Boolean),
        (h) => h.cid || h.name.toLowerCase()
      );
    } catch (err) {
      log('challenge suggestion fallback failed:', err.message);
    }
  }
  return hashtags;
}

async function discoverMusic(keyword, count = 20) {
  const result = await apiGet(
    '/aweme/v1/music/search/',
    [
      ['keyword', keyword],
      ['count', String(count)],
      ['cursor', '0'],
      ['search_source', 'music'],
    ],
    { hosts: HOSTS.musicSearch, label: 'music/search', allowStatuses: [0] }
  );
  return uniqueBy(
    toArray(result.body.music).map(normalizeMusic),
    (m) => m.id || `${m.title}|${m.author}`
  );
}

async function fetchHashtagVideos(hashtag, cursor = 0, count = 20) {
  const params = [
    hashtag.cid ? ['ch_id', hashtag.cid] : ['hashtag_name', hashtag.name],
    ['query_type', '0'],
    ['cursor', String(cursor)],
    ['count', String(count)],
    ['type', '5'],
    ['source', 'challenge_video'],
  ];
  const result = await apiGet(
    '/aweme/v1/challenge/fresh/aweme/',
    params,
    { hosts: HOSTS.challengeFresh, label: `challenge/fresh/aweme(${hashtag.name})`, allowStatuses: [0] }
  );
  const list = toArray(result.body.aweme_list);
  return {
    raw: list,
    videos: uniqueBy(
      list.map((a) => normalizeAweme(a, `hashtag:${hashtag.name}`)),
      (v) => v.id
    ),
    cursor: numberOrNull(result.body.cursor),
    hasMore: !!result.body.has_more,
    hashtag,
  };
}

async function fetchMusicVideos(track, cursor = 0, count = 20) {
  const result = await apiGet(
    '/aweme/v1/music/fresh/aweme/',
    [
      ['music_id', track.id],
      ['cursor', String(cursor)],
      ['count', String(count)],
      ['query_type', '0'],
      ['source', 'music_video'],
    ],
    { hosts: HOSTS.musicFresh, label: `music/fresh/aweme(${track.title || track.id})`, allowStatuses: [0] }
  );
  const list = toArray(result.body.aweme_list);
  return {
    raw: list,
    videos: uniqueBy(
      list.map((a) => normalizeAweme(a, `music:${track.title || track.id}`)),
      (v) => v.id
    ),
    cursor: numberOrNull(result.body.cursor),
    hasMore: !!result.body.has_more,
    track,
  };
}

async function fetchVideoDetails(ids) {
  const wanted = new Set(ids.map(String));
  const result = await apiGet(
    '/aweme/v1/feed/',
    [
      ['aweme_ids', ids.join(',')],
    ],
    { hosts: HOSTS.feed, label: 'feed(aweme_ids)', allowStatuses: [0] }
  );
  return uniqueBy(
    toArray(result.body.aweme_list)
      .filter((a) => wanted.has(String(a.aweme_id)))
      .map((a) => normalizeAweme(a, 'video_detail')),
    (v) => v.id
  );
}

async function search(keyword, options) {
  const target = Math.max(1, options.count);
  const maxCalls = Math.max(2, options.maxCalls);
  const started = Date.now();

  log(`search "${keyword}" target=${target}`);

  const discoveryTasks = [discoverHashtags(keyword, 30)];
  if (!options.noMusic) discoveryTasks.push(discoverMusic(keyword, 20));
  const discovery = await Promise.allSettled(discoveryTasks);

  const hashtags = discovery[0].status === 'fulfilled' ? discovery[0].value : [];
  const musicTracks =
    discovery[1] && discovery[1].status === 'fulfilled' ? discovery[1].value : [];

  if (discovery[0].status === 'rejected') {
    log('hashtag discovery failed:', discovery[0].reason.message);
  }
  if (discovery[1] && discovery[1].status === 'rejected') {
    log('music discovery failed:', discovery[1].reason.message);
  }

  if (!hashtags.length && !musicTracks.length) {
    throw new Error(
      'search discovery returned no hashtags or music; TikTok may be rate-limiting this device'
    );
  }

  const chosenHashtags = hashtags.slice(0, Math.max(1, options.hashtags));
  const chosenMusic = musicTracks.slice(0, Math.max(0, options.musicTracks));

  const videos = [];
  const seen = new Set();
  const append = (items) => {
    for (const item of items) {
      if (!item) continue;
      if (seen.has(item.id)) {
        stats.duplicates_removed++;
        continue;
      }
      seen.add(item.id);
      videos.push(item);
    }
  };

  const sources = [];
  for (const h of chosenHashtags) {
    sources.push({ type: 'hashtag', item: h, cursor: 0, page: 0, hasMore: true });
  }
  for (const m of chosenMusic) {
    sources.push({ type: 'music', item: m, cursor: 0, page: 0, hasMore: true });
  }

  let calls = 0;
  let sourceIndex = 0;

  const runSource = async (source) => {
    calls++;
    if (calls > maxCalls) return null;
    try {
      if (source.type === 'hashtag') {
        return await fetchHashtagVideos(source.item, source.cursor, 20);
      }
      return await fetchMusicVideos(source.item, source.cursor, 20);
    } catch (err) {
      log(`source ${source.type}:${source.item.name || source.item.title} failed:`, err.message);
      return null;
    }
  };

  if (sources.length) {
    const first = sources[0];
    const page = await runSource(first);
    if (page) {
      append(page.videos);
      first.cursor = page.cursor ?? first.cursor + 20;
      first.hasMore = page.hasMore;
      first.page++;
    }
    sourceIndex = 1;
  }

  while (videos.length < target) {
    const batch = [];
    while (sourceIndex < sources.length && batch.length < 2) {
      const s = sources[sourceIndex++];
      if (s.page === 0) batch.push(s);
    }

    if (!batch.length) {
      const more = sources.filter((s) => s.hasMore && s.page > 0);
      if (!more.length) break;
      more.sort((a, b) => a.page - b.page);
      for (const s of more.slice(0, 2)) batch.push(s);
      if (!batch.length) break;
    }

    const pages = await Promise.all(
      batch.map((s) => limited(() => runSource(s)))
    );

    let progressed = false;
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      const source = batch[i];
      if (!page) {
        source.hasMore = false;
        continue;
      }
      progressed = true;
      append(page.videos);
      source.cursor = page.cursor ?? source.cursor + 20;
      source.hasMore = page.hasMore;
      source.page++;
    }

    if (videos.length >= target) break;
    if (!progressed && sourceIndex >= sources.length) break;
    if (calls >= maxCalls) break;
  }

  const selected = videos.slice(0, target);
  if (!selected.length) {
    throw new Error(
      `search returned no videos (hashtags=${hashtags.length}, music=${musicTracks.length})`
    );
  }
  const videoMusic = selected.map((v) => v.music).filter(Boolean);
  const musicOut = uniqueBy(
    [...musicTracks, ...videoMusic],
    (m) => m.id || `${m.title}|${m.author}`
  );

  return {
    ok: true,
    platform: 'tiktok',
    kind: 'search',
    query: keyword,
    search_method: 'hashtag_music_fallback',
    note:
      'TikTok keyword-video endpoints are Orcas-gated for this app build; results come from ' +
      'keyword-matched hashtag/music feeds via the native signed mobile API.',
    fetched_at: new Date().toISOString(),
    elapsed_ms: Date.now() - started,
    requested_count: target,
    count: selected.length,
    hashtags: hashtags.slice(0, 20),
    music: musicOut,
    stats,
    videos: selected,
  };
}

function extractAwemeIds(input) {
  const ids = [];
  const re = /(?:video|photo)\/(\d{8,})|(?:aweme_id|item_id)=(\d{8,})|(?:^|\D)(\d{15,})(?:\D|$)/g;
  let m;
  while ((m = re.exec(input))) {
    const id = m[1] || m[2] || m[3];
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

async function resolveShortUrl(url) {
  if (!/^https?:\/\//i.test(url)) return url;
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();
  if (!/(^|\.)vt\.tiktok\.com$|(^|\.)vm\.tiktok\.com$|(^|\.)tiktok\.com$/i.test(host)) return url;
  if (/\/(?:video|photo)\/\d+/.test(url)) return url;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': APP_UA, Accept: 'text/html,*/*' },
    });
    clearTimeout(timer);
    return res.url || url;
  } catch (err) {
    log('short URL resolution failed:', err.message);
    return url;
  }
}

async function videoDetail(input, options) {
  const started = Date.now();
  const expanded = await resolveShortUrl(input);
  let ids = extractAwemeIds(expanded);
  if (!ids.length) ids = extractAwemeIds(input);
  if (!ids.length) throw new Error(`no TikTok video id found in: ${input}`);
  ids = ids.slice(0, Math.max(1, options.count));

  log(`video detail for ${ids.join(',')}`);
  const videos = await fetchVideoDetails(ids);
  if (!videos.length) throw new Error('video not found (feed returned no matching aweme)');

  return {
    ok: true,
    platform: 'tiktok',
    kind: 'video',
    fetched_at: new Date().toISOString(),
    elapsed_ms: Date.now() - started,
    requested_ids: ids,
    count: videos.length,
    stats,
    videos,
  };
}

function usage() {
  return `tiktok.js — TikTok search and video detail (native app signing)

Usage:
  node tiktok.js search <keyword> [options]
  node tiktok.js video <url|aweme_id> [options]
  node tiktok.js <keyword> [options]
  node tiktok.js <url|aweme_id> [options]

Options:
  -n, --count <n>       number of videos to return (default 20)
      --hashtags <n>    max hashtag sources for search (default 2)
      --music <n>       max music sources for search (default 1)
      --no-music        skip music discovery/sources
      --max-calls <n>   cap network calls for search (default 6)
      --compact         compact JSON instead of pretty output
  -h, --help            show this help

Environment:
  TT_TIMEOUT_MS         native request timeout (default 120000)
  TT_SEC_DIR            signer directory (default ./signer)
  TT_DEX                native harness dex (default $TT_SEC_DIR/classes.dex)
  TT_APK                signer APK (default $TT_SEC_DIR/base.apk)
  TT_WORK_DIR           runtime directory (default $TMPDIR/tiktok-signer)
`;
}

function parseArgs(argv) {
  const options = {
    count: 20,
    hashtags: 2,
    musicTracks: 1,
    noMusic: false,
    maxCalls: 6,
    compact: false,
    help: false,
  };
  const positional = [];
  let mode = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      options.help = true;
    } else if (arg === '-n' || arg === '--count') {
      options.count = Number(argv[++i]);
    } else if (arg === '--hashtags') {
      options.hashtags = Number(argv[++i]);
    } else if (arg === '--music') {
      options.musicTracks = Number(argv[++i]);
    } else if (arg === '--no-music') {
      options.noMusic = true;
    } else if (arg === '--max-calls') {
      options.maxCalls = Number(argv[++i]);
    } else if (arg === '--compact') {
      options.compact = true;
    } else if (!mode && (arg === 'search' || arg === 'video')) {
      mode = arg;
    } else if (arg.startsWith('--')) {
      throw new Error(`unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (!Number.isInteger(options.count) || options.count < 1) options.count = 20;
  if (!Number.isInteger(options.hashtags) || options.hashtags < 1) options.hashtags = 1;
  if (!Number.isInteger(options.musicTracks) || options.musicTracks < 0) options.musicTracks = 0;
  if (!Number.isInteger(options.maxCalls) || options.maxCalls < 1) options.maxCalls = 6;

  return { mode, positional, options };
}

function looksLikeVideoInput(value) {
  if (/^\d{15,}$/.test(value)) return true;
  if (/^https?:\/\//i.test(value)) return true;
  return /(?:video|photo)\/\d{8,}/.test(value);
}

async function main() {
  const { mode, positional, options } = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(usage());
    return;
  }
  if (!positional.length) {
    process.stdout.write(usage());
    process.exitCode = 2;
    return;
  }

  let input = positional.join(' ').trim();
  let actualMode = mode || (looksLikeVideoInput(input) ? 'video' : 'search');
  const tagMatch = input.match(/\/tag\/([^/?#]+)/i);
  if (!mode && tagMatch) {
    actualMode = 'search';
    input = decodeURIComponent(tagMatch[1]);
  }
  if (actualMode === 'search') {
    input = input.replace(/^#/, '').trim();
    if (!input) throw new Error('empty search keyword');
  }
  const result =
    actualMode === 'video'
      ? await videoDetail(input, options)
      : await search(input, options);

  process.stdout.write(JSON.stringify(result, null, options.compact ? 0 : 2) + '\n');
}

main().catch((err) => {
  const payload = {
    ok: false,
    platform: 'tiktok',
    error: err && err.message ? err.message : String(err),
    stats,
  };
  process.stderr.write(`[tiktok] ERROR: ${payload.error}\n`);
  process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  process.exitCode = 1;
});

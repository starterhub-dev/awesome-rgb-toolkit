const DATE_RE = /^(?:\d{4}[\/-]\d{1,2}[\/-]\d{1,2}|\d{4}年\d{1,2}月\d{1,2}日)$/u;
const EMAIL_RE = /^[^\s@,;|]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u;
// pgid 卡密格式整理的邮箱登录查表：gmail→accounts.google.com、qq→mail.qq.com、
// outlook/hotmail/live→live.com；未收录的域名用 mail.<域名>（pgid 用的是自家
// mail.054120.xyz，本工具不用站方域名，改用通用推导）。
function mailLoginFor(email) {
  const m = String(email).match(/@([^@\s]+)$/u);
  if (!m) return null;
  const domain = m[1].toLowerCase();
  if (/^(?:gmail|googlemail)\./u.test(domain)) return 'accounts.google.com';
  if (/^qq\./u.test(domain)) return 'mail.qq.com';
  if (/^(?:outlook|hotmail|live)\./u.test(domain)) return 'live.com';
  if (/^onet\.pl$/u.test(domain)) return 'poczta.onet.pl';
  return `mail.${domain}`;
}
const LABELS = [
  { key: 'account', label: '账号', aliases: '账号|帐号|帳号|帳號|用户名|账户|Apple[ \\t]*ID|Instagram[ \\t]*账号|INS账号' },
  { key: 'password', label: '密码', aliases: '密码|密碼|口令' },
  { key: 'email', label: '邮箱', aliases: '邮箱|郵箱|电子邮箱|電子郵箱|邮件地址' },
  { key: 'emailPassword', label: '邮箱密码', aliases: '邮箱密码|郵箱密碼|邮箱口令|邮箱登录密码' },
  { key: 'twoFactor', label: '2FA代码', aliases: '2FA(?:[ \\t]*(?:代码|密钥|验证码))?|二步验证(?:[ \\t]*(?:密钥|代码|验证码))?|验证器密钥|验证代码' },
  { key: 'token', label: 'Token', aliases: 'Token|访问令牌|令牌' },
  { key: 'friend', label: '朋友', aliases: '朋友|好友' },
  { key: 'work', label: '工作', aliases: '工作' },
  { key: 'parent', label: '父母', aliases: '父母|家长' },
  { key: 'birthday', label: '生日', aliases: '生日|出生日期|出生年月日' },
  { key: 'phone', label: '电话', aliases: '电话|手机号|手机号码' },
  { key: 'login', label: '邮箱登录地址', aliases: '邮箱登录地址|登录地址|邮箱登录' },
];

function cleanValue(value) {
  return value.replace(/^[ \t:：=]+|[ \t]+$/gu, '').trim();
}
function result(format, fields, warnings = []) {
  const lines = fields.filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
    .map(([label, value]) => `${label}：${value}`);
  return { ok: lines.length > 0, format, fields, text: lines.join('\n'), warnings };
}
function emailIndex(parts, start = 0) {
  for (let i = start; i < parts.length; i++) if (EMAIL_RE.test(parts[i])) return i;
  return -1;
}
function looksLikeTwoFactor(value) {
  const compact = String(value).replace(/\s+/gu, '');
  return /^[A-Z2-7]{12,64}$/iu.test(compact);
}
function looksLikeToken(value) {
  return /^[a-f0-9]{32,}$/iu.test(String(value));
}
function tryParsers(parsers, raw) {
  for (const parser of parsers) {
    try {
      const parsed = parser(raw);
      if (parsed?.ok) return parsed;
    } catch {
      // Parsing one candidate must never prevent other format handlers from running.
    }
  }
  return null;
}
// Cookie 卡密（Facebook 等）：三种常见形态。
// 1) JSON：[{"name":"c_user","value":"...","domain":".facebook.com","expires":...}, ...]
//    或扁平对象 {"c_user":"...","sb":"..."}；
// 2) Netscape cookies.txt：每行 7 个 Tab 分隔字段（域名、flag、路径、secure、过期、名、值）；
// 3) 请求头：单行 "c_user=...; sb=...; datr=...;"。
// 输出统一整理为数量、c_user、域名、最早过期（UTC 日期）、可直接导入的请求头。
function cookieHeaderString(cookies) {
  return cookies.map(c => `${c.name}=${c.value}`).join('; ');
}
// 从已解析的 JSON 数据里提取 Cookie 数组：裸数组，或单键包裹的对象
//（Chrome 导出式 {"cookies": [{...}, ...]}，键名不限，只要唯一一个数组值）。
function cookiesFromJsonData(data) {
  const normalize = (arr) => arr.map(item => ({
    name: item.name,
    value: String(item.value),
    domain: typeof item.domain === 'string' ? item.domain : '',
    expires: item.expires ?? item.expirationDate ?? null,
  }));
  if (Array.isArray(data)) {
    if (data.length < 2) return null;
    if (!data.every(item => item && typeof item === 'object' && typeof item.name === 'string' && 'value' in item)) return null;
    return normalize(data);
  }
  if (data && typeof data === 'object') {
    const arrays = Object.values(data).filter(v => Array.isArray(v));
    if (arrays.length !== 1) return null;
    const arr = arrays[0];
    if (arr.length < 2) return null;
    if (!arr.every(item => item && typeof item === 'object' && typeof item.name === 'string' && 'value' in item)) return null;
    return normalize(arr);
  }
  return null;
}
// 扁平对象 {"c_user": "...", "sb": "..."}。
function flatCookies(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const entries = Object.entries(data);
  if (entries.length < 2) return null;
  if (!entries.every(([k, v]) => /^[A-Za-z0-9_\-.]+$/u.test(k) && (typeof v === 'string' || typeof v === 'number'))) return null;
  if (!entries.some(([, v]) => String(v).length >= 4)) return null;
  return entries.map(([k, v]) => ({ name: k, value: String(v), domain: '', expires: null }));
}
function b64ToUtf8(b64) {
  try {
    const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return null;
  }
}
// 一段 Base64 文本解码后是 Cookie JSON（裸数组或单键包裹对象）时返回整理结果。
function tryBase64Cookie(segment) {
  const s = String(segment).trim();
  if (s.length < 100 || s.length % 4 !== 0) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(s)) return null;
  const decoded = b64ToUtf8(s);
  if (!decoded) return null;
  const text = decoded.trim();
  if (!text.startsWith('[') && !text.startsWith('{')) return null;
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  const cookies = cookiesFromJsonData(data);
  if (!cookies || cookies.length < 2) return null;
  return cookieResult(cookies, 'Cookie（Base64 JSON）');
}
function cookieExpiryDate(cookies) {
  const times = cookies.map(c => Number(c.expires)).filter(n => Number.isFinite(n) && n > 0);
  if (!times.length) return null;
  const earliest = Math.min(...times);
  const ms = earliest < 1e12 ? earliest * 1000 : earliest;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
function cookieResult(cookies, format) {
  const fields = [['Cookie 数量', String(cookies.length)]];
  const cUser = cookies.find(c => c.name === 'c_user');
  if (cUser) fields.push(['c_user', cUser.value]);
  const domains = [...new Set(cookies.map(c => c.domain).filter(Boolean))];
  if (domains.length) fields.push(['域名', domains.join('、')]);
  const expiry = cookieExpiryDate(cookies);
  if (expiry) fields.push(['最早过期', expiry]);
  fields.push(['Cookie 请求头', cookieHeaderString(cookies)]);
  return result(format, fields, [
    'Cookie 等同于登录凭证，请勿转发给他人。',
    '导入方法：用 Cookie-Editor 等浏览器扩展导入上方请求头（JSON 格式也可直接导入扩展）。导入后若提示失效，可能是 Cookie 已过期，请按售后流程核实。',
  ]);
}
function parseCookieJson(raw) {
  const text = raw.trim().replace(/^(?:Cookie|cookie)[ \t]*[:：][ \t]*/u, '');
  if (!text.startsWith('[') && !text.startsWith('{')) return null;
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  const cookies = cookiesFromJsonData(data) ?? flatCookies(data);
  if (!cookies || cookies.length < 2) return null;
  return cookieResult(cookies, 'Cookie（JSON）');
}
// 整条是 Base64 Cookie，或账号卡密里混了一段 Base64 编码的 Cookie JSON，
// 例如 faka24 Facebook 卡："账号|密码|2FA密钥|<Base64 Cookie JSON>"。
// 其余段按顺序整理为账号、密码、2FA（或附加字段），Cookie 段单独拆出。
function parseBase64CookieCard(raw) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('\n')) return null;
  const whole = tryBase64Cookie(trimmed);
  if (whole) return whole;
  const tokens = trimmed.split(/(?:-{3,}|[|:,\t ])/u).map(cleanValue).filter(Boolean);
  if (tokens.length < 2) return null;
  let cookieBlock = null;
  let cookieIndex = -1;
  for (let i = 0; i < tokens.length; i++) {
    const hit = tryBase64Cookie(tokens[i]);
    if (hit) { cookieBlock = hit; cookieIndex = i; break; }
  }
  if (!cookieBlock) return null;
  const rest = tokens.filter((_, i) => i !== cookieIndex);
  if (!rest.length) return cookieBlock;
  const fields = [['账号', rest[0]]];
  if (rest[1]) fields.push(['密码', rest[1]]);
  for (const part of rest.slice(2)) {
    if (looksLikeTwoFactor(part)) fields.push(['2FA代码', part]);
    else if (looksLikeToken(part)) fields.push(['Token', part]);
    else fields.push(['附加字段', part]);
  }
  fields.push(...cookieBlock.fields);
  return result('账号 + Cookie（Base64）', fields, cookieBlock.warnings);
}
function parseCookieNetscape(raw) {
  const lines = raw.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  const cookies = [];
  for (const line of lines) {
    if (line.startsWith('#') && !line.startsWith('#HttpOnly_')) continue;
    const body = line.startsWith('#HttpOnly_') ? line.slice('#HttpOnly_'.length) : line;
    const parts = body.split('\t');
    if (parts.length !== 7) return null;
    const [domain, , , , expiry, name, value] = parts.map(p => p.trim());
    if (!domain.includes('.') || !/^\d{9,}$/u.test(expiry) || !/^[A-Za-z0-9_\-]+$/u.test(name) || !value) return null;
    cookies.push({ name, value, domain, expires: Number(expiry) });
  }
  if (!cookies.length) return null;
  return cookieResult(cookies, 'Cookie（Netscape）');
}
function parseCookieHeader(raw) {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('\n') || !trimmed.includes(';')) return null;
  const parts = trimmed.split(';').map(p => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const cookies = [];
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) return null;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!/^[A-Za-z0-9_\-.]+$/u.test(name) || !value || /\s/u.test(value)) return null;
    cookies.push({ name, value, domain: '', expires: null });
  }
  const hasKnown = cookies.some(c => ['c_user', 'sb', 'datr', 'm_pixel_ratio'].includes(c.name));
  if (cookies.length < 3 && !hasKnown) return null;
  return cookieResult(cookies, 'Cookie（请求头）');
}

const COOKIE_PARSERS = [parseCookieJson, parseCookieNetscape, parseCookieHeader];

function parseLabeled(raw) {
  const found = new Map();
  const unmapped = [];
  const lines = raw.split(/\r?\n/u);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let matched = false;
    for (const item of LABELS) {
      const re = new RegExp(`^(?:${item.aliases})(?:[ \\t]*[:：=][ \\t]*|[ \\t]+)(.+?)\\s*$`, 'iu');
      const m = trimmed.match(re);
      if (m) {
        if (!found.has(item.key)) found.set(item.key, cleanValue(m[1]));
        else unmapped.push(trimmed);
        matched = true;
        break;
      }
    }
    if (!matched) unmapped.push(trimmed);
  }
  const meaningful = [...found.values()].filter(Boolean).length;
  // Avoid treating one coincidental label in prose as a structured record.
  if (meaningful < 2 || !found.has('account') && !found.has('password') && !found.has('email')) return null;
  const order = ['account','password','email','emailPassword','twoFactor','token','friend','work','parent','birthday','phone','login'];
  const fields = order.filter(k => found.has(k)).map(k => [LABELS.find(x => x.key === k).label, found.get(k)]);
  unmapped.forEach((line, index) => fields.push([unmapped.length === 1 ? '附加字段' : `附加字段 ${index + 1}`, line]));
  return result('带字段标签', fields, unmapped.length ? ['未识别的行已按原文作为附加字段保留。'] : []);
}

function parseLabeledInline(raw) {
  // Single-line "账号：xxx 密码：yyy" (pgid-style de-tagging): the multi-line
  // parseLabeled swallows the second label into the first value, so handle
  // inline label pairs here. The whole line must be label:value pairs.
  if (raw.includes('\n')) return null;
  const found = new Map();
  let rest = raw.trim();
  while (rest) {
    let matched = false;
    for (const item of LABELS) {
      const re = new RegExp(`^(?:${item.aliases})[ \\t]*[:：=][ \\t]*([^ \\t]+)(?:[ \\t]+(.*))?$`, 'iu');
      const m = rest.match(re);
      if (m) {
        if (!found.has(item.key)) found.set(item.key, cleanValue(m[1]));
        rest = (m[2] || '').trim();
        matched = true;
        break;
      }
    }
    if (!matched) return null;
  }
  if (found.size < 2) return null;
  const order = ['account','password','email','emailPassword','twoFactor','token','friend','work','parent','birthday','phone','login'];
  const fields = order.filter(k => found.has(k)).map(k => [LABELS.find(x => x.key === k).label, found.get(k)]);
  return result('带字段标签', fields);
}

function parseLabeledGlued(raw) {
  // Labels glued together with no spaces or newlines, e.g.
  // "账号：x密码：y密保（朋友：a工作：b父母：c）生日：d".
  if (raw.includes('\n')) return null;
  const hits = [];
  for (const item of LABELS) {
    const re = new RegExp(`(?:${item.aliases})[ \\t]*[:：=][ \\t]*`, 'giu');
    let m;
    while ((m = re.exec(raw)) !== null) hits.push({ key: item.key, label: item.label, start: m.index, end: m.index + m[0].length });
  }
  if (hits.length < 2) return null;
  // Longest match wins at the same position (e.g. "邮箱登录地址" over "邮箱").
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const h of hits) {
    if (!kept.length || h.start >= kept[kept.length - 1].end) kept.push(h);
  }
  const seen = new Set();
  const uniq = [];
  for (const h of kept) if (!seen.has(h.key)) { seen.add(h.key); uniq.push(h); }
  if (uniq.length < 2 || uniq[0].start !== 0) return null;
  const found = new Map();
  for (let i = 0; i < uniq.length; i++) {
    const nextStart = i + 1 < uniq.length ? uniq[i + 1].start : raw.length;
    let value = raw.slice(uniq[i].end, nextStart).trim();
    // Strip wrappers like the "密保（" prefix and the closing bracket.
    value = value.replace(/(?:密保|密保问题)[（(]$/u, '').replace(/[）)]+$/u, '').trim();
    // Glued values are single tokens; anything with spaces is prose, not a record.
    if (!value || /[\s，,；;]/u.test(value)) return null;
    found.set(uniq[i].key, value);
  }
  if (!found.has('account') && !found.has('password') && !found.has('email')) return null;
  const order = ['account','password','email','emailPassword','twoFactor','token','friend','work','parent','birthday','phone','login'];
  const fields = order.filter(k => found.has(k)).map(k => [LABELS.find(x => x.key === k).label, found.get(k)]);
  return result('带字段标签', fields);
}

function parsePickupLink(raw) {
  // "取卡地址：https://...?token=xxx" — pgid renders the token as both
  // account and Token.
  if (raw.includes('\n')) return null;
  const m = raw.trim().match(/^(?:取卡地址|卡密地址|取卡链接)[ \t]*[:：][ \t]*(https?:\/\/\S+)$/u);
  if (!m) return null;
  const token = m[1].match(/[?&]token=([A-Za-z0-9]+)/u);
  if (!token) return null;
  return result('取卡链接格式', [['账号', token[1]], ['Token', token[1]]]);
}

function splitMixed(raw) {
  // Dash-separated card whose mailbox segment is pipe/colon-joined, e.g.
  // "user----pass----mail@x.com|mailpass|longtoken|uuid----123----2FA----token".
  const dashParts = raw.trim().split(/-{3,}/u).map(cleanValue).filter(Boolean);
  if (dashParts.length < 3 || !/[|:]/u.test(dashParts[2])) return null;
  const sub = dashParts[2].split(/[|:]/u).map(cleanValue).filter(Boolean);
  if (!EMAIL_RE.test(sub[0])) return null;
  const parts = [dashParts[0], dashParts[1], ...sub, ...dashParts.slice(3)];
  const fields = [['账号', parts[0]], ['密码', parts[1]], ['邮箱', parts[2]]];
  if (parts[3]) fields.push(['邮箱密码', parts[3]]);
  const login = mailLoginFor(parts[2]);
  if (login) fields.push(['邮箱登录地址', login]);
  const extras = [];
  for (const part of parts.slice(4)) {
    if (looksLikeTwoFactor(part)) fields.push(['2FA代码', part]);
    else if (looksLikeToken(part)) fields.push(['Token', part]);
    else extras.push(part);
  }
  if (extras.length) fields.push(['附加字段', extras.join(' | ')]);
  return result('混合分隔格式', fields);
}

function parseInstagramLayout(raw) {
  const lines = raw.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const first = lines[0].split(/\s+/u).filter(Boolean);
  // Instagram-style card: username, password and 2FA text on line one; email on line two.
  if (first.length < 3 || EMAIL_RE.test(first[0]) || EMAIL_RE.test(first[1])) return null;
  const emailLine = lines[1];
  if (!EMAIL_RE.test(emailLine)) return null;
  const fields = [
    ['账号', first[0]],
    ['密码', first[1]],
    ['邮箱', emailLine],
    ['2FA代码', first.slice(2).join(' ')],
  ];
  lines.slice(2).forEach((line, index) => fields.push([`附加字段 ${index + 1}`, line]));
  return result('两行账号格式', fields, lines.length > 2 ? ['额外行已保留为附加字段，请核对。'] : []);
}

function parseAppleCompact(raw) {
  // Recognize a fixed six-field prefix only. Long explanatory notes after the birthday are ignored.
  const parts = raw.trim().split(/\s+/u);
  if (parts.length < 6 || !DATE_RE.test(parts[5])) return null;
  if (!parts[0].includes('@')) return null;
  const fields = [
    ['账号', parts[0]], ['密码', parts[1]], ['朋友', parts[2]],
    ['工作', parts[3]], ['父母', parts[4]], ['生日', parts[5]],
  ];
  if (parts.length > 6) fields.push(['附加字段', parts.slice(6).join(' ')]);
  return result('六字段紧凑格式', fields, parts.length > 6 ? ['生日后的额外文本已保留为附加字段，请核对其含义。'] : []);
}

function parseSmsCode(raw) {
  // pgid-style SMS-code formats. Runs before colon/pipe splitting so URLs
  // are never torn apart by the generic ":" separator.
  const trimmed = raw.trim();
  const lines = trimmed.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  const urlAfter = (text, prefixRe) => {
    const m = text.match(prefixRe);
    if (!m) return null;
    const rest = text.slice(m[0].length).trim();
    // URLs are ASCII only: stop at CJK text glued to the link (pgid sample:
    // "...?token=xxx请注意发码后才有信息..." must end at the token).
    const url = rest.match(/^https?:\/\/[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+/u);
    return url ? url[0] : null;
  };
  // 1) "接码链接：https://..." or "接码地址：https://..." (single line).
  if (lines.length === 1) {
    const link = urlAfter(trimmed, /^接码(?:链接|地址)[ \t]*[:：][ \t]*/u);
    if (link) {
      return result('接码链接格式', [
        ['手机号1', '（空）'],
        ['接码链接1', link],
      ], ['接码请优先用电脑客户端，手机客户端可能因环境风控收不到码。']);
    }
    // 2) "美国号码：xxx" (optionally followed by "接码链接：https://...").
    const numMatch = trimmed.match(/^美国号码[ \t]*[:：][ \t]*(\+?\d{6,15})/u);
    if (numMatch) {
      const rest = trimmed.slice(numMatch[0].length);
      const link2 = urlAfter(rest.trim(), /^接码(?:链接|地址)[ \t]*[:：][ \t]*/u);
      if (link2) {
        return result('接码链接格式', [
          ['手机号1', numMatch[1]],
          ['接码链接1', link2],
        ], ['接码请优先用电脑客户端，手机客户端可能因环境风控收不到码。']);
      }
      return result('接码号码格式', [['账号', numMatch[1]]]);
    }
    return null;
  }
  // 3) codex short-lived code: line 1 is the SMS code, line 2 is the link.
  if (lines.length === 2) {
    const link = urlAfter(lines[1], /^接码(?:链接|地址)[ \t]*[:：][ \t]*/u);
    if (link && /^[A-Za-z0-9][A-Za-z0-9\-_]{3,31}$/u.test(lines[0]) && !lines[0].includes('@')) {
      return result('接码短信格式', [
        ['账号', lines[0]],
        ['接码链接1', link],
      ]);
    }
  }
  return null;
}

function splitDash(raw) {
  // Three or more consecutive hyphens are treated as a field separator.
  const parts = raw.trim().split(/-{3,}/u).map(cleanValue).filter(Boolean);
  if (parts.length < 2) return null;
  const fields = [['账号', parts[0]], ['密码', parts[1]]];
  if (parts.length === 2) return result('横线分隔格式', fields);
  const hasCountrySuffix = /^[A-Z]{2}$/iu.test(parts.at(-1));
  const logicalEnd = hasCountrySuffix ? parts.length - 1 : parts.length;
  const pushLogin = (email) => {
    const login = mailLoginFor(email);
    if (login) fields.push(['邮箱登录地址', login]);
  };
  if (EMAIL_RE.test(parts[2])) {
    // pgid labels the 3rd field "辅助邮箱" (and drops the login row) when the
    // account itself is a Gmail address.
    const isAux = /^[^@\s]+@gmail\.com$/iu.test(parts[0]);
    fields.push([isAux ? '辅助邮箱' : '邮箱', parts[2]]);
    if (parts[3] && logicalEnd > 3) fields.push(['邮箱密码', parts[3]]);
    if (!isAux) pushLogin(parts[2]);
    if (logicalEnd > 4) fields.push(['附加字段', parts.slice(4, logicalEnd).join(' | ')]);
  } else if (parts[3] && EMAIL_RE.test(parts[3])) {
    const isAux = /^[^@\s]+@gmail\.com$/iu.test(parts[0]);
    // pgid puts the auxiliary mailbox before the 2FA code.
    fields.push([isAux ? '辅助邮箱' : '邮箱', parts[3]]);
    if (parts[4] && logicalEnd > 4) fields.push(['邮箱密码', parts[4]]);
    if (!isAux) pushLogin(parts[3]);
    fields.push([looksLikeTwoFactor(parts[2]) ? '2FA代码' : '附加字段', parts[2]]);
    if (logicalEnd > 5) fields.push(['附加字段', parts.slice(5, logicalEnd).join(' | ')]);
  } else {
    fields.push(['附加字段', parts.slice(2, logicalEnd).join(' | ')]);
    return result('横线分隔格式', fields, ['字段位置无法完全确认，请核对附加字段。']);
  }
  const warnings = [];
  if (hasCountrySuffix) warnings.push('末尾疑似地区代码，暂未纳入结果。');
  return result('横线分隔格式', fields, warnings);
}

function splitColonPipe(raw) {
  // pgid treats ":" and "|" like "----" for 2-4 field records. URLs are
  // excluded here (they contain "://") and are handled by parseSmsCode first.
  if (raw.includes('://') || !/[:|]/u.test(raw)) return null;
  const parts = raw.trim().split(/[:|]/u).map(cleanValue);
  if (parts.length < 2 || parts.length > 5 || parts.some(p => p === '')) return null;
  // 2 fields always accepted; 3+ fields require the 3rd to be an email.
  if (parts.length >= 3 && !EMAIL_RE.test(parts[2])) return null;
  const fields = [['账号', parts[0]], ['密码', parts[1]]];
  if (parts.length >= 3) {
    const hasCountrySuffix = parts.length === 5 && /^[A-Z]{2}$/iu.test(parts[4]);
    fields.push(['邮箱', parts[2]]);
    if (parts[3]) fields.push(['邮箱密码', parts[3]]);
    const login = mailLoginFor(parts[2]);
    if (login) fields.push(['邮箱登录地址', login]);
    if (hasCountrySuffix) return result('冒号/竖线分隔格式', fields, ['末尾疑似地区代码，暂未纳入结果。']);
  }
  return result('冒号/竖线分隔格式', fields);
}

function parseComma(raw) {
  // A Tab-separated card may contain commas inside a field (e.g. in a
  // password); commas are data there, not separators.
  if (!raw.includes(',') || raw.includes('\t') || raw.includes('\n')) return null;
  const parts = raw.split(',').map(cleanValue);
  if (parts.length < 2) return null;
  const fields = [['账号', parts[0]], ['密码', parts[1]]];
  if (parts.length === 2) return result('逗号分隔格式', fields);
  const mailIdx = emailIndex(parts, 2);
  if (mailIdx >= 0) {
    if (mailIdx > 2) fields.push(['前置附加字段', parts.slice(2, mailIdx).join(', ')]);
    fields.push(['邮箱', parts[mailIdx]]);
    if (parts[mailIdx + 1]) fields.push(['邮箱密码', parts[mailIdx + 1]]);
    const login = mailLoginFor(parts[mailIdx]);
    if (login) fields.push(['邮箱登录地址', login]);
    // For longer CSV rows, retain all remaining columns explicitly rather than dropping them.
    if (parts.length >= 6 && mailIdx === 2) {
      const extra1 = parts[mailIdx + 2] || '';
      const extra2 = parts[mailIdx + 3] || '';
      const tail = parts.slice(mailIdx + 4);
      if (extra1) fields.push([looksLikeTwoFactor(extra1) ? '2FA代码' : '附加字段 1', extra1]);
      if (extra2) fields.push([looksLikeToken(extra2) ? 'Token' : '附加字段 2', extra2]);
      if (tail.length) {
        const phone = tail.at(-1);
        if (/^\+?\d{6,}$/u.test(phone)) {
          if (tail.length > 1) fields.push(['尾部字段', tail.slice(0, -1).join(', ')]);
          fields.push(['电话', phone]);
        } else {
          fields.push(['附加字段 3', tail.join(', ')]);
        }
      }
    } else if (parts.length > mailIdx + 2) {
      fields.push(['尾部字段', parts.slice(mailIdx + 2).join(', ')]);
    }
  } else {
    fields.push(['附加字段', parts.slice(2).join(', ')]);
  }
  return result('逗号分隔格式', fields, ['未明确标注的列按顺序保留为附加字段，请核对其含义。']);
}

// 姓名+账号版式（pgid Twitter新号带邮箱等）：姓名（可含空格）+ 账号串 +
// 邮箱 + 邮箱密码，空白分隔、无其他分隔符。例如：
// "John Smith Ab3xY9kQ\njohn@example.com Pass#123$4"
// 识别要点：全文只有一个邮箱；邮箱前的最后一个串是账号（带数字或大小写
// 混合），它之前的串全部是姓名词。该版式没有独立的账号密码，邮箱后
// 第一个串是邮箱密码。pgid 的整理会丢掉姓名，本工具保留为「姓名」字段。
function looksLikeNameWord(value) {
  return /^[A-Z]$/u.test(value)
    || /^[A-Z][a-z]+$/u.test(value)
    || /^[A-Z][a-z]+(?:[-'][A-Z][a-z]+)+$/u.test(value)
    || /^[A-Z][a-z]*[A-Z][a-z]+$/u.test(value); // McDonald / MacArthur
}
function looksLikeAccountId(value) {
  if (!/^[A-Za-z0-9._-]+$/u.test(value) || value.length < 4) return false;
  if (looksLikeNameWord(value)) return false;
  return /\d/u.test(value) || (/[a-z]/u.test(value) && /[A-Z]/u.test(value)) || /[._-]/u.test(value) || /^[a-z]{5,}$/u.test(value);
}
function parseNamePrefixed(raw) {
  if (/-{3,}|[|,:，;；]/u.test(raw)) return null; // 有其他分隔符的交给对应解析器
  const parts = raw.trim().split(/\s+/u).filter(Boolean);
  if (parts.length < 4 || parts.length > 7) return null;
  const emailIndexes = parts.map((p, i) => EMAIL_RE.test(p) ? i : -1).filter(i => i >= 0);
  if (emailIndexes.length !== 1) return null;
  const eIdx = emailIndexes[0];
  const before = parts.slice(0, eIdx);
  const after = parts.slice(eIdx + 1);
  if (before.length < 2 || before.length > 4) return null;
  const account = before.at(-1);
  const nameParts = before.slice(0, -1);
  if (!looksLikeAccountId(account)) return null;
  // 单词姓名只认严格的首字母大写纯字母词（或 2-4 字中文名），避免把
  // "DemoUser DemoPass1 邮箱 邮箱密码" 这类账号密码误认成姓名+账号。
  const nameOk = nameParts.length === 1
    ? (/^[A-Z][a-z]+$/u.test(nameParts[0]) || /^[\u4e00-\u9fff]{2,4}$/u.test(nameParts[0]))
    : nameParts.every(looksLikeNameWord);
  if (!nameOk) return null;
  const fields = [['姓名', nameParts.join(' ')], ['账号', account], ['邮箱', parts[eIdx]]];
  if (after[0]) fields.push(['邮箱密码', after[0]]);
  const login = mailLoginFor(parts[eIdx]);
  if (login) fields.push(['邮箱登录地址', login]);
  const extras = [];
  for (const part of after.slice(1)) {
    if (looksLikeTwoFactor(part)) fields.push(['2FA代码', part]);
    else if (looksLikeToken(part)) fields.push(['Token', part]);
    else extras.push(part);
  }
  if (extras.length) fields.push(['尾部字段', extras.join(' ')]);
  return result('姓名+账号格式', fields, ['识别到姓名+账号的版式：姓名后的串为账号。未发现独立的账号密码，如与邮箱密码相同请自行核对。']);
}

function parseWhitespace(raw) {
  const parts = raw.trim().split(/\s+/u).filter(Boolean);
  if (parts.length < 2) return null;
  if (parts.length === 2) {
    const fields = [['账号', parts[0]], ['密码', parts[1]]];
    if (EMAIL_RE.test(parts[0])) {
      // pgid expands "email + password" into five lines: account, password,
      // mail login address, mail account, password again.
      const login = mailLoginFor(parts[0]);
      if (login) fields.push(['邮箱登录地址', login]);
      fields.push(['邮箱账号', parts[0]], ['密码', parts[1]]);
    }
    return result('双字段空白分隔格式', fields);
  }
  const eIdx = emailIndex(parts, 2);
  const fields = [['账号', parts[0]], ['密码', parts[1]]];
  if (eIdx >= 0) {
    const beforeEmail = parts.slice(2, eIdx);
    // Grouped four-character blocks are retained as one opaque supplemental field.
    const groupedCode = beforeEmail.length === 4 && beforeEmail.every(x => /^[A-Z0-9]{4}$/iu.test(x));
    // pgid labels the mailbox "辅助邮箱" (and drops the login row) when the
    // account itself is an email address and the mailbox is the 3rd field.
    const emailLabel = (EMAIL_RE.test(parts[0]) && eIdx === 2) ? '辅助邮箱' : '邮箱';
    if (groupedCode) {
      fields.push([emailLabel, parts[eIdx]], ['2FA代码', beforeEmail.join(' ')]);
    } else {
      if (beforeEmail.length) fields.push(['前置附加字段', beforeEmail.join(' ')]);
      fields.push([emailLabel, parts[eIdx]]);
    }
    const login = (emailLabel === '辅助邮箱' || (eIdx === 2 && parts.length === 4)) ? null : mailLoginFor(parts[eIdx]);
    if (login) fields.push(['邮箱登录地址', login]);
    if (parts[eIdx + 1]) {
      // Tab-separated 4-field card (pgid): the 4th column is the mailbox password,
      // and this layout carries no mail login row.
      if (eIdx === 2 && parts.length === 4) fields.push(['邮箱密码', parts[eIdx + 1]]);
      else fields.push(['邮箱附加字段', parts[eIdx + 1]]);
    }
    if (parts.length > eIdx + 2) fields.push(['尾部字段', parts.slice(eIdx + 2).join(' ')]);
  } else {
    // No mailbox: a lone Base32 token or grouped four-character blocks is a 2FA code.
    const rest = parts.slice(2);
    if (rest.length === 1 && looksLikeTwoFactor(rest[0])) fields.push(['2FA代码', rest[0]]);
    else if (rest.length >= 2 && rest.every(x => /^[A-Z0-9]{4}$/iu.test(x))) fields.push(['2FA代码', rest.join(' ')]);
    else fields.push(['附加字段', rest.join(' ')]);
  }
  return result('空白分隔格式', fields, ['未标注字段按原顺序保留为附加字段，没有自动猜测其含义。']);
}

function parseSingleField(raw) {
  // pgid fallback: a lone token with no separator is a single account.
  const trimmed = raw.trim();
  if (!trimmed || /\s/u.test(trimmed) || trimmed.includes('\n')) return null;
  return result('单字段', [['账号', trimmed]]);
}

const SINGLE_LINE_PARSERS = [parseLabeledInline, parseLabeledGlued, parsePickupLink, splitMixed, parseCookieJson, parseCookieHeader, parseBase64CookieCard, splitDash, parseComma, splitColonPipe, parseNamePrefixed, parseWhitespace, parseSingleField];
const MULTI_LINE_PARSERS = [parseLabeled, parseInstagramLayout, parseNamePrefixed, parseAppleCompact, parseSmsCode];

export function parseText(input) {
  const raw = String(input ?? '').replace(/\u0000/g, '').trim();
  if (!raw) return { ok: false, format: '', fields: [], text: '', warnings: [], error: '请先粘贴文本。' };
  // Cookie 卡密优先识别：JSON/Netscape/请求头形态都会被通用分隔解析拆坏，
  // 且多行 Netscape 会被批量模式逐行误读，所以先于一切解析器尝试。
  const cookie = tryParsers(COOKIE_PARSERS, raw);
  if (cookie) return cookie;
  const parsed = tryParsers(MULTI_LINE_PARSERS, raw);
  if (parsed) return parsed;
  // Batch mode (pgid): multiple lines are parsed one by one, each rendered
  // as its own "卡密N整理" block; blank lines are skipped. Blank-line blocks
  // are parsed as whole cards first; without blank lines, two-line cards
  // (name layout: "姓名 账号" / "邮箱 邮箱密码") are paired: when the next
  // line starts with an email token, try the multi-line parsers on the pair
  // and emit one block, otherwise fall back to per-line parsing.
  const lines = raw.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const blocks = [];
    const blankBlocks = raw.split(/\n[ \t]*\n/u).map(block => block.trim()).filter(Boolean);
    const parsedBlocks = blankBlocks.length >= 2
      ? blankBlocks.map(block => tryParsers(MULTI_LINE_PARSERS, block) ?? tryParsers([parseSmsCode, ...SINGLE_LINE_PARSERS], block))
      : null;
    if (parsedBlocks && parsedBlocks.every(Boolean)) {
      blocks.push(...parsedBlocks);
    } else {
      for (let i = 0; i < lines.length; i++) {
        const next = lines[i + 1];
        if (next && EMAIL_RE.test(next.split(/\s+/u)[0])) {
          const pairText = `${lines[i]}\n${next}`;
          let pair = tryParsers(MULTI_LINE_PARSERS, pairText);
          if (!pair) {
            // Two-line four-field card ("账号 密码" / "邮箱 邮箱密码"): the
            // same tokens on one line parse as one card, so pair them too.
            // Guarded to a 2-token first line and a single email overall so
            // genuine one-card-per-line batches are not merged.
            const firstTokens = lines[i].split(/\s+/u).filter(Boolean);
            const nextTokens = next.split(/\s+/u).filter(Boolean);
            const emailCount = [...firstTokens, ...nextTokens].filter(token => EMAIL_RE.test(token)).length;
            if (firstTokens.length === 2 && !firstTokens.some(token => EMAIL_RE.test(token))
              && nextTokens.length >= 2 && nextTokens.length <= 3 && emailCount === 1) {
              pair = parseWhitespace(pairText);
            }
          }
          if (pair) { blocks.push(pair); i++; continue; }
        }
        const one = tryParsers([parseSmsCode, ...SINGLE_LINE_PARSERS], lines[i]);
        if (!one) return { ok: false, format: '', fields: [], text: '', warnings: [], error: '暂时无法可靠识别。请检查分隔符，或改用一行一个“字段名：内容”的形式。' };
        blocks.push(one);
      }
    }
    const text = blocks.map((block, index) => `卡密${index + 1}整理\n${block.text}`).join('\n\n');
    const warnings = [...new Set(blocks.flatMap(block => block.warnings))];
    return { ok: true, format: '批量整理', fields: blocks.flatMap(block => block.fields), text, warnings };
  }
  const single = tryParsers(SINGLE_LINE_PARSERS, raw);
  if (single) return single;
  return { ok: false, format: '', fields: [], text: '', warnings: [], error: '暂时无法可靠识别。请检查分隔符，或改用一行一个“字段名：内容”的形式。' };
}

export const supportedFormatSummary = [
  '带字段标签的文本（例如“账号：xxx”）',
  '账号、密码和辅助信息在首行、邮箱在第二行的两行格式',
  '固定六字段并以日期结尾的紧凑文本',
  '连续三个或更多横线分隔的文本',
  '连续横线与竖线/冒号混合分隔的文本',
  '取卡链接（取卡地址）格式',
  '逗号分隔文本',
  '冒号或竖线分隔文本',
  '空格、制表符或换行分隔的简单文本',
  '姓名+账号+邮箱+邮箱密码的版式（姓名可含空格）',
  '单字段文本',
  '接码链接、接码号码与短信码格式',
  'Cookie（JSON、Netscape、请求头格式）',
  'Base64 编码的 Cookie（可单独粘贴，也可混在账号卡密里）',
  '多行批量整理（每行一个卡密）',
  '邮箱登录地址自动推导',
];

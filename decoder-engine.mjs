const DATE_RE = /^(?:\d{4}[\/-]\d{1,2}[\/-]\d{1,2}|\d{4}年\d{1,2}月\d{1,2}日)$/u;
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/u;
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
    const rest = text.slice(m[0].length).trim().split(/\s+/u)[0] || '';
    return /^https?:\/\//iu.test(rest) ? rest : null;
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
    fields.push(['邮箱', parts[2]]);
    if (parts[3] && logicalEnd > 3) fields.push(['邮箱密码', parts[3]]);
    // pgid labels the 3rd field "辅助邮箱" when the account itself is a Gmail address.
    if (/^[^@\s]+@gmail\.com$/iu.test(parts[0])) fields[2] = ['辅助邮箱', parts[2]];
    pushLogin(parts[2]);
  } else if (parts[3] && EMAIL_RE.test(parts[3])) {
    fields.push([looksLikeTwoFactor(parts[2]) ? '2FA代码' : '附加字段', parts[2]], ['邮箱', parts[3]]);
    if (parts[4] && logicalEnd > 4) fields.push(['邮箱密码', parts[4]]);
    pushLogin(parts[3]);
  } else {
    fields.push(['附加字段', parts.slice(2, logicalEnd).join(' | ')]);
    return result('横线分隔格式', fields, ['字段位置无法完全确认，请核对附加字段。']);
  }
  const warnings = [];
  if (hasCountrySuffix) warnings.push('末尾疑似地区代码，暂未纳入结果。');
  if (logicalEnd > 5) warnings.push('存在额外尾部字段，未自动解释。');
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
  if (!raw.includes(',')) return null;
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
    if (groupedCode) {
      fields.push(['邮箱', parts[eIdx]], ['2FA代码', beforeEmail.join(' ')]);
    } else {
      if (beforeEmail.length) fields.push(['前置附加字段', beforeEmail.join(' ')]);
      fields.push(['邮箱', parts[eIdx]]);
    }
    const login = (eIdx === 2 && parts.length === 4) ? null : mailLoginFor(parts[eIdx]);
    if (login) fields.push(['邮箱登录地址', login]);
    if (parts[eIdx + 1]) {
      // Tab-separated 4-field card (pgid): the 4th column is the mailbox password,
      // and this layout carries no mail login row.
      if (eIdx === 2 && parts.length === 4) fields.push(['邮箱密码', parts[eIdx + 1]]);
      else fields.push(['邮箱附加字段', parts[eIdx + 1]]);
    }
    if (parts.length > eIdx + 2) fields.push(['尾部字段', parts.slice(eIdx + 2).join(' ')]);
  } else {
    fields.push(['附加字段', parts.slice(2).join(' ')]);
  }
  return result('空白分隔格式', fields, ['未标注字段按原顺序保留为附加字段，没有自动猜测其含义。']);
}

function parseSingleField(raw) {
  // pgid fallback: a lone token with no separator is a single account.
  const trimmed = raw.trim();
  if (!trimmed || /\s/u.test(trimmed) || trimmed.includes('\n')) return null;
  return result('单字段', [['账号', trimmed]]);
}

const SINGLE_LINE_PARSERS = [parseLabeledInline, splitDash, parseComma, splitColonPipe, parseWhitespace, parseSingleField];
const MULTI_LINE_PARSERS = [parseLabeled, parseInstagramLayout, parseAppleCompact, parseSmsCode];

export function parseText(input) {
  const raw = String(input ?? '').replace(/\u0000/g, '').trim();
  if (!raw) return { ok: false, format: '', fields: [], text: '', warnings: [], error: '请先粘贴文本。' };
  const parsed = tryParsers(MULTI_LINE_PARSERS, raw);
  if (parsed) return parsed;
  // Batch mode (pgid): multiple lines are parsed one by one, each rendered
  // as its own "卡密N整理" block; blank lines are skipped.
  const lines = raw.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const blocks = [];
    for (const line of lines) {
      const one = tryParsers([parseSmsCode, ...SINGLE_LINE_PARSERS], line);
      if (!one) return { ok: false, format: '', fields: [], text: '', warnings: [], error: '暂时无法可靠识别。请检查分隔符，或改用一行一个“字段名：内容”的形式。' };
      blocks.push(one);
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
  '逗号分隔文本',
  '冒号或竖线分隔文本',
  '空格、制表符或换行分隔的简单文本',
  '单字段文本',
  '接码链接、接码号码与短信码格式',
  '多行批量整理（每行一个卡密）',
  '邮箱登录地址自动推导',
];

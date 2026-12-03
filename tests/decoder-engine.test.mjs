import assert from 'node:assert/strict';
import { parseText } from '../decoder-engine.mjs';

const apple = parseText('user@example.com Pwd123 friend9 work7 parent2 1995年4月17日 notes 2016/6/16');
assert.equal(apple.format, '六字段紧凑格式');
assert.ok(apple.text.includes('生日：1995年4月17日'));
assert.ok(apple.text.includes('附加字段：notes 2016/6/16'));

const appleSlash = parseText('user@example.com Pwd123 friend9 work7 parent2 1986/9/2 notes 2015/11/5');
assert.equal(appleSlash.format, '六字段紧凑格式');
assert.ok(appleSlash.text.includes('生日：1986/9/2'));

const emailCombo = parseText('name----Pass!----user@example.com----MailPass----JP');
assert.equal(emailCombo.format, '横线分隔格式');
assert.ok(emailCombo.text.includes('邮箱：user@example.com'));
assert.ok(emailCombo.text.includes('邮箱密码：MailPass'));
assert.ok(emailCombo.warnings.some(x => x.includes('地区代码')));

// Five-field credential-card format with mixed-length dash separators and a trailing region code.
const cardStyle = parseText('demoUser----DemoPass!------mailbox@outlook.com----MailPass77----KR');
assert.equal(cardStyle.format, '横线分隔格式');
assert.ok(cardStyle.text.includes('账号：demoUser'));
assert.ok(cardStyle.text.includes('密码：DemoPass!'));
assert.ok(cardStyle.text.includes('邮箱：mailbox@outlook.com'));
assert.ok(cardStyle.text.includes('邮箱密码：MailPass77'));
assert.ok(cardStyle.text.includes('邮箱登录地址：live.com'));
assert.ok(!cardStyle.text.includes('KR'));
assert.ok(cardStyle.warnings.some(x => x.includes('地区代码')));

const unclassified = parseText('handle----Pass!----EXTRAFIELD----user@example.com----MailPass----JP');
assert.equal(unclassified.format, '横线分隔格式');
assert.ok(unclassified.text.includes('附加字段：EXTRAFIELD'));
assert.ok(unclassified.text.includes('邮箱：user@example.com'));

const recognizedDash = parseText('handle----Pass!----3DIRHHJL5IPPRCM2PW22R4FUDMCTV5W2----person@example.com----MailPass----JP');
assert.ok(recognizedDash.text.includes('2FA代码：3DIRHHJL5IPPRCM2PW22R4FUDMCTV5W2'));

const csv = parseText('handle,Pass!,user@example.com,MailPass,T6YRFKJNETFEODQU,76a808b867d78559e831abb628ecda9dc13a703,+306934713992');
assert.equal(csv.format, '逗号分隔格式');
assert.ok(csv.text.includes('邮箱：user@example.com'));
assert.ok(csv.text.includes('2FA代码：T6YRFKJNETFEODQU'));
assert.ok(csv.text.includes('Token：76a808b867d78559e831abb628ecda9dc13a703'));
assert.ok(csv.text.includes('电话：+306934713992'));

const sparseCsv = parseText('u1,p2,,mail@sample.test,extra5,tail6');
assert.equal(sparseCsv.format, '逗号分隔格式');
assert.ok(sparseCsv.text.includes('邮箱：mail@sample.test'));
assert.ok(sparseCsv.text.includes('邮箱密码：extra5'));
assert.ok(sparseCsv.text.includes('尾部字段：tail6'));

const grouped = parseText('muntas.543 ARK0@TOP WZSW FSW5 JKUD LLVY person@example.com');
assert.equal(grouped.format, '空白分隔格式');
assert.ok(grouped.text.includes('2FA代码：WZSW FSW5 JKUD LLVY'));
assert.ok(grouped.text.includes('邮箱：person@example.com'));

const labeled = parseText('账号：user@example.com\n密码：Sample123\n邮箱：user@example.com\n备注：test');
assert.equal(labeled.format, '带字段标签');
assert.ok(labeled.text.includes('账号：user@example.com'));
assert.ok(labeled.text.includes('附加字段：备注：test'));

const instagram = parseText('demoUser demoPass AB12 CD34 EF56 GH78\nmail@example.test');
assert.equal(instagram.format, '两行账号格式');
assert.ok(instagram.text.includes('邮箱：mail@example.test'));
assert.ok(instagram.text.includes('2FA代码：AB12 CD34 EF56 GH78'));

const generic = parseText('alpha beta gamma delta');
assert.equal(generic.ok, true);
assert.ok(generic.text.includes('附加字段：gamma delta'));

const simpleEmail = parseText('name@outlook.com samplePass');
assert.equal(simpleEmail.format, '双字段空白分隔格式');
assert.ok(simpleEmail.text.includes('邮箱登录地址：live.com'));

assert.equal(parseText('   ').ok, false);

// pgid-format additions (2026-11-29): two-field dash, mail login lookup,
// colon/pipe/comma two-field, single field, space email expansion,
// tab four-field, SMS-code formats, batch mode, inline labels.
const dashTwo = parseText('demoUser----DemoPass!');
assert.equal(dashTwo.format, '横线分隔格式');
assert.ok(dashTwo.text.includes('账号：demoUser'));
assert.ok(dashTwo.text.includes('密码：DemoPass!'));

const gmailLogin = parseText('demoUser----DemoPass!----user@gmail.com');
assert.ok(gmailLogin.text.includes('邮箱登录地址：accounts.google.com'));
const qqLogin = parseText('demoUser----DemoPass!----user@qq.com');
assert.ok(qqLogin.text.includes('邮箱登录地址：mail.qq.com'));
const unknownLogin = parseText('demoUser----DemoPass!----user@unknown.test');
assert.ok(unknownLogin.text.includes('邮箱登录地址：mail.unknown.test'));

const colonTwo = parseText('demoUser:DemoPass!');
assert.equal(colonTwo.format, '冒号/竖线分隔格式');
assert.ok(colonTwo.text.includes('账号：demoUser'));
const pipeTwo = parseText('demoUser|DemoPass!');
assert.equal(pipeTwo.format, '冒号/竖线分隔格式');
const commaTwo = parseText('demoUser,DemoPass!');
assert.equal(commaTwo.format, '逗号分隔格式');
assert.ok(commaTwo.text.includes('密码：DemoPass!'));

const single = parseText('demoUser');
assert.equal(single.format, '单字段');
assert.ok(single.text.includes('账号：demoUser'));

const spaceEmail = parseText('user@example.com DemoPass!');
assert.ok(spaceEmail.text.includes('邮箱登录地址：mail.example.com'));
assert.ok(spaceEmail.text.includes('邮箱账号：user@example.com'));
assert.ok(spaceEmail.text.match(/密码：DemoPass!/g).length === 2);

const tabFour = parseText('demoUser\tDemoPass!\tuser@example.com\tMailPass');
assert.ok(tabFour.text.includes('邮箱密码：MailPass'));

const smsLink = parseText('接码链接：https://example.com/sms?token=abc123');
assert.equal(smsLink.format, '接码链接格式');
assert.ok(smsLink.text.includes('接码链接1：https://example.com/sms?token=abc123'));
const usNumber = parseText('美国号码：15551234567');
assert.equal(usNumber.format, '接码号码格式');
assert.ok(usNumber.text.includes('账号：15551234567'));
const codex = parseText('SMS-XXXX-XXXX\n\n接码地址：https://example.com/sms');
assert.equal(codex.format, '接码短信格式');
assert.ok(codex.text.includes('账号：SMS-XXXX-XXXX'));
assert.ok(codex.text.includes('接码链接1：https://example.com/sms'));

const batch = parseText('demoUser----DemoPass!\nuser2----Pass2----user2@example.com\nuser3----Pass3----user3@example.com----Mail3');
assert.equal(batch.format, '批量整理');
assert.ok(batch.text.includes('卡密1整理'));
assert.ok(batch.text.includes('卡密3整理'));
assert.ok(batch.text.includes('邮箱：user2@example.com'));
assert.ok(batch.text.includes('邮箱密码：Mail3'));

const labeledInline = parseText('账号：demoUser 密码：DemoPass!');
assert.equal(labeledInline.format, '带字段标签');
assert.ok(labeledInline.text.includes('账号：demoUser'));
assert.ok(labeledInline.text.includes('密码：DemoPass!'));
assert.ok(!labeledInline.text.includes('账号：账号：'));

// Real pgid samples (2026-11-29): 20 issued cards, all placeholders here.
const tabTwoFactor = parseText('demoUser\tDemoPass!\tBQZW5DXZOWUHHDSDDPIJT2G3H2APMDUU');
assert.ok(tabTwoFactor.text.includes('2FA代码：BQZW5DXZOWUHHDSDDPIJT2G3H2APMDUU'));

const groupedTwoFactor = parseText('61581666051158\tgskdgi@28\tZGFX IDTR V5MP TYYJ YPXX XZ7Z 7QMT HDVC');
assert.ok(groupedTwoFactor.text.includes('2FA代码：ZGFX IDTR V5MP TYYJ YPXX XZ7Z 7QMT HDVC'));

const gmailAux = parseText('demo@gmail.com\tDemoPass!\tother@gmail.com');
assert.ok(gmailAux.text.includes('辅助邮箱：other@gmail.com'));
assert.ok(!gmailAux.text.includes('邮箱登录地址'));

const dashTwoFactorAux = parseText('demo@gmail.com----DemoPass!----QHEKZQDRHL4DEWFEUYICPSD5YUAKCB4D----other@example.com');
assert.ok(dashTwoFactorAux.text.includes('辅助邮箱：other@example.com'));
assert.ok(dashTwoFactorAux.text.includes('2FA代码：QHEKZQDRHL4DEWFEUYICPSD5YUAKCB4D'));

const gluedLabels = parseText('账号：demo@x.com密码：DemoPass!密保（朋友：fr11工作：wk22父母：pa33）生日：1990-01-01');
assert.equal(gluedLabels.format, '带字段标签');
assert.ok(gluedLabels.text.includes('账号：demo@x.com'));
assert.ok(gluedLabels.text.includes('密码：DemoPass!'));
assert.ok(gluedLabels.text.includes('朋友：fr11'));
assert.ok(gluedLabels.text.includes('生日：1990-01-01'));

const mixed = parseText('demoUser----DemoPass!----demo@hotmail.com|MailPass|M.C534_BL2.0|9e5f94bc-e8a4-4e73-b8be-63364c29d753----NMD3N7YTJ5JWYDPG----da65717ada0cabf275e450272d981e0bffd8dd0b');
assert.equal(mixed.format, '混合分隔格式');
assert.ok(mixed.text.includes('邮箱：demo@hotmail.com'));
assert.ok(mixed.text.includes('邮箱密码：MailPass'));
assert.ok(mixed.text.includes('2FA代码：NMD3N7YTJ5JWYDPG'));
assert.ok(mixed.text.includes('Token：da65717ada0cabf275e450272d981e0bffd8dd0b'));
assert.ok(mixed.text.includes('邮箱登录地址：live.com'));

const commaInPassword = parseText('demo@gmail.com\tIffyfzrats-StgzDrafs,a-TsFDstafs\tother@gmail.com');
assert.equal(commaInPassword.format, '空白分隔格式');
assert.ok(commaInPassword.text.includes('密码：Iffyfzrats-StgzDrafs,a-TsFDstafs'));
assert.ok(commaInPassword.text.includes('辅助邮箱：other@gmail.com'));

const pickup = parseText('取卡地址：https://quka.tgsms.vip/api?token=abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789');
assert.equal(pickup.format, '取卡链接格式');
assert.ok(pickup.text.includes('Token：abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789'));

const dashTailExtra = parseText('demoUser----DemoPass!----demo@outlook.com----MailPass----MY----1000fs');
assert.ok(dashTailExtra.text.includes('附加字段：MY | 1000fs'));

const smsGlued = parseText('美国号码：5309510523接码链接：https://sms222.us?token=abc123请注意发码后才有信息');
assert.ok(smsGlued.text.includes('手机号1：5309510523'));
assert.ok(smsGlued.text.includes('接码链接1：https://sms222.us?token=abc123'));
assert.ok(!smsGlued.text.includes('请注意'));

// Cookie 卡密 (v0.6)：以下均为虚构示例值，仅用于测试解析逻辑。
const cookieJson = parseText('[{"name":"c_user","value":"100012345678901","domain":".facebook.com","path":"/","expires":1893492000,"httpOnly":false,"secure":true},{"name":"sb","value":"AbCdEfGhIjKlMnOp","domain":".facebook.com","path":"/","expires":1893492000,"httpOnly":true,"secure":true},{"name":"datr","value":"XyZ1234567890","domain":".facebook.com","path":"/","expires":1893492000,"httpOnly":true,"secure":true},{"name":"m_pixel_ratio","value":"2","domain":".facebook.com","path":"/","expires":1893492000}]');
assert.equal(cookieJson.format, 'Cookie（JSON）');
assert.ok(cookieJson.text.includes('Cookie 数量：4'));
assert.ok(cookieJson.text.includes('c_user：100012345678901'));
assert.ok(cookieJson.text.includes('域名：.facebook.com'));
assert.ok(cookieJson.text.includes('最早过期：2030-01-01'));
assert.ok(cookieJson.text.includes('Cookie 请求头：c_user=100012345678901; sb=AbCdEfGhIjKlMnOp; datr=XyZ1234567890; m_pixel_ratio=2'));

const cookieFlat = parseText('{"c_user":"100012345678901","sb":"AbCdEfGhIjKlMnOp","datr":"XyZ1234567890"}');
assert.equal(cookieFlat.format, 'Cookie（JSON）');
assert.ok(cookieFlat.text.includes('Cookie 数量：3'));
assert.ok(cookieFlat.text.includes('c_user：100012345678901'));

const cookieLabeledJson = parseText('Cookie：[{"name":"c_user","value":"100012345678901","domain":".facebook.com","expires":1893492000},{"name":"sb","value":"AbCdEfGhIjKlMnOp","domain":".facebook.com","expires":1893492000}]');
assert.equal(cookieLabeledJson.format, 'Cookie（JSON）');
assert.ok(cookieLabeledJson.text.includes('Cookie 数量：2'));

const cookieNetscape = parseText('.facebook.com\tTRUE\t/\tTRUE\t1893492000\tc_user\t100012345678901\n#HttpOnly_.facebook.com\tTRUE\t/\tTRUE\t1893492000\tsb\tAbCdEfGhIjKlMnOp\n.facebook.com\tTRUE\t/\tFALSE\t1893492000\tdatr\tXyZ1234567890');
assert.equal(cookieNetscape.format, 'Cookie（Netscape）');
assert.ok(cookieNetscape.text.includes('Cookie 数量：3'));
assert.ok(cookieNetscape.text.includes('c_user：100012345678901'));
assert.ok(cookieNetscape.text.includes('最早过期：2030-01-01'));

const cookieHeader = parseText('c_user=100012345678901; sb=AbCdEfGhIjKlMnOp; datr=XyZ1234567890; m_pixel_ratio=2; wd=1920x1080');
assert.equal(cookieHeader.format, 'Cookie（请求头）');
assert.ok(cookieHeader.text.includes('Cookie 数量：5'));
assert.ok(cookieHeader.text.includes('c_user：100012345678901'));
assert.ok(cookieHeader.text.includes('Cookie 请求头：c_user=100012345678901; sb=AbCdEfGhIjKlMnOp; datr=XyZ1234567890; m_pixel_ratio=2; wd=1920x1080'));

const cookieSingle = parseText('c_user=100012345678901');
assert.notEqual(cookieSingle.format, 'Cookie（请求头）');

const batchCookie = parseText('demoUser----DemoPass!\nc_user=100012345678901; sb=AbCdEfGhIjKlMnOp; datr=XyZ1234567890');
assert.equal(batchCookie.format, '批量整理');
assert.ok(batchCookie.text.includes('卡密2整理'));
assert.ok(batchCookie.text.includes('c_user：100012345678901'));

// Cookie 卡密 (v0.7)：Base64 编码的 Cookie 与单键包裹对象。以下均为虚构示例值。
const wrappedCookies = [
  { name: 'c_user', value: '100012345678901', domain: '.facebook.com', path: '/', expires: 1893492000, httpOnly: false, secure: true, sameSite: 'Lax', sourceScheme: 'Secure', sourcePort: 443 },
  { name: 'sb', value: 'AbCdEfGhIjKlMnOp', domain: '.facebook.com', path: '/', expires: 1893492000, httpOnly: true, secure: true, sameSite: 'Lax', sourceScheme: 'Secure', sourcePort: 443 },
  { name: 'datr', value: 'XyZ1234567890', domain: '.facebook.com', path: '/', expires: 1893492000, httpOnly: true, secure: true, sameSite: 'Lax', sourceScheme: 'Secure', sourcePort: 443 },
];
const cookieJsonWrapped = parseText(JSON.stringify({ cookies: wrappedCookies }));
assert.equal(cookieJsonWrapped.format, 'Cookie（JSON）');
assert.ok(cookieJsonWrapped.text.includes('Cookie 数量：3'));
assert.ok(cookieJsonWrapped.text.includes('c_user：100012345678901'));
assert.ok(cookieJsonWrapped.text.includes('最早过期：2030-01-01'));

const b64Wrapped = Buffer.from(JSON.stringify({ cookies: wrappedCookies })).toString('base64');
const cookieB64Bare = parseText(b64Wrapped);
assert.equal(cookieB64Bare.format, 'Cookie（Base64 JSON）');
assert.ok(cookieB64Bare.text.includes('Cookie 数量：3'));
assert.ok(cookieB64Bare.text.includes('c_user：100012345678901'));

// 真实卡形：账号|密码|2FA密钥|Base64 Cookie（faka24 Facebook 卡结构，值均为虚构）。
const cookieB64Card = parseText(`10001234567890|aB3dE5gH7jK|ABCD234EFGH5672|${b64Wrapped}`);
assert.equal(cookieB64Card.format, '账号 + Cookie（Base64）');
assert.ok(cookieB64Card.text.includes('账号：10001234567890'));
assert.ok(cookieB64Card.text.includes('密码：aB3dE5gH7jK'));
assert.ok(cookieB64Card.text.includes('2FA代码：ABCD234EFGH5672'));
assert.ok(cookieB64Card.text.includes('Cookie 数量：3'));
assert.ok(cookieB64Card.text.includes('c_user：100012345678901'));
assert.ok(cookieB64Card.text.includes('最早过期：2030-01-01'));
assert.ok(!cookieB64Card.text.includes(b64Wrapped.slice(0, 20)));

const cookieB64CardNo2FA = parseText(`10001234567890|aB3dE5gH7jK|${b64Wrapped}`);
assert.equal(cookieB64CardNo2FA.format, '账号 + Cookie（Base64）');
assert.ok(cookieB64CardNo2FA.text.includes('账号：10001234567890'));
assert.ok(cookieB64CardNo2FA.text.includes('Cookie 数量：3'));

// 负例：Base64 段解码后不是 Cookie JSON，不得认成 Cookie。
const b64NotCookie = Buffer.from(JSON.stringify({ foo: 'bar' })).toString('base64');
const cookieB64NonCookie = parseText(`demoAcct|DemoPass1|${b64NotCookie}`);
assert.notEqual(cookieB64NonCookie.format, 'Cookie（Base64 JSON）');
assert.notEqual(cookieB64NonCookie.format, '账号 + Cookie（Base64）');

// 姓名+账号版式（v0.8）：姓名（可含空格）+ 账号串 + 邮箱 + 邮箱密码，
// 对照 pgid 整理口径（pgid 丢姓名，本工具保留）。以下均为虚构示例值。
const nameTwoLine = parseText('John Smith Ab3xY9kQ\njohn.smith@example.com Pass#123$4');
assert.equal(nameTwoLine.format, '姓名+账号格式');
assert.ok(nameTwoLine.text.includes('姓名：John Smith'));
assert.ok(nameTwoLine.text.includes('账号：Ab3xY9kQ'));
assert.ok(nameTwoLine.text.includes('邮箱：john.smith@example.com'));
assert.ok(nameTwoLine.text.includes('邮箱密码：Pass#123$4'));
assert.ok(nameTwoLine.text.includes('邮箱登录地址：mail.example.com'));
assert.ok(!nameTwoLine.text.includes('密码：Smith'));

const nameSingleLine = parseText('John Smith Ab3xY9kQ john.smith@example.com Pass#123$4');
assert.equal(nameSingleLine.format, '姓名+账号格式');
assert.ok(nameSingleLine.text.includes('账号：Ab3xY9kQ'));
assert.ok(nameSingleLine.text.includes('邮箱密码：Pass#123$4'));

const nameNoMailPass = parseText('Mary Jane Watson Zx9Qw8Er mary@example.com');
assert.equal(nameNoMailPass.format, '姓名+账号格式');
assert.ok(nameNoMailPass.text.includes('姓名：Mary Jane Watson'));
assert.ok(nameNoMailPass.text.includes('账号：Zx9Qw8Er'));
assert.ok(!nameNoMailPass.text.includes('邮箱密码'));

const nameCjk = parseText('张三丰 Ab3xY9kQ zhang@example.com Pass#123');
assert.equal(nameCjk.format, '姓名+账号格式');
assert.ok(nameCjk.text.includes('姓名：张三丰'));
assert.ok(nameCjk.text.includes('账号：Ab3xY9kQ'));

// 负例：小写词串不是姓名，不得认成姓名+账号版式。
const nameNegativeLower = parseText('alice wonderland X9k2Q alice@example.com secret1');
assert.notEqual(nameNegativeLower.format, '姓名+账号格式');
assert.ok(nameNegativeLower.text.includes('账号：alice'));

// 负例：账号+密码+邮箱+邮箱密码不得误认成姓名+账号。
const nameNegativeUserPass = parseText('DemoUser DemoPass1 user@example.com MailPass');
assert.notEqual(nameNegativeUserPass.format, '姓名+账号格式');
assert.ok(nameNegativeUserPass.text.includes('账号：DemoUser'));
assert.ok(nameNegativeUserPass.text.includes('邮箱密码：MailPass'));

// 批量配对（v0.9）：两行一张的姓名卡批量粘贴不得逐行拆错。以下均为虚构示例值。
const batchNameCards = parseText('John Smith Ab3xY9kQ\njohn.smith@example.com Pass#123$4\nMary Watson Zx9Qw8Er\nmary@example.com Secret#99');
assert.equal(batchNameCards.format, '批量整理');
assert.ok(batchNameCards.text.includes('卡密2整理'));
assert.ok(!batchNameCards.text.includes('卡密3整理'));
assert.ok(batchNameCards.text.includes('账号：Ab3xY9kQ'));
assert.ok(batchNameCards.text.includes('账号：Zx9Qw8Er'));
assert.ok(batchNameCards.text.includes('邮箱密码：Secret#99'));
assert.ok(!batchNameCards.text.includes('密码：Smith'));

// 姓名卡与普通单行卡混排：配对只吃姓名卡的两行，单行卡照常逐行。
const batchMixed = parseText('John Smith Ab3xY9kQ\njohn.smith@example.com Pass#123$4\ndemoUser----DemoPass!');
assert.equal(batchMixed.format, '批量整理');
assert.ok(batchMixed.text.includes('卡密2整理'));
assert.ok(!batchMixed.text.includes('卡密3整理'));
assert.ok(batchMixed.text.includes('账号：Ab3xY9kQ'));
assert.ok(batchMixed.text.includes('账号：demoUser'));

// 奇数行兜底：单行卡在前、姓名卡在后，配对从第二行开始。
const batchOddLines = parseText('demoUser----DemoPass!\nJohn Smith Ab3xY9kQ\njohn.smith@example.com Pass#123$4');
assert.equal(batchOddLines.format, '批量整理');
assert.ok(batchOddLines.text.includes('卡密2整理'));
assert.ok(!batchOddLines.text.includes('卡密3整理'));
assert.ok(batchOddLines.text.includes('账号：demoUser'));
assert.ok(batchOddLines.text.includes('账号：Ab3xY9kQ'));

// onet.pl 邮箱登录走官方入口 poczta.onet.pl，不用 mail. 推导。
const nameOnet = parseText('Jan Kowalski Ab3xY9kQ jan.kowalski@onet.pl Pass#123');
assert.equal(nameOnet.format, '姓名+账号格式');
assert.ok(nameOnet.text.includes('邮箱登录地址：poczta.onet.pl'));

// 两行四字段卡（账号 密码 / 邮箱 邮箱密码）批量时也要配对成一张，
// 且不得误认成姓名卡；同批的普通单行卡不受影响。
const batchFourField = parseText('DemoUser DemoPass1\nuser@example.com MailPass\ndemoUser----DemoPass!');
assert.equal(batchFourField.format, '批量整理');
assert.ok(batchFourField.text.includes('卡密2整理'));
assert.ok(!batchFourField.text.includes('卡密3整理'));
assert.ok(batchFourField.text.includes('账号：DemoUser'));
assert.ok(batchFourField.text.includes('邮箱密码：MailPass'));
assert.ok(!batchFourField.text.includes('姓名：'));

// 防误合并：一行一张的双字段批量（第二行不是邮箱开头）保持逐行。
const batchTwoField = parseText('userA PassA1\nuserB PassB2');
assert.equal(batchTwoField.format, '批量整理');
assert.ok(batchTwoField.text.includes('卡密2整理'));
assert.ok(batchTwoField.text.includes('账号：userB'));

console.log('decoder-engine regression tests passed (63 cases)');

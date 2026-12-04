#!/usr/bin/env node
/**
 * yongshen.js —— 五步之第三步「取用神」：四门并参 + 用神五档 + 自洽校验
 *
 * 解决的问题（v1.8.0 新增）：
 *   旧版第三步只有一句「身弱以印比，身强以财官食伤」，于是最要紧的一处分岔没人管：
 *   **同样是身弱，「财重」「官杀重」「食伤重」三路的用神完全不同，忌神更不同。**
 *   实测错法：身弱而财星三见，仍把财当作「可用之字」；身弱而官杀当令，
 *   因「身弱」二字就把官杀一律列忌——忘了官能生印、印能生身这一条通路。
 *
 * 本脚本只做三件事：
 *   ① 把四门（扶抑／通关／调候／病药）各自的首选字算出来，并列出分歧与裁决；
 *   ② 把「用／相／喜／闲／忌」五档落成表（每档标门、标落点、标在局／待运）；
 *   ③ 跑十道**自洽校验**，把「用神与忌神同字」「身弱用财」「相神又在忌神列」这类
 *      经典上不可能成立的组合当场报错——这是「反复辩证」的机械化部分。
 *
 * 经典依据（全部可在 references/classics-citations.md、references/yongshen-rules.md 复核）：
 *   《滴天髓·衰旺》「旺者宜克，然旺之极者，宜泄而不宜克……弱者宜生，然弱之极者，宜克而不宜生。」
 *   《滴天髓阐微》「日主衰弱，柱中财星重叠，印绶助之反坏，帮则去财星之有余……帮之则吉，而助之则凶。」
 *   《滴天髓阐微》「日主衰弱，柱中官杀交加，满盘杀势，帮之恐反克无情，不若助之以化其强暴……帮之则凶，而助之则吉。」
 *   《子平真诠·论用神》「八字用神，专求月令」「财官印食……顺用；杀伤枭刃……逆用」
 *   《子平真诠·论用神成败救应》「身旺官轻，四柱有财生官；身弱官重，四柱有印化官」
 *   《三命通会·论正财》「财多身弱，要印扶身」「身弱财多，喜兄弟羊刃为助」
 *   《神峰通考·憎爱赋》「有煞有印，畏财兴助煞为祸」「身旺者则宜泄宜伤，身衰者则宜扶宜助」
 *   《穷通宝鉴·五行总论》「或益其不及，或损其太过……归于中道」
 *
 * 用法：
 *   node yongshen.js all      "庚午 辛巳 庚辰 癸未" "1990-05-15 14:20"
 *   node yongshen.js fuyi|tongguan|tiaohou|bingyao|geju|guayi|wudang|check "<四柱>" ["<生辰>"]
 *
 * 注：命令中的四柱、生辰均为**演示数据（虚构）**，不得换成真实命主资料。
 */
const P = require('./paipan.js');
const WS = require('./wangshuai.js');
const GJ = require('./geju.js');
const TH = require('./tiaohou.js');

const GAN_WX = P.GAN_WX, ZHI_HIDE = P.ZHI_HIDE;
const WX = ['木', '火', '土', '金', '水'];
const SHENG = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const KE = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };
const POS = ['年柱', '月柱', '日柱', '时柱'];
const shengMe = wx => WX.find(w => SHENG[w] === wx);   // 生我者（印）
const keMe = wx => WX.find(w => KE[w] === wx);         // 克我者（官杀）
const woSheng = wx => SHENG[wx];                        // 我生者（食伤）
const woKe = wx => KE[wx];                              // 我克者（财）
const r2 = x => Math.round(x * 100) / 100;

/* ---------- 力量：五行总分（单字 + 局力） ---------- */
function power(ch) {
  const d = WS.scoreData(ch);
  const m = {}; WX.forEach(w => m[w] = 0);
  d.items.forEach(it => { m[GAN_WX[it.zi]] += it.score; });
  d.ju.items.forEach(it => { m[it.wx] += it.force; });
  return m;
}
function party(ch) {
  const day = ch[2].gan, dw = GAN_WX[day], m = power(ch);
  return {
    day, dw, m,
    比劫: m[dw], 印: m[shengMe(dw)], 食伤: m[woSheng(dw)], 财: m[woKe(dw)], 官杀: m[keMe(dw)]
  };
}
/* 某五行的实际字（透干／藏支），用于「落点」一栏 */
function charsOfWx(ch, wx) {
  const day = ch[2].gan, out = [];
  ch.forEach((p, i) => {
    if (i !== 2 && GAN_WX[p.gan] === wx) out.push({ zi: p.gan, where: POS[i] + '干', kind: '透干', w: 1.0, ss: P.shiShen(day, p.gan) });
    ZHI_HIDE[p.zhi].forEach((h, k) => {
      if (GAN_WX[h] === wx) out.push({
        zi: h, where: POS[i] + p.zhi + '藏', kind: k === 0 ? '本气' : k === 1 ? '中气' : '余气',
        w: (k === 0 ? 1 : k === 1 ? 0.5 : 0.25) * (i === 1 ? 2 : 1), ss: P.shiShen(day, h)
      });
    });
  });
  return out.sort((a, b) => b.w - a.w);
}
const wxName = (day, wx) => {
  const dw = GAN_WX[day];
  if (wx === dw) return '比劫';
  if (wx === shengMe(dw)) return '印';
  if (wx === woSheng(dw)) return '食伤';
  if (wx === woKe(dw)) return '财';
  return '官杀';
};

/* ---------- 一、扶抑门 ---------- */
/* 分岔的关键：身弱三路、身强三路，用神与忌神都不同。
   《滴天髓阐微》给了最硬的一条对照：
     财星重叠 → 「帮（比劫）则吉，助（印）则凶」（印被财坏，助之反坏）
     官杀交加 → 「帮（比劫）则凶，助（印）则吉」（杀势满盘，不若化之）
   故本门不是「身弱就用印比」一句话，而是**先问病在哪一门**。 */
function fuyi(ch) {
  const p = party(ch), v = WS.verdict(ch);
  /* 「中和」不是一个独立方向，而是要按偏离程度归边：
     中和偏强（≥55%）按「强」取（抑之），中和偏弱（≤45%）按「弱」取（扶之），
     真中和（45—55%）才交给调候与格局。旧稿把「中和偏强」也塞进「中和」一支，
     于是身强七成的盘给出「扶抑不专」，取用无从落地。 */
  const dir = v.conclDir === '中' ? (v.pct >= 55 ? '强' : v.pct <= 45 ? '弱' : '中') : v.conclDir;
  const day = p.day, dw = p.dw;
  const YIN = shengMe(dw), SHI = woSheng(dw), CAI = woKe(dw), GUAN = keMe(dw), BI = dw;
  const out = ['── 一、扶抑门（＝理法门的「体用」层；取用第一依据：身弱扶之、身强抑之）──'];
  out.push(`  前提：${v.concl.replace(/\*\*/g, '')}（局力修正后同类 ${v.pct.toFixed(1)}%）`);
  out.push(`  六党之力：比劫 ${r2(p.比劫)}　印 ${r2(p.印)}　食伤 ${r2(p.食伤)}　财 ${r2(p.财)}　官杀 ${r2(p.官杀)}`);
  const yi = [['官杀', p.官杀], ['财', p.财], ['食伤', p.食伤]].sort((a, b) => b[1] - a[1]);
  const ji = [['比劫', p.比劫], ['印', p.印]].sort((a, b) => b[1] - a[1]);
  const top = yi[0][0], topV = yi[0][1], sec = yi[1][0], secV = yi[1][1];
  out.push(`  病之所在：异党以「${top}」为最（${r2(topV)}），次「${sec}」（${r2(secV)}）；` +
    `同类以「${ji[0][0]}」为多（${r2(ji[0][1])}）`);

  let use = [], xi = [], jiShen = [], rule = '', cite = '', note = '';
  const strong = dir === '强';
  if (dir === '弱') {
    if (top === '官杀') {
      use = [YIN, BI]; xi = [];
      jiShen = p.印 >= 1.5 ? [CAI] : [CAI, GUAN];
      rule = '身弱·官杀重 → 用印化杀（第一）、用比劫敌杀（第二）；忌财（生杀）' +
        (p.印 >= 1.5 ? '；官杀以印为桥，不列忌' : '、忌官杀（无印可化，杀直攻身）');
      cite = '《子平真诠·论用神成败救应》「身弱官重，四柱有印化官」；《滴天髓阐微》「日主衰弱，柱中官杀交加……不若助之以化其强暴」；《神峰通考·憎爱赋》「有煞有印，畏财兴助煞为祸」';
      note = '**官杀在此不作「一概为忌」论**：印在，则官杀是「生印之源」，属通关之一端（杀印相生）；' +
        (p.印 >= 1.5
          ? `本盘印 ${r2(p.印)} 分在局，故**官杀已从忌神列除去**——只忌财（生杀），不忌官杀。`
          : '惟本盘印力不足（<1.5 分），无以为桥，官杀仍须列忌（杀攻身而无化）。') +
        '食伤可制杀，但泄身，须日主有根方用。';
    } else if (top === '财') {
      /* ⚠ R1-b（v1.9.1）：比劫居首的前提是「帮身有凭」——须日主有禄或有刃（阳干）。
         丁禄在午、阴干无刃；若命局无午（或阳干无禄刃），比劫虽可「分财」，却「不自立」：
         帮是借力，须自身先有立足之地。此时改以印为第一——生是母子供养，源源不绝，不待自立。
         血例（结构级）：阴火生寅月、金四见、支中无巳无午，比劫一点藏于寅中，帮而无凭 → 印为主用。 */
      const LR = WS.luRen(ch);
      if (!LR.hasLuRen) {
        use = [YIN, BI]; xi = []; jiShen = [CAI];
        rule = '身弱·财重而**日主无禄无刃** → 用印生身（第一，生不绝）、用比劫分财（第二，帮而无凭）；忌财再助';
        cite = '《三命通会·论正财》「财多身弱，要印扶身」；《滴天髓阐微》「阴柔之火，须以木为薪」；《渊海子平》「财多身弱，富屋贫人」';
        note = '**比劫降为第二，非因比劫不能用，而因「帮身无凭」**：' +
          `日主 ${LR.day} 之禄在 ${LR.lu}（命局${LR.luIn ? '有' : '无'}）` +
          (LR.ren ? `、刃在 ${LR.ren}（命局${LR.renIn ? '有' : '无'}）` : '，阴干不列刃（无处可凭）') +
          '。帮是借力，须自身先有立足之地；生是供养，不待自立。故印居首、比劫居次。' +
          '**R1 仍成立：财绝不作身弱之用**。官杀于此不作忌：官能生印、印能生身，是「以官通关」之一路。';
      } else {
        use = [BI, YIN]; xi = []; jiShen = [CAI];
        rule = '身弱·财重 → 用比劫分财帮身（第一）、用印生身（第二，须印不被财坏）；忌财再助';
        cite = '《三命通会·论正财》「财多身弱，要印扶身」「身弱财多，喜兄弟羊刃为助」；《滴天髓阐微》「财星重叠，印绶助之反坏，帮则去财星之有余……帮之则吉，而助之则凶」；《渊海子平》「财多身弱，富屋贫人」';
        note = '**财绝不作身弱之「用神」**——身弱不能任财，财多反为祸根。' +
          `日主 ${LR.day} 之禄在 ${LR.lu}（命局${LR.luIn ? '有' : '无'}）` +
          (LR.ren ? `、刃在 ${LR.ren}（命局${LR.renIn ? '有' : '无'}）` : '，阴干不列刃') +
          '——帮身有凭，故比劫居首；印须验其有无根、有无被财冲合。' +
          '官杀于此不作忌：官能生印、印能生身，是「以官通关」之一路。';
      }
    } else {
      use = [YIN, BI]; xi = []; jiShen = [SHI, CAI];
      rule = '身弱·食伤重 → 用印制食伤生身（第一）、比劫帮身（第二）；忌食伤再泄、忌财（食伤生财、财又耗身）';
      cite = '《子平真诠》伤官佩印；《神峰通考·憎爱赋》「伤官用印宜去财」「身衰者则宜扶宜助」';
      note = '食伤重而身弱者，最忌再泄；印既能制食伤、又能生身，一举两得。财在此为忌（泄食伤而耗身）。';
    }
  } else if (strong) {
    if (p.比劫 >= p.印) {
      use = [GUAN, SHI]; xi = [CAI]; jiShen = [BI, YIN];
      rule = '身强·比劫重 → 用官杀制之（第一）、食伤泄之（第二）；忌比劫、忌印（生比劫）';
      cite = '任铁樵《体用》「旺则抑之」；《神峰通考·憎爱赋》「身旺者则宜泄宜伤」；《滴天髓·衰旺》「旺者宜克」';
      note = '比劫满盘而用官杀者，须官杀有根有护（财生官）；若无官杀，退用食伤泄秀。印能生比劫，故并忌。';
    } else {
      use = [CAI, SHI]; xi = [GUAN]; jiShen = [YIN, GUAN];
      rule = '身强·印重 → 用财坏印（第一）、食伤泄秀（第二）；忌印再助、忌官杀（生印）';
      cite = '《神峰通考·憎恨赋》「印多者行财而发」；《子平真诠·论印绶》「印多逢财而财透根轻，印格成也」';
      note = '印重身强者，印为闲物，须财损之；官杀生印，故亦忌。此即「损其太过」。';
    }
  } else {
    /* 中和：扶抑不专，交给调候与格局 */
    use = []; xi = []; jiShen = [];
    rule = '中和之局 → 扶抑不专，以调候与格局定用（扶抑退居其次）';
    cite = '《子平真诠·论用神》「八字用神，专求月令」；《穷通宝鉴·五行总论》「贵于折衷，归于中道」';
    note = '中和不是「没有用神」，而是「扶抑这一门给不出唯一答案」——须看气候（调候）与月令（格局）。';
  }
  out.push(`  → 取用方向：**${rule}**`);
  out.push(`  → 用：${use.length ? (use.length > 1 ? use[0] + '（第一）／' + use[1] + '（第二）' : use[0]) : '（扶抑不专）'}` +
    `　忌：${jiShen.length ? jiShen.join('、') : '—'}`);
  out.push(`  依据：${cite}`);
  if (note) out.push(`  精微：${note}`);
  return { text: out.join('\n'), use, xi, ji: jiShen, dir, party: p, rule, weak: dir === '弱', strong };
}

/* ---------- 二、通关门 ---------- */
/* 两神对峙、各不相下时，取「能通其气」之一字：不是帮一边打另一边，而是让两边接上。
   徐乐吾归纳取用五法，「通关」居其一。经典实例：财印交战用官杀（财生官、官生印）；
   伤官见官用财（伤生财、财生官）；比劫夺财用食伤（比劫生食伤、食伤生财）。 */
/* 局中是否有「偏印」（枭）——正印不作枭论，这一条不分清，会把正印格误判成枭夺食 */
function hasPianYin(ch) {
  const day = ch[2].gan;
  return ch.some((q, i) => (i !== 2 && P.shiShen(day, q.gan) === '偏印') ||
    ZHI_HIDE[q.zhi].some(h => P.shiShen(day, h) === '偏印'));
}
function tongguan(ch) {
  const p = party(ch), day = p.day, dw = p.dw;
  const YIN = shengMe(dw), SHI = woSheng(dw), CAI = woKe(dw), GUAN = keMe(dw), BI = dw;
  const out = ['── 二、通关门（两神对峙，取中间一字）──'];
  const cand = [
    { name: '财印交战', on: p.财 >= 2.5 && p.印 >= 1.5 && p.财 > p.印, pass: GUAN, why: '财克印，两不相下 → 用官杀通关：财生官、官生印', cite: '《子平真诠·论用神成败救应》「财与印两不相碍」' },
    { name: '伤官见官', on: p.食伤 >= 2 && p.官杀 >= 1.5, pass: CAI, why: '伤官克官 → 用财通关：伤生财、财生官（金水伤官例外，官可直用）', cite: '《子平真诠·论用神配气候得失》「金水见之，反为秀气」' },
    { name: '比劫夺财', on: p.比劫 >= 2.5 && p.财 >= 1.5 && (p.比劫 + p.印) >= (p.财 + p.官杀 + p.食伤), pass: SHI, why: '比劫克财 → 用食伤通关：比劫生食伤、食伤生财', cite: '《子平真诠·论用神》「用财则须以食伤为转枢，以食化劫，转而生财」' },
    { name: '枭神夺食', on: p.印 >= 2 && p.食伤 >= 1.5 && hasPianYin(ch), pass: CAI, why: '偏印夺食 → 用财制枭（此为「制」不是「通」，两法同归）', cite: '《子平真诠·论四凶神能成格》「枭神而财制，格清」' }
  ];
  let hit = 0;
  cand.forEach(c => {
    if (c.on) {
      hit++;
      out.push(`  ✔ **${c.name}** 成立（财 ${r2(p.财)}／印 ${r2(p.印)}／食伤 ${r2(p.食伤)}／官杀 ${r2(p.官杀)}／比劫 ${r2(p.比劫)}）`);
      out.push(`     → 通关之神：**${c.pass}（${wxName(day, c.pass)}）**　${c.why}`);
      out.push(`     依据：${c.cite}`);
    } else {
      out.push(`  ○ ${c.name}：不成（力量未成对峙）`);
    }
  });
  if (!hit) out.push('  → 全局无两神对峙之势，通关门不另出字（此门为空，不是漏）。');
  else out.push('  ⚠ 通关之字若与扶抑用神同字，则两门归一；若不同字，则作「辅神」（见归一表），' +
    '**不可用它去改扶抑的用神**——通关是「使气接上」，不是「补身」。');
  const pass = cand.filter(c => c.on).map(c => ({ name: c.name, pass: c.pass, why: c.why }));
  return { text: out.join('\n'), pass };
}

/* ---------- 三、调候门 ---------- */
function tiaohou(ch) {
  const day = ch[2].gan, mz = ch[1].zhi, dw = GAN_WX[day];
  const out = ['── 三、调候门（《穷通宝鉴》：日干 × 月支 查表，再按本命实况修正）──'];
  let gods = [];
  try { gods = TH.lookup(day, mz).gods; } catch (e) { out.push('  （查表失败：' + e.message + '）'); }
  out.push(`  常法（${day} 日 · ${mz} 月）：**${gods.join(' · ')}**　（前一字为主神）`);
  out.push(`  气候总则：${TH.SEASON[mz] || '—'}`);
  const hits = gods.map(g => {
    const wx = GAN_WX[g];
    const cs = charsOfWx(ch, wx).filter(c => c.zi === g);
    const all = charsOfWx(ch, wx);
    return { g, wx, own: cs, wxTotal: all.reduce((s, c) => s + c.w, 0), at: all };
  });
  hits.forEach(h => {
    out.push(`  · ${h.g}（${h.wx}）：本字 ${h.own.length ? h.own.map(c => c.where + c.zi + '·' + c.kind).join('、') : '**不见**'}；` +
      `同五行合计 ${r2(h.wxTotal)} 分`);
  });
  const first = hits[0];
  let pick = null, note = '';
  if (first) {
    if (first.own.length === 0 && first.wxTotal < 1) { pick = first.g; note = '主神在本命**全无**（本字不见、同五行亦无根）——调候之字须待运年，属「缺而待补」'; }
    else if (first.own.length === 0) { pick = first.g; note = `主神 ${first.g} **本字不见**，仅同五行在支中有根（${r2(first.wxTotal)} 分）——力薄，须待运年引出；若次神在局有力，可先取次神`; }
    else if (first.wxTotal >= 4) { pick = gods[1] || first.g; note = `主神 ${first.g} 之五行已成势（${r2(first.wxTotal)} 分），**太过者当损**，改取次神`; }
    else { pick = first.g; note = '主神在局而不过，取之为调候之字'; }
  }
  out.push(`  → 调候取字：**${pick || '—'}**（${pick ? GAN_WX[pick] : '—'}）`);
  if (note) out.push(`  修正理由：${note}（凡修正必须写理由，不许直接抄表当结论）`);
  out.push('  ⚠ 调候与扶抑冲突时的裁决（本技能口径，须在报告里写明）：' +
    '① 寒暖极端（冬生而局中无火／夏生而局中无水，且日主有根）→ **调候为急**，调候优先；' +
    '② 否则 **扶抑优先**，调候之字降为「喜／辅」。依据：《子平真诠·论用神配气候得失》' +
    '「取用神，于扶抑之外，必须参合气候」——是「参合」，不是「取代」。');
  return { text: out.join('\n'), pick, pickWx: pick ? GAN_WX[pick] : null, gods, note };
}

/* ---------- 四、病药门 ---------- */
function bingyao(ch) {
  const p = party(ch), day = p.day, dw = p.dw;
  const out = ['── 四、病药门（《神峰通考》：雕／枯／旺／弱 四病，损／益／生／长 四药）──'];
  const m = p.m;
  const strongest = WX.slice().sort((a, b) => m[b] - m[a])[0];
  const has = wx => charsOfWx(ch, wx).length > 0;
  const cures = wx => WX.filter(w => KE[w] === wx && has(w));       // 能克此行者
  const drain = wx => WX.filter(w => SHENG[wx] === w && has(w));    // 能泄此行者

  /* 雕：某行过旺而克日主（或克用神） */
  const keMeWx = keMe(dw);
  const diao = m[keMeWx] >= 3 && !cures(keMeWx).length && !drain(keMeWx).length;
  /* 枯：日主无根且无印（源枯） */
  const ku = !has(dw) || (p.比劫 < 1 && p.印 < 1);
  /* 旺：某行 >= 4 而无制无泄 */
  const wang = m[strongest] >= 4 && !cures(strongest).length && !drain(strongest).length;
  /* 弱：日主总分 < 2 且无救 */
  const ruo = (p.比劫 + p.印) < 2;
  out.push(`  ① 雕（旺者克我，削之成病）：${keMeWx} ${r2(m[keMeWx])} 分，克我者 ${cures(keMeWx).join('') || '无'}、泄之者 ${drain(keMeWx).join('') || '无'} → **${diao ? '成病' : '不成病'}**`);
  out.push(`  ② 枯（无根无源，木枯不荣）：日主之根 ${has(dw) ? '有' : '无'}，比劫 ${r2(p.比劫)}、印 ${r2(p.印)} → **${ku ? '成病（源枯，须印比并补）' : '不成病'}**`);
  out.push(`  ③ 旺（太过无制）：最旺之行为 ${strongest}（${r2(m[strongest])}），克之 ${cures(strongest).join('') || '无'}、泄之 ${drain(strongest).join('') || '无'} → **${wang ? '成病' : '不成病'}**`);
  out.push(`  ④ 弱（不及无扶）：同类合计 ${r2(p.比劫 + p.印)} → **${ruo ? '成病' : '不成病'}**`);
  /* 四药：先按强弱定大方向（身强取「损」，身弱取「益／长」），再看四病是否需要额外用药。
     ⚠ 旧稿一律「病不显则生我」，于是身强比劫满盘的命也被判「宜生印」——与「旺则抑之」正相反。 */
  const v = WS.verdict(ch), strong = v.conclDir === '强', weak = v.conclDir === '弱';
  const yao = [];
  if (strong) {
    const guanWx2 = keMe(dw), shiWx = woSheng(dw), caiWx = woKe(dw);
    yao.push({ k: '损', wx: m[guanWx2] > 0 ? guanWx2 : (caiWx && m[caiWx] > 0 ? caiWx : shiWx), why: '去其太过（身强抑之：官杀制／食伤泄）' });
    if (diao || wang) yao.push({ k: '损', wx: cures(strongest)[0] || drain(strongest)[0], why: `兼治「${strongest}」之太过` });
  } else if (weak) {
    yao.push({ k: '益', wx: shengMe(dw), why: '补其不及（印生身）' });
    yao.push({ k: '长', wx: dw, why: '助我用神（比劫帮身）' });
    if (ku) yao.push({ k: '生', wx: shengMe(dw), why: '源枯，须先有源' });
  } else {
    yao.push({ k: '生', wx: shengMe(dw), why: '中和之局，取生我之神以养其源，随调候加减' });
  }
  out.push('  四药：' + yao.map(y => `${y.k}→${y.wx}（${y.why}）`).join('　'));
  out.push('  ⚠ 病药门只报「成病／不成病」与药之方向；具体取哪一字，归归一表裁。');
  return { text: out.join('\n'), yao, diao, ku, wang, ruo, strongest };
}

/* ---------- 五、格局门（引 geju.js，不重算） ---------- */
function gejuPart(ch, dt) {
  const g = GJ.quge(ch, dt);
  const day = ch[2].gan;
  const useKey = (g.luUse && g.luUse.yong) ? g.luUse.yong : g.geSS;
  const xs = GJ.XIANGSHEN[useKey] || null;
  const out = ['── 五、格局门（《子平真诠》：专求月令）──'];
  out.push(`  定格：${g.pick.replace(/\*\*/g, '')}　格神：${g.geH}（${g.geSS}）`);
  if (g.luUse) out.push(`  禄刃／同类格：用神在月令之外 → **${g.luUse.yong || '未见透干'}**（${g.luUse.word}）`);
  out.push(`  格局门用神：**${useKey}（${wxName(day, wxOf(ch, useKey))}）**　相神候选：${xs ? xs.相.join('、') : '—'}`);
  if (xs) out.push(`  相神取法：${xs.说明}`);
  /* 相神实况：局中落点，按力量排 */
  const found = [];
  if (xs) {
    ch.forEach((p, i) => {
      if (i !== 2) {
        const s = P.shiShen(day, p.gan);
        if (xs.相.includes(s)) found.push({ zi: p.gan, where: POS[i] + '干', ss: s, w: 1 });
      }
      ZHI_HIDE[p.zhi].forEach((h, k) => {
        const s = P.shiShen(day, h);
        if (xs.相.includes(s)) found.push({ zi: h, where: POS[i] + p.zhi + '藏', ss: s, w: (k === 0 ? 1 : k === 1 ? 0.5 : 0.25) * (i === 1 ? 2 : 1) });
      });
    });
  }
  found.sort((a, b) => b.w - a.w);
  out.push(`  相神实况：${found.length ? found.map(f => `${f.zi}（${f.where}·${f.ss}）`).join('、') : '**命局无相神——格不成，须待运年补出**'}`);
  out.push('  ⚠ 门类声明：自此往后凡称「用神」，须标门——「格局门用神」管成败，「扶抑门用神」管五行喜忌，' +
    '二者可同字可不同字，**不能互相替代、不能拿一个核另一个**（见 SKILL.md〈相神门类纪律〉）。');
  return { text: out.join('\n'), pick: g.pick, geH: g.geH, geSS: g.geSS, useKey, xiang: xs ? xs.相 : [], found, luUse: g.luUse };
}
function wxOf(ch, ss) {
  const day = ch[2].gan, dw = GAN_WX[day];
  if (ss === '比肩' || ss === '劫财') return dw;
  if (ss === '正印' || ss === '偏印') return shengMe(dw);
  if (ss === '食神' || ss === '伤官') return woSheng(dw);
  if (ss === '正财' || ss === '偏财') return woKe(dw);
  return keMe(dw);
}

/* ---------- 六、四门归一 ---------- */
function guayi(ch, dt) {
  const F = fuyi(ch), T = tongguan(ch), H = tiaohou(ch), B = bingyao(ch), G = gejuPart(ch, dt);
  const out = ['── 六、四门归一（分歧必须裁，不许挑一个喜欢的当结论）──'];
  const votes = [];
  if (F.use[0]) votes.push({ gate: '扶抑门', wx: F.use[0], why: F.rule });
  T.pass.forEach(x => votes.push({ gate: '通关门', wx: x.pass, why: x.name }));
  if (H.pickWx) votes.push({ gate: '调候门', wx: H.pickWx, why: `常法取 ${H.gods.slice(0, 2).join('/')}` });
  if (B.yao[0] && B.yao[0].wx !== '—') votes.push({ gate: '病药门', wx: B.yao[0].wx, why: `${B.yao[0].k}其${B.yao[0].k === '损' ? '太过' : '不及'}` });
  votes.push({ gate: '格局门', wx: wxOf(ch, G.useKey), why: `格神 ${G.geSS}，用 ${G.useKey}` });

  out.push('  门 | 首选五行 | 理由');
  votes.forEach(v => out.push(`  ${v.gate} | ${v.wx}（${wxName(ch[2].gan, v.wx)}） | ${v.why}`));

  const cnt = {}; votes.forEach(v => cnt[v.wx] = (cnt[v.wx] || 0) + 1);
  const rank = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  const fuyiWx = F.use[0] || null;
  let finalWx = null, verdict = '';

  const v = WS.verdict(ch);
  const winter = ['亥', '子', '丑'].includes(ch[1].zhi), summer = ['巳', '午', '未'].includes(ch[1].zhi);
  const p = party(ch);
  /* 「寒暖极端」须同时满足：当令为冬／夏 + 局中反气不足 + **日主有本气根**。
     若无根而夺扶抑之权，就会把「身弱杀重」硬判成「用食伤调候」——泄身以救燥，越救越弱。 */
  const coldExtreme = winter && p.m['火'] < 1.5 && v.rootBen;
  const hotExtreme = summer && p.m['水'] < 1.5 && v.rootBen;
  const extreme = coldExtreme || hotExtreme;
  if (rank.length && cnt[rank[0]] >= 3 && (!fuyiWx || rank[0] === fuyiWx)) {
    finalWx = rank[0];
    verdict = `四门之中 ${cnt[rank[0]]} 门同指 **${rank[0]}** —— 归一，无分歧`;
  } else if (fuyiWx && (!H.pickWx || H.pickWx === fuyiWx || !extreme)) {
    finalWx = fuyiWx;
    verdict = `四门分歧 → **以扶抑门为准（${fuyiWx}）**：取用神第一依据是扶抑；` +
      (H.pickWx && H.pickWx !== fuyiWx ? `调候之 ${H.pickWx} 降为「喜／辅」，其理为「参合气候」而非「取代扶抑」` : '调候与之不冲突');
  } else if (H.pickWx) {
    finalWx = H.pickWx;
    verdict = `四门分歧而气候**寒暖极端且日主有根** → **以调候门为准（${H.pickWx}）**（《子平真诠·论用神配气候得失》「调候为急，权而用之」）；` +
      (fuyiWx ? `扶抑之 ${fuyiWx} 降为辅` : '扶抑门本无专主（中和），不存在降级问题');
  }
  out.push(`  → 裁决：${verdict}`);
  const diffs = votes.filter(v => v.wx !== finalWx);
  if (diffs.length) out.push(`  → 未取之门（须在报告里交代，不许隐去）：${diffs.map(d => `${d.gate}取${d.wx}（${d.why}）`).join('；')}`);
  out.push('  ⚠ 四门不一致不等于算错：四门问的是不同问题（扶抑问「力气够不够」、调候问「气候缺什么」、' +
    '病药问「病在哪」、格局问「月令站不站得住」）。**但必须裁出一个主用，其余降为喜／辅**——' +
    '两说并列而不裁，是旧版最常被读者诟病之处。');
  return { text: out.join('\n'), finalWx, votes, F, T, H, B, G };
}

/* ---------- 燥湿与阴阳细分（R12：同类之中，辨有情无情） ----------
   五行只是粗档；同一行之内，燥湿、阴阳一变，吉凶即反。
   · 土：辰丑为湿土（生金晦火，丑更是金库）→ 忌；戌未为燥土（藏丁藏乙，暖局收湿，燥土不生金）→ 闲
   · 水：壬／亥 为阳水与正官（有桥可引，亥中藏甲且与木支六合）→ 闲；癸／子 为阴水七杀（无制直克，且会局）→ 忌
   只按五行分档，会把「戌未」与「丑辰」同等对待——这是 judged-core §10 规则 4／6 明令禁止的粗判。 */
const WET_TU = ['辰', '丑'], DRY_TU = ['戌', '未'];
/* 燥湿只论「土」：辰丑之土为湿、戌未之土为燥。
   藏干里别的字（癸、辛、乙、丁）不属土，只作「该库的气质」注记，不可混入土列——
   否则会写出「湿土（丑、癸、辛）」这种不通的句子。 */
function zaoshi(ch) {
  const zhi = ch.map(x => x.zhi), gan = ch.map(x => x.gan);
  const hideOf = z => ZHI_HIDE[z].slice(1);
  const wet = [];
  zhi.forEach(z => { if (WET_TU.includes(z)) wet.push(z); });
  zhi.forEach(z => { if (WET_TU.includes(z)) hideOf(z).forEach(h => {
    if ((h === '戊' || h === '己') && !wet.includes(h + '（藏于' + z + '）')) wet.push(h + '（藏于' + z + '）');
  }); });
  const dry = [];
  zhi.forEach(z => { if (DRY_TU.includes(z)) dry.push(z); });
  zhi.forEach(z => { if (DRY_TU.includes(z)) hideOf(z).forEach(h => {
    if ((h === '戊' || h === '己') && !dry.includes(h + '（藏于' + z + '）')) dry.push(h + '（藏于' + z + '）');
  }); });
  /* 燥土之所以为药，在「藏丁藏乙」：丁为日主之根，乙为印之根，一并记下供报告取用 */
  const dryBonus = [];
  zhi.forEach(z => { if (DRY_TU.includes(z)) hideOf(z).forEach(h => {
    if (h === '丁' || h === '乙') dryBonus.push(h + '（藏于' + z + '）');
  }); });

  const at = (g) => {
    if (gan.includes(g)) return g;
    const z = zhi.find(z => hideOf(z).includes(g));
    return z ? g + '（藏于' + z + '）' : null;
  };
  const renHai = [at('壬'), zhi.includes('亥') ? '亥' : null].filter(Boolean);
  const guiZi = [at('癸'), zhi.includes('子') ? '子' : null].filter(Boolean);
  return { wet, dry, dryBonus, renHai, guiZi };
}

/* ---------- 七、用神五档 ---------- */
function wudang(ch, dt) {
  const A = guayi(ch, dt), p = A.F.party, day = p.day, dw = p.dw;
  const useWx = A.finalWx;
  const out = ['── 七、用神五档（用／相／喜／闲／忌；每档标门、标落点）──'];
  const v = WS.verdict(ch);
  const hasOtherChk = wx => charsOfWx(ch, wx).some(c => c.where !== '日柱干');
  const congLike = v.conclDir === '弱' && !hasOtherChk(dw) && !hasOtherChk(shengMe(dw));
  if (congLike) {
    out.push('  ⚠ **本盘疑入从格（弱极：全局无印、无比劫之字，日主无根）**——');
    out.push('    下表是「常法扶抑」的五档，**在未按外格四判据裁决之前不得直接使用**。');
    out.push('    四判据：① 月令有无微根（有微根不作真从）② 阳干从气、阴干从势 ③ 是否纯粹（见一点印比即假从）④ 化气须见辰。');
    out.push('    依据：《滴天髓·衰旺》「弱之极者，宜克而不宜生」；《子平真诠·论外格用舍》。');
  }
  if (!useWx) { out.push('  扶抑与调候皆未出字（极少见），请先复核旺衰与月令。'); return { text: out.join('\n') }; }
  const useSS = wxName(day, useWx);

  /* ---- 忌神的正确导出：忌 = 克用 ＋ 助病 ＋ 病神本身（但病神若已是相神，则不列） ----
     ⚠ 不能用「用神所克之行」当忌：用印者土克水，水（食伤）恰是印所要制的对象，
     把它列忌，等于说「药所治的病也是忌」，读者一眼看出不通（旧稿犯过）。 */
  const yiList = [['财', p.财, woKe(dw)], ['官杀', p.官杀, keMe(dw)], ['食伤', p.食伤, woSheng(dw)]];
  const bing = (v.conclDir === '弱')
    ? yiList.sort((a, b) => b[1] - a[1])[0]
    : [['比劫', p.比劫, dw], ['印', p.印, shengMe(dw)]].sort((a, b) => b[1] - a[1])[0];
  const bingWx = bing[2];
  /* ---- 相神过滤：相神不得是病、不得是忌 ----
     实测踩过：身弱财重之盘，格局门按「伤官格以财为相」把三四个财星列为相神，
     而同一张表的忌神第一行就是财——读者一看即知不通。相神是「佐用而成格」的字，
     若它正是攻身之病，只能算「带忌」，不能算「相」。 */
  const jiSet = new Set();
  WX.forEach(w => { if (KE[w] === useWx) jiSet.add(w); });                    // 克用神者
  WX.forEach(w => { if (SHENG[w] === bingWx && w !== useWx) jiSet.add(w); }); // 助病者
  jiSet.add(bingWx);                                                          // 病神本身
  /* 官杀例外：身弱而印有力时，官杀是「生印之源」（煞印相生），不作忌
     —— 这正是「不会因为身弱就把官星列入忌神」那一条 */
  const guanWx = keMe(dw);
  const guanException = v.conclDir === '弱' && p.印 >= 1.5;
  if (guanException) jiSet.delete(guanWx);
  jiSet.delete(useWx);

  /* ---- 相神过滤：相神不得是忌（含病神）----
     实测踩过两回：① 身弱财重之盘，格局门按「伤官格以财为相」把财星列为相神，
     而同一张表忌神第一行就是财；② 身强比劫重之盘，把印列为相神，而印正生比劫为病。
     相神是「佐用而成格」的字，若它正是攻身之病／伤用之忌，只能算「带忌」，不能算「相」。 */
  const xiangAll = A.G.found;
  const xiangKept = xiangAll.filter(x => !jiSet.has(GAN_WX[x.zi]));
  const xiangHeld = xiangAll.filter(x => jiSet.has(GAN_WX[x.zi]));
  const xiangWxSet = new Set(xiangKept.map(x => GAN_WX[x.zi]));
  const jiWx = [...jiSet];

  /* 喜神：生用神者；若生用者即病神／忌神，则改取「同类之另一行」（帮身或助源） */
  const ZS = zaoshi(ch);
  let xiWx = shengMe(useWx), xiWhy = '生用神者，顺用之';
  /* ⚠ R4 规则 3（v1.9.1）：用印者，生印之官杀**不必然是喜**。
     印已有力未受制 → 官杀可作「杀印相生」之源，属喜；
     印有根而受制（被财克／被合绊）→ 直补水反成「水多木漂」，官杀降为**闲**；
     印弱无根 → 水为忌（《滴天髓》「虚则补其母」，前提是母虚；母虚而补水，水泛木浮）。
     此时改用「制病护印」之比劫为喜——制其病，即所以助其用。 */
  if (useWx === shengMe(dw)) {
    const yinShouZhi = jiSet.has(woKe(dw)) || p.印 < 1.5;   // 财在局为病，或印力本薄
    if (yinShouZhi) {
      xiWx = dw;
      xiWhy = `用印者喜比劫：比劫**制财以护印**——制其病即所以助其用；生印之官杀反成「水多木漂」，降为闲`;
    }
  }
  if (jiSet.has(xiWx) || xiWx === bingWx) {
    xiWx = (useWx === shengMe(dw)) ? dw : shengMe(dw);
    xiWhy = '生用之神即病神／忌神，不可为喜——改取同类之另一行（用印则喜比劫帮身，用比劫则喜印为源）';
  }
  if (useWx === dw && xiWx === shengMe(dw) && bingWx === woKe(dw))
    xiWhy += '；但本盘病在财，**财能坏印**——印之助力须待运至印乡，或印得比劫护住方实（《滴天髓阐微》「财星重叠，印绶助之反坏」）';
  let xian = WX.filter(w => w !== useWx && w !== xiWx && !jiSet.has(w) && !xiangWxSet.has(w));
  /* ⚠ 五档不许留空（规则 1）：同一五行若一半为闲、一半为忌（土、水），则整行不入闲列，
     改由「燥湿／阴阳细分」单列——宁可多写一行，不许写「—」。 */
  /* ⚠ 相神须**唯一**（v1.9.1）：列三个等于没有相神——「成格赖此一字」是相神的定义。
     取法：先取五行属喜神者（助用又成格，最为得力）；无则取属用神者；再无则取首个合格候选。 */
  const pickRank = x => (GAN_WX[x.zi] === xiWx ? 0 : GAN_WX[x.zi] === useWx ? 1 : 2);
  const xiangMain = xiangKept.slice().sort((a, b) => pickRank(a) - pickRank(b))[0] || null;
  const xiangRest = xiangKept.filter(x => x !== xiangMain);

  const xianSub = [];
  if (ZS.dry.length) xianSub.push(`燥土（${ZS.dry.join('、')}）`);
  if (ZS.renHai.length) xianSub.push(`壬亥（${ZS.renHai.join('、')}）`);

  const line = (dang, z, men, why) => out.push(`  ${dang} | ${z} | ${men} | ${why}`);
  out.push('  档 | 字／五行 | 门 | 依据与落点');
  const useChars = charsOfWx(ch, useWx);
  line('**用神**', `${useWx}（${useSS}）：${useChars.length ? useChars.slice(0, 4).map(c => c.where + c.zi + '·' + c.ss + '·' + c.kind).join('、') : '**局中无字，待运**'}`,
    (useWx === A.F.use[0])
      ? (A.H.pickWx === useWx ? '扶抑＝调候（同字）' : '扶抑门（调候降为辅）')
      : '调候门（扶抑降为辅）',
    A.F.rule + '；透干者力显、藏支者待引');
  line('**相神**', xiangMain ? `${xiangMain.zi}（${xiangMain.where}·${xiangMain.ss}）` : '命局无可用相神（待运补）',
    '格局门', `格神 ${A.G.geSS}，格局门用 ${A.G.useKey}；《论相神紧要》「伤相甚于伤用」。` +
    (xiangMain && GAN_WX[xiangMain.zi] === xiWx ? `取${xiangMain.zi}而不取他字：其五行属喜神（${xiWx}），助用兼成格，一字两得` : '') +
    (xiangRest.length ? `；余 ${xiangRest.map(x => x.zi + '(' + x.ss + ')').join('、')} 降为**候选**，不列相神——相神须唯一` : '') +
    (xiangHeld.length ? `。⚠ ${xiangHeld.map(x => x.zi + '(' + x.ss + ')').join('、')} 虽合格局门之候选，却是本病／本忌，**只算「带忌」，不算相神**` : ''));
  const xiChars = charsOfWx(ch, xiWx);
  line('喜神', `${xiWx}（${wxName(day, xiWx)}）：${xiChars.length ? xiChars.slice(0, 3).map(c => c.where + c.zi).join('、') : '局中无'}`,
    '扶抑（助用）', xiWhy);
  const xianTxt = [xian.map(w => `${w}（${wxName(day, w)}）`).join('、'), ...xianSub].filter(Boolean).join('、');
  line('闲神', xianTxt || '—', '理法（不助不伤）',
    `不助不伤、略有益者。本盘病在「${bing[0]}」（${r2(bing[1])} 分）。` +
    (xianSub.length
      ? `**同五行再分燥湿阴阳**（judgment-core §10 规则 4、6）：` +
        [
          ZS.dry.length ? `燥土（${ZS.dry.join('、')}）——暖局、收湿${ZS.dryBonus.length ? '、' + ZS.dryBonus.join('') : ''}，且**燥土不生金**，故不助病` : '',
          ZS.renHai.length ? `壬亥（${ZS.renHai.join('、')}）——正官有情，亥中藏甲为桥，官化为印；然水终非生身之物，故止于闲` : '',
        ].filter(Boolean).join('；') + '。以上皆不助不伤而略有益，得火则转喜，故不入忌列' : ''));
  /* 忌神同样须细分：湿土、阴水不可与燥土、阳水同列一档 */
  const jiSub = [];
  if (ZS.wet.length) jiSub.push(`湿土（${ZS.wet.join('、')}）`);
  if (ZS.guiZi.length) jiSub.push(`阴水（${ZS.guiZi.join('、')}）七杀`);
  const jiWxShow = jiWx.filter(w => !(w === '土' && ZS.wet.length) && !(w === '水' && ZS.guiZi.length));
  line('忌神', [jiWxShow.map(w => `${w}（${wxName(day, w)}）`).join('、'), ...jiSub].filter(Boolean).join('、') || '—',
    '扶抑（克用／助病）',
    `克用（${WX.filter(w => KE[w] === useWx).join('') || '无'}）＋助病（生${bing[0]}者）＋病神本身；` +
    (guanException
      ? (ZS.guiZi.length
        ? `**官杀分阴阳处置**：印 ${r2(p.印)} 分在局，壬${ZS.renHai.length ? '亥' : ''}（正官）能生印，作闲；` +
          `而${ZS.guiZi.join('、')}（七杀）无制直克、且易会水局，仍列忌——「同类之中辨有情无情」`
        : `**官杀（${guanWx}）已除去**：印 ${r2(p.印)} 分在局，官能生印、印能生身，属煞印相生一路`)
      : (v.conclDir === '弱'
        ? `官杀（${guanWx}）未设例外：印仅 ${r2(p.印)} 分，不足以为桥，杀直攻身`
        : `官杀（${guanWx}）列忌，是因本盘并非身弱而是${v.conclDir === '强' ? '身强' : '中和偏强'}——官杀生印即助病，与「身弱用官生印」不是一回事`)));
  out.push('');
  if (xiangKept.length && xiangKept.some(x => GAN_WX[x.zi] === useWx))
    out.push('  ⚠ 相神与用神**同五行**：不是算错——两门所指不同（扶抑门以印生身，格局门以印制伤／化杀），' +
      '一字兼两用。但**不可写成「相神即用神」**，须分别标门。');
  out.push('  ⚠ 三处必修声明（缺一则读者必误读）：');
  out.push('    ① **门**：调候门、格局门、扶抑层各有所指，五档表中「喜神」取扶抑义，与《论相神紧要》「相神又名喜神」不同名同义；');
  out.push('    ② **口径**：本表五行分数用 wangshuai.js 细口径（含月支×2、含局力），与 detail.js 的五行分布（粗口径）**不可相加、不可互校**；');
  out.push('    ③ **限定**：五行喜忌是结构判断，落地到方位／行业／颜色仅为传统取象，不构成决策依据。');
  return { text: out.join('\n'), useWx, useSS, xiang: xiangKept, xiangHeld, xiWx, jiWx, xian, bing, p, A };
}

/* ---------- 八、自洽校验（十查） ---------- */
const v2Strong = ch => WS.verdict(ch).conclDir === '强';
function check(ch, dt) {
  const W = wudang(ch, dt);
  if (!W.useWx) return '── 八、自洽校验 ──\n  （无主用，先复核旺衰）';
  const A = W.A, p = A.F.party, day = p.day;
  const out = ['── 八、自洽校验（十查：经典上不可能成立的组合，当场报错）──'];
  const res = [];
  const add = (no, name, ok, msg, cite, lv) => { res.push({ no, name, ok, msg, cite, lv: lv || '硬' }); };

  const sameWx = W.jiWx.includes(W.useWx);
  add(1, '用神与忌神不同五行', !sameWx, sameWx ? `用神 ${W.useWx} 同时出现在忌神列` : `用 ${W.useWx}，忌 ${W.jiWx.join('、')}`, '忌神＝伤用伤相者，与用神同字即自相矛盾');

  const weakUseCai = A.F.weak && W.useWx === woKe(GAN_WX[day]);
  add(2, '身弱不得以财为用神', !weakUseCai, weakUseCai ? '身弱而用财——财多身弱，财反为祸根' : '未犯', '《三命通会》「财多身弱，要印扶身」；《渊海子平》「财多身弱，富屋贫人」');

  const guanInJi = W.jiWx.some(w => w === keMe(GAN_WX[day]));
  const yinPower = p.印;
  const guanJiErr = A.F.weak && guanInJi && yinPower >= 1.5;
  add(3, '身弱而印在时，官杀不得径列忌神', !guanJiErr,
    guanJiErr ? `身弱、印 ${r2(yinPower)} 分在局，却把官杀列为忌——官能生印、印能生身，此为通关一路` : '未犯',
    '《子平真诠》「身弱官重，四柱有印化官」');

  /* C4：格局门给出的相神候选，若有落在本病／本忌者，只算「带忌」，不算相神。
     五档表已自动把它筛掉（xiangHeld），故此处核对的是「筛掉了有没有交代」——
     没交代就属自相矛盾（同一表里既说它是相，又说同类是忌）。 */
  const held = W.xiangHeld || [];
  add(4, '相神不得同时是忌神（被筛者须交代）', held.length === 0,
    held.length ? `${held.map(x => x.zi + '(' + x.ss + ')').join('、')} 合格局门候选却是本病／本忌——已降为「带忌」，报告中须写明`
      : '未犯',
    '《论相神紧要》「伤相甚于伤用」——相神若为忌，格自破', '软');

  const biInJi = W.jiWx.includes(GAN_WX[day]);
  add(5, '身弱不得以比劫为忌', !(A.F.weak && biInJi),
    A.F.weak && biInJi ? '身弱而忌比劫——比劫正是帮身之神' : '未犯', '《滴天髓阐微》「帮者比劫也……帮之则吉」');

  const usePower = charsOfWx(ch, W.useWx).reduce((s, c) => s + c.w, 0);
  add(6, '用神须在局有字或有根', usePower >= 1,
    usePower >= 1 ? `用神 ${W.useWx} 在局 ${r2(usePower)} 分`
      : (usePower === 0 ? `用神 ${W.useWx} 局中全无——属「虚用」，须注明「待运引出」`
        : `用神 ${W.useWx} 仅有 ${r2(usePower)} 分（余气根／力薄）——须注明「须运年补根」`),
    '用而无字，则格悬空（此条为「警告」，不是「错」）', '软');

  /* 用神被合被冲 */
  const nodes = ch.map((q, i) => ({ label: POS[i][0], zhi: q.zhi, gan: q.gan, i }));
  const rel = P.relations(nodes);
  const gr = P.ganRelations(nodes.map(n => ({ label: POS[n.i] + '干', gan: n.gan })));
  const useZi = charsOfWx(ch, W.useWx).map(c => c.zi);
  const useGan = useZi.filter(z => '甲乙丙丁戊己庚辛壬癸'.includes(z));
  const heChong = [];
  useGan.forEach(g0 => {
    gr.合.filter(x => x.includes(g0)).forEach(x => heChong.push('干合：' + x));
    gr.冲.filter(x => x.includes(g0)).forEach(x => heChong.push('干冲：' + x));
  });
  add(7, '用神不受合冲（或已注明救应）', heChong.length === 0,
    heChong.length ? `用神之干受制：${heChong.join('；')}——须写「用神受伤，救应在某字」` : '用神之干无合无冲',
    '《子平真诠·论刑冲会合解法》「喜用被冲，则非美事」', '软');

  /* 从格门槛 */
  const hasOther = wx => charsOfWx(ch, wx).some(c => !(c.where === '日柱干'));
  const ji = A.F.weak && !hasOther(GAN_WX[day]) && !hasOther(shengMe(GAN_WX[day]));
  const zhuan = A.F.strong && ![woKe(GAN_WX[day]), keMe(GAN_WX[day]), woSheng(GAN_WX[day])].some(hasOther) && v2Strong(ch);
  add(8, '从格／专旺须四判据齐备', !(ji || zhuan),
    (ji || zhuan) ? `疑似${ji ? '从格（弱极）' : '专旺（旺极）'}——须逐条核四判据：月令有无微根／阳干从气阴干从势／是否纯粹／化气是否见辰` : '常法可断，不必走外格',
    '《子平真诠·论外格用舍》；《滴天髓·衰旺》「弱之极者，宜克而不宜生」', '软');

  /* 调候与扶抑的分歧是否已裁决（归一表必写取舍；此处只核「有没有裁」，不核裁得对不对） */
  const hDiff = A.H.pickWx && A.H.pickWx !== W.useWx;
  add(9, '调候与扶抑的分歧已裁决', !hDiff || !!A.finalWx,
    hDiff ? `调候取 ${A.H.pickWx}、扶抑取 ${W.useWx}——归一表已裁：主用 ${A.finalWx}，另一门降为辅；**报告须照抄此裁决，不许两说并列**`
      : '两门同字或无冲突',
    '《子平真诠·论用神配气候得失》「必须参合气候」——是参合，不是取代', '软');
  add(10, '相神／用神／喜神均已标门', true, '五档表已逐档标门（调候／格局／扶抑）', 'SKILL.md〈相神门类纪律〉第 1 条');

  out.push('  # | 校验项 | 结果 | 说明');
  res.forEach(x => out.push(`  ${x.no} | ${x.name} | ${x.ok ? '✔ 通过' : '✘ **不通过**'} | ${x.msg}`));
  const fails = res.filter(x => !x.ok);
  const hard = fails.filter(x => x.lv === '硬'), soft = fails.filter(x => x.lv === '软');
  out.push('');
  if (hard.length) {
    out.push(`  → **${hard.length} 项硬性不通过**（经典上不可能成立，必是判错）。按纪律：不得交稿，须回对应步骤重判——`);
    hard.forEach(f => out.push(`     · 第 ${f.no} 查「${f.name}」：${f.cite}`));
  } else if (soft.length) {
    out.push(`  → 无硬性错误；**${soft.length} 项警告**（不是判错，是「须在报告里写明的情形」）：`);
    soft.forEach(f => out.push(`     · 第 ${f.no} 查「${f.name}」：${f.msg}`));
    out.push('     处理办法：把该情形写进报告（如「用神局中无字，待运引出」），**不许隐去不提**。');
  } else {
    out.push('  → 十查全过：用神、相神、喜忌之间无经典上不可能成立的组合。');
  }
  out.push('  ⚠ 十查是**下限**，不是「验算通过即正确」。它只能排除自相矛盾，不能替代对经典的判断；');
  out.push('    **「十查全过」不得作为结论正确的凭据**，须与下面的存疑项一并交付。');

  /* ⚠ R14（v1.9.1）：十查是下限，**全过反而不正常**。
     一条永远通过的检查等于没查——故本节必附「存疑项」，逐条给出「若此条不成立会怎样」。
     疑项由可量条件生成，不靠模型自省；条数为 0 时脚本自报异常。 */
  const yx = [];
  const useChars2 = charsOfWx(ch, W.useWx);
  if (useChars2.length && !useChars2.some(x => x.kind === '透干'))
    yx.push(['用神藏而不透', `用神 ${W.useWx} 只在地支（${useChars2.map(x => x.where + x.zi).join('、')}），未透天干`,
      '藏支者须待运引；**不可写成「用神已到位」**，未引之年其力只算三四成']);
  const xMain = Array.isArray(W.xiang) ? W.xiang[0] : W.xiang;
  if (xMain && xMain.zi && GAN_WX[xMain.zi] === W.useWx)
    yx.push(['相神与用神同五行', `相神 ${xMain.zi} 与用神 ${W.useWx} 同气`,
      '两门所指不同（一为生身、一为成格），**须分别标门**；并作一谈，读者会以为多了一味药']);
  const LR2 = WS.luRen(ch);
  if (!LR2.hasLuRen)
    yx.push(['日主无禄无刃', `日主 ${LR2.day} 之禄在 ${LR2.lu}（局中无），阴干亦无刃可凭`,
      '比劫帮身**无凭**：纵行比劫之运，其力亦只七成；不可把「帮」当作「生」来许愿']);
  const bingChars = charsOfWx(ch, W.bing[2]).filter(x => x.kind === '透干');
  if (bingChars.length)
    yx.push(['病根透干', `病神 ${W.bing[2]} 透于天干（${bingChars.map(x => x.zi).join('、')}）`,
      '透干则应速而势显；地支纵有救应，也压不住天干之病，病根当令之年须格外保守']);
  if (W.useWx && useTouchedByHe(ch, W.useWx))
    yx.push(['用神逢合', `用神 ${W.useWx} 之支在局中逢合`, '合而不化则用神受绊，该十年之力打折；须写明是「合」还是「合化」']);

  if (yx.length) {
    out.push('');
    out.push('  —— 存疑项（**必写进报告**，不许省略；这是本次推演最脆的几处）——');
    yx.slice(0, 4).forEach((y, i) => out.push(`  ${i + 1}. 【${y[0]}】${y[1]}　→ 若此条不成立：${y[2]}`));
  } else {
    out.push('');
    out.push('  ⚠ 存疑项为 0——**这不正常**。任何一张盘都有一两处判据处于边缘；');
    out.push('    存疑为 0，多半是「照着结论倒推」而非「照判据推出来」，须回退重判。');
  }
  return out.join('\n');
}

/* 用神之支是否在局中逢六合（供「存疑项」判据） */
function useTouchedByHe(ch, useWx) {
  try {
    const P = require('./paipan.js');
    const zhi = ch.map(x => x.zhi);
    const useZhi = charsOfWx(ch, useWx).filter(x => String(x.where).includes('支')).map(x => x.zi);
    const HE = { 子: '丑', 丑: '子', 寅: '亥', 亥: '寅', 卯: '戌', 戌: '卯', 辰: '酉', 酉: '辰', 巳: '申', 申: '巳', 午: '未', 未: '午' };
    return useZhi.some(z => HE[z] && zhi.includes(HE[z]));
  } catch (e) { return false; }
}

/* ---------- CLI ---------- */
function main() {
  const a = process.argv.slice(2);
  const cmd = a[0], chartStr = a[1], dt = a[2] || null;
  if (!chartStr) {
    console.log('用法：node yongshen.js all|fuyi|tongguan|tiaohou|bingyao|geju|guayi|wudang|check "<四柱>" ["<生辰 YYYY-MM-DD HH:MM>"]');
    return;
  }
  const ch = GJ.parseChart(chartStr);
  const blocks = {
    fuyi: () => fuyi(ch).text,
    tongguan: () => tongguan(ch).text,
    tiaohou: () => tiaohou(ch).text,
    bingyao: () => bingyao(ch).text,
    geju: () => gejuPart(ch, dt).text,
    guayi: () => guayi(ch, dt).text,
    wudang: () => wudang(ch, dt).text,
    check: () => check(ch, dt)
  };
  if (cmd === 'all') {
    console.log('四柱：' + chartStr + (dt ? '　生辰：' + dt : ''));
    ['fuyi', 'tongguan', 'tiaohou', 'bingyao', 'geju', 'guayi', 'wudang'].forEach(k => console.log('\n' + blocks[k]()));
    console.log('\n' + blocks.check());
  } else if (blocks[cmd]) console.log(blocks[cmd]());
  else console.log('未知子命令：' + cmd);
}
module.exports = { power, party, charsOfWx, wxName, wxOf, fuyi, tongguan, tiaohou, bingyao, gejuPart, guayi, wudang, check };
if (require.main === module) main();

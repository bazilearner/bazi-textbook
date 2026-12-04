#!/usr/bin/env node
/**
 * wangshuai.js —— 教学式「定旺衰」推导器（只 require 本目录 paipan.js）
 *
 * 解决什么问题：判日主强弱，坊间多是「一看就知道」，于是**过程写不出来**。
 * 教学式报告要求「日主旺衰怎么一项项数」——即古法的四问：
 *   ① 得令否（月令） ② 得地否（通根） ③ 得生否（印） ④ 得助否（比劫）
 * 再减去「克泄耗」三方。本脚本把这四问**逐项落成可复算的表**，并另给一份
 * 声明了口径的**力量计分**（同类 vs 异类），供报告直接引用。
 *
 * 用法：
 *   node wangshuai.js all   "庚午 辛巳 庚辰 癸未"
 *   node wangshuai.js all   "庚午 辛巳 庚辰 癸未" "1990-05-15 14:20"    # 加生辰可算「节气后第几日」与司令分野
 *   node wangshuai.js deling|dedi|desheng|dezhu|kexie|score|summary "<四柱>" ["<生辰>"]
 *   node wangshuai.js bazi  "<四柱>"        # 另给「八字本体」口径（干1/支本气1，最能看偏枯）
 *
 * 注：命令中的四柱与生辰均为**演示数据（虚构）**，不得换成真实命主资料。
 *     （见 SKILL.md 开头〈第一条维护纪律〉）
 */
const P = require('./paipan.js');

const GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const GAN_WX = P.GAN_WX;
const ZHI_HIDE = P.ZHI_HIDE;
const POS = ['年柱', '月柱', '日柱', '时柱'];
const SHENG = { 木: '火', 火: '土', 土: '金', 金: '水', 水: '木' };
const KE = { 木: '土', 土: '水', 水: '火', 火: '金', 金: '木' };


const WX_ORDER = ['木', '火', '土', '金', '水'];

/* 日主之禄 / 刃 / 墓（墓取五行之墓） */
const LU = { 甲: '寅', 乙: '卯', 丙: '巳', 丁: '午', 戊: '巳', 己: '午', 庚: '申', 辛: '酉', 壬: '亥', 癸: '子' };
const REN = { 甲: '卯', 丙: '午', 戊: '午', 庚: '酉', 壬: '子' };  // 阴干无刃（流派不一，只列不判）
const MU = { 木: '未', 火: '戌', 土: '戌', 金: '丑', 水: '辰' };

/* 禄刃核验：身弱用比劫者，须先问「比劫帮身有无凭据」。
   帮是借力，须自身先有立足之地——故以日主之禄、之刃（阳干）为凭。
   阴干无刃（流派不一），故阴干日主只剩「禄」一处可凭。 */
function luRen(ch) {
  const day = ch[2].gan;
  const zhiArr = ch.map(x => x.zhi);
  const lu = LU[day], ren = REN[day] || null;
  return {
    day, lu, luIn: zhiArr.includes(lu),
    ren, renIn: ren ? zhiArr.includes(ren) : false,
    hasLuRen: zhiArr.includes(lu) || (ren ? zhiArr.includes(ren) : false),
    yinGan: !ren,
  };
}

function parseChart(s) {
  const p = String(s).replace(/[,，、]/g, ' ').split(/\s+/).filter(Boolean);
  if (p.length !== 4) throw new Error('四柱格式应为「年柱 月柱 日柱 时柱」');
  return p.map(x => {
    if (x.length !== 2 || GAN.indexOf(x[0]) < 0 || ZHI.indexOf(x[1]) < 0) throw new Error('非法柱：' + x);
    return { gan: x[0], zhi: x[1] };
  });
}
const classOf = ss => (ss === '比肩' || ss === '劫财' || ss === '正印' || ss === '偏印' || ss === '日主')
  ? '同类' : '异类';

/* ---------- 月令与司令 ---------- */
function monthLing(ch, dt) {
  const day = ch[2].gan, monthZhi = ch[1].zhi;
  const dayWx = GAN_WX[day], mWx = GAN_WX[ZHI_HIDE[monthZhi][0]];
  const out = [];
  out.push('── 月令与司令 ──');
  out.push(`  日主：${day}（${dayWx}，${GAN.indexOf(day) % 2 === 0 ? '阳' : '阴'}干）　月支：${monthZhi}　月令五行：${mWx}`);
  // 节气日
  let jieTxt = '（未提供生辰，只按月支本气论司令）';
  let renyuanNow = null, dayIdx = null;
  if (dt) {
    // 一律调 paipan.js 的 renYuan()——节气查表只此一处实现（曾因重复实现而算错司令）
    const RY = P.renYuan(dt, monthZhi);
    if (RY) {
      renyuanNow = RY.gan; dayIdx = RY.day;
      jieTxt = `距上一节「${RY.jie}」（${RY.jieTime}）→ 生于节后第 ${RY.day} 日`;
    } else {
      jieTxt = '（节气查询失败：请核对生辰格式「YYYY-MM-DD HH:MM」）';
    }
  }
  out.push(`  ${jieTxt}`);
  const segs = P.RENYUAN[monthZhi].map(([g, n]) => `${g}(${n}日)`).join(' → ');
  out.push(`  分野表（${monthZhi}月）：${segs}`);
  if (renyuanNow) {
    out.push(`  → 当值人元（司令）：**${renyuanNow}（${GAN_WX[renyuanNow]}，${P.shiShen(day, renyuanNow)}）**` +
      `　→ 取格当以此字为主看`);
  } else {
    out.push(`  → 未提供生辰：一律以月支本气「${ZHI_HIDE[monthZhi][0]}（${P.shiShen(day, ZHI_HIDE[monthZhi][0])}）」为司令论`);
  }
  out.push(`  月支藏干逐字：` + ZHI_HIDE[monthZhi].map((h, i) =>
    `${h}(${i === 0 ? '本气' : i === 1 ? '中气' : '余气'}·${P.shiShen(day, h)})`).join('　'));
  return out.join('\n');
}

/* ---------- 一、得令 ---------- */
function deling(ch, dt) {
  const day = ch[2].gan, monthZhi = ch[1].zhi;
  const dayWx = GAN_WX[day], mWx = GAN_WX[ZHI_HIDE[monthZhi][0]];
  const st = P.wangXiang(mWx);
  const self = st[dayWx];
  const out = ['── ① 得令（月令为纲：一月之令当一季之气）──'];
  out.push(`  月令五行 ${mWx} 为「我」时：` + WX_ORDER.map(w => `${w}${st[w]}`).join('　'));
  out.push(`  日主 ${day}（${dayWx}）在 ${monthZhi} 月处「${self}」`);
  const lvl = (self === '旺' || self === '相') ? '得令' : (self === '休' ? '失令（休，略有余气）' : '失令（' + self + '）');
  out.push(`  → 得令判定：**${lvl}**`);
  const why = {
    旺: '日主五行即当令之行，气最盛',
    相: '月令生我，气得生扶，亦作得令',
    休: '我生月令，泄气之地，属失令',
    囚: '我克月令（一说克令者囚），受制，属失令',
    死: '月令克我，受克最重，属失令'
  }[self];
  out.push(`  依据：${why}`);
  // 司令分野若与日主同类，另作说明
  if (dt) {
    const RY = P.renYuan(dt, monthZhi);
    const ry = RY ? RY.gan : null;
    if (ry) {
      const rel = P.shiShen(day, ry);
      out.push(`  司令加成：月令当值人元为 ${ry}（${rel}）——` +
        (classOf(rel) === '同类'
          ? `与日主同类，故**虽月支本气不为我用，当值人元仍帮我**，此即「得令为体、司令为用」之分`
          : `非日主同类，帮身之力须另从通根与印比处找`));
    }
  }
  return out.join('\n');
}

/* ---------- 二、得地（通根） ---------- */
function dedi(ch) {
  const day = ch[2].gan, dayWx = GAN_WX[day];
  const out = ['── ② 得地（通根：日主五行在地支有无落脚的根）──'];
  out.push('  柱 | 地支 | 藏干（十神） | 日主同类之根 | 根的力量');
  const tally = { 本气: [], 中气: [], 余气: [] };
  const yinRoots = [];
  ch.forEach((p, i) => {
    const rels = ZHI_HIDE[p.zhi].map(h => h + '(' + P.shiShen(day, h) + ')');
    const roots = [];
    ZHI_HIDE[p.zhi].forEach((h, k) => {
      if (GAN_WX[h] === dayWx) {
        const typ = k === 0 ? '本气' : k === 1 ? '中气' : '余气';
        roots.push(h + '·' + typ);
        tally[typ].push(POS[i] + h);
      }
      if (P.shiShen(day, h) === '正印' || P.shiShen(day, h) === '偏印') {
        yinRoots.push(POS[i] + p.zhi + '藏' + h + '(' + (k === 0 ? '本气' : k === 1 ? '中气' : '余气') + ')');
      }
    });
    out.push(`  ${POS[i][0]} | ${p.zhi} | ${rels.join(' ')} | ${roots.length ? roots.join('、') : '—'} | ` +
      (roots.length ? (roots.some(r => r.includes('本气')) ? '有力' : '偏轻') : '无'));
  });
  out.push(`  → 通根合计：本气根 ${tally.本气.length ? tally.本气.join('、') : '无'}` +
    `；中气根 ${tally.中气.length ? tally.中气.join('、') : '无'}` +
    `；余气根 ${tally.余气.length ? tally.余气.join('、') : '无'}`);
  const zhiArr = ch.map(p => p.zhi);
  out.push(`  → 禄位 ${LU[day]}（命局${zhiArr.includes(LU[day]) ? '有' : '无'}）` +
    `　刃位 ${REN[day] || '（阴干不列）'}（命局${REN[day] ? (zhiArr.includes(REN[day]) ? '有' : '无') : '—'}）` +
    `　日主${dayWx}之墓 ${MU[dayWx]}（命局${zhiArr.includes(MU[dayWx]) ? '有（墓库根，气藏而不显）' : '无'}）`);
  const judge = tally.本气.length ? '得地（有本气根，根深能任财官）'
    : (tally.中气.length || tally.余气.length) ? '得地而根浅（只有中／余气根，遇冲泄即拔）'
      : '失地（四支无日主同类之根）';
  out.push(`  → 得地判定：**${judge}**`);
  if (yinRoots.length) out.push(`  → 另记（供「得生」用）：印星之根 ${yinRoots.join('、')}`);
  return out.join('\n');
}

/* ---------- 三、得生（印） ---------- */
function desheng(ch) {
  const day = ch[2].gan;
  const out = ['── ③ 得生（印星：生我者为源）──'];
  out.push('  位置 | 干支 | 天干十神 | 印星落点与力量');
  // 注意：变量名一律 ASCII —— JS 会把 `let 透` 解析成标识符 `let透`（见 SKILL.md 已知坑）
  let touN = 0, benN = 0, midN = 0;
  ch.forEach((p, i) => {
    const gs = i === 2 ? '日主' : P.shiShen(day, p.gan);
    const pts = [];
    if (i !== 2 && (gs === '正印' || gs === '偏印')) { pts.push(`天干透${gs}（力显）`); touN++; }
    ZHI_HIDE[p.zhi].forEach((h, k) => {
      const s = P.shiShen(day, h);
      if (s === '正印' || s === '偏印') {
        const t = k === 0 ? '本气' : k === 1 ? '中气' : '余气';
        pts.push(`${p.zhi}藏${h}（${s}·${t}）`);
        if (k === 0) benN++; else midN++;
      }
    });
    out.push(`  ${POS[i]} | ${p.gan}${p.zhi} | ${gs} | ${pts.length ? pts.join('；') : '—'}`);
  });
  out.push(`  → 印星合计：透干 ${touN} 处、地支本气根 ${benN} 处、中／余气 ${midN} 处`);
  const judge = touN ? '得生有力（印透天干，源有显路）'
    : benN ? '得生（印居地支本气，源厚而不显）'
      : midN ? '得生而力薄（印藏中／余气，须运年引出）'
        : '无生（全局无印，日主无源）';
  out.push(`  → 得生判定：**${judge}**`);
  out.push('  注：印为「源」而非「力」。源厚者不惧克泄，源薄者虽得体而无根；' +
    '又须看印是否被财坏、被合去（属「格局成败」一节的事）。');
  return out.join('\n');
}

/* ---------- 四、得助（比劫） ---------- */
function dezhu(ch) {
  const day = ch[2].gan;
  const out = ['── ④ 得助（比劫：同我者为助）──'];
  out.push('  位置 | 干支 | 天干十神 | 比劫落点与力量');
  // 三个层次分开记：透干 / 支中有比劫（含中气余气）/ 其中属本气者。
  // ⚠ 判定必须看「支中有无比劫」（藏支即算得助，只是「力藏」），
  //   不能只看本气根——否则 ④ 段判「无助」而 ⑦ 汇总判「得助」，同一份输出里自相矛盾。
  const touArr = [], hideArr = [], rootArr = [];
  ch.forEach((p, i) => {
    const gs = i === 2 ? '日主' : P.shiShen(day, p.gan);
    const pts = [];
    if (i !== 2 && (gs === '比肩' || gs === '劫财')) { pts.push(`天干透${gs}（力显）`); touArr.push(POS[i] + p.gan); }
    ZHI_HIDE[p.zhi].forEach((h, k) => {
      const s = P.shiShen(day, h);
      if (s === '比肩' || s === '劫财') {
        const t = k === 0 ? '本气' : k === 1 ? '中气' : '余气';
        pts.push(`${p.zhi}藏${h}（${s}·${t}）`);
        hideArr.push(POS[i] + p.zhi + h);
        if (k === 0) rootArr.push(POS[i] + p.zhi + h);
      }
    });
    out.push(`  ${POS[i]} | ${p.gan}${p.zhi} | ${gs} | ${pts.length ? pts.join('；') : '—'}`);
  });
  out.push(`  → 比劫合计：透干 ${touArr.length ? touArr.join('、') : '无'}；` +
    `支中比劫 ${hideArr.length ? hideArr.join('、') : '无'}` +
    `（其中本气根 ${rootArr.length ? rootArr.join('、') : '无'}）`);
  const judge = touArr.length ? '得助（比劫透干，可分担财官）'
    : hideArr.length ? '得助（比劫居支，力藏）' : '无助（无反手相帮之神）';
  out.push(`  → 得助判定：**${judge}**`);
  out.push('  注（精微规则，见 judgment-core.md 第十节规则 2）：阴干日主的比肩力弱于劫财；' +
    '且**比肩与日主同类，不取为相神**——相神须是日主之外的独立得力之字。');
  return out.join('\n');
}

/* ---------- 五、克泄耗 ---------- */
function kexie(ch) {
  const day = ch[2].gan;
  const out = ['── ⑤ 克泄耗（异类三方，即耗身之力）──'];
  const bucket = { '克我·官杀': [], '我生·食伤': [], '我克·财': [] };
  ch.forEach((p, i) => {
    const gs = i === 2 ? '日主' : P.shiShen(day, p.gan);
    const put = (s, tag) => {
      const k = (s === '正官' || s === '七杀') ? '克我·官杀' : (s === '食神' || s === '伤官') ? '我生·食伤'
        : (s === '正财' || s === '偏财') ? '我克·财' : null;
      if (k) bucket[k].push(tag + s);
    };
    if (i !== 2) put(gs, POS[i][0] + '干' + p.gan + '·');
    ZHI_HIDE[p.zhi].forEach((h, k) => put(P.shiShen(day, h), POS[i][0] + '支' + p.zhi + '藏' + h + '·'));
  });
  out.push('  类别 | 落点（含干支与藏干） | 计数');
  Object.keys(bucket).forEach(k => out.push(`  ${k} | ${bucket[k].length ? bucket[k].join('　') : '无'} | ${bucket[k].length}`));
  return out.join('\n');
}

/* ---------- 六、局力（三会／三合／半合／拱／冲／六合） ----------
   ⚠ 这一节是 v1.8.0 补的，起因是一次实测：
   四柱「庚午 辛巳 庚辰 癸未」，年月时三支恰成「巳午未三会火方」（官杀成方），
   而旧版计分只看单字不看成局，算出「同类 56%＝身强倾向」，
   于是取用神时把伤官（水）当用神、把比劫印星当忌神——**方向整反**。
   《滴天髓·方局》：「方是方兮局是局，方要得方莫混局」——三会成方之力，
   大于三支各自单论之和；成局则局中杂气受制，单字之根不可再按原分计。
   故强弱必须先看「局」，再看「字」：**局力优先于零散之数**。            */
function juli(ch) {
  const zhi = ch.map(p => p.zhi);
  const day = ch[2].gan, dayWx = GAN_WX[day];
  const items = [];          // { kind, name, wx, force, note }
  const add = (kind, name, wx, force, note) => items.push({ kind, name, wx, force, note: note || '' });

  /* 三会（方）：三支全 → 2.0；只两支 → 0.5（会方不全，只助其势，不作成局） */
  P.SANHUI.forEach(s => {
    const have = s.z.filter(z => zhi.includes(z));
    if (have.length === 3) add('三会成方', `${s.z.join('')}三会${s.w}方`, s.w, 2.0,
      '三支全见，力最大；局中杂气受制');
    else if (have.length === 2) add('会方不全', `${have.join('')}（${s.z.join('')}之两字）`, s.w, 0.5,
      '缺一支，未成方，只助势');
  });
  /* 三合（局）：三支全 → 1.5；两支含中神（半合）→ 0.75；两支缺中神（拱）→ 0.25 */
  P.SANHE.forEach(s => {
    const have = s.z.filter(z => zhi.includes(z));
    if (have.length === 3) add('三合成局', `${s.z.join('')}三合${s.w}局`, s.w, 1.5,
      '三支全见；中神得地，化气最专');
    else if (have.length === 2) {
      if (have.includes(s.z[1])) add('半合', `${have.join('')}半合${s.w}`, s.w, 0.75, `含中神${s.z[1]}，力可用`);
      else add('拱合', `${have.join('')}拱${s.z[1]}`, s.w, 0.25, '虚拱，中神不在局，力薄，须运年填实');
    }
  });
  /* 六冲：被冲之支，本气之根摇动，该支本气分减半（月支受冲加倍计其失） */
  ch.forEach((p, i) => {
    const hit = ch.some((q, j) => j !== i && P.CHONG.some(c => mk(c[0], c[1]) === mk(p.zhi, q.zhi)));
    if (hit) {
      const ss = P.shiShen(day, ZHI_HIDE[p.zhi][0]);
      const lose = 0.5 * (i === 1 ? 2 : 1);
      add('冲拔', `${POS[i][0]}支${p.zhi}受冲`, GAN_WX[ZHI_HIDE[p.zhi][0]], -lose,
        `本气${ZHI_HIDE[p.zhi][0]}（${ss}）之根摇动，减半${i === 1 ? '；月支受冲，加倍计失' : ''}`);
    }
  });
  /* 六合：合则羁绊，该支本气减三成（不取「合化」，化气须化神得令，另在格局门判）
     ⚠ 例外：两支同属一个已成之三会／三合局者，不另计羁绊——「合」与「会同向」，不是牵制。
     实测踩过：午未既六合又同属巳午未火方，若两头都扣分，火局反被削弱，与「三会力最大」自相矛盾。 */
  const chengSets = [];
  P.SANHUI.forEach(s => { if (s.z.every(z => zhi.includes(z))) chengSets.push(s.z); });
  P.SANHE.forEach(s => { if (s.z.every(z => zhi.includes(z))) chengSets.push(s.z); });
  ch.forEach((p, i) => {
    const partner = ch.find((q, j) => j !== i && P.HE6.some(c => mk(c[0], c[1]) === mk(p.zhi, q.zhi)));
    if (!partner) return;
    if (chengSets.some(s => s.includes(p.zhi) && s.includes(partner.zhi))) return;   // 同局不另计
    const ss = P.shiShen(day, ZHI_HIDE[p.zhi][0]);
    const lose = 0.3 * (i === 1 ? 2 : 1);
    add('合绊', `${POS[i][0]}支${p.zhi}逢合`, GAN_WX[ZHI_HIDE[p.zhi][0]], -lose,
      `本气${ZHI_HIDE[p.zhi][0]}（${ss}）被羁绊，减三成；合化与否另判`);
  });

  /* 归属：该五行与日主同类（比劫＝同五行；印＝生我）则计入同类，否则异类 */
  let same = 0, diff = 0;
  items.forEach(it => {
    const isSame = (it.wx === dayWx) || (SHENG[it.wx] === dayWx);
    it.cls = isSame ? '同类' : '异类';
    if (isSame) same += it.force; else diff += it.force;
  });
  const cheng = items.some(it => it.kind === '三会成方' || it.kind === '三合成局');
  return { items, same, diff, cheng };
}
const mk = (a, b) => [a, b].sort().join('');

/* ---------- 六之一、力量计分（口径声明） ---------- */
function scoreData(ch) {
  const day = ch[2].gan;
  const items = [];
  const add = (zi, pos, base, ling) => items.push({ zi, pos, ss: P.shiShen(day, zi), base, ling });
  ch.forEach((p, i) => {
    if (i !== 2) add(p.gan, POS[i] + '天干', 1, false);
    ZHI_HIDE[p.zhi].forEach((h, k) => {
      add(h, POS[i] + p.zhi + (k === 0 ? '本气' : k === 1 ? '中气' : '余气'),
        k === 0 ? 1 : k === 1 ? 0.5 : 0.25, i === 1);
    });
  });
  items.push({ zi: day, pos: '日干本体', ss: '日主', base: 1, ling: false, self: true });
  let same = 0, diff = 0;
  items.forEach(it => {
    it.score = it.base * (it.ling ? 2 : 1);
    if (classOf(it.ss) === '同类') same += it.score; else diff += it.score;
  });
  const ju = juli(ch);
  const tot = same + diff, tot2 = tot + ju.same + ju.diff;
  const pct = tot ? (same / tot * 100) : 0;
  const pct2 = tot2 ? ((same + ju.same) / tot2 * 100) : 0;
  return { items, same, diff, tot, pct, ju, pct2 };
}

function score(ch) {
  const d = scoreData(ch);
  const out = ['── ⑥ 力量计分（口径声明，可逐项复算）──'];
  out.push('  口径：天干（年／月／时）各 1 分；日干本体 1 分（计入同类，以示自带的「一分」）；' +
    '地支本气 1 分、中气 0.5 分、余气 0.25 分；**月支各项再乘 2**（月令司权，一月之令当一季之气）。');
  out.push('  序 | 字 | 位置 | 十神 | 基础分 | 月令加权 | 得分 | 归类');
  d.items.forEach((it, i) => {
    out.push(`  ${i + 1} | ${it.zi} | ${it.pos} | ${it.ss} | ${it.base} | ${it.ling ? '×2' : '—'} | ${r(it.score)} | ${classOf(it.ss)}`);
  });
  out.push(`  → 同类合计（比劫＋印）**${r(d.same)}** 分；异类合计（财＋官杀＋食伤）**${r(d.diff)}** 分；总计 ${r(d.tot)}`);
  out.push(`  → 同类占比（单字口径）**${d.pct.toFixed(1)}%**`);
  const judge = d.pct >= 55 ? '身强倾向' : d.pct >= 45 ? '中和倾向' : '身弱倾向';
  out.push(`  → 判定线（本技能口径）：≥55% 身强倾向；45%—55% 中和倾向；<45% 身弱倾向　→ **${judge}**`);
  out.push('  ⚠ 计分只是**辅助**，不是结论。它给出的是一个可核的数字；' +
    '真正的判定必须与「得令／得地／得生／得助」四问合看——' +
    '尤其三种情形必须以四问与「局」为准：① **得令且得地**而计分不足的（月令之权大于零散之数）；' +
    '② 计分虽高而**全无本气根**的（无根之扶，虚而不实）；' +
    '③ **三会／三合成局**的（局力大于单字之和，见⑥之二）。');
  return out.join('\n');
}
const r = x => Math.round(x * 100) / 100;

/* ---------- 六之二、局力修正 ---------- */
function juliText(ch) {
  const d = scoreData(ch);
  const out = ['── ⑥之二 局力修正（成局之力，逐项可复算）──'];
  out.push('  口径：三会成方 ＋2.0；三合成局 ＋1.5；半合 ＋0.75；拱（虚拱）＋0.25；' +
    '会方／三合只两支的「不全」＋0.5；受冲之支本气 －0.5（月支加倍）；逢六合之支本气 －0.3（月支加倍）。' +
    '加减分**只加在「局」所成之五行**，不重复计单字。');
  if (!d.ju.items.length) {
    out.push('  → 命局无成局、无冲无合：局力为 0，单字口径即最终口径。');
  } else {
    out.push('  局 | 类型 | 五行 | 归属 | 加减分 | 说明');
    d.ju.items.forEach(it => out.push(`  ${it.name} | ${it.kind} | ${it.wx} | ${it.cls} | ${it.force > 0 ? '+' : ''}${r(it.force)} | ${it.note}`));
    out.push(`  → 局力合计：同类 ${d.ju.same >= 0 ? '+' : ''}${r(d.ju.same)}　异类 ${d.ju.diff >= 0 ? '+' : ''}${r(d.ju.diff)}`);
    out.push(`  → 修正后：同类 **${r(d.same + d.ju.same)}** ／ 异类 **${r(d.diff + d.ju.diff)}** → 占比 **${d.pct2.toFixed(1)}%**` +
      `（单字口径 ${d.pct.toFixed(1)}%，差 ${(d.pct2 - d.pct >= 0 ? '+' : '') + (d.pct2 - d.pct).toFixed(1)} 个百分点）`);
    if (d.ju.cheng) out.push('  ⚠ **有局成（三会／三合）**：局力优先于零散之数——' +
      '局成之党，其力按整局论；局中被化之支的杂气不可再按原分作根（《滴天髓·方局》「方要得方莫混局」）。');
    else out.push('  → 无三会／三合全成，只有半合、拱、冲、合之加减：仍以单字口径为主，局力作修正。');
  }
  return out.join('\n');
}

/* ---------- 七、四问汇总 ---------- */
function verdict(ch) {
  const day = ch[2].gan, dayWx = GAN_WX[day];
  const monthZhi = ch[1].zhi, mWx = GAN_WX[ZHI_HIDE[monthZhi][0]];
  const self = P.wangXiang(mWx)[dayWx];
  let rootBen = false, rootMid = false;
  ch.forEach(p => ZHI_HIDE[p.zhi].forEach((h, k) => {
    if (GAN_WX[h] === dayWx) { if (k === 0) rootBen = true; else rootMid = true; }
  }));
  let hasYin = false, hasYinTou = false, hasBi = false, hasBiTou = false;
  ch.forEach((p, i) => {
    if (i !== 2) {
      const s = P.shiShen(day, p.gan);
      if (s === '正印' || s === '偏印') hasYinTou = true;
      if (s === '比肩' || s === '劫财') hasBiTou = true;
    }
    ZHI_HIDE[p.zhi].forEach(h => {
      const s = P.shiShen(day, h);
      if (s === '正印' || s === '偏印') hasYin = true;
      if (s === '比肩' || s === '劫财') hasBi = true;
    });
  });
  const a1 = (self === '旺' || self === '相') ? '得令' : `失令（${self}）`;
  const a2 = rootBen ? '得地（本气根）' : rootMid ? '得地而根浅' : '失地（无同类之根）';
  const a3 = hasYinTou ? '得生（印透干）' : hasYin ? '得生（印藏支）' : '无生';
  const a4 = hasBiTou ? '得助（比劫透干）' : hasBi ? '得助（比劫藏支）' : '无助';
  const good = [a1.startsWith('得令'), rootBen || rootMid, hasYin || hasYinTou, hasBi || hasBiTou].filter(Boolean).length;
  const delingOK = (self === '旺' || self === '相');
  const d = scoreData(ch);
  const pctBase = d.pct, pct = d.pct2;
  const chengItem = d.ju.items.find(it => it.kind === '三会成方' || it.kind === '三合成局');
  const juMargin = d.ju.same - d.ju.diff;
  const pctJudge = pct >= 55 ? '身强倾向' : pct >= 45 ? '中和倾向' : '身弱倾向';
  const pctDir = pctJudge.includes('强') ? '强' : pctJudge.includes('弱') ? '弱' : '中';
  let concl, conclDir, why;
  if (chengItem && juMargin <= -1.5) {
    concl = '**身弱（局成而异党得势）**'; conclDir = '弱';
    why = `命局成「${chengItem.name}」，局属异党（${chengItem.wx}）——局力大于零散之数：` +
      '纵天干另有比印，未成局者不足恃；局中被化之支，其杂气亦不可再按原分作根';
  } else if (chengItem && juMargin >= 1.5) {
    concl = '**身强（局成而同类得势）**'; conclDir = '强';
    why = `命局成「${chengItem.name}」，局属同类（${chengItem.wx}）——日主得整局之助，力厚`;
  } else if (delingOK && rootBen) {
    concl = '**身强**'; conclDir = '强';
    why = '得令且得地——月令与根本俱得。月令之权大于零散之数，纵计分不足亦以身强论';
  } else if (!delingOK && !rootBen && !rootMid) {
    concl = '**身弱**'; conclDir = '弱';
    why = '既失令、又无同类之根。纵天干有比印，无根之扶虚而不实';
  } else if (!delingOK && rootMid) {
    if (pct >= 55) { concl = '**中和偏强**'; conclDir = '中'; why = '失令而根浅，然比印成势——宜以调候与格局定用，不宜纯作扶抑'; }
    else { concl = '**身弱倾向**'; conclDir = '弱'; why = '失令、根浅，帮身之力多在天干浮位（无本气根可依）'; }
  } else {
    if (pct < 45) { concl = '**身弱倾向（得令而力不从心）**'; conclDir = '弱'; why = '虽得月令之气，然四支无本气根可依，克泄三方又重，气不落地'; }
    else if (pct >= 55) { concl = '**偏强**'; conclDir = '强'; why = '得令而比印成势，虽无本气根，天干有显路可依'; }
    else { concl = '**中和（强弱之界）**'; conclDir = '中'; why = '得令而根浅，同类与异类相当——须以格局与调候定用，扶抑退居其次'; }
  }
  const consistent = (conclDir === pctDir) || conclDir === '中' || pctDir === '中';
  return { day, dayWx, monthZhi, mWx, self, rootBen, rootMid, hasYin, hasYinTou, hasBi, hasBiTou,
    a1, a2, a3, a4, good, delingOK, d, pctBase, pct, chengItem, juMargin, pctJudge, pctDir,
    concl, conclDir, why, consistent };
}

/* ---------- 口径并排（两把尺子，永不互校）----------
   用户/读者最易在此处混用：同一张盘，说「金四见」还是「金五见」，全看口径。
   故本命令把两套口径一次列全，并写明本气／中气／余气的定义与「不得重复计数」之戒。 */
function kouting(ch) {
  const day = ch[2].gan, dw = GAN_WX[day];
  const out = ['── 口径声明（两把尺子，各有其用，不可相加、不可互校）──'];
  out.push('  共同前提：**地支本气＝该支藏干的第一位**（如寅藏甲丙戊，甲为本气）；');
  out.push('            **中气＝第二位**（丙）；**余气＝第三位**（戊）。无第三位者，只有本气与中气。');
  out.push('            ⚠ 本气已在「地支本气」栏计过一次，**不得在「藏干」栏再计**——重复计是旧稿最常见的硬伤。');

  /* 口径甲：八字本体（四干＋四支本气，各 1 分，共 8 分） */
  const jia = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  ch.forEach(p2 => { jia[GAN_WX[p2.gan]]++; jia[GAN_WX[ZHI_HIDE[p2.zhi][0]]]++; });
  const sameJ = jia[dw] + jia[SHENG[dw]], allJ = 8;
  out.push('');
  out.push('  【口径甲 · 八字本体】四干＋四支本气，各 1 分，合 8 分。用途：看偏枯之形，最直观、不可争。');
  out.push('     ' + WX_ORDER.map(w => `${w} ${jia[w]}`).join('　'));
  out.push(`     → 同类（比劫${jia[dw]}＋印${jia[SHENG[dw]]}）＝${sameJ}／8＝**${(sameJ / allJ * 100).toFixed(1)}%**`);

  /* 口径乙：力量计分（细口径＋局力修正） */
  const v = verdict(ch), sc = scoreData(ch);
  out.push('');
  out.push('  【口径乙 · 力量计分】天干 1／日干本体 1／本气 1／中气 0.5／余气 0.25，**月支各项再乘 2**；');
  out.push('     并作局力修正（三合三会成立者加权，被合被冲者折减）。用途：判强弱之数，可逐项复算。');
  out.push(`     → 单字计分：同类 ${sc.same}／异类 ${sc.diff}，合 ${sc.tot} → **${(sc.same / sc.tot * 100).toFixed(1)}%**`);
  out.push(`     → 局力修正后：**${v.pct.toFixed(1)}%**（判定线 45%／55%）`);

  out.push('');
  out.push('  ⚠ 三条禁令：');
  out.push('     ① **同一份报告里只许用一个口径写百分比**。甲说 37.5%、乙说 54.2%、丙说 48.3%——三个都对，混着写就是错。');
  out.push('     ② 报「某行几见」时须注明是否含藏干：如「金四见（明三藏一）」，不许只写「四见」。');
  out.push('     ③ 两套口径**不可相加、不可互相核对**，也不可用甲去驳乙。');
  return out.join('\n');
}

function summary(ch, dt) {
  const v = verdict(ch);
  const out = ['── ⑦ 四问汇总 ──'];
  out.push('  问 | 答 | 要点');
  out.push(`  ① 得令否 | ${v.a1} | 月支 ${v.monthZhi}（${v.mWx}），日主 ${v.dayWx} 处「${v.self}」`);
  out.push(`  ② 得地否 | ${v.a2} | ` + (v.rootBen ? '有本气根，根深' : v.rootMid ? '仅中／余气根，遇冲泄即拔' : '四支无日主之根'));
  out.push(`  ③ 得生否 | ${v.a3} | ` + (v.hasYinTou ? '印星透干，源有显路' : v.hasYin ? '印居地支，源厚不显' : '全局无印'));
  out.push(`  ④ 得助否 | ${v.a4} | ` + (v.hasBiTou ? '比劫透干，可分担财官' : v.hasBi ? '比劫藏支，力藏' : '无反手相帮'));
  out.push(`  → 四问中「占」${v.good} 项（供参考，不作权重）`);
  out.push('  → 综合：' + v.concl + '　依据：' + v.why);
  out.push(`  → 三法互校：四问占 ${v.good}／4；单字计分 ${v.pctBase.toFixed(1)}%；` +
    `局力修正后 ${v.pct.toFixed(1)}%（${v.pctJudge}）`
    + (v.chengItem
      ? '　→ **有局成，以局为准**；计分与四问只作参照，不可用零散之数去驳已成之局。'
      : v.consistent
        ? '　→ 方向一致（或其一为「中和」），取用可按常法走。'
        : '　⚠ **方向不一致**（四问与计分背离）：此类盘最须小心——'
          + '一律以「**月令＋有无本气根**」为准（已体现在上面的综合结论里），'
          + '并须在报告中写明分歧与取舍理由，**不可只报一个数**。'));
  if (v.chengItem) {
    out.push(`  ⚠ 本盘有局：**${v.chengItem.name}**（局力净差 ${v.juMargin >= 0 ? '+' : ''}${r(v.juMargin)}）。` +
      '凡成局者，取用神时须先问「此局是助我、还是攻我」：助我则顺其势，攻我则须通关或制化——' +
      '见 `yongshen.js` 的「通关门」。');
  }
  out.push('  ⚠ 两条例外（《滴天髓》）：**旺极宜泄不宜克，弱极宜克不宜生**。' +
    '若日主旺极（三合／三会成局而全局无一处克泄），或弱极（全局皆克泄而无一丝印比），' +
    '则不可按常规「扶弱抑强」取用，须走从格／专旺一路——' +
    '此事归「取用神」一节判，本节的强弱只是**常法之强弱**。');
  return out.join('\n');
}

/* ---------- 附：八字本体口径 ---------- */
function bazi(ch) {
  const c = { 木: 0, 火: 0, 土: 0, 金: 0, 水: 0 };
  ch.forEach(p => { c[GAN_WX[p.gan]] += 1; c[GAN_WX[ZHI_HIDE[p.zhi][0]]] += 1; });
  const out = ['── 附：八字本体口径（四干＋四支本气，各 1 分，最能看偏枯）──'];
  out.push('  五行 | 分');
  WX_ORDER.forEach(w => out.push(`  ${w} | ${c[w]}`));
  const arr = WX_ORDER.map(w => [w, c[w]]).sort((a, b) => b[1] - a[1]);
  out.push(`  → 最旺 ${arr[0][0]}${arr[0][1]}；最弱 ${arr[4][0]}${arr[4][1]}` +
    (arr[4][1] === 0 ? `；**全无之行：${WX_ORDER.filter(w => !c[w]).join('、')}**` : ''));
  return out.join('\n');
}

/* ---------- CLI ---------- */
function main() {
  const a = process.argv.slice(2);
  const cmd = a[0], chartStr = a[1];
  if (!chartStr) {
    console.log('用法：node wangshuai.js all|deling|dedi|desheng|dezhu|kexie|score|juli|summary|bazi|kouting "<四柱>" ["<生辰 YYYY-MM-DD HH:MM>"]');
    return;
  }
  const ch = parseChart(chartStr);
  const dt = a[2] || null;
  const blocks = {
    deling: () => deling(ch, dt), dedi: () => dedi(ch), desheng: () => desheng(ch),
    dezhu: () => dezhu(ch), kexie: () => kexie(ch), score: () => score(ch),
    juli: () => juliText(ch),
    summary: () => summary(ch, dt), bazi: () => bazi(ch),
    kouting: () => kouting(ch)
  };
  if (cmd === 'all') {
    console.log('四柱：' + chartStr + (dt ? '　生辰：' + dt : ''));
    console.log('\n' + monthLing(ch, dt));
    ['deling', 'dedi', 'desheng', 'dezhu', 'kexie', 'score', 'juli', 'summary', 'bazi', 'kouting'].forEach(k => {
      console.log('\n' + blocks[k]());
    });
  } else if (blocks[cmd]) console.log(blocks[cmd]());
  else console.log('未知子命令：' + cmd);
}

/* 供 yongshen.js 等调用：本文件是「旺衰」的唯一实现处，别处不要再数一遍 */
module.exports = { LU, REN, MU, luRen, kouting, parseChart, monthLing, deling, dedi, desheng, dezhu, kexie, score, scoreData, juli, juliText, verdict, summary, bazi, classOf };
if (require.main === module) main();

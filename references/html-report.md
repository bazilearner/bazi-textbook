# 出稿路径之二：HTML → PDF（出版级版式）

> 用途：长文报告、需要「好看」的交付（客户要留档、要打印、要转给家人看）。
> 与 `render.py`（reportlab）分工：**render.py 管稳，本条管美**。二者输出都是 A4 中文 PDF，不必都跑。

## 一、什么时候用这一条

| 情形 | 选哪条 |
|---|---|
| 例行出稿、字段多、表格要严格对齐、要跑结构检查 | `render.py`（pdfkit） |
| 报告长、层次多、要目录与页码、要诗赞／提示框／徽章 | 本条 `render_html.py` |
| 已是 Markdown 底稿（教学式底稿尤其） | 本条：直接吃 Markdown |
| 需要逐行微调版式 | 本条：改 `assets/report.css` 一处，全文生效 |

## 二、一条命令

```bash
# 前置：weasyprint（见下「版本坑」）
python3 scripts/render_html.py 报告.md -o 报告.pdf \
    --title "标题|第二行" --sub "副题" \
    --meta "四　柱=……" --meta "大　运=……" \
    --ghost 甲 --seal "命理|推演" \
    --toc --toc-tip "全九章 · 另附跋" \
    --hl "页眉左" --hr "页眉右"
```

产出：封面（深底、大字、印章）→ 目录（**页码自动**，改版不必手改）→ 正文。

## 三、Markdown 写法约定

| 要什么 | 怎么写 |
|---|---|
| 篇／章（进目录） | `## 壹 起盘 :: CASTING` —— 「壹」自动成章号，「::」后为右侧英文小字 |
| 小节 | `### 一、小节名` |
| 三线表 | 标准 `| 表头 |` + `|---|` 分隔行；列宽由内容自动分配 |
| 提示框 | 直接写 HTML：`<div class="note"><span class="t">标 题</span>正文</div>` |
| 诗赞 | `<div class="verse">上句<br/>下句</div>` |
| 盘面四柱表 | `<table class="pillar">…`（配 `.big` / `.lab` / `.rowlab` 三个类） |
| 五行条形 | `<table class="bars"><tr><td class="nm">木</td><td class="track"><div style="width:58%"></div></td><td class="val">29%</td></tr>` |
| 五档徽章 | `<span class="tag r5">用</span>`，r5 用／r4 相／r3 喜·闲／r2 忌轻／r1 忌重 |
| 流年页头 | `<div class="yhead"><span class="dg">右侧小字</span><span class="y">2026 年</span><span class="gz">丙午</span></div>` |
| 分页 | 单独一行 `---` |

**任何以 `<` 开头的连续行会被原样输出**——所以复杂版面直接写 HTML，不必跟 Markdown 打架。

## 四、版本坑（踩过，必看）

| 现象 | 原因 | 解法 |
|---|---|---|
| `AttributeError: pango_context_set_round_glyph_positions` | WeasyPrint 60+ 需 pango ≥1.44；Debian 10／部分国产系统只有 1.42 | 装 52.x：`python3 -m venv /tmp/wpenv && /tmp/wpenv/bin/pip install weasyprint==52.5`，用它跑本脚本 |
| 条形图挤成一行／封面元素乱飞 | 52.x **不支持 flexbox** | 一律用 `table`＋`float`，不要 `display:flex` |
| 目录页码出现两遍（如「4 4」） | `a::after` 规则命中了两处 `<a>` | 限定到 `table.toc td.p a::after` |
| 页眉把封面标题整串吞进去 | 用 `string-set` 抓 `h1` 时会抓到封面 | 不要用 `string-set`，由 `--hl/--hr` 注入 `@page` 文字 |
| 提示框被整块推到下一页，留大片白 | `.note{page-break-inside:avoid}` ＋ 前有 `h3{page-break-after:avoid}` | 长提示框拆成两个 `.note`，或调换小节次序 |

## 五、出稿后三步自检（不靠眼睛，靠坐标）

没有视觉模型也能查排版，以下三条都在命令行完成：

```bash
# ① 每页底部留白 + 文字重叠（版面是否塌、是否有压字）
pdftotext -bbox-layout 报告.pdf /tmp/bb.html
python3 - <<'PY'
import re
h=open('/tmp/bb.html',encoding='utf-8').read()
pages=re.findall(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>',h,re.S)
for pi,(pw,ph,b) in enumerate(pages,1):
    w=[(float(m[0]),float(m[1]),float(m[2]),float(m[3])) for m in
       re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">',b)]
    ys=[y for _,y,_,_ in w if 55<y<805]
    bad=0
    for i in range(len(w)):
        x0,y0,x1,y1=w[i]
        for j in range(i+1,len(w)):
            a0,b0,a1,b1=w[j]
            ox=min(x1,a1)-max(x0,a0); oy=min(y1,b1)-max(y0,b0)
            if ox>1 and oy>1:
                sa=(x1-x0)*(y1-y0); sb=(a1-a0)*(b1-b0)
                if min(sa,sb)>0 and ox*oy/min(sa,sb)>0.35: bad+=1
    print(f"p{pi}: 底部留白={802-(max(ys) if ys else 0):.0f}pt 重叠={bad}")
PY

# ② 目录页码是否与真实章节页一致（改用 CSS target-counter，通常已自动对上，但要核）
for i in $(seq 1 $(pdfinfo 报告.pdf|awk '/Pages/{print $2}')); do
  echo "p$i: $(pdftotext -f $i -l $i 报告.pdf - | tr -d ' \n' | cut -c1-30)"
done

# ③ 缺字（会被静默丢弃，最坑）
python3 - <<'PY'
import re
from fontTools.ttLib import TTFont
html=open('报告中间.html',encoding='utf-8').read()   # 用 --keep-html 另存
text=re.sub(r'<[^>]+>','',re.sub(r'<style>.*?</style>','',html,flags=re.S))
chars={c for c in text if not c.isspace()}
for name,path in {'Serif':'/usr/share/fonts/opentype/source-han-cjk/SourceHanSerifSC-Regular.otf'}.items():
    f=TTFont(path); cm=set()
    for t in f['cmap'].tables: cm|=set(t.cmap.keys())
    miss=[c for c in chars if ord(c) not in cm]
    print(name,'缺字',len(miss),''.join(miss[:20]))
PY
```

判据：**重叠必须为 0**；底部留白 >300pt 的页，除章末页外都属「内容没排满」，回去补内容而不是调字号；
缺字必须为 0（楷体缺字可退回宋体，但正文不许缺）。

## 六、与教学式深度的关系

版式好看**不能顶替内容厚度**。`depthcheck.py` 的三条硬指标（页数／字数／表数）照旧要过；
本条只解决「读得下去」，不解决「算得对、写得够」。

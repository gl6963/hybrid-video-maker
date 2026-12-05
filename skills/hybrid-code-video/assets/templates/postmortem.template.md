# 成片复盘与技能进化单（四类返工归因法 · V2.0）

> **核心原则（防规则膨胀）**：绝不每踩一次坑就盲目往 `SKILL.md` 堆一段新文字规则！必须先将本次所有返工归入下面 4 类，优先**下沉为工具/原语、删减冗余规则、或沉淀为对标案例**。

- **项目名称与版本**：`[slug]` · **总时长 / 帧率**：`__.__s @ 60fps`
- **最终验收状态**：技术门禁 `[PASS]` · Agent 抽帧 `[已核]` · 人类 1× 审看审听 `[已确认 / 待确认]`

---

## 一、四类返工归因账本

| 返工现象（具体到分段与秒点） | 归因分类（四选一） | 根治动作（禁止只写“下次注意”） | 对应文件 / 工具落点 |
| :--- | :---: | :--- | :--- |
| [例：seg_02 仍出现 16px 标尺小字] | `② 写了但没执行` | 下沉为 `audit-process.mjs` Tier 1 报错，不靠写更长 Prompt | `scripts/audit-process.mjs` |
| [例：某类镜头强制 zoom>=1.55 反而晕] | `③ 规则本身有问题` | 降级为 Tier 2 诊断或移入 Tier 3 单期风格偏好 | `SKILL.md` / `audit-process.mjs` |
| [例：缺某种波浪翻牌动作模板] | `① 规则没写` | 补齐代码原语到 `gsap-director.js` 或 `tactile-kit.js` | `assets/starter/` |
| [例：对某类节奏把握偏慢] | `④ 判断失误` | 挑出本次最满意的 1× 认可段沉淀进对标库 | `benchmarks/INDEX.json` |

---

## 二、本次可沉淀对标片段（正向飞轮）

若本片有已获人类 1× 实看认可的高光段落，执行命令永久沉淀进 `benchmarks/INDEX.json` 与 `stillness-profiles.json`：

```powershell
node "$S_HYB/register_benchmark.mjs" \
  --id "<slug>-seg01" \
  --title "<片段标题>" \
  --stillness "<project>/segments/seg_01/qa/stillness/stillness.json" \
  --borrow "<值得复用的动静节奏/镜头/变形机理1;机理2>" \
  --do-not-borrow "<不可照搬的配色/造型/题材>" \
  --fps 60 --resolution 1920x1080
```

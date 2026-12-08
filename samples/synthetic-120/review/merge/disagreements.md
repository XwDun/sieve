# 分歧讨论单 · 25 条分歧已全部定案

合并提交 `e3a54d9`，父提交 sa@8fd1561 + sb@26e4a17 + res@43c69bf

- 已判定：模拟筛选人A 120/120 · 模拟筛选人B 120/120
- 共同覆盖 120 条，判定一致 95 条（79.2%），κ = 0.347
- 分歧 25 条，其中已讨论并定案 25 条；判定相同但理由不同 0 条

每条只出现在一方判定不同的记录。摘要与双方理由并列，讨论后的最终决定用 `sieve_resolve` 写入，
会追加到 `resolutions.jsonl`（双方署名），重新 `sieve_merge` 后移入下方「已定案」。

## 待议

（无）

## 已定案

| 记录 | 双方原判 | 最终 | 依据 | 备注 |
| --- | --- | --- | --- | --- |
| S006 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=farmland, exp=covid, out=perception, design=empirical |
| S009 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=design, design=empirical |
| S014 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=farmland, exp=covid, out=design, design=review |
| S015 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=urban_green, exp=covid, out=ecology, design=review |
| S032 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=urban_green, exp=covid, out=health_only, design=empirical |
| S043 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=health_only, design=empirical |
| S053 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=farmland, exp=covid, out=health_only, design=review |
| S056 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=farmland, exp=noncovid, out=usage, design=empirical |
| S064 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=forest, exp=noncovid, out=usage, design=empirical |
| S065 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=noncovid, out=ecology, design=empirical |
| S066 | sa:include / sb:exclude | exclude | sa+sb | 按 PECO 核对属性：pop=forest, exp=covid, out=ecology, design=empirical |
| S067 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=farmland, exp=covid, out=perception, design=empirical |
| S071 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=indoor, exp=noncovid, out=health_only, design=empirical |
| S072 | sa:include / sb:exclude | exclude | sa+sb | 按 PECO 核对属性：pop=farmland, exp=noncovid, out=usage, design=review |
| S083 | sa:include / sb:exclude | exclude | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=design, design=empirical |
| S085 | sa:exclude / sb:include | include | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=usage, design=empirical |
| S089 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=noncovid, out=ecology, design=empirical |
| S096 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=indoor, exp=noncovid, out=ecology, design=review |
| S097 | sa:include / sb:exclude | include | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=perception, design=empirical |
| S101 | sa:include / sb:exclude | exclude | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=ecology, design=empirical |
| S110 | sa:include / sb:exclude | exclude | sa+sb | 按 PECO 核对属性：pop=indoor, exp=noncovid, out=design, design=empirical |
| S111 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=forest, exp=covid, out=usage, design=review |
| S113 | sa:exclude / sb:include | include | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=usage, design=empirical |
| S115 | sa:include / sb:exclude | include | sa+sb | 按 PECO 核对属性：pop=urban_blue, exp=covid, out=usage, design=empirical |
| S120 | sa:exclude / sb:include | exclude | sa+sb | 按 PECO 核对属性：pop=indoor, exp=covid, out=perception, design=empirical |

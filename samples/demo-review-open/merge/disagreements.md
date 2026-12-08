# 分歧讨论单 · 6 条分歧，6 条未决

合并提交 `0bad28f`，父提交 sa@f1f2ba4 + sb@60bdf50

- 已判定：筛选人A 40/40 · 筛选人B 40/40
- 共同覆盖 40 条，判定一致 34 条（85.0%），κ = 0.657
- 分歧 6 条，其中已讨论并定案 0 条；判定相同但理由不同 1 条

每条只出现在一方判定不同的记录。摘要与双方理由并列，讨论后的最终决定用 `sieve_resolve` 写入，
会追加到 `resolutions.jsonl`（双方署名），重新 `sieve_merge` 后移入下方「已定案」。

## R005 · 2020 · Cities & Health

**How do people use Frankfurt Mainkai riverfront during a road closure experiment? A snapshot of public space usage during the coronavirus lockdown in May 2020**

- **筛选人A**（sa）：`include` · `I-P`；备注：滨河公共空间，封路后的行人计数
- **筛选人B**（sb）：`exclude` · `X-P`；备注：滨河车行道改造，主体是道路空间而非绿地

> In a one-year long experiment, the City of Frankfurt has limited the vehicular access to an 800 m stretch of its Mainkai riverfront as part of its plans to improve quality of life and support green mobility. With pre-intervention data collected in July 2019, this article presents the first results on how pedestrians, cyclists and other user-groups have been using this open public space in May 2020, i.e. post road closure and during the coronavirus restrictions. Based on pedestrian counts and behavioural observations, the authors report on a changed pedestrian mobility, spatial distribution and different stationary activities such as playing, sitting and socializing. The results show an increased peak hour frequency among cyclists (+45%) and pedestrians (+20%) on Mainkai street, along with more vulnerable user groups including including children cycling independently (+1150%) and people with restricted mobility (+25%). The study underlines related initiatives world-wide that pedestrianization acts as a catalyst for safer and healthier urban environments. Particularly, under the impression of an ongoing coronavirus pandemic, the study suggests that (temporary) road closure to cars is a key element in qualifying public space that attracts different user-groups and caters to an increased need to become physically active and engage socially while keeping distancing rules.

理由定义：`I-P` 纳入：研究对象是城市绿地/公园（含街道绿化、滨水绿地）；`X-P` 排除：研究对象不是城市绿地（如室内、农田、森林保护区）

原文：https://doi.org/10.1080/23748834.2020.1843127

## R010 · 2021 · ISEE Conference Abstracts

**Urban nature exposure in the time of COVID-19: associations between visitation patterns, mental health and perceived value**

- **筛选人A**（sa）：`include` · `I-O`；备注：925 人调查，访问频率
- **筛选人B**（sb）：`maybe` · `M-NEED`；备注：会议摘要，方法与样本细节不足，待查全文或报告

> BACKGROUND AND AIM: The COVID-19 pandemic has posed challenges for people worldwide experiencing restrictions and social isolation. The present study focuses on the exploration of the health benefits from visits to urban green (UGS) and urban blue spaces (UBS) during the third wave of COVID-19, as well as practices and perceptions towards urban nature in pre- and post-lockdown Greece. METHODS: In February 2021 we conducted an online survey among 925 participants (18-65 years old, 30% male) on the engagement with UGS and UBS (proximity, ease of access, frequency, duration, motivation and types of UGS/UBS visited, as well as view of UGS and UBS from home) pre- and post-lockdown. Anxiety and depression were measured with the Patient Health Questionnaire-4 (PHQ-4) and subjective questions were used to determine the value participants attach to urban nature. RESULTS: Lockdown measures resulted in a reduction of visitation and availability of different types of UGS and UBS, while the time spent in nature was either unchanged or slightly increased. The main motivation for using urban nature was walking and relaxing both pre- and post-lockdown. Participants’ wellbeing was negatively affected during lockdown; however, access and view of UGS and/or UBS were perceived as helpful for coping with negative emotions, while visitation was associated with lower levels of depression and anxiety. The presence of UGS and/or UBS within the urban fabric was perceived as highly important by 89% of participants, who attached a higher value to urban nature after having experienced social isolation at home. Finally, a clear preference for continuing visiting UGS and UBS after the lifting of the lockdown was observed. CONCLUSIONS: Our findings show the positive association between UGS and/or UBS exposure and mental health improvement in times of social isolation, highlighting the need to integrate ecosystem services into urban design.

理由定义：`I-O` 纳入：报告使用量、访客量或使用行为的量化结果；`M-NEED` 待定：缺少摘要或关键信息，需查全文后再定

原文：https://doi.org/10.1289/isee.2021.p-200

## R021 · 2022 · Journal of Sustainable Architecture and Civil Engineering

**Effects of the COVID-19 pandemic on the use and attitudes towards urban public spaces**

- **筛选人A**（sa）：`include` · `I-O`；备注：Attica 问卷，疫情前后使用变化
- **筛选人B**（sb）：`exclude` · `X-O`；备注：抽象只写了态度与感知，没有使用量

> The benefits of interaction with urban public space, particularly green spaces are numerous for citizens, especially those who live in metropolitan areas. The outbreak of the pandemic, as well as the restrictive measures put in place to prevent the virus's spread, caused enormous changes in people's daily lives and activities. Using a structured questionnaire, the current study intends to capture the shift in attitudes and perceptions of residents of the Attica region during the 2nd wave of restriction measures (7/11/20 – 3/7/21). During the pandemic, visitation in urban public spaces increased, according to the data. The great majority of participants preferred to visit mostly urban public areas within walking distance of their residence (up to 15 minutes), especially in the afternoon and relatively frequently, with 45 percent claiming to visit them "daily" or "3-4 times a week," and only 3% claiming “never”. The analysis showed an increase in the visits during the pandemic from participants who reported better-perceived quality of the spaces, better accessibility, safety during the day, and a feeling of relaxation in the free public spaces of their area. Additionally, those reported living in areas with many available spaces were more likely to increase the frequency of visits during the pandemic.

理由定义：`I-O` 纳入：报告使用量、访客量或使用行为的量化结果；`X-O` 排除：不报告使用量或使用行为（如仅讨论心理健康、仅设计导则）

原文：https://doi.org/10.5755/j01.sace.31.2.31545

## R029 · 2023 · Acta Horticulturae

**Iranian citizens’ behaviors and attitudes on visitations and appreciation of the urban green space during the COVID-19 epidemic**

- **筛选人A**（sa）：`include` · `I-O`；备注：伊朗访问与态度
- **筛选人B**（sb）：`exclude` · `X-DUP`；备注：与 R011 同一研究（Birjand，同一作者组），重复发表

> This paper reports the results of an exploratory study carried out in the arid city of Birjand, Iran, during the first year of pandemic for COVID-19. A survey was carried out through an online questionnaire from 5th of January to 14th of February 2021 and collected about 400 respondents, mostly from 20 to 50 years old and women. The results have shown a decrease of visitation of public green spaces during the pandemic, likely because of the limitations of movement set by the government, but also a high visitation of private green spaces as gardens or courtyards. Nature-centered activities such as observing nature and staying outdoors, but also taking the kids outdoors were the most selected reasons and they were even elicited by the pandemic, although with some differences between public and private green spaces. The results highlighted that the majority of respondents missed going to a green space very much, especially when their former visitation was frequent and the distance to it was larger. The study reports respondents’ useful suggestions for urban landscape planning for the city of Birjand that might be useful also to other cities in dry lands: compact residential development can be improved by enhancing existing pocket parks and using shading trees in streets, thus strengthening the linkages between green spaces. Improving the quality of green spaces beyond the quantity may play a role in enhancing the connection to nature in the time of pandemic, with positive effects on mental health, but also can improve recreation opportunities and reduce inequalities.

理由定义：`I-O` 纳入：报告使用量、访客量或使用行为的量化结果；`X-DUP` 排除：重复记录（与另一编号为同一研究）

原文：https://doi.org/10.17660/actahortic.2023.1374.11

## R032 · 2023 · Land

**Do We Need Different Urban Green Spaces Now? A Case Study of Preferences during Pandemics**

- **筛选人A**（sa）：`include` · `I-O`；备注：维尔纽斯偏好调查
- **筛选人B**（sb）：`exclude` · `X-O`；备注：偏好与设计需求，未见使用量

> The role of public urban green spaces (UGSs) in providing various ecosystem services, especially those related to the physical and mental health of city dwellers, has increased during the COVID-19 pandemic. While research has analyzed shifts in UGS visitation and changes in people’s attitudes, there remains a noticeable gap in our understanding of the necessary adaptations required within UGS environments. This paper presents the survey results of Vilnius city residents (Lithuania) conducted in the final days of the quarantine in 2021 and discusses the findings in the broader context of other studies. The survey is centered on preferences for UGS qualities clustered into four groups. The results provide empirical evidence that UGS users highly prioritize ergonomic and ecological characteristics related to comfort and naturalness. However, the preferences differ between those who live close to UGS and those who live further away. In contrast, aesthetic and social qualities are of relatively lesser significance for all. Similar preferences have been identified in international studies, underscoring the global nature of this phenomenon that urban planners must consider when designing or enhancing local UGS.

理由定义：`I-O` 纳入：报告使用量、访客量或使用行为的量化结果；`X-O` 排除：不报告使用量或使用行为（如仅讨论心理健康、仅设计导则）

原文：https://doi.org/10.3390/land12122106

## R037 · 2024 · Landscape and Urban Planning

**How the COVID-19 pandemic changed forest visits in Switzerland: Is there a back to normal?**

- **筛选人A**（sa）：`include` · `I-P`；备注：森林访问，含城市绿地
- **筛选人B**（sb）：`exclude` · `X-P`；备注：研究对象是森林游憩，不在城市绿地范围

> Lockdown measures implemented during the COVID-19 pandemic led to a rise in people’s visits to forests and urban green spaces. However, as vaccination efforts progressed and infection rates declined, it remained uncertain whether forest visitation levels would return to pre-pandemic norms or even decreased. To explore the post-crisis status of forest visits, we conducted a comprehensive analysis using data from a representative online panel survey conducted in Switzerland. Specifically, we compared data collected one week prior to the lockdown (in March 2020), on visit frequency, duration, activities and locations visited, with data collected two weeks after the lockdown was enforced (2020), and also with data from the summer of 2021. We aimed to determine if forest visitation had returned to normal by the time of the third survey. Our findings indicate that during times of crisis, visitation patterns and recreational preferences in urban green spaces, such as forests, undergo changes, with some of these changes exhibiting greater persistence than others. Meanwhile the activities during a forest visit as well as motivations of forest visits seem to return to their initial levels after the crisis, for example, the changes in the frequency or lengths of the visits appear to be more persistent. Recognizing and understanding these changes are crucial for urban planners and forest management authorities to adapt policies and effectively address the evolving needs of visitors.

理由定义：`I-P` 纳入：研究对象是城市绿地/公园（含街道绿化、滨水绿地）；`X-P` 排除：研究对象不是城市绿地（如室内、农田、森林保护区）

原文：https://doi.org/10.1016/j.landurbplan.2024.105126

## 判定相同、理由不同（不计入分歧，但影响 PRISMA 理由计数）

| 记录 | 判定 | 各人理由 |
| --- | --- | --- |
| R014 | include | sa:I-O / sb:I-P |

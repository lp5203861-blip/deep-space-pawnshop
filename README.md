# 深空当铺：可能是偷的 · Deep Space Pawnshop (Full Replication · REA + Sculta 3D)

> 基于 **REA (`morluto/rea` + `erkamyaman/rea-games`)** 证据账本、行为规约 (`GAME.md`)、确定性 Tape 引擎与自动化变异测试闭环，结合 **Sculta (`sculta-3d`)** 参数化 3D 建模与 **Three.js** 交互式检视转盘，完整复刻《深空当铺：可能是偷的》`1.0 + Junker Update + Xmas Update` 全部核心玩法。

## 核心架构（REA + Sculta 3D 全链路）

```text
├── .agents/skills/rea-game-clone/SKILL.md   # 沉淀在仓库内的可复用 REA 逆向重制 Skill
├── rea/
│   ├── EVIDENCE_LEDGER.md                   # REA 证据账本（EV-001 ~ EV-026，覆盖 1.0 + Junker + Xmas）
│   └── DIRECTIVES.md                        # REA 反推生成的工程指令与分层约束
├── games/deep-space-pawnshop/
│   ├── GAME.md                              # rea-games 标准行为与全量数值规约
│   ├── game.json                            # 端口与验证器注册清单
│   ├── cases/case_01..case_12.json          # 12 套覆盖全系统的确定性黄金回放用例
│   └── ports/web/runner.mjs                 # 无 DOM 纯逻辑 stdin/stdout 验证执行器
├── assets/3d/
│   ├── sculta/*.sculta                      # 10 套参数化 Sculta 3D 道具源码脚本
│   ├── glb/*.glb                            # 10 套水密工业 .glb 道具资产 (WT=ok NM=0 B=0)
│   └── previews/*_quad.png                  # 10 套四视图视觉验收渲染图
├── src/
│   ├── core/                                # 零 DOM / 零 Math.random() 纯确定性引擎
│   │   ├── rng.mjs                          # Mulberry32 + Tape 录制/回放器
│   │   ├── constants.mjs                    # 6开局、4难度、6派系、24设备、3模块、40+货品、9通缉、17结局
│   │   ├── subsystems.mjs                   # 节能公式、鼠场、水培、鱼缸电鳗、化学台、DNA、核堆、交易所、鉴定板
│   │   ├── catalog.mjs                      # 货品/水纯度/化学纯度/热度/客流/缺货屏蔽/通缉/改造人生成器
│   │   └── engine.mjs                       # 4阶段日循环纯函数状态机 & extractTraceState
│   └── ui/                                  # 赛博工业像素风 + Three.js 3D 交互检视前端
│       ├── inspector3d.mjs                  # Three.js 360° 检视转盘 + 10模型内存直解析 + 可点击3D破绽点
│       ├── modelsBundle.mjs                 # 自动打包的零网络 10 模型 Base64 GLB 内存模块
│       ├── pixelArt.mjs                     # 程序化像素立绘（含全9名通缉犯/脏制服假警/Aug红眼）与货品图
│       ├── sfx.mjs                          # 零依赖 Web Audio 工业音效合成器
│       ├── styles.css                       # 钢壳琥珀荧光终端主题
│       └── app.mjs                          # 6标签运营终端、双霓虹招牌、夜间供电调度、实时存档与REA导出
└── scripts/
    ├── build-3d-assets.mjs                  # 一键编译 10 套 .sculta -> .glb + quad PNG + modelsBundle.mjs
    ├── record.mjs                           # 录制 12 套全系统黄金回放用例
    └── verify.mjs                           # 全字段 0 误差回放校验 + 6项人为变异破译自证 (--break-test)
```

## 完整复刻系统清单（1.0 + Junker + Xmas）

- **6 大开局身份 × 4 档难度**：当铺学徒 / 空间站水商 / 养鼠牧场主 / 13区炼金客 / **废料拆解王 (Junker)** / 绝境零起步。
- **24 台设备 + 3 类模块（品质 / 性能 / 节能）**：
  - 能源与电网：夜间电力服务勾选框 (`5 Cr/晚` + 10天通胀)、全站大停电 (Blackout)、充能器、PowerBloc、商用电源、偷电旁路、**简易核反应堆**（每晚衰减 `18`，废铁维修 `+60%`，电子元件降衰减，归 `0` 触发熔毁结局）。
  - 节能模块严格遵循原版公式：`max(1, floor(base - base * 16% * level))`（AgeWell 减半叠加性能模块）。
  - 乔·怀尔德暗网体系 + **怀尔德人情 (Wild's Favor)** 折扣 + 自动售货机被动收益 + 自动全检仪。
- **8 大经营与生产流派**：
  1. **水商 6 级提纯**：阴沟水 → 锈水 → 幽灵水 → 基础水 → 优质水 → 99.9%+ 纯净水 + 冷藏柜 `+20%`。
  2. **赛博鼠场 (Rat Ranch)**：投喂、清粪防病、繁殖出栏。
  3. **水培农场 (Hydroponics)**：营养果 / 敏感棉花 (`Kotton ≥99%` 水质要求) / 梦境菇 / 咖啡豆 + 矿物片护生长分。
  4. **水产鱼缸 (Aquaculture)**：需先办售水执照；养殖罗非鱼、霓虹锦鲤、**发电鳗鱼（每晚生物发电 `+8`/条）**。
  5. **地下化学台 & 13区卡特尔**：梦境粉尘、**噩梦毒粉 (`50°C` 温度上限防报废)**、实验纯咖啡因、**高危芬塔 (`>75%` 未稀释售出触发剧毒封店结局)**、无烟火药、红酒酿造；周配额验收与**合法退出合约**。
  6. **基因改造仪 (DNA Manipulator)**：对水培、鼠场、鱼缸或生物单品注入基因强化，价值永久 `+45%`。
  7. **Junker 拆解与军火**：熔炉、回收机、精密拆解台（拆报废机器）、弹药冲压机（造 12G/25mm 弹药）+ **持枪/军火经营执照**（合法摆橱窗售枪，安保声望 `<-30` 自动吊销）。
  8. **加密补给箱 + 密钥卡 / 地下交易所 5 档期货 / 认证鉴定委托板**。
- **反欺诈、安保与双霓虹系统**：
  - **招客霓虹 + 缺货屏蔽霓虹 (Out-of-Stock Sign)**，精准过滤卖家货源。
  - 赃物每晚固定降温 `-18`、走私者暗格免检、违禁品入橱窗秒捕、**全 9 名通缉犯**（含脏领口假警察）、失控改造人义体扫描 (`25` 电量) 与防卫枪。
  - **完整 17 结局图鉴**（2 种买断 + 3 种二阶段控盘真结局 + 12+ 失败分支）。
- **Three.js 3D 交互检视柜台 + 10 件 Sculta GLB + 可点击 3D 破绽点**：
  - 10 件纯 CPU 编译水密 `.glb`：`能量电池`、`净水器`、`走私暗格`、`免疫针剂`、`净水瓶`、`德克冲锋枪`、`加密补给箱`、`化学反应台`、`赛博鼠笼`、`基因改造仪`。
  - 交易检视时可在 360° 旋转的 3D 模型表面直接发现并**射线点击脉冲破绽点**（裂纹/伪造码/热源标记），自动触发对应工具检视与激光光幕扫描。

## 快速运行与验证

```bash
npm install

# 1. 运行 12 套 REA 黄金回放验证 + 6项人为变异破译自证测试
npm test

# 2. 用 Sculta 重编译全部 10 件 3D 道具（.sculta -> .glb + 四视图 PNG + modelsBundle.mjs）
npm run assets:3d

# 3. 启动本地开发服务器游玩
npm run dev

# 4. 生产构建（Vite dist/）
npm run rea:bundle
```

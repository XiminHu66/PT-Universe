// 撤离估价所 — 核心游戏逻辑（纯函数，客户端运行）。
// 种子 RNG 保证：同一种子在 A/B 两版下掉落、风险判定、战术卡二选一完全一致，
// 两版唯一差别是鉴定费率。

export const ITEM_DEFS = [
  {
    id: "stable-part",
    name: "标准紧固零件",
    category: "零件",
    glyph: "⚙",
    size: 1,
    anchor: 120,
    spread: 0.15,
    qualities: ["规格统一", "无锈蚀", "批次清晰"],
    blurb: "占格小、价值稳，填缝首选。",
  },
  {
    id: "servo-motor",
    name: "微型伺服电机",
    category: "零件",
    glyph: "⚙",
    size: 1,
    anchor: 260,
    spread: 0.35,
    qualities: ["转动顺滑", "线圈发暗", "轴承有旷量"],
    blurb: "小而值钱，就看成色。",
  },
  {
    id: "wide-instrument",
    name: "便携光谱分析仪",
    category: "仪器",
    glyph: "🔬",
    size: 3,
    anchor: 900,
    spread: 0.85,
    qualities: ["镜头有霉斑", "校准贴过期", "屏幕亮线一条"],
    blurb: "占 3 格、区间极宽——赌对了翻倍，赌错了只值废铁。",
  },
  {
    id: "signal-scope",
    name: "手持示波器",
    category: "仪器",
    glyph: "📟",
    size: 2,
    anchor: 620,
    spread: 0.6,
    qualities: ["探头齐全", "旋钮松动", "外壳裂纹"],
    blurb: "中格中赌，懂行的人才敢拿。",
  },
  {
    id: "cipher-module",
    name: "军用加密模块",
    category: "电子",
    glyph: "🔐",
    size: 1,
    anchor: 480,
    spread: 0.7,
    qualities: ["封条完整", "封条破损", "序列号被磨"],
    blurb: "1 格的高波动筹码。",
  },
  {
    id: "circuit-board",
    name: "镀金电路板",
    category: "电子",
    glyph: "🧩",
    size: 1,
    anchor: 200,
    spread: 0.4,
    qualities: ["金手指锃亮", "有补焊痕迹", "电容鼓包"],
    blurb: "轻便顺手，价值中规中矩。",
  },
  {
    id: "med-kit",
    name: "密封急救包",
    category: "医疗",
    glyph: "✚",
    size: 1,
    anchor: 150,
    spread: 0.25,
    qualities: ["未拆封", "有效期临近", "外包装受潮"],
    blurb: "稳定的小钱，几乎不翻车。",
  },
  {
    id: "field-stimulant",
    name: "军用兴奋剂针剂",
    category: "医疗",
    glyph: "💉",
    size: 1,
    anchor: 340,
    spread: 0.55,
    qualities: ["冷链完整", "标签模糊", "安瓿有裂纹"],
    blurb: "小体积、高溢价，品相决定一切。",
  },
  {
    id: "antique-watch",
    name: "古董机械表",
    category: "收藏",
    glyph: "⌚",
    size: 1,
    anchor: 700,
    spread: 0.8,
    qualities: ["走时正常", "表盘氧化", "表带非原装"],
    blurb: "1 格的豪赌：真品和仿品只差鉴定那一眼。",
  },
  {
    id: "sealed-doc",
    name: "密封档案筒",
    category: "情报",
    glyph: "🗞",
    size: 2,
    anchor: 520,
    spread: 0.75,
    qualities: ["火漆完好", "筒身凹陷", "有霉味"],
    blurb: "内容未知，情报贩子最爱这种不确定性。",
  },
  {
    id: "power-cell",
    name: "高密度电池芯",
    category: "能源",
    glyph: "🔋",
    size: 2,
    anchor: 380,
    spread: 0.3,
    qualities: ["电量满格", "外壳鼓胀", "接口氧化"],
    blurb: "2 格稳健货，区间不宽。",
  },
  {
    id: "drone-frame",
    name: "碳纤维无人机架",
    category: "载具",
    glyph: "🛸",
    size: 3,
    anchor: 560,
    spread: 0.5,
    qualities: ["无暗裂", "一臂有修补", "缺桨叶两片"],
    blurb: "占格大、价值中等，最考验仓位取舍。",
  },
  {
    id: "rare-crystal",
    name: "未知晶体样本",
    category: "样本",
    glyph: "🔮",
    size: 1,
    anchor: 820,
    spread: 0.95,
    qualities: ["荧光反应强", "内部有絮状物", "辐射读数微高"],
    blurb: "全场波动之王：可能是宝，也可能是块石头。",
  },
  {
    id: "ration-case",
    name: "整箱军用口粮",
    category: "补给",
    glyph: "📦",
    size: 3,
    anchor: 210,
    spread: 0.2,
    qualities: ["品类齐全", "部分胀袋", "箱体受潮"],
    blurb: "3 格的保底收入——占地方，但几乎不贬值。",
  },
];

export function effSize(item) {
  return Math.max(1, item.size - item.sizeDiscount);
}

export function shownRange(item) {
  return item.narrowed ?? { low: item.estLow, high: item.estHigh };
}

/** mulberry32 — 小而稳的种子 RNG */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round5(n) {
  return Math.max(5, Math.round(n / 5) * 5);
}

export function genItem(rng, forcedDef) {
  const def =
    forcedDef ?? ITEM_DEFS[Math.floor(rng() * 14)];
  const factor = 1 + (rng() * 2 - 1) * def.spread;
  const trueValue = round5(def.anchor * factor);
  const quality =
    def.qualities[Math.floor(rng() * def.qualities.length)] ?? def.qualities[0];
  // 展示区间围绕锚点，与真实浮动同源但玩家看不到真实值落点
  const estLow = round5(def.anchor * (1 - def.spread));
  const estHigh = round5(def.anchor * (1 + def.spread));
  return {
    uid: `loot-${Math.floor(rng() * 1e9).toString(36)}`,
    defId: def.id,
    name: def.name,
    category: def.category,
    glyph: def.glyph,
    size: def.size,
    quality,
    estLow,
    estHigh,
    trueValue,
    sizeDiscount: 0,
  };
}

// Keep the original fourteen-item table for saved expeditions.
const extra=[
 ['roll','工业布卷','补给',2,240,'边缘受潮','纤维紧密'],
 ['gauze','医疗纱布','医疗',1,160,'包装褪色','干燥密封'],
 ['vials','冷藏试剂盒','医疗',2,540,'温标发红','温标正常'],
 ['medal','旧港铜牌','收藏',1,350,'锈迹斑斑','刻印清晰'],
 ['gps','导航仪','仪器',2,490,'定位漂移','卫星锁定'],
 ['regulator','稳压器','电子',2,420,'接口松动','输出稳定'],
 ['specimen','密封样本箱','样本',4,1240,'封签破损','压力稳定'],
 ['pump','压缩机','零件',4,980,'外壳变形','保养良好'],
 ['coil','感应线圈','电子',1,225,'漆层脱落','绕组完整'],
 ['ups','应急电源','能源',2,560,'电量微弱','满格储能'],
 ['tin','救援罐头','补给',1,130,'边缘凹陷','封口完好'],
 ['lens','便携显微镜','仪器',2,810,'目镜模糊','镜片透亮'],
 ['compass','航海罗盘','收藏',1,430,'指针卡顿','转动灵活'],
 ['logbook','加密航海志','情报',2,770,'缺页','密码页完整'],
 ['tube','辉光晶管','样本',1,690,'光泽暗淡','脉冲稳定'],
 ['core','港口主机核心','电子',2,1650,'核心在线','核心在线']
];
for(const [id,name,category,size,anchor,low,high] of extra)
 ITEM_DEFS.push({id,name,category,size,anchor,spread:anchor>=650?.65:anchor>=300?.4:.2,qualities:[low,high],glyph:'◆'});

export function genCandidates(rng) {
  return [genItem(rng), genItem(rng), genItem(rng)];
}

/** 下一次搜刮的遭遇概率（按已完成的搜刮次数索引 0..5） */
export const RISK_TABLE = [0, 0.05, 0.12, 0.22, 0.35, 0.5];

export const TACTIC_CARDS = [
  {
    id: "narrow",
    name: "精准估价",
    glyph: "🔍",
    desc: "选任意一件物品（候选或背包内），把它的估价区间收窄到真实值附近。",
  },
  {
    id: "compact",
    name: "紧凑打包",
    glyph: "🧳",
    desc: "选背包或候选中的一件物品，本局内它少占 1 格（最低 1 格）。",
  },
  {
    id: "reroll",
    name: "再探一轮",
    glyph: "🎲",
    desc: "立即把当前候选全部换成 3 件全新战利品（不消耗行动）。",
  },
  {
    id: "insight",
    name: "风险直觉",
    glyph: "🧭",
    desc: "直接看清下一次搜刮的真实风险结果（安全 / 遇敌），再决定是否继续。",
  },
];

export function drawCardPair(rng) {
  const pool = [...TACTIC_CARDS];
  const first = pool.splice(Math.floor(rng() * pool.length), 1)[0];
  const second = pool.splice(Math.floor(rng() * pool.length), 1)[0];
  return [first, second];
}

/** 鉴定费 = 真实价值 × 费率（A 低 / B 高），撤离后逐件收取 */
export const FEE_RATE = { A: 0.08, B: 0.3 };

export function appraisalFee(item, version) {
  return Math.max(1, Math.round(item.trueValue * FEE_RATE[version]));
}

/** 未鉴定折价卖出价 = 预估区间中点 × 65%（下单前明示） */
export const BLIND_RATE = 0.65;

export function blindPrice(item) {
  return Math.round(((item.estLow + item.estHigh) / 2) * BLIND_RATE);
}

/** 精准估价：把区间收窄到真实值 ±8% */
export function narrowedRange(item) {
  return {
    low: round5(item.trueValue * 0.92),
    high: round5(item.trueValue * 1.08),
  };
}

export const BAG_SLOTS = 6;
export const MAX_ACTIONS = 6;
export const CARD_AFTER_SEARCH = 3;

export function fmt(n) {
  return n.toLocaleString("zh-CN");
}

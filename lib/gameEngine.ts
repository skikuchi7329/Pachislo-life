// =============================================================================
// Pachislo Life: The Edge of EV — ゲームエンジン
// 分布ベース抽選、スキル補正、コスト計算ロジック
// "数字に感情を乗せるな。ただ、正確に刈り取れ。"
// =============================================================================

import {
  Machine,
  Outcome,
  PlayerSkill,
  PlayerRank,
  Shop,
  SessionResult,
  GameAction,
  GameState,
  DailyRecord,
  ChartDataPoint,
  MachineDisplay,
  RANK_DEFINITIONS,
  GAME_CONSTANTS,
  MachineType,
} from "@/types/game";

// ─── 乱数ユーティリティ ───────────────────────────────────────────────────────
/** 一様分布 [min, max) */
const rand = (min: number, max: number): number =>
  Math.random() * (max - min) + min;

/** 整数乱数 [min, max] */
const randInt = (min: number, max: number): number =>
  Math.floor(rand(min, max + 1));

/** ガウスノイズ (Box-Muller) */
const gaussianNoise = (mean: number, stddev: number): number => {
  let u = 0,
    v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return mean + stddev * Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
};

// ─── 確率分布サンプラー ───────────────────────────────────────────────────────
/**
 * 離散確率分布からアウトカムを抽選する
 * @param outcomes 確率分布配列（prob の合計 = 1）
 * @returns 抽選されたアウトカム
 */
export const sampleOutcome = (outcomes: Outcome[]): Outcome => {
  const r = Math.random();
  let cumulative = 0;
  for (const outcome of outcomes) {
    cumulative += outcome.prob;
    if (r <= cumulative) return outcome;
  }
  // 浮動小数点誤差で最後まで到達した場合は最後を返す
  return outcomes[outcomes.length - 1];
};

/**
 * 期待値を計算する
 * @param outcomes 確率分布配列
 * @returns 期待値（円）
 */
export const calculateEV = (outcomes: Outcome[]): number =>
  outcomes.reduce((sum, o) => sum + o.prob * o.profit, 0);

/**
 * 分散を計算する
 * @param outcomes 確率分布配列
 * @param ev 期待値
 * @returns 分散
 */
export const calculateVariance = (outcomes: Outcome[], ev: number): number =>
  outcomes.reduce((sum, o) => sum + o.prob * Math.pow(o.profit - ev, 2), 0);

// ─── ノイズ付き実収支抽選 ─────────────────────────────────────────────────────
/**
 * アウトカムにガウスノイズを加えた実収支を計算する
 * ボラティリティが高いほど分散大
 */
export const applyOutcomeNoise = (
  baseProfit: number,
  volatility: number,
  noiseRange: number = GAME_CONSTANTS.OUTCOME_NOISE
): number => {
  const noise = gaussianNoise(0, (noiseRange / 3) * volatility);
  return Math.round(baseProfit + noise);
};

// ─── スキル補正 ───────────────────────────────────────────────────────────────
/**
 * プレイヤーのランクに応じてEV表示値を補正する
 * 低ランクほど実際のEVとのズレが大きい
 */
export const applyEVErrorBias = (
  trueEV: number,
  errorRate: number
): number => {
  if (errorRate === 0) return trueEV;
  const biasFactor = 1 + rand(-errorRate, errorRate);
  // バイアスは常に少し楽観的: 初心者はうまそうに見える
  const optimismBias = rand(0, errorRate * 0.3);
  return Math.round(trueEV * (biasFactor + optimismBias));
};

/**
 * プレイヤースキルを台情報に適用し、UIに表示する MachineDisplay を生成する
 */
export const applySkillToMachine = (
  machine: Machine,
  skill: PlayerSkill
): MachineDisplay => {
  const displayedEV = applyEVErrorBias(machine.trueEV, skill.evErrorRate);
  const evConfidence = Math.max(0.2, 1 - skill.evErrorRate);

  let hyenaScore: number | null = null;
  if (machine.hyenaEligible && machine.ceilingGame !== null) {
    const remainingGames = machine.ceilingGame - machine.currentGame;
    const rawScore = Math.max(0, 100 - remainingGames);
    hyenaScore = Math.round(rawScore * skill.hyenaBonus);
  }

  return {
    ...machine,
    displayedEV,
    evConfidence,
    hyenaScore,
  };
};

// ─── 出禁ゲージ計算 ───────────────────────────────────────────────────────────
export const calculateDetectionIncrease = (
  actionType: GameAction["type"],
  skill: PlayerSkill
): number => {
  const suppression = skill.detectionSuppression;
  switch (actionType) {
    case "HYENA":
      return Math.round(
        GAME_CONSTANTS.HYENA_DETECTION_INCREASE * (1 - suppression)
      );
    case "MOVE":
      return Math.round(
        GAME_CONSTANTS.MOVE_DETECTION_INCREASE * (1 - suppression)
      );
    case "SETTING_HUNT":
      return Math.round(
        GAME_CONSTANTS.SETTING_DETECTION_INCREASE * (1 - suppression)
      );
    default:
      return 0;
  }
};

// ─── 生活費計算 ───────────────────────────────────────────────────────────────
export const calculateLivingCost = (day: number): number => {
  const increments = Math.floor(
    (day - 1) / GAME_CONSTANTS.LIVING_COST_INCREASE_INTERVAL
  );
  return (
    GAME_CONSTANTS.INITIAL_LIVING_COST +
    increments * GAME_CONSTANTS.LIVING_COST_INCREASE
  );
};

// ─── 経験値・ランクアップ ─────────────────────────────────────────────────────
const RANK_ORDER: PlayerRank[] = [
  "Novice",
  "Amateur",
  "Regular",
  "Veteran",
  "Pro",
  "Legend",
];

export const gainExp = (
  skill: PlayerSkill,
  profit: number,
  actionType: GameAction["type"]
): PlayerSkill => {
  let expGained = 0;

  switch (actionType) {
    case "HYENA":
      expGained = 5 + (profit > 0 ? 3 : 0);
      break;
    case "SETTING_HUNT":
      expGained = 10 + (profit > 0 ? 5 : 0);
      break;
    case "MOVE":
      expGained = 1;
      break;
    default:
      expGained = 0;
  }

  const newExp = skill.exp + expGained;
  const currentRankIndex = RANK_ORDER.indexOf(skill.rank);

  if (
    currentRankIndex < RANK_ORDER.length - 1 &&
    newExp >= skill.expToNext
  ) {
    const nextRank = RANK_ORDER[currentRankIndex + 1];
    const rankDef = RANK_DEFINITIONS[nextRank];
    return {
      rank: nextRank,
      exp: newExp - skill.expToNext,
      expToNext: rankDef.expToNext,
      evErrorRate: rankDef.evErrorRate,
      hyenaBonus: rankDef.hyenaBonus,
      detectionSuppression: rankDef.detectionSuppression,
      moveCostReduction: rankDef.moveCostReduction,
    };
  }

  return { ...skill, exp: newExp };
};

// ─── 台データ生成 ─────────────────────────────────────────────────────────────
const MACHINE_TEMPLATES: Array<{
  name: string;
  type: MachineType;
  baseEV: number;
  volatility: number;
  outcomes: Outcome[];
  ceilingGame: number | null;
  hyenaEligible: boolean;
}> = [
  {
    name: "バジリスク絆2",
    type: "slot",
    baseEV: -800,
    volatility: 1.8,
    outcomes: [
      { prob: 0.002, profit: 80000, label: "AT連チャン大爆発" },
      { prob: 0.015, profit: 25000, label: "AT確定 (長)" },
      { prob: 0.045, profit: 8000, label: "AT確定 (短)" },
      { prob: 0.12, profit: 2000, label: "小役+αヒット" },
      { prob: 0.818, profit: -3000, label: "ハマり" },
    ],
    ceilingGame: 600,
    hyenaEligible: true,
  },
  {
    name: "北斗の拳 宿命",
    type: "slot",
    baseEV: -600,
    volatility: 1.5,
    outcomes: [
      { prob: 0.003, profit: 60000, label: "オールスターAT" },
      { prob: 0.02, profit: 18000, label: "AT当選" },
      { prob: 0.06, profit: 5000, label: "チャンスゾーン突破" },
      { prob: 0.15, profit: 1500, label: "小役+上乗せ" },
      { prob: 0.767, profit: -2500, label: "ハマり" },
    ],
    ceilingGame: 550,
    hyenaEligible: true,
  },
  {
    name: "マイジャグラーV",
    type: "pachislo",
    baseEV: 200,
    volatility: 0.8,
    outcomes: [
      { prob: 0.0, profit: 0, label: "unused" }, // 動的生成
      { prob: 0.0, profit: 0, label: "unused" },
    ],
    ceilingGame: null,
    hyenaEligible: false,
  },
  {
    name: "アイムジャグラーEX",
    type: "pachislo",
    baseEV: -300,
    volatility: 0.7,
    outcomes: [
      { prob: 0.0, profit: 0, label: "unused" },
    ],
    ceilingGame: null,
    hyenaEligible: false,
  },
  {
    name: "天元突破グレンラガン",
    type: "new_genre",
    baseEV: -1200,
    volatility: 2.5,
    outcomes: [
      { prob: 0.001, profit: 150000, label: "天元爆発モード" },
      { prob: 0.008, profit: 40000, label: "ドリルAT大連続" },
      { prob: 0.03, profit: 12000, label: "AT当選" },
      { prob: 0.08, profit: 3000, label: "チャンスゾーン" },
      { prob: 0.881, profit: -4000, label: "ハマり地獄" },
    ],
    ceilingGame: 800,
    hyenaEligible: true,
  },
  {
    name: "ゴッドイーター3",
    type: "slot",
    baseEV: -500,
    volatility: 1.2,
    outcomes: [
      { prob: 0.004, profit: 45000, label: "RUSH突入&継続" },
      { prob: 0.025, profit: 14000, label: "RUSH当選" },
      { prob: 0.07, profit: 4000, label: "前兆演出" },
      { prob: 0.18, profit: 800, label: "小役" },
      { prob: 0.721, profit: -2200, label: "通常営業" },
    ],
    ceilingGame: 500,
    hyenaEligible: true,
  },
];

/** ジャグラー系の確率分布を設定に応じて動的生成 */
const generateJugglerOutcomes = (setting: number): Outcome[] => {
  const bigProb = 0.00179 * (1 + (setting - 1) * 0.08);
  const regProb = 0.00155 * (1 + (setting - 1) * 0.15);
  const koYakuProb = 0.38;
  return [
    { prob: bigProb, profit: 6000, label: "BIG" },
    { prob: regProb, profit: 3000, label: "REG" },
    { prob: koYakuProb, profit: 50, label: "小役" },
    { prob: 1 - bigProb - regProb - koYakuProb, profit: -50, label: "スカ" },
  ];
};

export const createMachine = (
  templateIndex: number,
  setting: number = randInt(1, 6)
): Machine => {
  const template = MACHINE_TEMPLATES[templateIndex % MACHINE_TEMPLATES.length];
  const id = `machine_${templateIndex}_${Date.now()}`;

  let outcomes = template.outcomes;

  // ジャグラー系は設定ベースの動的アウトカム
  if (template.type === "pachislo") {
    outcomes = generateJugglerOutcomes(setting);
  }

  // 有効なアウトカムのみフィルタ
  const validOutcomes = outcomes.filter((o) => o.prob > 0);

  const trueEV = calculateEV(validOutcomes);
  // 設定補正: 高設定ほどEV向上
  const settingBonus = (setting - 3.5) * 200;
  const adjustedEV = trueEV + settingBonus + template.baseEV * 0.1;

  const timeUnits = template.type === "new_genre" ? 3 : 2;

  return {
    id,
    name: template.name,
    type: template.type,
    status: Math.random() < 0.3 ? "occupied" : "available",
    trueEV: adjustedEV,
    displayedEV: adjustedEV, // スキル補正前
    outcomes: validOutcomes,
    costPerUnit: 200 + randInt(0, 200),
    timeUnits,
    volatility: template.volatility,
    currentGame: template.hyenaEligible ? randInt(0, template.ceilingGame ?? 600) : 0,
    ceilingGame: template.ceilingGame,
    hyenaEligible: template.hyenaEligible,
  };
};

// ─── 店舗データ生成 ───────────────────────────────────────────────────────────
const SHOP_NAMES = [
  "ジャンボ会館",
  "パラダイス",
  "スロットキング",
  "ビッグウェーブ",
  "エース",
  "ゴールドラッシュ",
];

const SHOP_ATMOSPHERES: Array<"hot" | "normal" | "cold"> = [
  "hot",
  "normal",
  "cold",
];

export const createShop = (index: number): Shop => {
  const atmosphere = SHOP_ATMOSPHERES[randInt(0, 2)];
  const machineCount = randInt(4, 7);

  const machines: Machine[] = Array.from({ length: machineCount }, (_, i) =>
    createMachine(i)
  );

  return {
    id: `shop_${index}`,
    name: SHOP_NAMES[index % SHOP_NAMES.length],
    machines,
    detection: 0,
    closedDaysRemaining: 0,
    moveCost: index === 0 ? 0 : GAME_CONSTANTS.MOVE_COST,
    atmosphere,
  };
};

// ─── セッション実行ロジック ───────────────────────────────────────────────────
export interface SessionExecuteResult {
  session: SessionResult;
  updatedShop: Shop;
  updatedSkill: PlayerSkill;
  shopClosed: boolean;
}

export const executeSession = (
  action: GameAction,
  machine: Machine,
  shop: Shop,
  skill: PlayerSkill,
  day: number
): SessionExecuteResult => {
  // 1. アウトカム抽選
  const drawnOutcome = sampleOutcome(machine.outcomes);

  // 2. ノイズ適用
  const actualProfit = applyOutcomeNoise(
    drawnOutcome.profit,
    machine.volatility
  );

  // 3. 期待値計算（真のEV）
  const expectedValue = calculateEV(machine.outcomes);

  // 4. 消費ユニット数
  let unitsUsed: number;
  switch (action.type) {
    case "HYENA":
      unitsUsed = GAME_CONSTANTS.HYENA_COST;
      break;
    case "SETTING_HUNT":
      unitsUsed = GAME_CONSTANTS.SETTING_HUNT_COST;
      break;
    default:
      unitsUsed = 2;
  }

  const session: SessionResult = {
    id: `session_${Date.now()}_${Math.random()}`,
    day,
    actionType: action.type,
    machineName: machine.name,
    shopName: shop.name,
    outcome: drawnOutcome,
    actualProfit,
    expectedValue,
    unitsUsed,
    timestamp: Date.now(),
  };

  // 5. 出禁ゲージ更新
  const detectionIncrease = calculateDetectionIncrease(action.type, skill);
  const newDetection = Math.min(
    shop.detection + detectionIncrease,
    GAME_CONSTANTS.MAX_DETECTION
  );
  const shopClosed = newDetection >= GAME_CONSTANTS.MAX_DETECTION;

  const updatedShop: Shop = {
    ...shop,
    detection: shopClosed ? 0 : newDetection,
    closedDaysRemaining: shopClosed ? GAME_CONSTANTS.CLOSURE_DAYS : shop.closedDaysRemaining,
  };

  // 6. 経験値更新
  const updatedSkill = gainExp(skill, actualProfit, action.type);

  return { session, updatedShop, updatedSkill, shopClosed };
};

// ─── 日次記録生成 ─────────────────────────────────────────────────────────────
export const buildDailyRecord = (
  day: number,
  sessions: SessionResult[],
  livingCost: number,
  previousCumulativeProfit: number,
  previousCumulativeEV: number
): DailyRecord => {
  const dailyProfit = sessions.reduce((sum, s) => sum + s.actualProfit, 0);
  const dailyEV = sessions.reduce((sum, s) => sum + s.expectedValue, 0);
  const remainingUnits =
    GAME_CONSTANTS.DAILY_UNITS -
    sessions.reduce((sum, s) => sum + s.unitsUsed, 0);

  return {
    day,
    dailyProfit: dailyProfit - livingCost,
    dailyEV,
    livingCost,
    cumulativeProfit: previousCumulativeProfit + dailyProfit - livingCost,
    cumulativeEV: previousCumulativeEV + dailyEV - livingCost,
    sessions,
    remainingUnits: Math.max(0, remainingUnits),
  };
};

// ─── グラフデータ生成 ─────────────────────────────────────────────────────────
export const buildChartData = (history: DailyRecord[]): ChartDataPoint[] => {
  return history.map((record) => ({
    day: record.day,
    actualProfit: record.cumulativeProfit,
    expectedValue: record.cumulativeEV,
    totalLivingCost: -record.livingCost * record.day,
  }));
};

// ─── 初期ゲーム状態生成 ───────────────────────────────────────────────────────
export const createInitialSkill = (): PlayerSkill => {
  const rankDef = RANK_DEFINITIONS["Novice"];
  return {
    rank: "Novice",
    exp: 0,
    expToNext: rankDef.expToNext,
    evErrorRate: rankDef.evErrorRate,
    hyenaBonus: rankDef.hyenaBonus,
    detectionSuppression: rankDef.detectionSuppression,
    moveCostReduction: rankDef.moveCostReduction,
  };
};

export const createInitialState = (): GameState => {
  const shops = Array.from({ length: SHOP_NAMES.length }, (_, i) =>
    createShop(i)
  );
  const skill = createInitialSkill();

  return {
    phase: "DAY_START",
    day: 1,
    balance: GAME_CONSTANTS.INITIAL_BALANCE,
    remainingUnits: GAME_CONSTANTS.DAILY_UNITS,
    currentShop: shops[0],
    shops,
    skill,
    todaySessions: [],
    history: [],
    livingCost: calculateLivingCost(1),
    lastResult: null,
    targetBalance: GAME_CONSTANTS.TARGET_BALANCE,
    bankruptcyLine: GAME_CONSTANTS.BANKRUPTCY_LINE,
    errorMessage: null,
  };
};

// ─── EVの強さ評価 ─────────────────────────────────────────────────────────────
export type EVStrength = "excellent" | "good" | "neutral" | "bad" | "terrible";

export const evaluateEV = (ev: number): EVStrength => {
  if (ev >= 1000) return "excellent";
  if (ev >= 0) return "good";
  if (ev >= -500) return "neutral";
  if (ev >= -1500) return "bad";
  return "terrible";
};

export const getEVColor = (ev: number): string => {
  const strength = evaluateEV(ev);
  switch (strength) {
    case "excellent":
      return "#00ff88";
    case "good":
      return "#88ff44";
    case "neutral":
      return "#ffaa00";
    case "bad":
      return "#ff6644";
    case "terrible":
      return "#ff3366";
  }
};

// ─── ハイエナ適正スコア ───────────────────────────────────────────────────────
export const calculateHyenaValue = (machine: Machine, skill: PlayerSkill): number => {
  if (!machine.hyenaEligible || machine.ceilingGame === null) return 0;
  const remaining = machine.ceilingGame - machine.currentGame;
  const urgency = Math.max(0, 1 - remaining / machine.ceilingGame);
  return Math.round(urgency * 100 * skill.hyenaBonus);
};

// ─── 移動可否チェック ─────────────────────────────────────────────────────────
export const canMoveToShop = (
  shop: Shop,
  remainingUnits: number,
  skill: PlayerSkill
): { canMove: boolean; reason?: string } => {
  const actualMoveCost = Math.max(
    1,
    shop.moveCost - skill.moveCostReduction
  );

  if (shop.closedDaysRemaining > 0) {
    return {
      canMove: false,
      reason: `${shop.name}は${shop.closedDaysRemaining}日間閉鎖中（出禁）`,
    };
  }
  if (remainingUnits < actualMoveCost) {
    return {
      canMove: false,
      reason: `ユニット不足 (必要: ${actualMoveCost}U, 残り: ${remainingUnits}U)`,
    };
  }
  return { canMove: true };
};

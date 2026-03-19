// =============================================================================
// Pachislo Life: The Edge of EV — 厳格な型定義
// "期待値は正義、だが運には勝てない"
// =============================================================================

// ─── 確率分布ユニット ────────────────────────────────────────────────────────
export interface Outcome {
  /** 発生確率 (0〜1, 全アウトカムの合計 = 1) */
  prob: number;
  /** 損益（円）: 正=利益, 負=損失 */
  profit: number;
  /** 表示名 (例: "BIG", "REG", "ハズレ") */
  label: string;
}

// ─── 台の設定タイプ ──────────────────────────────────────────────────────────
export type MachineType = "slot" | "pachislo" | "new_genre";
export type MachineStatus =
  | "available"    // 稼働可能
  | "occupied"     // 他客が着台中
  | "high_game"    // ゾーン・天井狙い目
  | "maintenance"; // メンテナンス中

// ─── スロット台 ──────────────────────────────────────────────────────────────
export interface Machine {
  id: string;
  name: string;
  type: MachineType;
  status: MachineStatus;
  /** 真のEV（プレイヤーには完全には見えない）*/
  trueEV: number;
  /** プレイヤーランクで補正された「見かけのEV」*/
  displayedEV: number;
  /** 確率分布アウトカム配列 */
  outcomes: Outcome[];
  /** 1ゲーム単価（円/G）*/
  costPerUnit: number;
  /** 消費ユニット数（打ち続けるコスト）*/
  timeUnits: number;
  /** 台固有のボラティリティ係数（高いほど分散大）*/
  volatility: number;
  /** 累計ゲーム数（天井管理用）*/
  currentGame: number;
  /** 天井ゲーム数 */
  ceilingGame: number | null;
  /** ハイエナ可能かどうか */
  hyenaEligible: boolean;
}

// ─── プレイヤーランク ─────────────────────────────────────────────────────────
export type PlayerRank =
  | "Novice"     // 初心者: EV誤差 ±40%
  | "Amateur"    // 中級者: EV誤差 ±25%
  | "Regular"    // 上級者: EV誤差 ±15%
  | "Veteran"    // ベテラン: EV誤差 ±8%
  | "Pro"        // プロ: EV誤差 ±3%
  | "Legend";    // 伝説: EV完全把握

export interface PlayerSkill {
  rank: PlayerRank;
  /** 経験値 */
  exp: number;
  /** 次のランクまでに必要な経験値 */
  expToNext: number;
  /** EV表示誤差率 (0〜1) */
  evErrorRate: number;
  /** ハイエナ効率ボーナス (倍率) */
  hyenaBonus: number;
  /** 出禁ゲージ増加抑制率 (0〜1) */
  detectionSuppression: number;
  /** 移動コスト削減 (U数) */
  moveCostReduction: number;
}

// ─── アクション種別 ──────────────────────────────────────────────────────────
export type ActionType =
  | "HYENA"        // ハイエナ: 天井間近台を狙う (2U消費)
  | "SETTING_HUNT" // 設定狙い: 高設定台を狙う  (4U消費)
  | "MOVE"         // 店移動                    (1U消費)
  | "REST"         // 休憩 (Detection回復)      (2U消費)
  | "END_DAY";     // 1日終了

export interface GameAction {
  type: ActionType;
  machineId?: string;
  shopId?: string;
}

// ─── 1回のセッション結果 ────────────────────────────────────────────────────
export interface SessionResult {
  id: string;
  day: number;
  actionType: ActionType;
  machineName: string;
  shopName: string;
  /** 実際に引いたアウトカム */
  outcome: Outcome;
  /** ノイズ込みの実収支（円）*/
  actualProfit: number;
  /** そのセッションの期待値（円）*/
  expectedValue: number;
  /** 消費ユニット */
  unitsUsed: number;
  timestamp: number;
}

// ─── 店舗 ─────────────────────────────────────────────────────────────────
export interface Shop {
  id: string;
  name: string;
  /** 設置台リスト */
  machines: Machine[];
  /** 出禁ゲージ (0〜100) */
  detection: number;
  /** 閉鎖中の残り日数 (0=開店中) */
  closedDaysRemaining: number;
  /** 移動コスト (U数) */
  moveCost: number;
  /** 店の雰囲気 (高=高設定期待大) */
  atmosphere: "hot" | "normal" | "cold";
}

// ─── 1日ごとの記録 ──────────────────────────────────────────────────────────
export interface DailyRecord {
  day: number;
  /** 当日の実収支 */
  dailyProfit: number;
  /** 当日の期待値合計 */
  dailyEV: number;
  /** 当日の生活費 */
  livingCost: number;
  /** 累計実収支 (生活費控除後) */
  cumulativeProfit: number;
  /** 累計期待値 */
  cumulativeEV: number;
  sessions: SessionResult[];
  /** 当日の残りユニット */
  remainingUnits: number;
}

// ─── ゲーム状態 ──────────────────────────────────────────────────────────────
export type GamePhase =
  | "SETUP"       // ゲーム開始前
  | "DAY_START"   // 日の始まり
  | "PLAYING"     // 行動選択中
  | "RESOLVING"   // 抽選演出中
  | "DAY_END"     // 日の終わりレポート
  | "GAME_OVER"   // 破産
  | "VICTORY";    // 目標達成

export interface GameState {
  phase: GamePhase;
  /** 現在の日数 */
  day: number;
  /** 所持金（円）*/
  balance: number;
  /** 残りユニット数 */
  remainingUnits: number;
  /** 現在の店 */
  currentShop: Shop;
  /** 全店舗リスト */
  shops: Shop[];
  /** プレイヤースキル */
  skill: PlayerSkill;
  /** 今日のセッション履歴 */
  todaySessions: SessionResult[];
  /** 全日記録 */
  history: DailyRecord[];
  /** 当日の生活費 */
  livingCost: number;
  /** 最後の抽選結果（演出用）*/
  lastResult: SessionResult | null;
  /** 目標金額 */
  targetBalance: number;
  /** 破産ライン */
  bankruptcyLine: number;
  /** エラーメッセージ */
  errorMessage: string | null;
}

// ─── Reducer アクション ───────────────────────────────────────────────────────
export type GameReducerAction =
  | { type: "START_GAME" }
  | { type: "PERFORM_ACTION"; payload: GameAction }
  | { type: "END_DAY" }
  | { type: "MOVE_TO_SHOP"; payload: { shopId: string } }
  | { type: "CLEAR_ERROR" }
  | { type: "RESET_GAME" };

// ─── グラフ用データ点 ────────────────────────────────────────────────────────
export interface ChartDataPoint {
  day: number;
  /** 累計実収支 */
  actualProfit: number;
  /** 累計期待値 */
  expectedValue: number;
  /** 当日生活費累計 */
  totalLivingCost: number;
}

// ─── UI表示用の台情報（ランク補正済み）─────────────────────────────────────
export interface MachineDisplay extends Omit<Machine, "trueEV"> {
  /** EVの信頼度 (0〜1): ランクが低いほど小さい */
  evConfidence: number;
  /** ハイエナ判定スコア */
  hyenaScore: number | null;
}

// ─── ランク定義マスター ───────────────────────────────────────────────────────
export const RANK_DEFINITIONS: Record<
  PlayerRank,
  {
    evErrorRate: number;
    hyenaBonus: number;
    detectionSuppression: number;
    moveCostReduction: number;
    expToNext: number;
    description: string;
    color: string;
  }
> = {
  Novice: {
    evErrorRate: 0.4,
    hyenaBonus: 1.0,
    detectionSuppression: 0.0,
    moveCostReduction: 0,
    expToNext: 100,
    description: "台のEVがほぼわからない。感覚だけが頼り。",
    color: "#888888",
  },
  Amateur: {
    evErrorRate: 0.25,
    hyenaBonus: 1.1,
    detectionSuppression: 0.1,
    moveCostReduction: 0,
    expToNext: 250,
    description: "少し見えてきた。でもまだ霧の中。",
    color: "#4488ff",
  },
  Regular: {
    evErrorRate: 0.15,
    hyenaBonus: 1.25,
    detectionSuppression: 0.2,
    moveCostReduction: 0,
    expToNext: 500,
    description: "設定判別ができる。天井狙いも安定してきた。",
    color: "#44cc88",
  },
  Veteran: {
    evErrorRate: 0.08,
    hyenaBonus: 1.4,
    detectionSuppression: 0.35,
    moveCostReduction: 1,
    expToNext: 1000,
    description: "データ分析で優位性を掴む。出禁も上手く回避。",
    color: "#ffaa00",
  },
  Pro: {
    evErrorRate: 0.03,
    hyenaBonus: 1.6,
    detectionSuppression: 0.5,
    moveCostReduction: 1,
    expToNext: 3000,
    description: "EV追求のプロ。感情はない、あるのは期待値のみ。",
    color: "#ff4444",
  },
  Legend: {
    evErrorRate: 0.0,
    hyenaBonus: 2.0,
    detectionSuppression: 0.7,
    moveCostReduction: 2,
    expToNext: Infinity,
    description: "完全情報。機械の如き精度で期待値を刈り取る。",
    color: "#ffd700",
  },
};

// ─── ゲーム定数 ──────────────────────────────────────────────────────────────
export const GAME_CONSTANTS = {
  /** 1日のユニット数 */
  DAILY_UNITS: 12,
  /** ハイエナの消費U */
  HYENA_COST: 2,
  /** 設定狙いの消費U */
  SETTING_HUNT_COST: 4,
  /** 店移動の消費U */
  MOVE_COST: 1,
  /** 休憩の消費U */
  REST_COST: 2,
  /** 初期生活費 */
  INITIAL_LIVING_COST: 5000,
  /** 生活費増加ペース (N日ごと) */
  LIVING_COST_INCREASE_INTERVAL: 5,
  /** 生活費増加額 */
  LIVING_COST_INCREASE: 1000,
  /** 抽選ノイズ幅 (±円) */
  OUTCOME_NOISE: 2000,
  /** 出禁ゲージ上限 */
  MAX_DETECTION: 100,
  /** ハイエナ時の出禁増加量 */
  HYENA_DETECTION_INCREASE: 15,
  /** 移動時の出禁増加量 */
  MOVE_DETECTION_INCREASE: 5,
  /** 設定狙い時の出禁増加量 */
  SETTING_DETECTION_INCREASE: 8,
  /** 出禁ゲージ100%時の閉鎖日数 */
  CLOSURE_DAYS: 3,
  /** 初期所持金 */
  INITIAL_BALANCE: 100000,
  /** 目標金額 */
  TARGET_BALANCE: 500000,
  /** 破産ライン */
  BANKRUPTCY_LINE: 0,
} as const;

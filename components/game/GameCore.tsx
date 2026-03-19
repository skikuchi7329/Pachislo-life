"use client";

// =============================================================================
// Pachislo Life: The Edge of EV — GameCore (State Machine)
// useReducer による堅牢な状態管理
// "制御できるのは行動だけ。結果は確率が決める。"
// =============================================================================

import React, {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useMemo,
} from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  TrendingUp,
  TrendingDown,
  Zap,
  AlertTriangle,
  MapPin,
  Clock,
  Target,
  Star,
  Shield,
  ChevronRight,
  Activity,
} from "lucide-react";

import {
  GameState,
  GameReducerAction,
  GameAction,
  Machine,
  GAME_CONSTANTS,
  RANK_DEFINITIONS,
} from "@/types/game";
import {
  createInitialState,
  executeSession,
  buildDailyRecord,
  calculateLivingCost,
  applySkillToMachine,
  canMoveToShop,
  getEVColor,
  evaluateEV,
  calculateHyenaValue,
} from "@/lib/gameEngine";
import ResultDisplay from "@/components/ui/ResultDisplay";

// ─── Reducer ────────────────────────────────────────────────────────────────
function gameReducer(state: GameState, action: GameReducerAction): GameState {
  switch (action.type) {
    case "START_GAME":
      return { ...createInitialState(), phase: "PLAYING" };

    case "RESET_GAME":
      return createInitialState();

    case "CLEAR_ERROR":
      return { ...state, errorMessage: null };

    case "MOVE_TO_SHOP": {
      const { shopId } = action.payload;
      const targetShop = state.shops.find((s) => s.id === shopId);
      if (!targetShop) return state;

      const { canMove, reason } = canMoveToShop(
        targetShop,
        state.remainingUnits,
        state.skill
      );
      if (!canMove) {
        return { ...state, errorMessage: reason ?? "移動できません" };
      }

      const moveCost = Math.max(
        1,
        targetShop.moveCost - state.skill.moveCostReduction
      );

      return {
        ...state,
        currentShop: targetShop,
        remainingUnits: state.remainingUnits - moveCost,
        errorMessage: null,
      };
    }

    case "PERFORM_ACTION": {
      const { payload } = action;
      const machine = state.currentShop.machines.find(
        (m) => m.id === payload.machineId
      );

      if (!machine) {
        return { ...state, errorMessage: "台が見つかりません" };
      }

      if (machine.status === "occupied") {
        return { ...state, errorMessage: "この台は他の客が使用中です" };
      }

      if (state.currentShop.closedDaysRemaining > 0) {
        return { ...state, errorMessage: "この店は現在出禁閉鎖中です" };
      }

      const requiredUnits =
        payload.type === "HYENA"
          ? GAME_CONSTANTS.HYENA_COST
          : payload.type === "SETTING_HUNT"
          ? GAME_CONSTANTS.SETTING_HUNT_COST
          : 2;

      if (state.remainingUnits < requiredUnits) {
        return {
          ...state,
          errorMessage: `ユニット不足 (必要: ${requiredUnits}U, 残り: ${state.remainingUnits}U)`,
        };
      }

      const { session, updatedShop, updatedSkill, shopClosed } =
        executeSession(
          payload,
          machine,
          state.currentShop,
          state.skill,
          state.day
        );

      const newBalance = state.balance + session.actualProfit;
      const newUnits = state.remainingUnits - session.unitsUsed;
      const newSessions = [...state.todaySessions, session];

      // 店の更新
      const updatedShops = state.shops.map((s) =>
        s.id === updatedShop.id ? updatedShop : s
      );

      let newPhase = state.phase;
      let errorMessage: string | null = null;

      if (shopClosed) {
        errorMessage = `⚠️ 出禁！${updatedShop.name}が${GAME_CONSTANTS.CLOSURE_DAYS}日間閉鎖されました。`;
      }

      if (newBalance <= state.bankruptcyLine) {
        newPhase = "GAME_OVER";
      } else if (newBalance >= state.targetBalance) {
        newPhase = "VICTORY";
      }

      return {
        ...state,
        phase: newPhase,
        balance: newBalance,
        remainingUnits: Math.max(0, newUnits),
        currentShop: updatedShop,
        shops: updatedShops,
        skill: updatedSkill,
        todaySessions: newSessions,
        lastResult: session,
        errorMessage,
      };
    }

    case "END_DAY": {
      const prevRecord = state.history[state.history.length - 1];
      const prevCumulativeProfit = prevRecord?.cumulativeProfit ?? 0;
      const prevCumulativeEV = prevRecord?.cumulativeEV ?? 0;

      const record = buildDailyRecord(
        state.day,
        state.todaySessions,
        state.livingCost,
        prevCumulativeProfit,
        prevCumulativeEV
      );

      const newBalance = state.balance - state.livingCost;
      const newDay = state.day + 1;
      const newLivingCost = calculateLivingCost(newDay);

      // 閉鎖中の店のカウントダウン
      const updatedShops = state.shops.map((shop) =>
        shop.closedDaysRemaining > 0
          ? { ...shop, closedDaysRemaining: shop.closedDaysRemaining - 1 }
          : shop
      );

      let newPhase: GameState["phase"] = "DAY_END";
      if (newBalance <= state.bankruptcyLine) {
        newPhase = "GAME_OVER";
      } else if (newBalance >= state.targetBalance) {
        newPhase = "VICTORY";
      }

      return {
        ...state,
        phase: newPhase,
        day: newDay,
        balance: newBalance,
        remainingUnits: GAME_CONSTANTS.DAILY_UNITS,
        shops: updatedShops,
        todaySessions: [],
        history: [...state.history, record],
        livingCost: newLivingCost,
        lastResult: null,
        errorMessage: null,
      };
    }

    default:
      return state;
  }
}

// ─── Context ─────────────────────────────────────────────────────────────────
interface GameContextValue {
  state: GameState;
  dispatch: React.Dispatch<GameReducerAction>;
  performAction: (action: GameAction) => void;
  endDay: () => void;
  moveToShop: (shopId: string) => void;
  resetGame: () => void;
}

const GameContext = createContext<GameContextValue | null>(null);

export const useGame = () => {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error("useGame must be used within GameProvider");
  return ctx;
};

// ─── Provider ─────────────────────────────────────────────────────────────────
export function GameProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(gameReducer, undefined, createInitialState);

  const performAction = useCallback(
    (action: GameAction) => dispatch({ type: "PERFORM_ACTION", payload: action }),
    []
  );
  const endDay = useCallback(() => dispatch({ type: "END_DAY" }), []);
  const moveToShop = useCallback(
    (shopId: string) => dispatch({ type: "MOVE_TO_SHOP", payload: { shopId } }),
    []
  );
  const resetGame = useCallback(() => dispatch({ type: "RESET_GAME" }), []);

  return (
    <GameContext.Provider
      value={{ state, dispatch, performAction, endDay, moveToShop, resetGame }}
    >
      {children}
    </GameContext.Provider>
  );
}

// ─── コンポーネント群 ──────────────────────────────────────────────────────────

// ── ヘッダーHUD ────────────────────────────────────────────────────────────
function HUD() {
  const { state } = useGame();
  const rankDef = RANK_DEFINITIONS[state.skill.rank];
  const balanceDiff = state.balance - GAME_CONSTANTS.INITIAL_BALANCE;

  return (
    <motion.div
      className="grid grid-cols-2 md:grid-cols-4 gap-2 p-3 bg-dark-800 border border-dark-600 rounded-lg"
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* 所持金 */}
      <div className="flex flex-col">
        <span className="text-xs text-gray-500 uppercase tracking-wider">BALANCE</span>
        <motion.span
          key={state.balance}
          className={`text-xl font-bold font-mono ${
            state.balance > GAME_CONSTANTS.INITIAL_BALANCE
              ? "text-neon-green"
              : state.balance < GAME_CONSTANTS.INITIAL_BALANCE * 0.5
              ? "text-neon-red"
              : "text-white"
          }`}
          initial={{ scale: 1.2 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 400 }}
        >
          ¥{state.balance.toLocaleString()}
        </motion.span>
        <span
          className={`text-xs font-mono ${balanceDiff >= 0 ? "text-neon-green" : "text-neon-red"}`}
        >
          {balanceDiff >= 0 ? "+" : ""}
          {balanceDiff.toLocaleString()}
        </span>
      </div>

      {/* 日数 */}
      <div className="flex flex-col">
        <span className="text-xs text-gray-500 uppercase tracking-wider">DAY</span>
        <span className="text-xl font-bold font-mono text-neon-blue">
          {state.day}
        </span>
        <span className="text-xs text-gray-400">
          生活費: ¥{state.livingCost.toLocaleString()}
        </span>
      </div>

      {/* ユニット */}
      <div className="flex flex-col">
        <span className="text-xs text-gray-500 uppercase tracking-wider">TIME UNITS</span>
        <div className="flex gap-1 mt-1">
          {Array.from({ length: GAME_CONSTANTS.DAILY_UNITS }).map((_, i) => (
            <div
              key={i}
              className={`h-3 w-2 rounded-sm transition-colors ${
                i < state.remainingUnits
                  ? "bg-neon-gold"
                  : "bg-dark-600"
              }`}
            />
          ))}
        </div>
        <span className="text-xs text-gray-400 mt-1">{state.remainingUnits}U 残</span>
      </div>

      {/* ランク */}
      <div className="flex flex-col">
        <span className="text-xs text-gray-500 uppercase tracking-wider">RANK</span>
        <span
          className="text-xl font-bold"
          style={{ color: rankDef.color }}
        >
          {state.skill.rank}
        </span>
        <div className="relative h-1 bg-dark-600 rounded-full mt-1">
          <div
            className="absolute h-full rounded-full transition-all duration-500"
            style={{
              width: `${Math.min(100, (state.skill.exp / state.skill.expToNext) * 100)}%`,
              backgroundColor: rankDef.color,
            }}
          />
        </div>
      </div>
    </motion.div>
  );
}

// ── 台カード ─────────────────────────────────────────────────────────────────
function MachineCard({ machine }: { machine: Machine }) {
  const { state, performAction } = useGame();
  const displayMachine = useMemo(
    () => applySkillToMachine(machine, state.skill),
    [machine, state.skill]
  );
  const hyenaValue = useMemo(
    () => calculateHyenaValue(machine, state.skill),
    [machine, state.skill]
  );
  const evColor = getEVColor(displayMachine.displayedEV);
  const evStrength = evaluateEV(displayMachine.displayedEV);
  const evConfidencePct = Math.round(displayMachine.evConfidence * 100);

  const canHyena =
    machine.hyenaEligible &&
    machine.status === "available" &&
    state.remainingUnits >= GAME_CONSTANTS.HYENA_COST;

  const canSettingHunt =
    machine.status === "available" &&
    state.remainingUnits >= GAME_CONSTANTS.SETTING_HUNT_COST;

  const isOccupied = machine.status === "occupied";

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={isOccupied ? {} : { scale: 1.02 }}
      className={`relative p-3 rounded-lg border transition-colors ${
        isOccupied
          ? "border-dark-600 bg-dark-800 opacity-50"
          : "border-dark-500 bg-dark-700 hover:border-dark-400"
      }`}
    >
      {/* 台名・タイプ */}
      <div className="flex items-start justify-between mb-2">
        <div>
          <p className="font-bold text-white text-sm leading-tight">{machine.name}</p>
          <span className="text-xs text-gray-500 uppercase">{machine.type}</span>
        </div>
        {isOccupied && (
          <span className="text-xs bg-dark-600 text-gray-400 px-2 py-0.5 rounded">
            着台中
          </span>
        )}
        {machine.hyenaEligible && !isOccupied && (
          <span className="text-xs bg-yellow-900/50 text-neon-gold px-2 py-0.5 rounded border border-yellow-700/30">
            天井狙い可
          </span>
        )}
      </div>

      {/* EV表示 */}
      <div className="mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500">期待値</span>
          <span
            className="text-lg font-bold font-mono"
            style={{ color: evColor }}
          >
            {displayMachine.displayedEV > 0 ? "+" : ""}
            {displayMachine.displayedEV.toLocaleString()}円
          </span>
        </div>
        {/* EV信頼度バー */}
        <div className="flex items-center gap-1 mt-1">
          <span className="text-xs text-gray-600">精度</span>
          <div className="flex-1 h-1 bg-dark-600 rounded-full">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${evConfidencePct}%`,
                backgroundColor: evColor,
                opacity: 0.7,
              }}
            />
          </div>
          <span className="text-xs text-gray-500">{evConfidencePct}%</span>
        </div>
        {evStrength === "terrible" && (
          <p className="text-xs text-neon-red mt-0.5 animate-pulse-fast">
            ⚠ 期待値マイナス大。打つべきか考えろ。
          </p>
        )}
        {evStrength === "excellent" && (
          <p className="text-xs text-neon-green mt-0.5">
            ✓ 強い優位性あり。即打ち推奨。
          </p>
        )}
      </div>

      {/* ゲーム数・天井 */}
      {machine.ceilingGame !== null && (
        <div className="mb-2">
          <div className="flex justify-between text-xs text-gray-500 mb-0.5">
            <span>G数: {machine.currentGame} / {machine.ceilingGame}</span>
            {hyenaValue > 0 && (
              <span style={{ color: hyenaValue > 60 ? "#ffd700" : "#888" }}>
                ハイエナ: {hyenaValue}pt
              </span>
            )}
          </div>
          <div className="h-1 bg-dark-600 rounded-full">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${(machine.currentGame / machine.ceilingGame) * 100}%`,
                backgroundColor:
                  hyenaValue > 70 ? "#ffd700" : hyenaValue > 40 ? "#ffaa00" : "#444",
              }}
            />
          </div>
        </div>
      )}

      {/* ボラティリティ */}
      <div className="flex items-center gap-1 mb-2">
        <Activity size={10} className="text-gray-600" />
        <span className="text-xs text-gray-600">
          ボラ: {"▮".repeat(Math.min(5, Math.round(machine.volatility * 2)))}
          {"▯".repeat(Math.max(0, 5 - Math.round(machine.volatility * 2)))}
        </span>
      </div>

      {/* アクションボタン */}
      {!isOccupied && (
        <div className="flex gap-1 mt-2">
          {machine.hyenaEligible && (
            <button
              onClick={() =>
                performAction({
                  type: "HYENA",
                  machineId: machine.id,
                })
              }
              disabled={!canHyena}
              className={`flex-1 py-1.5 px-2 text-xs font-bold rounded border transition-all ${
                canHyena
                  ? "bg-yellow-900/30 border-yellow-600/50 text-neon-gold hover:bg-yellow-800/40 hover:scale-105 active:scale-95"
                  : "bg-dark-600 border-dark-500 text-gray-600 cursor-not-allowed"
              }`}
            >
              ハイエナ (2U)
            </button>
          )}
          <button
            onClick={() =>
              performAction({
                type: "SETTING_HUNT",
                machineId: machine.id,
              })
            }
            disabled={!canSettingHunt}
            className={`flex-1 py-1.5 px-2 text-xs font-bold rounded border transition-all ${
              canSettingHunt
                ? "bg-blue-900/30 border-blue-600/50 text-neon-blue hover:bg-blue-800/40 hover:scale-105 active:scale-95"
                : "bg-dark-600 border-dark-500 text-gray-600 cursor-not-allowed"
            }`}
          >
            設定狙い (4U)
          </button>
        </div>
      )}
    </motion.div>
  );
}

// ── 直近結果フラッシュ ─────────────────────────────────────────────────────
function LastResultFlash() {
  const { state } = useGame();
  const result = state.lastResult;

  return (
    <AnimatePresence mode="wait">
      {result && (
        <motion.div
          key={result.id}
          initial={{ opacity: 0, y: -30, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 30, scale: 0.9 }}
          transition={{ type: "spring", stiffness: 500, damping: 30 }}
          className={`p-3 rounded-lg border ${
            result.actualProfit >= 0
              ? "bg-green-900/20 border-green-600/40"
              : "bg-red-900/20 border-red-600/40"
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs text-gray-400">
                {result.machineName} — {result.outcome.label}
              </span>
              <div className="flex items-center gap-2 mt-0.5">
                {result.actualProfit >= 0 ? (
                  <TrendingUp className="text-neon-green" size={16} />
                ) : (
                  <TrendingDown className="text-neon-red" size={16} />
                )}
                <motion.span
                  key={result.actualProfit}
                  className={`text-2xl font-bold font-mono ${
                    result.actualProfit >= 0 ? "text-neon-green" : "text-neon-red"
                  }`}
                  initial={{ scale: 1.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 300 }}
                >
                  {result.actualProfit >= 0 ? "+" : ""}
                  {result.actualProfit.toLocaleString()}円
                </motion.span>
              </div>
            </div>
            <div className="text-right text-xs text-gray-500">
              <p>EV: {result.expectedValue > 0 ? "+" : ""}{result.expectedValue.toLocaleString()}</p>
              <p>ズレ: {(result.actualProfit - result.expectedValue) > 0 ? "+" : ""}{(result.actualProfit - result.expectedValue).toLocaleString()}</p>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── 店舗ナビゲーション ─────────────────────────────────────────────────────
function ShopNavigator() {
  const { state, moveToShop } = useGame();

  return (
    <div className="space-y-1">
      <h3 className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-1">
        <MapPin size={10} />
        店舗選択
      </h3>
      <div className="grid grid-cols-2 gap-1">
        {state.shops.map((shop) => {
          const isCurrent = shop.id === state.currentShop.id;
          const isClosed = shop.closedDaysRemaining > 0;
          const atmosphereColor =
            shop.atmosphere === "hot"
              ? "text-neon-red"
              : shop.atmosphere === "cold"
              ? "text-neon-blue"
              : "text-gray-400";

          return (
            <button
              key={shop.id}
              onClick={() => !isCurrent && moveToShop(shop.id)}
              disabled={isCurrent || isClosed}
              className={`p-2 rounded border text-left transition-all ${
                isCurrent
                  ? "border-neon-gold/50 bg-yellow-900/20 text-neon-gold"
                  : isClosed
                  ? "border-dark-600 bg-dark-800 text-gray-600 cursor-not-allowed"
                  : "border-dark-600 bg-dark-700 text-gray-300 hover:border-dark-400 hover:bg-dark-600"
              }`}
            >
              <p className="text-xs font-bold truncate">{shop.name}</p>
              <div className="flex justify-between items-center mt-0.5">
                <span className={`text-xs ${atmosphereColor}`}>
                  {shop.atmosphere === "hot"
                    ? "🔥 熱い"
                    : shop.atmosphere === "cold"
                    ? "🧊 冷たい"
                    : "😐 普通"}
                </span>
                {isClosed && (
                  <span className="text-xs text-neon-red">
                    {shop.closedDaysRemaining}日閉鎖
                  </span>
                )}
                {!isCurrent && !isClosed && (
                  <span className="text-xs text-gray-600">
                    -{Math.max(1, shop.moveCost - state.skill.moveCostReduction)}U
                  </span>
                )}
              </div>
              {/* 出禁ゲージ */}
              {!isClosed && shop.detection > 0 && (
                <div className="mt-1 h-0.5 bg-dark-600 rounded-full">
                  <div
                    className="h-full rounded-full bg-neon-red transition-all"
                    style={{ width: `${shop.detection}%` }}
                  />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── ゲームオーバー / ビクトリー画面 ──────────────────────────────────────
function EndScreen() {
  const { state, resetGame } = useGame();
  const isVictory = state.phase === "VICTORY";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      className="fixed inset-0 flex items-center justify-center bg-black/90 z-50"
    >
      <div
        className={`p-8 rounded-xl border-2 text-center max-w-md w-full mx-4 ${
          isVictory
            ? "border-neon-gold bg-yellow-900/20"
            : "border-neon-red bg-red-900/20"
        }`}
      >
        <motion.div
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ repeat: Infinity, duration: 2 }}
          className="text-6xl mb-4"
        >
          {isVictory ? "👑" : "💸"}
        </motion.div>
        <h2
          className={`text-3xl font-bold mb-2 ${
            isVictory ? "text-neon-gold" : "text-neon-red"
          }`}
        >
          {isVictory ? "VICTORY!" : "GAME OVER"}
        </h2>
        <p className="text-gray-300 mb-4">
          {isVictory
            ? `目標¥${state.targetBalance.toLocaleString()}を達成！\n真のプロへの第一歩。`
            : "資金が底をついた。期待値通りには行かないのが現実だ。"}
        </p>
        <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
          <div>
            <p className="text-gray-500">最終所持金</p>
            <p className={`text-xl font-bold font-mono ${isVictory ? "text-neon-gold" : "text-neon-red"}`}>
              ¥{state.balance.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-gray-500">到達日数</p>
            <p className="text-xl font-bold font-mono text-neon-blue">
              {state.day}日
            </p>
          </div>
          <div>
            <p className="text-gray-500">最終ランク</p>
            <p
              className="text-xl font-bold"
              style={{ color: RANK_DEFINITIONS[state.skill.rank].color }}
            >
              {state.skill.rank}
            </p>
          </div>
          <div>
            <p className="text-gray-500">総セッション数</p>
            <p className="text-xl font-bold font-mono text-white">
              {state.history.reduce((sum, d) => sum + d.sessions.length, 0)}
            </p>
          </div>
        </div>
        <button
          onClick={resetGame}
          className="w-full py-3 rounded-lg border-2 border-neon-gold text-neon-gold font-bold hover:bg-neon-gold hover:text-black transition-all"
        >
          もう一度
        </button>
      </div>
    </motion.div>
  );
}

// ── エラートースト ────────────────────────────────────────────────────────
function ErrorToast() {
  const { state, dispatch } = useGame();

  return (
    <AnimatePresence>
      {state.errorMessage && (
        <motion.div
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 50 }}
          className="fixed top-4 right-4 z-40 max-w-xs p-3 bg-dark-700 border border-neon-red/50 rounded-lg"
          onClick={() => dispatch({ type: "CLEAR_ERROR" })}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle size={14} className="text-neon-red mt-0.5 shrink-0" />
            <p className="text-sm text-gray-300">{state.errorMessage}</p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── 出禁ゲージ表示 ────────────────────────────────────────────────────────
function DetectionGauge() {
  const { state } = useGame();
  const detection = state.currentShop.detection;
  const color =
    detection >= 80
      ? "#ff3366"
      : detection >= 50
      ? "#ffaa00"
      : "#00ff88";

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-gray-500 flex items-center gap-1">
          <Shield size={10} />
          出禁ゲージ: {state.currentShop.name}
        </span>
        <span style={{ color }}>{detection}%</span>
      </div>
      <div className="h-2 bg-dark-600 rounded-full overflow-hidden">
        <motion.div
          className="h-full rounded-full"
          style={{ backgroundColor: color }}
          animate={{ width: `${detection}%` }}
          transition={{ type: "spring", stiffness: 200 }}
        />
      </div>
      {detection >= 70 && (
        <p className="text-xs text-neon-red animate-pulse">
          ⚠ 出禁リスク高。移動を検討せよ。
        </p>
      )}
    </div>
  );
}

// ─── メインゲームUI ──────────────────────────────────────────────────────────
function GameUI() {
  const { state, endDay } = useGame();
  const canEndDay = state.phase === "PLAYING";
  const showDayEnd = state.phase === "DAY_END";

  return (
    <div className="min-h-screen bg-dark-900 text-white">
      <div className="max-w-4xl mx-auto p-3 space-y-3">
        {/* タイトルバー */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-neon-gold animate-flicker">
              Pachislo Life
            </h1>
            <p className="text-xs text-gray-600">The Edge of EV</p>
          </div>
          <div className="flex items-center gap-3 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <Target size={10} />
              目標: ¥{state.targetBalance.toLocaleString()}
            </span>
            <span className="flex items-center gap-1">
              <Star size={10} />
              {state.skill.rank}
            </span>
          </div>
        </div>

        {/* HUD */}
        <HUD />

        {/* 直近結果 */}
        {state.lastResult && <LastResultFlash />}

        {/* メインコンテンツ */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* 左: 店舗・出禁 */}
          <div className="space-y-3">
            <DetectionGauge />
            <ShopNavigator />

            {/* 日終了ボタン */}
            <button
              onClick={endDay}
              disabled={!canEndDay}
              className={`w-full py-2.5 px-4 rounded-lg border font-bold text-sm flex items-center justify-center gap-2 transition-all ${
                canEndDay
                  ? "border-neon-purple/60 bg-purple-900/20 text-neon-purple hover:bg-purple-900/30 hover:scale-105 active:scale-95"
                  : "border-dark-600 text-gray-600 cursor-not-allowed"
              }`}
            >
              <Clock size={14} />
              {state.remainingUnits === 0 ? "強制終了 →" : "1日を終える"}
              <ChevronRight size={14} />
            </button>
          </div>

          {/* 中央〜右: 台リスト */}
          <div className="md:col-span-2 space-y-2">
            <h3 className="text-xs text-gray-500 uppercase tracking-wider flex items-center gap-1">
              <Zap size={10} />
              {state.currentShop.name} — 設置台
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {state.currentShop.machines.map((machine) => (
                <MachineCard key={machine.id} machine={machine} />
              ))}
            </div>
          </div>
        </div>

        {/* 日終了レポート */}
        <AnimatePresence>
          {showDayEnd && state.history.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
            >
              <ResultDisplay />
            </motion.div>
          )}
        </AnimatePresence>

        {/* 履歴がある場合はグラフ常時表示 */}
        {state.history.length > 0 && state.phase === "PLAYING" && (
          <ResultDisplay compact />
        )}
      </div>

      {/* エンドスクリーン */}
      {(state.phase === "GAME_OVER" || state.phase === "VICTORY") && (
        <EndScreen />
      )}

      {/* エラートースト */}
      <ErrorToast />
    </div>
  );
}

// ─── エクスポート ─────────────────────────────────────────────────────────────
export default function GameCore() {
  return (
    <GameProvider>
      <GameUI />
    </GameProvider>
  );
}

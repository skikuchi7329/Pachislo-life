"use client";

// =============================================================================
// Pachislo Life: The Edge of EV — ResultDisplay
// 収支ダッシュボード & 分析グラフ
// "数字は嘘をつかない。お前の行動が嘘をついているだけだ。"
// =============================================================================

import React, { useMemo } from "react";
import { motion } from "framer-motion";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
  Area,
  AreaChart,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  BarChart2,
  AlertCircle,
  CheckCircle,
  Zap,
} from "lucide-react";
import { useGame } from "@/components/game/GameCore";
import { buildChartData } from "@/lib/gameEngine";
import { DailyRecord, ChartDataPoint } from "@/types/game";

// ─── カスタムツールチップ ─────────────────────────────────────────────────────
interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value: number; name: string; color: string }>;
  label?: number;
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
  if (!active || !payload || !payload.length) return null;

  return (
    <div className="bg-dark-800 border border-dark-500 rounded-lg p-3 text-xs shadow-xl">
      <p className="text-gray-400 mb-2 font-bold">Day {label}</p>
      {payload.map((entry) => (
        <div key={entry.name} className="flex justify-between gap-4 mb-1">
          <span style={{ color: entry.color }}>{entry.name}</span>
          <span
            className="font-mono font-bold"
            style={{ color: entry.value >= 0 ? "#00ff88" : "#ff3366" }}
          >
            {entry.value >= 0 ? "+" : ""}
            {entry.value.toLocaleString()}円
          </span>
        </div>
      ))}
      {payload.length >= 2 && (
        <div className="border-t border-dark-600 mt-2 pt-2 flex justify-between gap-4">
          <span className="text-gray-500">乖離</span>
          <span
            className={`font-mono font-bold ${
              payload[0].value - payload[1].value > 0
                ? "text-neon-green"
                : "text-neon-red"
            }`}
          >
            {(payload[0].value - payload[1].value) >= 0 ? "+" : ""}
            {(payload[0].value - payload[1].value).toLocaleString()}円
          </span>
        </div>
      )}
    </div>
  );
}

// ─── 統計カード ───────────────────────────────────────────────────────────────
interface StatCardProps {
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  positive?: boolean;
  negative?: boolean;
  icon?: React.ReactNode;
  small?: boolean;
}

function StatCard({
  label,
  value,
  prefix = "¥",
  suffix = "",
  icon,
  small = false,
}: StatCardProps) {
  const isPositive = value > 0;
  const isNegative = value < 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-dark-700 border border-dark-500 rounded-lg p-3"
    >
      <div className="flex items-center gap-1 mb-1">
        {icon && <span className="text-gray-500">{icon}</span>}
        <span className="text-xs text-gray-500 uppercase tracking-wider">
          {label}
        </span>
      </div>
      <div className="flex items-end gap-1">
        {isPositive && <TrendingUp size={small ? 12 : 16} className="text-neon-green mb-0.5" />}
        {isNegative && <TrendingDown size={small ? 12 : 16} className="text-neon-red mb-0.5" />}
        {!isPositive && !isNegative && <Minus size={small ? 12 : 16} className="text-gray-400 mb-0.5" />}
        <motion.span
          key={value}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: "spring", stiffness: 400 }}
          className={`font-bold font-mono ${small ? "text-lg" : "text-2xl"} ${
            isPositive
              ? "text-neon-green"
              : isNegative
              ? "text-neon-red"
              : "text-gray-300"
          }`}
        >
          {isPositive ? "+" : ""}
          {prefix}
          {value.toLocaleString()}
          {suffix}
        </motion.span>
      </div>
    </motion.div>
  );
}

// ─── 日次サマリーテーブル ─────────────────────────────────────────────────────
function DailySummaryTable({ record }: { record: DailyRecord }) {
  const evDeviation = record.dailyProfit - record.dailyEV;
  const isLucky = evDeviation > 0;

  return (
    <div className="bg-dark-800 border border-dark-600 rounded-lg p-3">
      <h4 className="text-sm font-bold text-gray-300 mb-3 flex items-center gap-2">
        <BarChart2 size={14} className="text-neon-blue" />
        Day {record.day} — セッション詳細
      </h4>

      {/* サマリー行 */}
      <div className="grid grid-cols-3 gap-2 mb-3 text-xs">
        <div className="text-center">
          <p className="text-gray-500">実収支</p>
          <p
            className={`font-bold font-mono ${
              record.dailyProfit >= 0 ? "text-neon-green" : "text-neon-red"
            }`}
          >
            {record.dailyProfit >= 0 ? "+" : ""}
            {record.dailyProfit.toLocaleString()}円
          </p>
        </div>
        <div className="text-center">
          <p className="text-gray-500">期待値合計</p>
          <p
            className={`font-bold font-mono ${
              record.dailyEV >= 0 ? "text-neon-green" : "text-neon-red"
            }`}
          >
            {record.dailyEV >= 0 ? "+" : ""}
            {record.dailyEV.toLocaleString()}円
          </p>
        </div>
        <div className="text-center">
          <p className="text-gray-500">運要素</p>
          <div className="flex items-center justify-center gap-1">
            {isLucky ? (
              <CheckCircle size={12} className="text-neon-green" />
            ) : (
              <AlertCircle size={12} className="text-neon-red" />
            )}
            <p
              className={`font-bold font-mono ${
                isLucky ? "text-neon-green" : "text-neon-red"
              }`}
            >
              {isLucky ? "+" : ""}
              {evDeviation.toLocaleString()}円
            </p>
          </div>
        </div>
      </div>

      {/* セッションリスト */}
      {record.sessions.length > 0 ? (
        <div className="space-y-1">
          {record.sessions.map((session) => (
            <motion.div
              key={session.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              className="flex items-center justify-between text-xs py-1 border-b border-dark-600 last:border-0"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`px-1.5 py-0.5 rounded text-xs font-bold ${
                    session.actionType === "HYENA"
                      ? "bg-yellow-900/40 text-neon-gold"
                      : "bg-blue-900/40 text-neon-blue"
                  }`}
                >
                  {session.actionType === "HYENA" ? "ハイエナ" : "設定狙い"}
                </span>
                <div>
                  <p className="text-gray-300 font-medium">{session.machineName}</p>
                  <p className="text-gray-600">{session.outcome.label}</p>
                </div>
              </div>
              <div className="text-right">
                <p
                  className={`font-mono font-bold ${
                    session.actualProfit >= 0 ? "text-neon-green" : "text-neon-red"
                  }`}
                >
                  {session.actualProfit >= 0 ? "+" : ""}
                  {session.actualProfit.toLocaleString()}
                </p>
                <p className="text-gray-600 text-xs">
                  EV: {session.expectedValue >= 0 ? "+" : ""}
                  {session.expectedValue.toLocaleString()}
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-gray-600 text-center py-2">
          本日のセッションなし
        </p>
      )}

      {/* 生活費 */}
      <div className="mt-2 pt-2 border-t border-dark-600 flex justify-between text-xs">
        <span className="text-gray-500">生活費</span>
        <span className="text-neon-red font-mono">
          -¥{record.livingCost.toLocaleString()}
        </span>
      </div>
    </div>
  );
}

// ─── メイングラフ ─────────────────────────────────────────────────────────────
function ProfitChart({ data }: { data: ChartDataPoint[] }) {
  if (data.length === 0) return null;

  const maxAbs = Math.max(
    ...data.flatMap((d) => [
      Math.abs(d.actualProfit),
      Math.abs(d.expectedValue),
    ])
  );
  const yDomain = [-(maxAbs * 1.2), maxAbs * 1.2];

  return (
    <div className="bg-dark-800 border border-dark-600 rounded-lg p-3">
      <h4 className="text-sm font-bold text-gray-300 mb-3 flex items-center gap-2">
        <Zap size={14} className="text-neon-gold" />
        累計収支 vs 期待値ライン
      </h4>
      <ResponsiveContainer width="100%" height={220}>
        <AreaChart
          data={data}
          margin={{ top: 5, right: 5, left: 0, bottom: 5 }}
        >
          <defs>
            <linearGradient id="gradActual" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="5%"
                stopColor="#00ff88"
                stopOpacity={0.15}
              />
              <stop
                offset="95%"
                stopColor="#00ff88"
                stopOpacity={0.02}
              />
            </linearGradient>
            <linearGradient id="gradEV" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="5%"
                stopColor="#00ccff"
                stopOpacity={0.1}
              />
              <stop
                offset="95%"
                stopColor="#00ccff"
                stopOpacity={0.02}
              />
            </linearGradient>
          </defs>
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#1a1a28"
            vertical={false}
          />
          <XAxis
            dataKey="day"
            tick={{ fill: "#666", fontSize: 10 }}
            axisLine={{ stroke: "#1a1a28" }}
            tickLine={false}
            label={{
              value: "Day",
              position: "insideBottomRight",
              fill: "#555",
              fontSize: 10,
            }}
          />
          <YAxis
            domain={yDomain}
            tick={{ fill: "#666", fontSize: 10 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) =>
              v >= 10000 ? `${(v / 10000).toFixed(0)}万` : `${v / 1000}k`
            }
          />
          <Tooltip content={<CustomTooltip />} />
          <Legend
            wrapperStyle={{ fontSize: "11px", color: "#888" }}
            iconType="circle"
          />
          <ReferenceLine
            y={0}
            stroke="#333"
            strokeDasharray="4 4"
            label={{ value: "±0", fill: "#555", fontSize: 10 }}
          />
          <Area
            type="monotone"
            dataKey="expectedValue"
            stroke="#00ccff"
            strokeWidth={1.5}
            strokeDasharray="6 3"
            fill="url(#gradEV)"
            dot={false}
            name="累計期待値"
          />
          <Area
            type="monotone"
            dataKey="actualProfit"
            stroke="#00ff88"
            strokeWidth={2}
            fill="url(#gradActual)"
            dot={{ fill: "#00ff88", r: 3 }}
            activeDot={{ r: 5, fill: "#00ff88" }}
            name="累計実収支"
          />
        </AreaChart>
      </ResponsiveContainer>
      <p className="text-xs text-gray-600 text-center mt-1">
        実収支と期待値のズレ = 運。長期では期待値に収束する。
      </p>
    </div>
  );
}

// ─── EV vs 実収支バー比較 ─────────────────────────────────────────────────────
function EVComparisonBars({ data }: { data: ChartDataPoint[] }) {
  if (data.length === 0) return null;

  const lastPoint = data[data.length - 1];
  const evGap = lastPoint.actualProfit - lastPoint.expectedValue;
  const isAhead = evGap > 0;

  return (
    <div className="bg-dark-800 border border-dark-600 rounded-lg p-3">
      <h4 className="text-sm font-bold text-gray-300 mb-3">
        期待値 vs 実収支 (現在)
      </h4>
      <ResponsiveContainer width="100%" height={100}>
        <LineChart
          data={data}
          margin={{ top: 5, right: 5, left: 0, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#1a1a28" />
          <XAxis dataKey="day" tick={{ fill: "#555", fontSize: 9 }} />
          <YAxis hide />
          <Tooltip content={<CustomTooltip />} />
          <ReferenceLine y={0} stroke="#333" />
          <Line
            type="monotone"
            dataKey="expectedValue"
            stroke="#00ccff"
            strokeWidth={1.5}
            strokeDasharray="4 2"
            dot={false}
            name="期待値"
          />
          <Line
            type="monotone"
            dataKey="actualProfit"
            stroke="#00ff88"
            strokeWidth={2}
            dot={false}
            name="実収支"
          />
        </LineChart>
      </ResponsiveContainer>
      <div className="flex justify-between items-center mt-2 text-xs">
        <span className="text-gray-500">現在の乖離</span>
        <span
          className={`font-bold font-mono ${
            isAhead ? "text-neon-green" : "text-neon-red"
          }`}
        >
          {isAhead ? "+" : ""}
          {evGap.toLocaleString()}円 ({isAhead ? "運が良い" : "運が悪い"})
        </span>
      </div>
    </div>
  );
}

// ─── メインResultDisplay ───────────────────────────────────────────────────────
interface ResultDisplayProps {
  compact?: boolean;
}

export default function ResultDisplay({ compact = false }: ResultDisplayProps) {
  const { state } = useGame();

  const chartData = useMemo(
    () => buildChartData(state.history),
    [state.history]
  );

  const lastRecord = state.history[state.history.length - 1];

  if (state.history.length === 0) {
    return (
      <div className="bg-dark-800 border border-dark-600 rounded-lg p-6 text-center">
        <BarChart2 size={32} className="text-dark-500 mx-auto mb-2" />
        <p className="text-gray-600 text-sm">データなし。1日プレイすると分析グラフが表示されます。</p>
      </div>
    );
  }

  if (compact) {
    // コンパクト表示: グラフのみ
    return (
      <div className="space-y-2">
        <ProfitChart data={chartData} />
      </div>
    );
  }

  // 累計統計
  const totalActualProfit = lastRecord?.cumulativeProfit ?? 0;
  const totalEV = lastRecord?.cumulativeEV ?? 0;
  const totalDays = state.history.length;
  const avgDailyProfit = totalDays > 0 ? Math.round(totalActualProfit / totalDays) : 0;
  const totalSessions = state.history.reduce(
    (sum, d) => sum + d.sessions.length,
    0
  );
  const winSessions = state.history.reduce(
    (sum, d) => sum + d.sessions.filter((s) => s.actualProfit > 0).length,
    0
  );
  const winRate =
    totalSessions > 0 ? Math.round((winSessions / totalSessions) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-3"
    >
      {/* 日次収支サマリー */}
      {lastRecord && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <StatCard
            label="本日実収支"
            value={lastRecord.dailyProfit}
            icon={<TrendingUp size={10} />}
          />
          <StatCard
            label="本日期待値"
            value={lastRecord.dailyEV}
            icon={<BarChart2 size={10} />}
          />
          <StatCard
            label="累計実収支"
            value={totalActualProfit}
            icon={<TrendingUp size={10} />}
          />
          <StatCard
            label="日平均収支"
            value={avgDailyProfit}
            icon={<Zap size={10} />}
          />
        </div>
      )}

      {/* 勝率・統計 */}
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="bg-dark-700 border border-dark-500 rounded p-2 text-center">
          <p className="text-gray-500">総セッション</p>
          <p className="text-xl font-bold text-white font-mono">{totalSessions}</p>
        </div>
        <div className="bg-dark-700 border border-dark-500 rounded p-2 text-center">
          <p className="text-gray-500">勝率</p>
          <p
            className={`text-xl font-bold font-mono ${
              winRate >= 50 ? "text-neon-green" : "text-neon-red"
            }`}
          >
            {winRate}%
          </p>
        </div>
        <div className="bg-dark-700 border border-dark-500 rounded p-2 text-center">
          <p className="text-gray-500">EV乖離</p>
          <p
            className={`text-xl font-bold font-mono ${
              totalActualProfit - totalEV >= 0 ? "text-neon-green" : "text-neon-red"
            }`}
          >
            {(totalActualProfit - totalEV) >= 0 ? "+" : ""}
            {Math.round((totalActualProfit - totalEV) / 1000)}k
          </p>
        </div>
      </div>

      {/* メイングラフ */}
      <ProfitChart data={chartData} />

      {/* EV比較 */}
      {chartData.length >= 2 && <EVComparisonBars data={chartData} />}

      {/* 直近日のセッション詳細 */}
      {lastRecord && <DailySummaryTable record={lastRecord} />}

      {/* インサイト */}
      <div className="bg-dark-800 border border-dark-600 rounded-lg p-3">
        <h4 className="text-xs font-bold text-gray-500 uppercase mb-2">
          アナリシス
        </h4>
        <div className="space-y-1 text-xs text-gray-400">
          {totalActualProfit > totalEV && (
            <p className="text-neon-green">
              ✓ 現在は期待値を上回るペース。だが慢心するな—— 分散は必ず収束する。
            </p>
          )}
          {totalActualProfit < totalEV && (
            <p className="text-neon-red">
              ✗ 期待値を下回っている。だがこれは正常だ—— 戦略を続ければ長期では収束する。
            </p>
          )}
          {winRate < 40 && (
            <p className="text-yellow-400">
              ⚠ 勝率{winRate}%。低ボラ台の選択を再検討せよ。
            </p>
          )}
          {state.skill.rank === "Novice" && (
            <p className="text-gray-500">
              💡 ランクアップすると台のEV表示精度が向上する。経験を積め。
            </p>
          )}
          {avgDailyProfit < -state.livingCost && (
            <p className="text-neon-red animate-pulse">
              🚨 平均日収が生活費を下回っている。破産まで時間がない。
            </p>
          )}
        </div>
      </div>
    </motion.div>
  );
}

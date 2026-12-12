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
  ComposedChart
} from 'recharts';
import { useLanguage } from '../context/LanguageContext';

const ChartHelp = ({ text, label }) => (
  <span className="group absolute top-4 right-4">
    <button
      type="button"
      aria-label={label}
      className="w-6 h-6 rounded-full bg-neutral-700/40 border border-neutral-500/60 text-neutral-400 text-xs font-bold flex items-center justify-center hover:text-primary-400 hover:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-500"
    >
      ?
    </button>
    <span
      role="tooltip"
      className="invisible opacity-0 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 transition-opacity absolute right-0 top-8 z-20 w-64 sm:w-72 p-3 rounded-lg bg-neutral-900/75 backdrop-blur-md border border-neutral-500/40 text-neutral-100 text-xs leading-relaxed shadow-xl"
    >
      {text}
    </span>
  </span>
);

const TechnicalCharts = ({ data }) => {
  const { t } = useLanguage();
  if (!data || data.length === 0) return null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
      {/* 1. Wykres RSI */}
      <div className="relative bg-neutral-800 p-6 rounded-lg shadow-lg">
        <ChartHelp text={t('charts.help.rsi')} label={t('charts.help.label')} />
        <h3 className="text-lg font-bold mb-4 pr-8 text-primary-400">RSI (14)</h3>
        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.3} />
              <XAxis dataKey="date" hide />
              <YAxis domain={[0, 100]} stroke="#9ca3af" />
              <Tooltip
                 contentStyle={{ backgroundColor: '#1f2937', border: 'none', color: '#e8e9ea' }}
                 labelStyle={{ color: '#9ca3af' }}
              />
              <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="3 3" />
              <ReferenceLine y={30} stroke="#14b8a6" strokeDasharray="3 3" />
              <Line type="monotone" dataKey="rsi" stroke="#14b8a6" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 2. Wykres MACD */}
      <div className="relative bg-neutral-800 p-6 rounded-lg shadow-lg">
        <ChartHelp text={t('charts.help.macd')} label={t('charts.help.label')} />
        <h3 className="text-lg font-bold mb-4 pr-8 text-primary-400">MACD (12, 26, 9)</h3>
        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.3} />
              <XAxis dataKey="date" hide />
              <YAxis stroke="#9ca3af" />
              <Tooltip
                 contentStyle={{ backgroundColor: '#1f2937', border: 'none', color: '#e8e9ea' }}
                 labelStyle={{ color: '#9ca3af' }}
              />
              <ReferenceLine y={0} stroke="#6b7280" />
              <Line type="monotone" dataKey="macd" stroke="#14b8a6" dot={false} strokeWidth={2} name="MACD" />
              <Line type="monotone" dataKey="macd_signal" stroke="#fbbf24" dot={false} strokeWidth={2} name={t('charts.signalLine')} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#9ca3af' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3. Wstęgi Bollingera i EMA */}
      <div className="relative bg-neutral-800 p-6 rounded-lg shadow-lg">
        <ChartHelp text={t('charts.help.bollinger')} label={t('charts.help.label')} />
        <h3 className="text-lg font-bold mb-4 pr-8 text-primary-400">{t('charts.bollingerTitle')}</h3>
        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.3} />
              <XAxis dataKey="date" hide />
              <YAxis domain={['auto', 'auto']} stroke="#9ca3af" />
              <Tooltip
                 contentStyle={{ backgroundColor: '#1f2937', border: 'none', color: '#e8e9ea' }}
                 labelStyle={{ color: '#9ca3af' }}
                 formatter={(value) => value?.toFixed(2)}
              />
              <Area
                type="monotone"
                dataKey={(d) => (d.bb_lower != null && d.bb_upper != null ? [d.bb_lower, d.bb_upper] : null)}
                stroke="none"
                fill="#14b8a6"
                fillOpacity={0.12}
                legendType="none"
                tooltipType="none"
                isAnimationActive={false}
              />
              <Line type="monotone" dataKey="close" stroke="#ffffff" dot={false} strokeWidth={1} name={t('charts.price')} />
              <Line type="monotone" dataKey="ema_20" stroke="#fbbf24" dot={false} strokeWidth={1} name="EMA 20" />
              <Line type="monotone" dataKey="ema_50" stroke="#f472b6" dot={false} strokeWidth={1} name="EMA 50" />
              <Line type="monotone" dataKey="bb_upper" stroke="#14b8a6" dot={false} strokeWidth={1} strokeDasharray="2 2" name={t('charts.bbUpper')} />
              <Line type="monotone" dataKey="bb_lower" stroke="#14b8a6" dot={false} strokeWidth={1} strokeDasharray="2 2" name={t('charts.bbLower')} />
              <Legend
                wrapperStyle={{ fontSize: 12, color: '#9ca3af' }}
                payload={[
                  { value: t('charts.price'), type: 'line', color: '#ffffff' },
                  { value: 'EMA 20', type: 'line', color: '#fbbf24' },
                  { value: 'EMA 50', type: 'line', color: '#f472b6' },
                  { value: t('charts.bbBands'), type: 'line', color: '#14b8a6' }
                ]}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 4. ATR / Zmienność */}
      <div className="relative bg-neutral-800 p-6 rounded-lg shadow-lg">
        <ChartHelp text={t('charts.help.volatility')} label={t('charts.help.label')} />
        <h3 className="text-lg font-bold mb-4 pr-8 text-primary-400">{t('charts.volatilityTitle')}</h3>
        <div className="h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.3} />
              <XAxis dataKey="date" hide />
              <YAxis stroke="#9ca3af" />
              <Tooltip
                 contentStyle={{ backgroundColor: '#1f2937', border: 'none', color: '#e8e9ea' }}
                 labelStyle={{ color: '#9ca3af' }}
              />
              <Line type="monotone" dataKey="atr" stroke="#ec4899" dot={false} strokeWidth={2} name="ATR (14)" />
              <Line type="monotone" dataKey="volatility" stroke="#9ca3af" dot={false} strokeWidth={1} strokeDasharray="3 3" name={t('charts.stdDev')} />
              <Legend wrapperStyle={{ fontSize: 12, color: '#9ca3af' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};

export default TechnicalCharts;

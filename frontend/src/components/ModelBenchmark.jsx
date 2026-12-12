import { useState } from 'react';
import { BarChart, Bar, ErrorBar, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { exportCSV } from '../services/api';
import { useLanguage } from '../context/LanguageContext';

const numberLocale = () => (document.documentElement.lang === 'en' ? 'en-US' : 'pl-PL');
const formatNumber = (val, digits) =>
    val.toLocaleString(numberLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
const formatPercent = (val) => `${formatNumber(val * 100, 1)}%`;

// Precision: teal, Recall: amber, F1: fiolet – każda metryka musi być odróżnialna na wykresie
const F1_COLOR = '#a78bfa';

// Wartość z odchyleniem standardowym z wielu przebiegów ewaluacji, np. "74.9% ± 6.3%"
const formatWithStd = (val, std) => (std ? `${formatPercent(val)} ± ${formatPercent(std)}` : formatPercent(val));
// Macierz pomyłek to średnia na przebieg – liczby niecałkowite z jednym miejscem po przecinku
const formatCount = (val) => (Number.isInteger(val) ? `${val}` : formatNumber(val, 1));

// Kolejność kolumn w tabeli wykrywalności (pokazywane są tylko typy obecne w wynikach)
const ANOMALY_TYPES = ['price_spike', 'price_drop', 'volume_spike', 'gap_reversal', 'drift', 'volatility_burst'];

const ScenarioSwitch = ({ scenario, onChange, disabled, t }) => (
    <div className="flex flex-col gap-2">
        <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">{t('benchmark.scenario.title')}</span>
            <div className="flex bg-neutral-900 rounded-lg p-1 border border-neutral-700">
                {['basic', 'extended'].map((s) => (
                    <button
                        key={s}
                        onClick={() => onChange(s)}
                        disabled={disabled}
                        aria-pressed={scenario === s}
                        className={`px-3 py-1.5 text-xs font-bold rounded transition-all disabled:cursor-wait ${scenario === s ? 'bg-primary-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}
                    >
                        {t(`benchmark.scenario.${s}`)}
                    </button>
                ))}
            </div>
        </div>
        <p className="text-xs text-neutral-500 max-w-xl">{t(`benchmark.scenario.${scenario}Desc`)}</p>
    </div>
);

// Wykrywalność zdarzeń według typu anomalii: wiersze = modele, kolumny = typy, kolor = odsetek wykrytych
const DetectionByType = ({ modelsList, t }) => {
    const types = ANOMALY_TYPES.filter((type) => modelsList.some((m) => m.byType[type]));
    if (types.length === 0) return null;

    return (
        <div className="mt-10">
            <h3 className="text-lg font-bold text-white">{t('benchmark.byType.title')}</h3>
            <p className="text-xs text-neutral-400 mt-1 mb-4 max-w-3xl">{t('benchmark.byType.desc')}</p>
            <div className="overflow-x-auto rounded-lg">
                <table className="w-full text-left text-neutral-300 min-w-max">
                    <thead className="bg-neutral-900">
                        <tr className="border-b border-neutral-700">
                            <th className="py-3 px-4 text-xs font-bold tracking-wider text-neutral-400 uppercase">{t('benchmark.table.model')}</th>
                            {types.map((type) => (
                                <th key={type} className="py-3 px-4 text-xs font-bold tracking-wider text-neutral-400 text-center cursor-help" title={t(`benchmark.types.${type}_desc`)}>
                                    {t(`benchmark.types.${type}`)}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {modelsList.map((m) => (
                            <tr key={m.key} className="border-b border-neutral-700">
                                <td className="py-3 px-4 font-bold text-neutral-100 text-sm">{m.name}</td>
                                {types.map((type) => {
                                    const cell = m.byType[type];
                                    return (
                                        <td key={type} className="py-3 px-4 text-center text-sm font-bold text-white"
                                            style={cell ? { backgroundColor: `rgba(20, 184, 166, ${0.1 + 0.6 * cell.detection_rate})` } : undefined}
                                            title={cell ? `${cell.events} ${t('benchmark.byType.events')}` : undefined}>
                                            {cell ? formatPercent(cell.detection_rate) : '—'}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const StdLabel = ({ value }) => (
    value ? <span className="block text-[11px] font-medium text-neutral-500">± {formatPercent(value)}</span> : null
);

const CustomTooltip = ({ active, payload, label, t }) => {
    if (active && payload && payload.length) {
        return (
            <div className="bg-neutral-900 p-4 border border-neutral-700 rounded-xl shadow-2xl backdrop-blur-md max-w-[300px]">
                <p className="font-black text-white mb-3 border-b border-neutral-700 pb-2">{label}</p>
                <div className="space-y-3">
                    {payload.map((entry, index) => {
                        let descKey = 'benchmark.metrics.defaultDesc';
                        if (entry.dataKey === 'precision') descKey = 'benchmark.metrics.precisionDesc';
                        if (entry.dataKey === 'recall') descKey = 'benchmark.metrics.recallDesc';
                        if (entry.dataKey === 'f1_score') descKey = 'benchmark.metrics.f1Desc';

                        return (
                            <div key={index} className="flex flex-col">
                                <div className="flex justify-between items-center">
                                    <span style={{ color: entry.color }} className="font-bold tracking-wide">{entry.name}</span>
                                    <span className="text-white font-black tracking-wider bg-neutral-700 px-2 py-0.5 rounded shadow-inner">{formatWithStd(entry.value, entry.payload?.[`${entry.dataKey}_std`])}</span>
                                </div>
                                <span className="text-[10px] text-neutral-400 mt-1 leading-tight">{t(descKey)}</span>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    }
    return null;
};

const ModelBenchmark = ({ evaluationData, nRuns, detectionMode, scenario, onScenarioChange, loading, onRunBenchmark, onSelectModel }) => {
    const { t } = useLanguage();
    const [primaryMetric, setPrimaryMetric] = useState('f1_score');
    const [sortConfig, setSortConfig] = useState({ key: 'f1_score', direction: 'desc' });
    const [chartType, setChartType] = useState('bar');
    const [exportError, setExportError] = useState(false);

    if (loading) {
        return (
            <div className="space-y-8 animate-fade-in-up">
                <div className="bg-neutral-800 p-6 rounded-xl shadow-2xl flex flex-col items-center justify-center min-h-[400px] border border-neutral-700">
                    <div className="animate-spin text-5xl mb-6">🔄</div>
                    <p className="text-white font-bold text-lg">{t('benchmark.loading.title')}</p>
                    <p className="text-sm text-neutral-400 mt-2">{t('benchmark.loading.subtitle')}</p>
                    {detectionMode === 'walk_forward' && (
                        <p className="text-xs text-neutral-500 mt-2">{t('benchmark.loading.walkForward')}</p>
                    )}
                </div>
            </div>
        );
    }

    if (!evaluationData) {
        return (
            <div className="space-y-8 animate-fade-in-up">
                <div className="bg-neutral-800 p-6 rounded-xl shadow-lg flex flex-col items-center justify-center min-h-[400px] border border-neutral-700 text-center">
                    <div className="text-5xl opacity-40 mb-6 drop-shadow-md">📊</div>
                    <h2 className="text-white font-bold text-2xl mb-3">{t('benchmark.empty.title')}</h2>
                    <p className="text-neutral-400 mb-6 max-w-lg">
                        {t('benchmark.empty.desc')}
                    </p>
                    <div className="mb-8 flex justify-center">
                        <ScenarioSwitch scenario={scenario} onChange={onScenarioChange} disabled={loading} t={t} />
                    </div>
                    <button
                        onClick={onRunBenchmark}
                        className="bg-primary-600 hover:bg-primary-500 text-white px-8 py-3 rounded-xl shadow-lg transition-all font-bold tracking-wide transform hover:scale-105"
                    >
                        {t('benchmark.empty.button')}
                    </button>
                </div>
            </div>
        );
    }

    // Tłumaczenie z wartością zastępczą, gdy klucz nie istnieje
    const tOr = (key, fallback) => (t(key) !== key ? t(key) : fallback);

    const modelsList = Object.entries(evaluationData).filter(([, data]) => !data.error).map(([key, data]) => ({
        key,
        name: tOr(`benchmark.models.${key}_name`, key),
        meta: tOr(`benchmark.models.${key}_meta`, ''),
        precision: data.metrics?.precision || 0,
        recall: data.metrics?.recall || 0,
        f1_score: data.metrics?.f1_score || 0,
        std: data.metrics_std || {},
        cm: data.confusion_matrix || {},
        byType: data.by_type || {},
        isError: false
    }));

    const errorModelsList = Object.entries(evaluationData).filter(([, data]) => data.error).map(([key, data]) => ({
        key,
        name: tOr(`benchmark.models.${key}_name`, key),
        error: data.error,
        isError: true
    }));

    const handleExportCSV = () => {
        const payload = modelsList.map(m => ({
            [t('benchmark.table.model')]: m.name,
            [t('benchmark.table.precision')]: formatWithStd(m.precision, m.std.precision),
            [t('benchmark.table.recall')]: formatWithStd(m.recall, m.std.recall),
            [t('benchmark.table.f1Score')]: formatWithStd(m.f1_score, m.std.f1_score),
            [`${t('benchmark.table.tooltipTp')}`]: m.cm.true_positives || 0,
            [`${t('benchmark.table.tooltipFp')}`]: m.cm.false_positives || 0,
            [`${t('benchmark.table.tooltipTn')}`]: m.cm.true_negatives || 0,
            [`${t('benchmark.table.tooltipFn')}`]: m.cm.false_negatives || 0,
            // Wykrywalność według typu anomalii (tylko typy obecne w scenariuszu)
            ...Object.fromEntries(Object.entries(m.byType).map(([type, v]) => [t(`benchmark.types.${type}`), formatPercent(v.detection_rate)]))
        }));
        setExportError(false);
        exportCSV(payload, 'models_benchmark.csv').catch((err) => {
            console.error('Benchmark CSV export failed:', err);
            setExportError(true);
        });
    };

    const handleSort = (key) => {
        let direction = 'desc';
        if (sortConfig.key === key && sortConfig.direction === 'desc') {
            direction = 'asc';
        }
        setSortConfig({ key, direction });
    };

    modelsList.sort((a, b) => {
        let aVal = a[sortConfig.key];
        let bVal = b[sortConfig.key];

        if (['tp', 'tn', 'fp', 'fn'].includes(sortConfig.key)) {
            const map = { tp: 'true_positives', tn: 'true_negatives', fp: 'false_positives', fn: 'false_negatives'};
            aVal = a.cm[map[sortConfig.key]] || 0;
            bVal = b.cm[map[sortConfig.key]] || 0;
        }

        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
    });

    const getBestModel = (metricName) => {
        if (modelsList.length === 0) return null;
        return [...modelsList].sort((a, b) => b[metricName] - a[metricName])[0];
    };

    const bestByPrecision = getBestModel('precision');
    const bestByRecall = getBestModel('recall');
    const bestByPrimary = getBestModel(primaryMetric);

    const chartData = modelsList.map(m => ({
        name: m.name,
        precision: m.precision,
        recall: m.recall,
        f1_score: m.f1_score,
        precision_std: m.std.precision || 0,
        recall_std: m.std.recall || 0,
        f1_score_std: m.std.f1_score || 0,
    }));

    const renderInsights = () => {
        if (!bestByPrimary || !bestByPrecision || !bestByRecall) return null;

        const metricMap = {
            'f1_score': t('benchmark.header.metricF1'),
            'precision': t('benchmark.header.metricPrecision'),
            'recall': t('benchmark.header.metricRecall')
        };

        return (
            <div className="bg-neutral-700/50 p-5 rounded-xl border border-primary-500/30 mb-8 mx-auto xl:w-[90%] shadow-inner transition-all flex flex-col gap-4 relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-primary-500 rounded-l-xl opacity-60"></div>
                <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-white font-bold text-lg">{t('benchmark.insights.title')}</h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-3">
                        <p className="text-neutral-300 text-sm leading-relaxed">
                            {t('benchmark.insights.mainStart')} <strong className="text-white">({metricMap[primaryMetric]})</strong>{t('benchmark.insights.mainMiddle')} <strong className="text-primary-400">{bestByPrimary.name}</strong> {t('benchmark.insights.mainValue')} <span className="text-primary-300 font-bold">{formatPercent(bestByPrimary[primaryMetric])}</span> {t('benchmark.insights.mainEnd')}
                        </p>
                        <ul className="text-xs text-neutral-400 space-y-2 mt-2 list-disc pl-4">
                            <li>{t('benchmark.insights.precisionWinner')} <span className="text-neutral-200">{bestByPrecision.name}</span></li>
                            <li>{t('benchmark.insights.recallWinner')} <span className="text-neutral-200">{bestByRecall.name}</span></li>
                        </ul>
                    </div>
                    <div className="bg-neutral-800/80 p-4 rounded border border-neutral-600 h-full flex flex-col justify-center">
                        <h4 className="text-xs uppercase tracking-widest text-neutral-400 font-bold mb-2">{t('benchmark.insights.tradeoffTitle')}</h4>
                        <p className="text-xs text-neutral-400 leading-relaxed italic">
                            {t('benchmark.insights.tradeoffDesc')}
                        </p>
                    </div>
                </div>
            </div>
        );
    };

    const SortIndicator = ({ columnKey }) => {
        if (sortConfig.key !== columnKey) return null;
        return <span className="ml-1 text-primary-400">{sortConfig.direction === 'asc' ? '↑' : '↓'}</span>;
    };

    return (
        <div className="space-y-8 animate-fade-in-up">
            <div className="bg-neutral-800 p-6 rounded-xl shadow-lg border border-neutral-700">
                <header className="mb-6 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4">
                    <div>
                        <h2 className="text-2xl font-black text-white">{t('benchmark.header.title')}</h2>
                        <p className="text-sm font-semibold mt-1 text-neutral-400">{t('benchmark.header.subtitle')}</p>
                        {nRuns > 1 && (
                            <p className="text-xs mt-1 text-neutral-500">{t('benchmark.header.runsInfo').replace('{n}', nRuns)}</p>
                        )}
                        <div className="mt-4">
                            <ScenarioSwitch scenario={scenario} onChange={onScenarioChange} disabled={loading} t={t} />
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center gap-3">
                        <div className="flex bg-neutral-900 rounded-lg p-1 border border-neutral-700">
                            <button onClick={() => setChartType('bar')} aria-pressed={chartType === 'bar'} className={`px-3 py-1.5 text-xs font-bold rounded transition-all ${chartType === 'bar' ? 'bg-neutral-700 text-white shadow' : 'text-neutral-400 hover:text-white'}`}>{t('benchmark.header.barChart')}</button>
                            <button onClick={() => setChartType('radar')} aria-pressed={chartType === 'radar'} className={`px-3 py-1.5 text-xs font-bold rounded transition-all ${chartType === 'radar' ? 'bg-neutral-700 text-white shadow' : 'text-neutral-400 hover:text-white'}`}>{t('benchmark.header.radarChart')}</button>
                        </div>
                        <div className="h-6 w-px bg-neutral-700 hidden sm:block"></div>
                        <div className="flex bg-neutral-900 rounded-lg p-1 border border-neutral-700">
                            <button onClick={() => setPrimaryMetric('f1_score')} aria-pressed={primaryMetric === 'f1_score'} className={`px-4 py-1.5 text-xs font-bold rounded transition-all ${primaryMetric === 'f1_score' ? 'bg-primary-600 text-white shadow' : 'text-neutral-400 hover:text-white'}`}>{t('benchmark.header.metricF1')}</button>
                            <button onClick={() => setPrimaryMetric('precision')} aria-pressed={primaryMetric === 'precision'} className={`px-4 py-1.5 text-xs font-bold rounded transition-all ${primaryMetric === 'precision' ? 'bg-primary-500 text-white shadow' : 'text-neutral-400 hover:text-white'}`}>{t('benchmark.header.metricPrecision')}</button>
                            <button onClick={() => setPrimaryMetric('recall')} aria-pressed={primaryMetric === 'recall'} className={`px-4 py-1.5 text-xs font-bold rounded transition-all ${primaryMetric === 'recall' ? 'bg-primary-400 text-white shadow' : 'text-neutral-400 hover:text-white'}`}>{t('benchmark.header.metricRecall')}</button>
                        </div>
                        <button onClick={handleExportCSV} className="bg-primary-600/20 hover:bg-primary-600/30 text-primary-400 border border-primary-500/30 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors shadow">
                            {t('benchmark.header.csv')}
                        </button>
                    </div>
                </header>

                {exportError && (
                    <p role="alert" className="mb-6 text-sm text-red-400">{t('dashboard.exportError')}</p>
                )}

                {renderInsights()}

                <div className="h-[430px] mb-10 bg-neutral-700/30 p-6 rounded-xl border border-neutral-700">
                    <ResponsiveContainer width="100%" height="100%">
                        {chartType === 'bar' ? (
                            <BarChart data={[...chartData].reverse()} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#374151" opacity={0.3} vertical={false} />
                                <XAxis dataKey="name" stroke="#9ca3af" tick={{ fill: '#e5e7eb', fontWeight: 600 }} tickLine={false} axisLine={{ stroke: '#4b5563' }}/>
                                <YAxis stroke="#9ca3af" tickFormatter={formatPercent} tickLine={false} axisLine={{ stroke: '#4b5563' }} domain={[0, 1]} />
                                <Tooltip content={<CustomTooltip t={t} />} cursor={{ fill: '#374151', opacity: 0.2 }} />
                                <Legend wrapperStyle={{ color: '#9ca3af', paddingTop: '20px' }} iconType="circle" />
                                <Bar dataKey="precision" name={t('benchmark.header.metricPrecision')} fill="#14b8a6" radius={[6, 6, 0, 0]} barSize={30}>
                                    <ErrorBar dataKey="precision_std" stroke="#e5e7eb" strokeWidth={1.5} width={6} />
                                </Bar>
                                <Bar dataKey="recall" name={t('benchmark.header.metricRecall')} fill="#fbbf24" radius={[6, 6, 0, 0]} barSize={30}>
                                    <ErrorBar dataKey="recall_std" stroke="#e5e7eb" strokeWidth={1.5} width={6} />
                                </Bar>
                                <Bar dataKey="f1_score" name={t('benchmark.header.metricF1')} fill={F1_COLOR} radius={[6, 6, 0, 0]} barSize={30}>
                                    <ErrorBar dataKey="f1_score_std" stroke="#e5e7eb" strokeWidth={1.5} width={6} />
                                </Bar>
                            </BarChart>
                        ) : (
                            <RadarChart cx="50%" cy="50%" outerRadius="80%" data={chartData}>
                                <PolarGrid stroke="#374151" opacity={0.3} />
                                <PolarAngleAxis dataKey="name" tick={{ fill: '#e5e7eb', fontWeight: 600 }} />
                                <PolarRadiusAxis angle={30} domain={[0, 1]} tickFormatter={formatPercent} tick={{ fill: '#9ca3af' }} />
                                <Radar name={t('benchmark.header.metricPrecision')} dataKey="precision" stroke="#14b8a6" fill="#14b8a6" fillOpacity={0.3} />
                                <Radar name={t('benchmark.header.metricRecall')} dataKey="recall" stroke="#fbbf24" fill="#fbbf24" fillOpacity={0.3} />
                                <Radar name={t('benchmark.header.metricF1')} dataKey="f1_score" stroke={F1_COLOR} fill={F1_COLOR} fillOpacity={0.3} />
                                <Legend wrapperStyle={{ color: '#9ca3af', paddingTop: '20px' }} iconType="circle" />
                                <Tooltip content={<CustomTooltip t={t} />} />
                            </RadarChart>
                        )}
                    </ResponsiveContainer>
                </div>

                <div className="overflow-x-auto rounded-lg">
                    <table className="w-full text-left text-neutral-300 min-w-max">
                        <thead className="bg-neutral-900 sticky top-0">
                            <tr className="border-b border-neutral-700 select-none">
                                <th onClick={() => handleSort('name')} className="py-4 px-5 font-bold tracking-wider text-neutral-400 hover:text-white cursor-pointer uppercase text-xs transition-colors">
                                    {t('benchmark.table.model')} <SortIndicator columnKey="name" />
                                </th>
                                <th onClick={() => handleSort('precision')} className={`py-4 px-5 font-bold tracking-wider hover:text-primary-400 cursor-pointer text-xs transition-colors ${primaryMetric === 'precision' ? 'text-primary-400' : 'text-neutral-400'}`}>
                                    {t('benchmark.table.precision')} <SortIndicator columnKey="precision" />
                                </th>
                                <th onClick={() => handleSort('recall')} className={`py-4 px-5 font-bold tracking-wider hover:text-primary-300 cursor-pointer text-xs transition-colors ${primaryMetric === 'recall' ? 'text-primary-400' : 'text-neutral-400'}`}>
                                    {t('benchmark.table.recall')} <SortIndicator columnKey="recall" />
                                </th>
                                <th onClick={() => handleSort('f1_score')} className={`py-4 px-5 font-bold tracking-wider hover:text-primary-300 cursor-pointer text-xs transition-colors ${primaryMetric === 'f1_score' ? 'text-primary-400' : 'text-neutral-400'}`}>
                                    {t('benchmark.table.f1Score')} <SortIndicator columnKey="f1_score" />
                                </th>
                                <th className="py-4 px-5 font-bold tracking-wider text-neutral-400 text-xs text-center border-l border-neutral-700">
                                    {t('benchmark.table.confusionMatrix')}
                                </th>
                                <th className="py-4 px-5 font-bold tracking-wider text-neutral-400 text-xs text-right border-l border-neutral-700">
                                    {t('benchmark.table.actions')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {modelsList.map((m) => {
                                const isWinner = bestByPrimary?.key === m.key;
                                return (
                                    <tr key={m.key} className={`border-b border-neutral-700 transition-colors group ${isWinner ? 'bg-primary-900/20 hover:bg-primary-900/30' : 'hover:bg-neutral-700/50'}`}>
                                        <td className="py-4 px-5 align-middle">
                                            <div className="flex flex-col relative w-full">
                                                <div className="flex items-center gap-2">
                                                    <span className={`font-black tracking-wide text-[14px] ${isWinner ? 'text-primary-400' : 'text-neutral-100'}`}>{m.name}</span>
                                                    {isWinner && <span className="px-2 py-0.5 bg-primary-500/30 text-primary-400 text-[10px] uppercase tracking-wider rounded border border-primary-500/50 font-bold ml-1">{t('benchmark.table.leader')}</span>}
                                                </div>
                                                <span className="text-xs text-neutral-500 font-medium leading-relaxed mt-1.5 max-w-[240px] group-hover:text-neutral-400 transition-colors">{m.meta}</span>
                                            </div>
                                        </td>
                                        <td className={`py-4 px-5 align-middle font-bold text-[14px] ${primaryMetric === 'precision' ? 'text-primary-400 bg-neutral-700/40' : ''}`}>{formatPercent(m.precision)}<StdLabel value={m.std.precision} /></td>
                                        <td className={`py-4 px-5 align-middle font-bold text-[14px] ${primaryMetric === 'recall' ? 'text-primary-400 bg-neutral-700/40' : ''}`}>{formatPercent(m.recall)}<StdLabel value={m.std.recall} /></td>
                                        <td className={`py-4 px-5 align-middle font-black text-[15px] ${primaryMetric === 'f1_score' ? 'text-primary-400 bg-neutral-700/40' : 'text-neutral-300'}`}>{formatPercent(m.f1_score)}<StdLabel value={m.std.f1_score} /></td>
                                        <td className="py-4 px-5 align-middle bg-neutral-700/20 border-l border-neutral-700">
                                            <div className="flex justify-center gap-2 text-[12px] font-mono whitespace-nowrap opacity-90">
                                                <div className="flex flex-col gap-1">
                                                    <div onClick={() => handleSort('tp')} className="bg-emerald-900/50 border border-emerald-600/40 text-emerald-300 px-3 py-1 rounded cursor-pointer hover:bg-emerald-900/70 transition-colors flex justify-between gap-3 items-center min-w-[120px]" title={t('benchmark.table.tooltipTp')}>
                                                        <span>{t('benchmark.table.tp')} <SortIndicator columnKey="tp" /></span>
                                                        <span className="font-bold text-[14px]">{formatCount(m.cm.true_positives || 0)}</span>
                                                    </div>
                                                    <div onClick={() => handleSort('fp')} className="bg-red-900/50 border border-red-600/40 text-red-300 px-3 py-1 rounded cursor-pointer hover:bg-red-900/70 transition-colors flex justify-between gap-3 items-center min-w-[120px]" title={t('benchmark.table.tooltipFp')}>
                                                        <span>{t('benchmark.table.fp')} <SortIndicator columnKey="fp" /></span>
                                                        <span className="font-bold text-[14px]">{formatCount(m.cm.false_positives || 0)}</span>
                                                    </div>
                                                </div>
                                                <div className="flex flex-col gap-1">
                                                    <div onClick={() => handleSort('tn')} className="bg-neutral-700/70 border border-neutral-600/50 text-neutral-300 px-3 py-1 rounded cursor-pointer hover:bg-neutral-700/90 transition-colors flex justify-between gap-3 items-center min-w-[120px]" title={t('benchmark.table.tooltipTn')}>
                                                        <span>{t('benchmark.table.tn')} <SortIndicator columnKey="tn" /></span>
                                                        <span className="font-bold text-[14px]">{formatCount(m.cm.true_negatives || 0)}</span>
                                                    </div>
                                                    <div onClick={() => handleSort('fn')} className="bg-yellow-900/50 border border-yellow-600/40 text-yellow-300 px-3 py-1 rounded cursor-pointer hover:bg-yellow-900/70 transition-colors flex justify-between gap-3 items-center min-w-[120px]" title={t('benchmark.table.tooltipFn')}>
                                                        <span>{t('benchmark.table.fn')} <SortIndicator columnKey="fn" /></span>
                                                        <span className="font-bold text-[14px]">{formatCount(m.cm.false_negatives || 0)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-4 px-5 align-middle text-right border-l border-neutral-700">
                                            <button
                                                onClick={() => onSelectModel && onSelectModel(m.key)}
                                                className="bg-primary-600 hover:bg-primary-500 text-white px-4 py-2 rounded shadow transition-colors font-bold text-xs"
                                                title={`${t('benchmark.table.selectModelTitle')} ${m.name}`}
                                            >
                                                {t('benchmark.table.selectModel')}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                            {errorModelsList.map((errObj) => (
                                <tr key={errObj.key} className="border-b border-neutral-700 hover:bg-neutral-700/30 transition-colors">
                                    <td className="py-4 px-5 font-medium text-neutral-500 relative group cursor-help">
                                        {errObj.name}
                                    </td>
                                    <td colSpan="5" className="py-4 px-5 text-red-500 font-bold bg-red-900/20">{t('benchmark.table.calcError')} {errObj.error}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <DetectionByType modelsList={modelsList} t={t} />
            </div>
        </div>
    );
};

export default ModelBenchmark;
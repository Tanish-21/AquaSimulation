import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { translations } from '../i18n/translations';
import {
  DEFAULT_WOKWI_CONFIG,
  WokwiMqttService,
  getWokwiTopics,
} from '../services/wokwiMqtt';
import SensorCard from '../components/SensorCard';
import {
  AlertsView,
  FeedingView,
  HelpView,
  PondsView,
  ReportsView,
} from '../components/SubViews';

const INITIAL_PONDS = {
  pond1: {
    label: 'Pond 1 | Prawn (Vannamei)',
    doVal: '6.5',
    tempVal: '28.0',
    phVal: '7.5',
    levelVal: '70',
    topicPrefix: 'aquasmart/demo/thanish-pond-01',
    constraints: {
      doMin: '5.0',
      tempMin: '24.0',
      tempMax: '32.0',
      phMin: '7.0',
      phMax: '8.5',
      waterMin: '40',
    },
  },
  pond2: {
    label: 'Pond 2 | Rohu Fish',
    doVal: '6.8',
    tempVal: '27.4',
    phVal: '7.4',
    levelVal: '78',
    topicPrefix: 'aquasmart/demo/thanish-pond-02',
    constraints: {
      doMin: '4.5',
      tempMin: '22.0',
      tempMax: '30.0',
      phMin: '6.8',
      phMax: '8.2',
      waterMin: '50',
    },
  },
  pond3: {
    label: 'Pond 3 | Catla & Shrimp',
    doVal: '6.2',
    tempVal: '28.5',
    phVal: '7.6',
    levelVal: '68',
    topicPrefix: 'aquasmart/demo/thanish-pond-03',
    constraints: {
      doMin: '5.2',
      tempMin: '25.0',
      tempMax: '33.0',
      phMin: '7.2',
      phMax: '8.6',
      waterMin: '45',
    },
  },
};

const EMPTY_WOKWI_STATE = {
  connStatus: 'disconnected',
  telemetry: null,
  lastPacketMs: null,
  note: 'Ready. Start Wokwi for this pond and click Connect Wokwi.',
  pendingCmd: '',
  trend: [],
};

const INITIAL_SCHEDULES = [
  { id: 's1', time: '07:00', amount: 12, enabled: true },
  { id: 's2', time: '13:00', amount: 15, enabled: true },
  { id: 's3', time: '18:00', amount: 14, enabled: true },
];

const INITIAL_ALERTS = [
  {
    id: 'a1',
    severity: 'error',
    title: 'Low Oxygen Alert',
    message: 'Please check aerator in Pond 1.',
    time: '2 mins ago',
    acknowledged: false,
  },
];

const DEFAULT_TREND = [
  { doVal: 6.1, tempVal: 26.8 },
  { doVal: 6.3, tempVal: 27.0 },
  { doVal: 5.7, tempVal: 27.5 },
  { doVal: 5.5, tempVal: 28.2 },
  { doVal: 6.2, tempVal: 28.9 },
  { doVal: 6.6, tempVal: 28.5 },
  { doVal: 6.7, tempVal: 28.1 },
  { doVal: 6.4, tempVal: 27.8 },
  { doVal: 6.5, tempVal: 28.0 },
];

function buildPolylinePoints(values, minVal, maxVal) {
  if (!values.length) return '';
  const width = 600;
  const height = 140;
  const padTop = 15;
  const span = maxVal - minVal || 1;
  return values
    .map((val, idx) => {
      const x = values.length === 1 ? width / 2 : (idx / (values.length - 1)) * width;
      const clamped = Math.max(minVal, Math.min(maxVal, val));
      const y = padTop + (1 - (clamped - minVal) / span) * (height - padTop);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

export default function DashboardPage() {
  const [lang, setLang] = useState('en');
  const [activeNav, setActiveNav] = useState('home');
  const [ponds, setPonds] = useState(INITIAL_PONDS);
  const [selectedPond, setSelectedPond] = useState('pond1');
  const [sourceMode, setSourceMode] = useState('demo');
  const [aeratorOn, setAeratorOn] = useState(true);
  const [feederOn, setFeederOn] = useState(false);
  const [isFeeding, setIsFeeding] = useState(false);
  const [lowDoSim, setLowDoSim] = useState(false);
  const [schedules, setSchedules] = useState(INITIAL_SCHEDULES);
  const [alerts, setAlerts] = useState(INITIAL_ALERTS);

  // Per-pond Wokwi virtual simulation state
  const [wokwiBrokerUrl, setWokwiBrokerUrl] = useState(DEFAULT_WOKWI_CONFIG.brokerUrl);
  const [wokwiByPond, setWokwiByPond] = useState({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const wokwiServicesRef = useRef({});
  const feedTimeoutRef = useRef(null);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 2000);
    return () => {
      clearInterval(tick);
      if (feedTimeoutRef.current) clearTimeout(feedTimeoutRef.current);
      Object.values(wokwiServicesRef.current).forEach((svc) => svc?.disconnect());
    };
  }, []);

  const t = translations[lang];
  const pond = ponds[selectedPond] || Object.values(ponds)[0];
  const limits = pond.constraints;
  const activeAlertCount = alerts.filter((a) => !a.acknowledged).length;

  const pondWokwi = wokwiByPond[selectedPond] || EMPTY_WOKWI_STATE;
  const wokwiConnStatus = pondWokwi.connStatus;
  const wokwiTelemetry = pondWokwi.telemetry;
  const wokwiLastPacketMs = pondWokwi.lastPacketMs;
  const wokwiNote = pondWokwi.note;
  const wokwiPendingCmd = pondWokwi.pendingCmd;
  const wokwiTrend = pondWokwi.trend;

  function patchPondWokwi(pondId, updater) {
    setWokwiByPond((prev) => {
      const current = prev[pondId] || EMPTY_WOKWI_STATE;
      const patch = typeof updater === 'function' ? updater(current) : updater;
      return { ...prev, [pondId]: { ...current, ...patch } };
    });
  }

  function updateActiveConstraint(field, value) {
    setPonds((prev) => ({
      ...prev,
      [selectedPond]: {
        ...prev[selectedPond],
        constraints: {
          ...prev[selectedPond].constraints,
          [field]: value,
        },
      },
    }));
  }

  const navItems = [
    { id: 'home', icon: 'home', key: 'nav_home' },
    { id: 'ponds', icon: 'water', key: 'nav_ponds' },
    { id: 'feeding', icon: 'set_meal', key: 'nav_feeding' },
    { id: 'alerts', icon: 'notifications', key: 'nav_alerts', badge: activeAlertCount || null },
    { id: 'reports', icon: 'bar_chart', key: 'nav_reports' },
    { id: 'settings', icon: 'settings', key: 'nav_settings' },
    { id: 'help', icon: 'help', key: 'nav_help' },
  ];

  const isWokwiMode = sourceMode === 'wokwi';
  const isWokwiStale =
    isWokwiMode && wokwiLastPacketMs !== null && nowMs - wokwiLastPacketMs > 25000;
  const hasWokwiData = isWokwiMode && wokwiTelemetry !== null;

  const displayDo = isWokwiMode
    ? hasWokwiData
      ? wokwiTelemetry.dissolvedOxygen.toFixed(1)
      : '--'
    : lowDoSim
      ? '3.8'
      : pond.doVal ?? '--';
  const displayTemp = isWokwiMode
    ? hasWokwiData
      ? wokwiTelemetry.temperature.toFixed(1)
      : '--'
    : pond.tempVal ?? '--';
  const displayPh = isWokwiMode
    ? hasWokwiData
      ? wokwiTelemetry.ph.toFixed(2)
      : '--'
    : pond.phVal ?? '--';
  const displayLevel = isWokwiMode
    ? hasWokwiData
      ? Math.round(wokwiTelemetry.waterLevel).toString()
      : '--'
    : pond.levelVal ?? '--';

  const displayAeratorOn = isWokwiMode
    ? hasWokwiData && wokwiTelemetry.aerator === 'on'
    : aeratorOn;
  const displayFeederOn = isWokwiMode
    ? hasWokwiData && wokwiTelemetry.feeder === 'running'
    : feederOn;

  const doNumeric = Number(displayDo);
  const isLowOxygen =
    displayDo !== '--' &&
    Number.isFinite(doNumeric) &&
    doNumeric < Number(limits.doMin || 5.0);

  function evaluateMetric(key, valStr) {
    if (valStr === '--' || valStr === null || valStr === undefined) {
      return { tone: 'neutral', label: 'N/A' };
    }
    const val = Number(valStr);
    if (!Number.isFinite(val)) return { tone: 'neutral', label: 'N/A' };

    const doMin = Number(limits.doMin || 5.0);
    const tempMin = Number(limits.tempMin || 24.0);
    const tempMax = Number(limits.tempMax || 32.0);
    const phMin = Number(limits.phMin || 7.0);
    const phMax = Number(limits.phMax || 8.5);
    const waterMin = Number(limits.waterMin || 40);

    if (key === 'do') {
      if (val < doMin) return { tone: 'error', label: t.status_low_do };
      return { tone: 'good', label: t.status_good };
    }
    if (key === 'temp') {
      if (val < tempMin) return { tone: 'warning', label: `${t.status_low} (< ${tempMin}°C)` };
      if (val > tempMax) return { tone: 'error', label: `${t.status_high} (> ${tempMax}°C)` };
      return { tone: 'good', label: t.status_good };
    }
    if (key === 'ph') {
      if (val < phMin) return { tone: 'warning', label: `${t.status_low} (< ${phMin})` };
      if (val > phMax) return { tone: 'error', label: `${t.status_high} (> ${phMax})` };
      return { tone: 'good', label: t.status_good };
    }
    if (key === 'level') {
      if (val < waterMin) return { tone: 'warning', label: `${t.status_low} (< ${waterMin}%)` };
      return { tone: 'good', label: t.status_good };
    }
    return { tone: 'good', label: t.status_good };
  }

  const statusDo = evaluateMetric('do', displayDo);
  const statusTemp = evaluateMetric('temp', displayTemp);
  const statusPh = evaluateMetric('ph', displayPh);
  const statusLevel = evaluateMetric('level', displayLevel);

  const hasAnyWarning = [statusTemp, statusPh, statusLevel].some(
    (s) => s.tone === 'error' || s.tone === 'warning'
  );

  function handleConnectWokwi() {
    const targetPondId = selectedPond;
    const targetPrefix = (pond.topicPrefix || DEFAULT_WOKWI_CONFIG.topicPrefix).trim();
    setSourceMode('wokwi');
    patchPondWokwi(targetPondId, { note: 'Connecting to HiveMQ WebSocket broker...' });

    if (!wokwiServicesRef.current[targetPondId]) {
      wokwiServicesRef.current[targetPondId] = new WokwiMqttService();
    }

    wokwiServicesRef.current[targetPondId].connect(
      { brokerUrl: wokwiBrokerUrl.trim(), topicPrefix: targetPrefix },
      {
        onStatus: (status) => {
          if (status === 'connected') {
            const { telemetryTopic } = getWokwiTopics(targetPrefix);
            patchPondWokwi(targetPondId, {
              connStatus: status,
              note: `Connected. Subscribed to ${telemetryTopic} (waiting for packets)...`,
            });
          } else if (status === 'disconnected') {
            patchPondWokwi(targetPondId, {
              connStatus: status,
              note: 'Disconnected from Wokwi MQTT broker.',
            });
          } else {
            patchPondWokwi(targetPondId, { connStatus: status });
          }
        },
        onTelemetry: (payload) => {
          patchPondWokwi(targetPondId, (cur) => ({
            telemetry: payload,
            lastPacketMs: Date.now(),
            pendingCmd: '',
            note: `Receiving simulated telemetry from ${payload.deviceId}`,
            trend: [
              ...cur.trend.slice(-19),
              { doVal: payload.dissolvedOxygen, tempVal: payload.temperature },
            ],
          }));
        },
        onIgnoredMessage: (reason) => {
          patchPondWokwi(targetPondId, { note: `Ignored message: ${reason}` });
        },
      }
    );
  }

  function handleDisconnectWokwi() {
    const targetPondId = selectedPond;
    wokwiServicesRef.current[targetPondId]?.disconnect();
    patchPondWokwi(targetPondId, {
      connStatus: 'disconnected',
      telemetry: null,
      lastPacketMs: null,
      pendingCmd: '',
      note: 'Disconnected from Wokwi MQTT broker.',
    });
  }

  function handleToggleAerator() {
    if (isWokwiMode) {
      if (wokwiConnStatus !== 'connected') {
        patchPondWokwi(selectedPond, {
          note: 'Connect to Wokwi first before sending aerator commands.',
        });
        return;
      }
      const nextAction = displayAeratorOn ? 'off' : 'on';
      const sent = wokwiServicesRef.current[selectedPond]?.publishCommand({
        target: 'aerator',
        action: nextAction,
      });
      if (sent) {
        patchPondWokwi(selectedPond, {
          pendingCmd: `Sent aerator:${nextAction} — awaiting ESP32 telemetry confirmation...`,
        });
      }
      return;
    }
    setAeratorOn((prev) => !prev);
  }

  function handleToggleFeeder() {
    if (isWokwiMode) {
      handleFeedNow();
      return;
    }
    setFeederOn((prev) => !prev);
  }

  function handleFeedNow() {
    if (isWokwiMode) {
      if (wokwiConnStatus !== 'connected') {
        patchPondWokwi(selectedPond, {
          note: 'Connect to Wokwi first before triggering feeder.',
        });
        return;
      }
      const sent = wokwiServicesRef.current[selectedPond]?.publishCommand({
        target: 'feeder',
        action: 'trigger',
      });
      if (sent) {
        patchPondWokwi(selectedPond, {
          pendingCmd: 'Sent feeder:trigger (3.5s pulse) — awaiting ESP32 confirmation...',
        });
      }
      return;
    }
    if (isFeeding) return;
    setIsFeeding(true);
    feedTimeoutRef.current = setTimeout(() => setIsFeeding(false), 2500);
  }

  const trendSeries = hasWokwiData && wokwiTrend.length >= 2 ? wokwiTrend : DEFAULT_TREND;
  const doPoints = buildPolylinePoints(
    trendSeries.map((d) => d.doVal),
    1,
    12
  );
  const tempPoints = buildPolylinePoints(
    trendSeries.map((d) => d.tempVal),
    18,
    38
  );

  const truthBanner = {
    demo: {
      dotClass: 'bg-light-tertiary',
      title: 'Demo Data Active:',
      desc:
        displayDo === '--'
          ? `No sensor values recorded for ${pond.label} yet (showing --).`
          : 'Values are generated in the browser for demonstration. Not real pond telemetry.',
    },
    wokwi:
      hasWokwiData && !isWokwiStale
        ? {
            dotClass: 'bg-light-primary',
            title: 'Wokwi Virtual Simulation Live:',
            desc: `Streaming synthetic ESP32 telemetry from ${wokwiTelemetry.deviceId} on ${pond.topicPrefix} (simulated: true).`,
          }
        : {
            dotClass: 'bg-warning',
            title: isWokwiStale ? 'Wokwi Telemetry Stale (>25s):' : 'Wokwi Simulation:',
            desc: wokwiNote,
          },
    live: {
      dotClass: 'bg-light-error',
      title: 'Live Hardware Unavailable:',
      desc: 'No physical IoT devices or backend credentials configured. Connect FastAPI + MQTT broker in Stage 2.',
    },
  }[sourceMode];

  const displayWokwiStatus =
    wokwiConnStatus === 'disconnected'
      ? 'disconnected'
      : hasWokwiData
        ? 'connected'
        : 'connecting';

  return (
    <div className="bg-light-surface text-light-on-surface font-body min-h-screen flex flex-col lg:flex-row">
      {/* Compact Mobile Top Bar (< lg) */}
      <div className="lg:hidden bg-navy-sidebar text-on-navy-sidebar px-4 py-3 flex items-center justify-between gap-2">
        <Link to="/" className="flex items-center gap-2.5">
          <img
            src="/images/aquasmart_logo.jpg"
            alt="AQUASMART logo"
            className="w-9 h-9 rounded-full object-cover border border-light-inverse-primary"
          />
          <div>
            <span className="font-headline text-title-md text-on-navy-sidebar block">AQUASMART</span>
            <span className="text-label-sm opacity-90 block">{pond.label.split('|')[0].trim()}</span>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setLang((prev) => (prev === 'en' ? 'te' : 'en'))}
          className="px-3 py-1.5 rounded-full bg-light-inverse-surface text-light-inverse-on-surface text-label-sm font-semibold"
        >
          {lang === 'en' ? 'తెలుగు' : 'English'}
        </button>
      </div>

      {/* Persistent Left Navy Sidebar (Desktop lg+) */}
      <aside className="hidden lg:flex lg:w-64 shrink-0 bg-navy-sidebar text-on-navy-sidebar flex-col justify-between lg:min-h-screen relative overflow-hidden">
        <div className="p-6 flex flex-col gap-6 relative z-10">
          <Link
            to="/"
            className="flex flex-col items-center text-center gap-2 pb-4 border-b border-light-outline-variant/20 hover:opacity-90 transition-opacity"
          >
            <img
              src="/images/aquasmart_logo.jpg"
              alt="AQUASMART logo"
              className="w-16 h-16 rounded-full object-cover border-2 border-light-inverse-primary"
            />
            <div>
              <h1 className="font-headline text-headline-sm tracking-wide text-on-navy-sidebar">
                AQUASMART
              </h1>
              <p className="text-label-sm text-light-inverse-on-surface opacity-90">{t.tagline}</p>
            </div>
          </Link>

          <nav aria-label="Primary Navigation" className="flex flex-col gap-2">
            {navItems.map((item) => {
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  className={`flex items-center justify-between px-4 py-3 rounded-md transition-colors duration-state-change ${
                    isActive
                      ? 'bg-navy-sidebar-active text-on-navy-sidebar-active font-semibold'
                      : 'text-on-navy-sidebar hover:bg-light-inverse-surface'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <span className="material-symbols-outlined" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="text-label-lg">{t[item.key]}</span>
                  </span>
                  {item.badge && (
                    <span className="inline-flex items-center justify-center min-w-6 h-6 px-1.5 rounded-full bg-light-error text-light-on-error">
                      <span className="text-label-sm">{item.badge}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-6 pt-0 relative z-10 flex flex-col gap-2">
          <div className="rounded-md bg-light-inverse-surface p-3 text-light-inverse-on-surface">
            <p className="text-label-sm font-semibold">Stage 1 + Wokwi Sim</p>
            <p className="text-label-sm opacity-80">Andhra Pradesh Aquaculture</p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="bg-light-surface-container-lowest border-b border-light-outline-variant px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant">
            <img
              src="/images/pond_hero_banner.jpg"
              alt="Pond thumbnail"
              className="w-8 h-8 rounded-full object-cover"
            />
            <label htmlFor="pond-select" className="sr-only">
              Select Pond
            </label>
            <select
              id="pond-select"
              value={selectedPond}
              onChange={(e) => {
                setSelectedPond(e.target.value);
                setLowDoSim(false);
              }}
              className="bg-transparent border-none text-label-lg font-semibold text-light-on-surface focus:ring-0 py-0 pr-8"
            >
              {Object.entries(ponds).map(([key, p]) => (
                <option key={key} value={key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className="inline-flex items-center gap-1 p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant"
              role="group"
              aria-label="Data Source Mode"
            >
              {[
                { id: 'demo', label: 'Demo Data', activeClass: 'bg-light-tertiary text-light-on-tertiary' },
                { id: 'wokwi', label: 'Wokwi Sim', activeClass: 'bg-light-primary text-light-on-primary' },
                { id: 'live', label: 'Live Hardware', activeClass: 'bg-light-error text-light-on-error' },
              ].map((src) => (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => setSourceMode(src.id)}
                  className={`px-3 py-1.5 rounded-full text-label-sm font-semibold transition-colors duration-state-change ${
                    sourceMode === src.id
                      ? src.activeClass
                      : 'text-light-on-surface-variant hover:bg-light-surface-container'
                  }`}
                >
                  {src.label}
                </button>
              ))}
            </div>

            <div
              className="hidden lg:inline-flex items-center p-1 rounded-full bg-light-surface-container-low border border-light-outline-variant"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-3 py-1.5 rounded-full text-label-sm font-semibold ${
                  lang === 'en' ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang('te')}
                className={`px-3 py-1.5 rounded-full text-label-sm font-semibold ${
                  lang === 'te' ? 'bg-light-primary text-light-on-primary' : 'text-light-on-surface'
                }`}
              >
                తెలుగు
              </button>
            </div>
          </div>
        </header>

        {/* Truth Status Banner */}
        <div className="mx-4 sm:mx-6 mt-4 p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className={`inline-block w-2.5 h-2.5 rounded-full ${truthBanner.dotClass}`} />
            <p className="text-body-md text-light-on-surface">
              <strong>{truthBanner.title}</strong> {truthBanner.desc}
            </p>
          </div>
          <span className="font-mono text-mono-md text-light-on-surface-variant tabular-nums">
            {hasWokwiData
              ? `Last packet ${Math.max(0, Math.floor((nowMs - wokwiLastPacketMs) / 1000))}s ago`
              : `DO ≥ ${limits.doMin} • Temp ${limits.tempMin}–${limits.tempMax}°C • pH ${limits.phMin}–${limits.phMax}`}
          </span>
        </div>

        {/* Main Panel Container */}
        <main className="flex-1 p-4 sm:p-6 flex flex-col gap-6 max-w-7xl w-full mx-auto pb-24 lg:pb-6">
          {activeNav === 'home' && (
            <section className="flex flex-col gap-6">
              {/* Hero Pond Banner */}
              <div className="relative rounded-xl overflow-hidden border border-light-outline-variant shadow-sm min-h-[200px] flex items-end justify-end p-6">
                <img
                  src="/images/pond_hero_banner.jpg"
                  alt="Aquaculture pond with aerator and sensor pole"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="relative z-10 bg-light-surface-container-lowest/95 border border-light-outline-variant rounded-lg px-5 py-4 shadow-md flex items-center gap-4 max-w-sm">
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                      isLowOxygen
                        ? 'bg-light-error text-light-on-error'
                        : hasAnyWarning
                          ? 'bg-warning text-on-warning'
                          : 'bg-light-tertiary text-light-on-tertiary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                      {isLowOxygen || hasAnyWarning ? 'warning' : 'check_circle'}
                    </span>
                  </div>
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      {isLowOxygen
                        ? t.low_oxygen_title
                        : hasAnyWarning
                          ? t.pond_attention
                          : t.pond_healthy}
                    </h2>
                    <p className="text-body-md text-light-on-surface-variant">
                      {isLowOxygen
                        ? t.low_oxygen_subtitle
                        : hasAnyWarning
                          ? t.water_abnormal
                          : t.water_normal}
                    </p>
                  </div>
                </div>
              </div>

              {/* 4 Sensor Metric Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 items-stretch">
                <SensorCard
                  icon="bubble_chart"
                  iconColorClass="text-light-primary"
                  title={t.metric_do}
                  value={displayDo}
                  unit="mg/L"
                  status={statusDo}
                />
                <SensorCard
                  icon="device_thermostat"
                  iconColorClass="text-light-error"
                  title={t.metric_temp}
                  value={displayTemp}
                  unit="°C"
                  status={statusTemp}
                />
                <SensorCard
                  icon="water_drop"
                  iconColorClass="text-light-secondary"
                  title={t.metric_ph}
                  value={displayPh}
                  unit="pH"
                  status={statusPh}
                />
                <SensorCard
                  icon="waves"
                  iconColorClass="text-light-primary-container"
                  title={t.metric_level}
                  value={displayLevel}
                  unit="%"
                  status={statusLevel}
                />
              </div>

              {/* Equipment & Feeding Control Strip */}
              <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-4 shadow-sm flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-center">
                  <button
                    type="button"
                    onClick={handleToggleAerator}
                    className="flex items-center justify-between p-3 rounded-md bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant transition-colors duration-state-change"
                  >
                    <span className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-headline-md text-light-primary" aria-hidden="true">
                        cyclone
                      </span>
                      <span className="text-left">
                        <span className="block font-title text-title-md text-light-on-surface">
                          {t.aerator}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-label-md font-semibold ${
                            displayAeratorOn ? 'text-light-tertiary' : 'text-light-on-surface-variant'
                          }`}
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-full inline-block ${
                              displayAeratorOn ? 'bg-light-tertiary' : 'bg-light-outline'
                            }`}
                          />
                          {displayAeratorOn ? 'ON' : 'OFF'}
                        </span>
                      </span>
                    </span>
                    <span className="text-label-sm text-light-on-surface-variant">
                      {isWokwiMode ? 'MQTT cmd' : 'Tap to toggle'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFeeder}
                    className="flex items-center justify-between p-3 rounded-md bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant transition-colors duration-state-change"
                  >
                    <span className="flex items-center gap-3">
                      <span className="material-symbols-outlined text-headline-md text-light-secondary" aria-hidden="true">
                        agriculture
                      </span>
                      <span className="text-left">
                        <span className="block font-title text-title-md text-light-on-surface">
                          {t.feeder}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-label-md font-semibold ${
                            displayFeederOn ? 'text-light-tertiary' : 'text-light-on-surface-variant'
                          }`}
                        >
                          <span
                            className={`w-2.5 h-2.5 rounded-full inline-block ${
                              displayFeederOn ? 'bg-light-tertiary' : 'bg-light-outline'
                            }`}
                          />
                          {displayFeederOn ? 'RUNNING' : 'OFF'}
                        </span>
                      </span>
                    </span>
                    <span className="text-label-sm text-light-on-surface-variant">
                      {isWokwiMode ? 'MQTT pulse' : 'Tap to toggle'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleFeedNow}
                    className="inline-flex items-center justify-center gap-3 min-h-[56px] px-6 py-3 rounded-md bg-feed-action text-on-feed-action shadow-md hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary transition-opacity duration-state-change"
                  >
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      set_meal
                    </span>
                    <span className="font-headline text-headline-sm">
                      {isFeeding || (hasWokwiData && displayFeederOn)
                        ? t.feeding_demo
                        : t.feed_now}
                    </span>
                  </button>

                  <div className="flex items-center gap-3 p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant">
                    <span className="material-symbols-outlined text-headline-md text-light-primary" aria-hidden="true">
                      schedule
                    </span>
                    <div>
                      <p className="text-label-sm text-light-on-surface-variant">{t.next_feeding}</p>
                      <p className="font-title text-title-md text-light-on-surface tabular-nums">
                        Today, 6:00 PM
                      </p>
                    </div>
                  </div>
                </div>
                {wokwiPendingCmd && (
                  <p className="text-label-sm text-light-primary font-semibold">
                    {wokwiPendingCmd}
                  </p>
                )}
              </div>

              {/* Trend Chart & Virtual Simulation Row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
                <article className="lg:col-span-2 rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-5 shadow-sm flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-headline text-headline-sm text-light-on-surface">
                        {hasWokwiData
                          ? 'Live Wokwi Oxygen & Temperature Trend'
                          : '24-Hour Oxygen & Temperature Trend'}
                      </h3>
                      <p className="text-body-md text-light-on-surface-variant">
                        {hasWokwiData
                          ? `Streaming from ${wokwiTelemetry.deviceId} (${wokwiTrend.length} samples)`
                          : `Sampled hourly for ${pond.label.split('|')[0].trim()} (Demo Data)`}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-label-sm">
                      <span className="inline-flex items-center gap-1.5 text-light-primary font-semibold">
                        <span className="w-3 h-1.5 rounded-full bg-light-primary inline-block" /> DO (mg/L)
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-light-secondary font-semibold">
                        <span className="w-3 h-1.5 rounded-full bg-light-secondary inline-block" /> Temp (°C)
                      </span>
                    </div>
                  </div>
                  <svg
                    viewBox="0 0 600 160"
                    className="w-full h-40"
                    role="img"
                    aria-label="Dissolved oxygen and temperature trend chart"
                  >
                    <line x1="0" y1="30" x2="600" y2="30" stroke="#DCE3EE" strokeDasharray="4 4" />
                    <line x1="0" y1="80" x2="600" y2="80" stroke="#DCE3EE" strokeDasharray="4 4" />
                    <line x1="0" y1="130" x2="600" y2="130" stroke="#DCE3EE" strokeDasharray="4 4" />
                    <polyline fill="none" stroke="#005D90" strokeWidth="3" points={doPoints} />
                    <polyline
                      fill="none"
                      stroke="#006A61"
                      strokeWidth="2.5"
                      strokeDasharray="6 4"
                      points={tempPoints}
                    />
                  </svg>
                </article>

                <article className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-5 shadow-sm flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-headline text-headline-sm text-light-on-surface">
                        Virtual Simulation ({pond.label.split('|')[0].trim()})
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-label-sm font-semibold ${
                          displayWokwiStatus === 'connected'
                            ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                            : displayWokwiStatus === 'connecting'
                              ? 'bg-warning-container text-on-warning-container'
                              : 'bg-light-surface-container text-light-on-surface-variant'
                        }`}
                      >
                        {displayWokwiStatus}
                      </span>
                    </div>
                    <p className="text-body-md text-light-on-surface-variant">
                      Connect this pond&apos;s Wokwi ESP32 over HiveMQ WebSocket MQTT or test presets.
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <label htmlFor="wokwi-broker" className="block text-label-sm text-light-on-surface-variant">
                      MQTT WebSocket Broker
                    </label>
                    <input
                      id="wokwi-broker"
                      type="text"
                      value={wokwiBrokerUrl}
                      onChange={(e) => setWokwiBrokerUrl(e.target.value)}
                      className="w-full rounded-sm border-light-outline-variant text-body-md font-mono text-mono-md"
                    />
                    <label htmlFor="wokwi-prefix" className="block text-label-sm text-light-on-surface-variant">
                      Topic Prefix (Per Pond)
                    </label>
                    <input
                      id="wokwi-prefix"
                      type="text"
                      value={pond.topicPrefix}
                      onChange={(e) =>
                        setPonds((prev) => ({
                          ...prev,
                          [selectedPond]: {
                            ...prev[selectedPond],
                            topicPrefix: e.target.value,
                          },
                        }))
                      }
                      className="w-full rounded-sm border-light-outline-variant text-body-md font-mono text-mono-md"
                    />
                    <div className="flex gap-2 pt-1">
                      {wokwiConnStatus !== 'disconnected' ? (
                        <button
                          type="button"
                          onClick={handleDisconnectWokwi}
                          className="flex-1 px-3 py-2 rounded-sm bg-light-error text-light-on-error text-label-sm font-semibold"
                        >
                          Disconnect Wokwi
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleConnectWokwi}
                          className="flex-1 px-3 py-2 rounded-sm bg-light-primary text-light-on-primary text-label-sm font-semibold"
                        >
                          Connect Wokwi
                        </button>
                      )}
                    </div>
                    <p className="text-label-sm text-light-on-surface-variant">{wokwiNote}</p>
                  </div>

                  <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMode('demo');
                        setLowDoSim(false);
                      }}
                      className="w-full px-4 py-2 rounded-md bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold text-left hover:opacity-95"
                    >
                      Demo: Normal Pond (DO {pond.doVal ?? '--'} mg/L)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceMode('demo');
                        setLowDoSim(true);
                      }}
                      className="w-full px-4 py-2 rounded-md bg-light-error-container text-light-on-error-container text-label-sm font-semibold text-left hover:opacity-95"
                    >
                      Demo: Low Oxygen (DO 3.8 mg/L)
                    </button>
                  </div>
                </article>
              </div>

              {/* Bottom 3-Column Row */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
                <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-5 shadow-sm flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-headline text-headline-sm text-light-on-surface">
                      <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
                        notifications_active
                      </span>
                      <span>{t.recent_alerts}</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveNav('alerts')}
                      className="text-label-md text-light-primary font-semibold hover:underline"
                    >
                      {t.view_all}
                    </button>
                  </div>
                  <div className="p-4 rounded-md bg-light-error-container text-light-on-error-container flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                        error
                      </span>
                      <div>
                        <p className="font-semibold text-label-lg">{alerts[0]?.title || 'Low Oxygen Alert'}</p>
                        <p className="text-body-md">{alerts[0]?.message || 'Please check aerator.'}</p>
                      </div>
                    </div>
                    <span className="text-label-sm shrink-0">{alerts[0]?.time || '2 mins ago'}</span>
                  </div>
                </article>

                <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-5 shadow-sm flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-headline text-headline-sm text-light-on-surface">
                      <span className="material-symbols-outlined text-light-primary" aria-hidden="true">
                        deployed_code
                      </span>
                      <span>{t.pond_view}</span>
                    </h3>
                    <span className="text-label-md text-light-primary font-semibold">3D View →</span>
                  </div>
                  <div className="relative rounded-md overflow-hidden border border-light-outline-variant">
                    <img
                      src="/images/pond_3d_preview.jpg"
                      alt="3D Pond View"
                      className="w-full h-36 object-cover"
                    />
                    <span className="absolute bottom-2 left-2 px-2.5 py-1 rounded-sm bg-navy-sidebar text-on-navy-sidebar text-label-sm font-semibold">
                      3D Pond (Three.js Ready)
                    </span>
                  </div>
                </article>

                <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-5 shadow-sm flex flex-col justify-between gap-3">
                  <h3 className="flex items-center gap-2 font-headline text-headline-sm text-light-on-surface">
                    <span className="material-symbols-outlined text-warning" aria-hidden="true">
                      lightbulb
                    </span>
                    <span>{t.quick_tips}</span>
                  </h3>
                  <div className="flex items-center gap-4">
                    <img
                      src="/images/prawn_icon.jpg"
                      alt="Tiger prawn illustration"
                      className="w-16 h-16 rounded-md object-cover shrink-0 border border-light-outline-variant"
                    />
                    <ul className="flex flex-col gap-2 text-body-md text-light-on-surface">
                      <li className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-light-tertiary text-label-lg" aria-hidden="true">
                          check_circle
                        </span>
                        <span>{t.tip_1}</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-light-tertiary text-label-lg" aria-hidden="true">
                          check_circle
                        </span>
                        <span>{t.tip_2}</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-light-tertiary text-label-lg" aria-hidden="true">
                          check_circle
                        </span>
                        <span>{t.tip_3}</span>
                      </li>
                    </ul>
                  </div>
                </article>
              </div>
            </section>
          )}

          {activeNav === 'ponds' && (
            <PondsView
              ponds={ponds}
              selectedPond={selectedPond}
              onSelectPond={(id) => {
                setSelectedPond(id);
                setLowDoSim(false);
                setActiveNav('home');
              }}
              onAddPond={({ name, species }) => {
                const count = Object.keys(ponds).length + 1;
                const id = `pond_${Date.now()}`;
                setPonds((prev) => ({
                  ...prev,
                  [id]: {
                    label: `${name} | ${species}`,
                    doVal: null,
                    tempVal: null,
                    phVal: null,
                    levelVal: null,
                    topicPrefix: `aquasmart/demo/thanish-pond-0${count}`,
                    constraints: {
                      doMin: '5.0',
                      tempMin: '24.0',
                      tempMax: '32.0',
                      phMin: '7.0',
                      phMax: '8.5',
                      waterMin: '40',
                    },
                  },
                }));
              }}
              t={t}
            />
          )}

          {activeNav === 'feeding' && (
            <FeedingView
              schedules={schedules}
              onToggleSchedule={(id) =>
                setSchedules((prev) =>
                  prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s))
                )
              }
              onAddSchedule={({ time, amount }) =>
                setSchedules((prev) => [
                  ...prev,
                  { id: `s_${Date.now()}`, time, amount, enabled: true },
                ])
              }
              onFeedNow={handleFeedNow}
              isFeeding={isFeeding}
              t={t}
            />
          )}

          {activeNav === 'alerts' && (
            <AlertsView
              alerts={alerts}
              onAcknowledge={(id) =>
                setAlerts((prev) =>
                  prev.map((a) => (a.id === id ? { ...a, acknowledged: true } : a))
                )
              }
              onClearResolved={() => setAlerts((prev) => prev.filter((a) => !a.acknowledged))}
              t={t}
            />
          )}

          {activeNav === 'reports' && (
            <ReportsView
              pondLabel={pond.label}
              displayDo={displayDo}
              displayTemp={displayTemp}
              displayPh={displayPh}
              displayLevel={displayLevel}
              wokwiTrend={wokwiTrend}
              sourceMode={sourceMode}
              t={t}
            />
          )}

          {activeNav === 'settings' && (
            <section className="flex flex-col gap-6">
              <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Operating Limits — {pond.label}
                </h2>
                <div className="p-4 rounded-md bg-warning-container text-on-warning-container flex items-start gap-3">
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    warning
                  </span>
                  <p className="text-body-md">
                    <strong>Per-Pond Constraints:</strong> Changes here apply specifically to{' '}
                    <strong>{pond.label}</strong>. Actual suitable limits depend on your species
                    and aquaculture expert guidance.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="limit-do" className="block text-label-md text-light-on-surface mb-1">
                      Min Dissolved Oxygen (mg/L)
                    </label>
                    <input
                      id="limit-do"
                      type="number"
                      step="0.1"
                      value={limits.doMin}
                      onChange={(e) => updateActiveConstraint('doMin', e.target.value)}
                      className="w-full rounded-sm border-light-outline-variant tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="limit-temp-min" className="block text-label-md text-light-on-surface mb-1">
                      Min Temperature (°C)
                    </label>
                    <input
                      id="limit-temp-min"
                      type="number"
                      step="0.5"
                      value={limits.tempMin}
                      onChange={(e) => updateActiveConstraint('tempMin', e.target.value)}
                      className="w-full rounded-sm border-light-outline-variant tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="limit-temp-max" className="block text-label-md text-light-on-surface mb-1">
                      Max Temperature (°C)
                    </label>
                    <input
                      id="limit-temp-max"
                      type="number"
                      step="0.5"
                      value={limits.tempMax}
                      onChange={(e) => updateActiveConstraint('tempMax', e.target.value)}
                      className="w-full rounded-sm border-light-outline-variant tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="limit-ph-min" className="block text-label-md text-light-on-surface mb-1">
                      Safe pH (Min)
                    </label>
                    <input
                      id="limit-ph-min"
                      type="number"
                      step="0.1"
                      value={limits.phMin}
                      onChange={(e) => updateActiveConstraint('phMin', e.target.value)}
                      className="w-full rounded-sm border-light-outline-variant tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="limit-ph-max" className="block text-label-md text-light-on-surface mb-1">
                      Safe pH (Max)
                    </label>
                    <input
                      id="limit-ph-max"
                      type="number"
                      step="0.1"
                      value={limits.phMax}
                      onChange={(e) => updateActiveConstraint('phMax', e.target.value)}
                      className="w-full rounded-sm border-light-outline-variant tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="limit-water-min" className="block text-label-md text-light-on-surface mb-1">
                      Min Water Level (%)
                    </label>
                    <input
                      id="limit-water-min"
                      type="number"
                      step="1"
                      value={limits.waterMin}
                      onChange={(e) => updateActiveConstraint('waterMin', e.target.value)}
                      className="w-full rounded-sm border-light-outline-variant tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <h3 className="font-title text-title-md text-light-on-surface mb-2">
                    External Integrations Status
                  </h3>
                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-body-md">
                    <li className="p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant flex justify-between">
                      <span>Backend API (FastAPI + PostgreSQL)</span>
                      <span className="font-semibold text-light-on-surface-variant">Not Configured</span>
                    </li>
                    <li className="p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant flex justify-between">
                      <span>MQTT / TLS IoT Broker</span>
                      <span className="font-semibold text-light-on-surface-variant">Not Configured</span>
                    </li>
                    <li className="p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant flex justify-between">
                      <span>Weather &amp; Phone Call Alerts</span>
                      <span className="font-semibold text-light-on-surface-variant">Credentials Needed</span>
                    </li>
                    <li className="p-3 rounded-md bg-light-surface-container-low border border-light-outline-variant flex justify-between">
                      <span>Wokwi Virtual Hardware</span>
                      <span className="font-semibold text-light-primary">
                        {displayWokwiStatus === 'connected' ? 'Connected (HiveMQ)' : 'Ready (HiveMQ WSS)'}
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
            </section>
          )}

          {activeNav === 'help' && <HelpView t={t} />}
        </main>

        {/* Footer */}
        <footer className="px-6 py-4 pb-20 lg:pb-4 bg-light-surface-container-low border-t border-light-outline-variant text-center">
          <p className="text-body-md font-semibold text-light-on-surface flex items-center justify-center gap-2">
            <span className="material-symbols-outlined text-light-tertiary" aria-hidden="true">
              eco
            </span>
            <span>{t.footer_motto}</span>
          </p>
        </footer>
      </div>

      {/* Fixed Bottom Mobile Navigation (< lg) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 bg-light-surface-container-lowest border-t border-light-outline-variant px-2 py-2 grid grid-cols-5 gap-1 z-30 shadow-md"
      >
        {[
          { id: 'home', icon: 'home', key: 'nav_home' },
          { id: 'ponds', icon: 'water', key: 'nav_ponds' },
          { id: 'feeding', icon: 'set_meal', key: 'nav_feeding' },
          { id: 'alerts', icon: 'notifications', key: 'nav_alerts', badge: activeAlertCount || null },
          { id: 'settings', icon: 'settings', key: 'nav_settings' },
        ].map((tab) => {
          const isActive = activeNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveNav(tab.id)}
              className={`relative flex flex-col items-center gap-0.5 py-1 ${
                isActive ? 'text-light-primary font-semibold' : 'text-light-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {tab.icon}
              </span>
              <span className="text-label-sm truncate max-w-full">{t[tab.key]}</span>
              {tab.badge && (
                <span className="absolute top-0.5 right-3 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-light-error text-light-on-error text-[10px] font-bold">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

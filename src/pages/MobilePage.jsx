import { useState } from 'react';
import { Link } from 'react-router-dom';
import { translations } from '../i18n/translations';

export default function MobilePage() {
  const [lang, setLang] = useState('en');
  const [aeratorOn, setAeratorOn] = useState(true);
  const [feederOn, setFeederOn] = useState(false);
  const [isFeeding, setIsFeeding] = useState(false);
  const [activeTab, setActiveTab] = useState('home');

  const t = translations[lang];

  function handleFeedNow() {
    if (isFeeding) return;
    setIsFeeding(true);
    setTimeout(() => setIsFeeding(false), 2500);
  }

  return (
    <div className="bg-light-surface text-light-on-surface font-body min-h-screen">
      <div className="min-h-screen flex flex-col max-w-md mx-auto bg-light-surface shadow-sm">
        {/* Mobile Top Bar */}
        <header className="bg-navy-sidebar text-on-navy-sidebar px-4 py-3 flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/images/aquasmart_logo.jpg"
              alt="AQUASMART"
              className="w-9 h-9 rounded-full object-cover"
            />
            <div>
              <h1 className="font-headline text-title-md text-on-navy-sidebar">AQUASMART</h1>
              <p className="text-label-sm opacity-90">Pond 1 • Prawn</p>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'te' : 'en'))}
              className="px-3 py-1.5 rounded-full bg-light-inverse-surface text-light-inverse-on-surface text-label-sm font-semibold"
            >
              {lang === 'en' ? 'తెలుగు' : 'English'}
            </button>
          </div>
        </header>

        {/* Data Source Truth Strip */}
        <div className="px-4 py-2 bg-light-surface-container-low border-b border-light-outline-variant flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-label-sm font-semibold text-light-tertiary">
            <span className="w-2 h-2 rounded-full bg-light-tertiary inline-block" />
            <span>{t.demo_data_mobile}</span>
          </span>
          <span className="font-mono text-mono-md text-light-on-surface-variant">1m ago</span>
        </div>

        {/* Main Mobile Content */}
        <main className="flex-1 p-4 flex flex-col gap-4 pb-24">
          {/* Compact Hero Status */}
          <div className="relative rounded-lg overflow-hidden border border-light-outline-variant min-h-[140px] flex items-end p-3">
            <img
              src="/images/pond_hero_banner.jpg"
              alt="Pond 1 view"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="relative z-10 w-full bg-light-surface-container-lowest/95 rounded-md p-3 flex items-center gap-3 shadow-sm">
              <span
                className="material-symbols-outlined text-headline-lg-mobile text-light-tertiary"
                aria-hidden="true"
              >
                check_circle
              </span>
              <div>
                <h2 className="font-headline text-title-md text-light-on-surface">
                  {t.pond_healthy}
                </h2>
                <p className="text-body-md text-light-on-surface-variant">{t.water_normal}</p>
              </div>
            </div>
          </div>

          {/* 2-Column Large Touch Sensor Grid */}
          <div className="grid grid-cols-2 gap-3">
            <article className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-4 shadow-sm flex flex-col gap-1.5">
              <span className="text-label-sm text-light-on-surface-variant">{t.metric_do}</span>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-display-lg-mobile text-light-on-surface tabular-nums">
                  6.5
                </span>
                <span className="text-label-sm text-light-on-surface-variant">mg/L</span>
              </div>
              <span className="self-start px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold">
                {t.status_good}
              </span>
            </article>

            <article className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-4 shadow-sm flex flex-col gap-1.5">
              <span className="text-label-sm text-light-on-surface-variant">{t.metric_temp}</span>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-display-lg-mobile text-light-on-surface tabular-nums">
                  28.0
                </span>
                <span className="text-label-sm text-light-on-surface-variant">°C</span>
              </div>
              <span className="self-start px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold">
                {t.status_good}
              </span>
            </article>

            <article className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-4 shadow-sm flex flex-col gap-1.5">
              <span className="text-label-sm text-light-on-surface-variant">
                {t.metric_ph_level}
              </span>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-display-lg-mobile text-light-on-surface tabular-nums">
                  7.5
                </span>
              </div>
              <span className="self-start px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold">
                {t.status_good}
              </span>
            </article>

            <article className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-4 shadow-sm flex flex-col gap-1.5">
              <span className="text-label-sm text-light-on-surface-variant">
                {t.metric_salinity}
              </span>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-display-lg-mobile text-light-on-surface tabular-nums">
                  12
                </span>
                <span className="text-label-sm text-light-on-surface-variant">ppt</span>
              </div>
              <span className="self-start px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold">
                {t.status_good}
              </span>
            </article>
          </div>

          {/* Roomy Touch Controls */}
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={handleFeedNow}
              className="w-full min-h-14 rounded-md bg-feed-action text-on-feed-action font-headline text-headline-sm flex items-center justify-center gap-3 shadow-md"
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                set_meal
              </span>
              <span>{isFeeding ? t.feeding_demo : t.feed_now}</span>
            </button>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setAeratorOn((prev) => !prev)}
                className="min-h-14 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-3 flex items-center justify-between"
              >
                <span className="font-title text-title-md text-light-on-surface">{t.aerator}</span>
                <span
                  className={`text-label-md font-semibold ${
                    aeratorOn ? 'text-light-tertiary' : 'text-light-on-surface-variant'
                  }`}
                >
                  {aeratorOn ? 'ON' : 'OFF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFeederOn((prev) => !prev)}
                className="min-h-14 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-3 flex items-center justify-between"
              >
                <span className="font-title text-title-md text-light-on-surface">{t.feeder}</span>
                <span
                  className={`text-label-md font-semibold ${
                    feederOn ? 'text-light-tertiary' : 'text-light-on-surface-variant'
                  }`}
                >
                  {feederOn ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          </div>

          {/* Recent Alert */}
          <div className="p-4 rounded-md bg-light-error-container text-light-on-error-container flex items-start gap-3">
            <span className="material-symbols-outlined shrink-0" aria-hidden="true">
              error
            </span>
            <div>
              <p className="font-semibold text-label-lg">Low Oxygen Alert • 2m ago</p>
              <p className="text-body-md">Please check aerator in Pond 1.</p>
            </div>
          </div>

          <div className="text-center pt-1">
            <Link to="/dashboard" className="text-label-md text-light-primary font-semibold hover:underline">
              Switch to Desktop Dashboard →
            </Link>
          </div>
        </main>

        {/* Bottom Mobile Navigation */}
        <nav
          aria-label="Mobile Navigation"
          className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-light-surface-container-lowest border-t border-light-outline-variant px-2 py-2 grid grid-cols-5 gap-1 z-20"
        >
          {[
            { id: 'home', icon: 'home', label: 'Home' },
            { id: 'ponds', icon: 'water', label: 'Ponds' },
            { id: 'feed', icon: 'set_meal', label: 'Feed' },
            { id: 'alerts', icon: 'notifications', label: 'Alerts' },
            { id: 'settings', icon: 'settings', label: 'Settings' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center gap-0.5 py-1 ${
                activeTab === tab.id
                  ? 'text-light-primary font-semibold'
                  : 'text-light-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined" aria-hidden="true">
                {tab.icon}
              </span>
              <span className="text-label-sm">{tab.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

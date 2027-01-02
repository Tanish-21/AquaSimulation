import { Link } from 'react-router-dom';

export function MobileTopBar({ pondName, lang, onToggleLang }) {
  return (
    <div className="lg:hidden bg-navy-sidebar text-on-navy-sidebar px-4 py-3 flex items-center justify-between gap-2">
      <Link to="/" className="flex items-center gap-2.5">
        <img
          src="/images/aquasmart_logo.jpg"
          alt="AQUASMART logo"
          className="w-9 h-9 rounded-full object-cover border border-light-inverse-primary"
        />
        <div>
          <span className="font-headline text-title-md text-on-navy-sidebar block">AQUASMART</span>
          <span className="text-label-sm opacity-90 block">{pondName}</span>
        </div>
      </Link>
      <button
        type="button"
        onClick={onToggleLang}
        className="px-3 py-1.5 rounded-full bg-light-inverse-surface text-light-inverse-on-surface text-label-sm font-semibold"
      >
        {lang === 'en' ? 'తెలుగు' : 'English'}
      </button>
    </div>
  );
}

export function MobileBottomNav({ activeNav, onSelectNav, activeAlertCount, t }) {
  const mobileTabs = [
    { id: 'home', icon: 'home', key: 'nav_home' },
    { id: 'ponds', icon: 'water', key: 'nav_ponds' },
    { id: 'feeding', icon: 'set_meal', key: 'nav_feeding' },
    { id: 'alerts', icon: 'notifications', key: 'nav_alerts', badge: activeAlertCount || null },
    { id: 'settings', icon: 'settings', key: 'nav_settings' },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 bg-light-surface-container-lowest border-t border-light-outline-variant px-2 py-2 grid grid-cols-5 gap-1 z-30 shadow-md"
    >
      {mobileTabs.map((tab) => {
        const isActive = activeNav === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectNav(tab.id)}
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
  );
}

export default function Navbar({ navItems, activeNav, onSelectNav, t }) {
  return (
    <aside className="hidden lg:flex lg:w-64 shrink-0 bg-navy-sidebar text-on-navy-sidebar flex-col justify-between lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto">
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
                onClick={() => onSelectNav(item.id)}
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
  );
}

import { Link } from 'react-router-dom';

export default function LandingPage() {
  return (
    <div className="bg-light-surface text-light-on-surface font-body min-h-screen flex flex-col">
      {/* Top Site Navigation */}
      <header className="sticky top-0 z-30 bg-navy-sidebar text-on-navy-sidebar px-6 py-4 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/images/aquasmart_logo.jpg"
              alt="AQUASMART logo"
              className="w-11 h-11 rounded-full object-cover"
            />
            <div>
              <span className="font-headline text-headline-sm text-on-navy-sidebar block">
                AQUASMART
              </span>
              <span className="text-label-sm opacity-90">
                Smart Farming – Prosperous Future.
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-4">
            <a href="#truth" className="text-label-lg text-on-navy-sidebar hover:underline">
              Data Truth
            </a>
            <a href="#features" className="text-label-lg text-on-navy-sidebar hover:underline">
              Features
            </a>
            <Link
              to="/dashboard"
              className="px-5 py-2.5 rounded-full bg-light-primary-container text-light-on-primary-container font-semibold text-label-lg hover:opacity-95 transition-opacity"
            >
              Open Demo Dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="flex flex-col gap-5">
            <span className="self-start px-3 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container text-label-md font-semibold">
              Built for Fish &amp; Shrimp Farmers in Andhra Pradesh
            </span>
            <h1 className="font-display text-display-lg text-light-on-surface text-balance">
              Monitor every pond clearly. Act before oxygen drops.
            </h1>
            <p className="text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
              AQUASMART helps aquaculture farmers track dissolved oxygen, temperature, pH, and water
              level with large sunlit controls in English and Telugu
              (తెలుగు)—designed for affordable Android phones.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 min-h-12 px-7 py-3 rounded-full bg-light-primary text-light-on-primary font-semibold shadow-sm hover:opacity-95 transition-opacity"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  dashboard
                </span>
                <span className="text-label-lg">Launch Demo Dashboard</span>
              </Link>
            </div>
          </div>

          <div className="rounded-xl overflow-hidden border border-light-outline-variant shadow-md">
            <img
              src="/images/pond_hero_banner.jpg"
              alt="AQUASMART aquaculture pond monitoring"
              className="w-full h-80 object-cover"
            />
          </div>
        </section>

        {/* Data Truth Commitment */}
        <section
          id="truth"
          className="bg-light-surface-container-low border-y border-light-outline-variant py-12 px-6"
        >
          <div className="max-w-7xl mx-auto flex flex-col gap-6">
            <div>
              <h2 className="font-headline text-headline-lg text-light-on-surface">
                Honest Pond Data — Always Clearly Labeled
              </h2>
              <p className="text-body-lg text-light-on-surface-variant">
                AQUASMART never presents simulated numbers as real pond readings.
              </p>
            </div>
            <div id="features" className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-2">
                <span className="self-start px-3 py-1 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold">
                  1. Demo Data
                </span>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Browser Simulator
                </h3>
                <p className="text-body-md text-light-on-surface-variant">
                  Generated locally so farmers can explore alerts, feeding schedules, and thresholds
                  without hardware.
                </p>
              </article>

              <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-2">
                <span className="self-start px-3 py-1 rounded-full bg-light-surface-container text-light-primary border border-light-outline-variant text-label-sm font-semibold">
                  2. Wokwi Simulation
                </span>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Virtual ESP32 Hardware
                </h3>
                <p className="text-body-md text-light-on-surface-variant">
                  Connects to virtual Wokwi sensor payloads via WebSocket/MQTT bridge before
                  deploying field nodes.
                </p>
              </article>

              <article className="h-full rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 flex flex-col gap-2">
                <span className="self-start px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container text-label-sm font-semibold">
                  3. Live Hardware
                </span>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Verified Field Sensors
                </h3>
                <p className="text-body-md text-light-on-surface-variant">
                  Enabled only when real pond sensors are authenticated and confirmed by the FastAPI
                  backend.
                </p>
              </article>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-navy-sidebar text-on-navy-sidebar px-6 py-6 text-center">
        <p className="text-body-md font-semibold">
          AQUASMART — Healthy Ponds • Happy Farmers • Higher Profits
        </p>
      </footer>
    </div>
  );
}

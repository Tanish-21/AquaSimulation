import { useState } from 'react';

export function PondsView({ ponds, selectedPond, onSelectPond, onAddPond, t }) {
  const [name, setName] = useState('');
  const [species, setSpecies] = useState('Prawn (Vannamei)');

  function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    onAddPond({ name: name.trim(), species: species.trim() || 'Prawn' });
    setName('');
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface">{t.ponds_title}</h2>
          <p className="text-body-md text-light-on-surface-variant">{t.ponds_subtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {Object.entries(ponds).map(([id, pond]) => {
            const isActive = id === selectedPond;
            return (
              <article
                key={id}
                className={`rounded-lg border p-4 flex flex-col justify-between gap-3 ${
                  isActive
                    ? 'bg-light-surface-container-low border-light-primary'
                    : 'bg-light-surface-container-lowest border-light-outline-variant'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-title text-title-md text-light-on-surface">
                      {pond.label}
                    </h3>
                    {isActive && (
                      <span className="px-2.5 py-0.5 rounded-full bg-light-tertiary-container text-light-on-tertiary-container text-label-sm font-semibold">
                        {t.active_pond}
                      </span>
                    )}
                  </div>
                  <p className="text-body-md text-light-on-surface-variant mt-1">
                    DO {pond.doVal ?? '--'} mg/L • Temp {pond.tempVal ?? '--'}°C • pH {pond.phVal ?? '--'}
                  </p>
                  <p className="text-label-sm text-light-on-surface-variant mt-1">
                    Limits: DO ≥ {pond.constraints.doMin} • Temp {pond.constraints.tempMin}–{pond.constraints.tempMax}°C • pH {pond.constraints.phMin}–{pond.constraints.phMax}
                  </p>
                  <p className="text-label-sm font-mono text-light-primary mt-0.5 truncate">
                    {pond.topicPrefix}
                  </p>
                </div>
                {!isActive && (
                  <button
                    type="button"
                    onClick={() => onSelectPond(id)}
                    className="self-start px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary text-label-sm font-semibold"
                  >
                    {t.select_pond}
                  </button>
                )}
              </article>
            );
          })}
        </div>

        <form
          onSubmit={handleSubmit}
          className="pt-4 border-t border-light-outline-variant flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="new-pond-name" className="block text-label-sm text-light-on-surface mb-1">
              {t.pond_name}
            </label>
            <input
              id="new-pond-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Pond 4"
              className="w-full rounded-sm border-light-outline-variant text-body-md"
            />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="new-pond-species" className="block text-label-sm text-light-on-surface mb-1">
              {t.pond_species}
            </label>
            <input
              id="new-pond-species"
              type="text"
              value={species}
              onChange={(e) => setSpecies(e.target.value)}
              className="w-full rounded-sm border-light-outline-variant text-body-md"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-md font-semibold"
          >
            {t.add_pond}
          </button>
        </form>
      </div>
    </section>
  );
}

export function FeedingView({ schedules, onToggleSchedule, onAddSchedule, onFeedNow, isFeeding, t }) {
  const [time, setTime] = useState('12:00');
  const [amount, setAmount] = useState('15');

  function handleAdd(e) {
    e.preventDefault();
    if (!time) return;
    onAddSchedule({ time, amount: Number(amount) || 10 });
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">{t.feeding_title}</h2>
            <p className="text-body-md text-light-on-surface-variant">{t.feeding_subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onFeedNow}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-feed-action text-on-feed-action text-label-md font-semibold shadow-sm"
          >
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              set_meal
            </span>
            <span>{isFeeding ? t.feeding_demo : t.feed_now}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {schedules.map((item) => (
            <div
              key={item.id}
              className="p-4 rounded-md bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-3"
            >
              <div>
                <p className="font-title text-title-md text-light-on-surface tabular-nums">{item.time}</p>
                <p className="text-body-md text-light-on-surface-variant">{item.amount} kg</p>
              </div>
              <button
                type="button"
                onClick={() => onToggleSchedule(item.id)}
                className={`px-3 py-1 rounded-full text-label-sm font-semibold ${
                  item.enabled
                    ? 'bg-light-tertiary-container text-light-on-tertiary-container'
                    : 'bg-light-surface-container text-light-on-surface-variant'
                }`}
              >
                {item.enabled ? 'ON' : 'OFF'}
              </button>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAdd}
          className="pt-4 border-t border-light-outline-variant flex flex-wrap items-end gap-3"
        >
          <div>
            <label htmlFor="feed-time" className="block text-label-sm text-light-on-surface mb-1">
              {t.feed_time}
            </label>
            <input
              id="feed-time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="rounded-sm border-light-outline-variant text-body-md"
            />
          </div>
          <div>
            <label htmlFor="feed-amount" className="block text-label-sm text-light-on-surface mb-1">
              {t.feed_amount}
            </label>
            <input
              id="feed-amount"
              type="number"
              min="1"
              max="200"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-28 rounded-sm border-light-outline-variant text-body-md tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-md font-semibold"
          >
            {t.add_schedule}
          </button>
        </form>
      </div>
    </section>
  );
}

export function AlertsView({ alerts, onAcknowledge, onClearResolved, clearFeedback, t }) {
  return (
    <section className="flex flex-col gap-6">
      <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">{t.alerts_title}</h2>
            <p className="text-body-md text-light-on-surface-variant">{t.alerts_subtitle}</p>
          </div>
          {alerts.some((a) => a.acknowledged) && (
            <button
              type="button"
              onClick={onClearResolved}
              className="px-4 py-2 rounded-full bg-light-surface-container text-light-on-surface text-label-sm font-semibold hover:bg-light-surface-container-high transition-colors"
            >
              {t.clear_alerts}
            </button>
          )}
        </div>

        {clearFeedback && (
          <div className="p-3 rounded-md bg-warning-container text-on-warning-container flex items-center gap-2 text-body-md font-medium">
            <span className="material-symbols-outlined shrink-0" aria-hidden="true">
              warning
            </span>
            <span>{clearFeedback}</span>
          </div>
        )}

        {alerts.length === 0 ? (
          <div className="p-4 rounded-md bg-light-tertiary-container text-light-on-tertiary-container text-body-md font-medium">
            {t.no_alerts}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className={`p-4 rounded-md flex flex-wrap items-center justify-between gap-3 ${
                  alert.acknowledged
                    ? 'bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant'
                    : alert.severity === 'error'
                      ? 'bg-light-error-container text-light-on-error-container'
                      : 'bg-warning-container text-on-warning-container'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="material-symbols-outlined shrink-0" aria-hidden="true">
                    {alert.severity === 'error' ? 'error' : 'warning'}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-label-lg">{alert.title}</p>
                      {alert.pondLabel && (
                        <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest/80 text-light-on-surface text-label-sm font-semibold">
                          {alert.pondLabel}
                        </span>
                      )}
                    </div>
                    <p className="text-body-md mt-0.5">{alert.message}</p>
                    <p className="text-label-sm opacity-80 mt-0.5">{alert.time}</p>
                  </div>
                </div>
                {!alert.acknowledged && (
                  <button
                    type="button"
                    onClick={() => onAcknowledge(alert.id)}
                    className="px-3 py-1.5 rounded-full bg-light-surface-container-lowest text-light-on-surface text-label-sm font-semibold"
                  >
                    {t.acknowledge}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function ReportsView({ pondLabel, displayDo, displayTemp, displayPh, displayLevel, wokwiTrend, sourceMode, t }) {
  function handleDownloadCsv() {
    const rows =
      wokwiTrend.length > 0
        ? wokwiTrend.map((pt, idx) => [idx + 1, sourceMode, pondLabel, pt.doVal, pt.tempVal, displayPh, displayLevel])
        : [[1, sourceMode, pondLabel, displayDo, displayTemp, displayPh, displayLevel]];

    const header = ['Sample', 'Source', 'Pond', 'DO (mg/L)', 'Temperature (C)', 'pH', 'Water Level (%)'];
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aquasmart-report-${sourceMode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-md text-light-on-surface">{t.reports_title}</h2>
            <p className="text-body-md text-light-on-surface-variant">{t.reports_subtitle}</p>
          </div>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary text-label-md font-semibold"
          >
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              download
            </span>
            <span>{t.export_csv}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-body-md">
            <thead>
              <tr className="border-b border-light-outline-variant text-label-md text-light-on-surface-variant">
                <th className="py-2 pr-4">Pond</th>
                <th className="py-2 pr-4">Source</th>
                <th className="py-2 pr-4">DO (mg/L)</th>
                <th className="py-2 pr-4">Temp (°C)</th>
                <th className="py-2 pr-4">pH</th>
                <th className="py-2">Water Level (%)</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-light-outline-variant/60 tabular-nums">
                <td className="py-3 pr-4 font-semibold">{pondLabel}</td>
                <td className="py-3 pr-4 uppercase text-label-sm">{sourceMode}</td>
                <td className="py-3 pr-4">{displayDo}</td>
                <td className="py-3 pr-4">{displayTemp}</td>
                <td className="py-3 pr-4">{displayPh}</td>
                <td className="py-3">{displayLevel}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function HelpView({ t }) {
  return (
    <section className="flex flex-col gap-6">
      <div className="rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-6 shadow-sm flex flex-col gap-4">
        <div>
          <h2 className="font-headline text-headline-md text-light-on-surface">{t.help_title}</h2>
          <p className="text-body-md text-light-on-surface-variant">{t.help_subtitle}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-body-md">
          <div className="p-4 rounded-md bg-light-surface-container-low border border-light-outline-variant">
            <h3 className="font-title text-title-md text-light-on-surface mb-2">Safe Demo Ranges</h3>
            <ul className="flex flex-col gap-1.5 text-light-on-surface-variant">
              <li>• Dissolved Oxygen: ≥ 5.0 mg/L (Aerator turns ON below 4.0 mg/L)</li>
              <li>• Temperature: 24.0 °C – 32.0 °C</li>
              <li>• pH: 7.0 – 8.5</li>
              <li>• Water Level: ≥ 40%</li>
            </ul>
          </div>
          <div className="p-4 rounded-md bg-light-surface-container-low border border-light-outline-variant">
            <h3 className="font-title text-title-md text-light-on-surface mb-2">Wokwi Virtual Simulation</h3>
            <ul className="flex flex-col gap-1.5 text-light-on-surface-variant">
              <li>1. Start your ESP32 project on wokwi.com with `aquasmart/demo/user-pond-01`.</li>
              <li>2. Switch to <strong>Wokwi Sim</strong> and click <strong>Connect Wokwi</strong>.</li>
              <li>3. Turn the 4 potentiometers to test live alerts and LEDs.</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

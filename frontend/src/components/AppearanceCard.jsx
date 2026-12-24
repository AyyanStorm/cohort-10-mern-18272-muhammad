import { useState } from 'react';

import {
  ACCENT_COLORS,
  COLOR_THEMES,
  DEFAULT_APPEARANCE,
  DENSITIES,
  EDITOR_WIDTHS,
  FONT_CHOICES,
  FONT_SIZES,
  getAppearance,
  saveAppearance,
} from '../utils/appearance.js';

export default function AppearanceCard({ userId }) {
  const [settings, setSettings] = useState(() => getAppearance(userId));

  function update(patch) {
    const next = saveAppearance(userId, patch);
    setSettings(next);
  }

  function reset() {
    const next = saveAppearance(userId, DEFAULT_APPEARANCE);
    setSettings(next);
  }

  return (
    <section className="card profile-card profile-card--appearance" aria-labelledby="appearance-heading">
      <div className="appearance-head">
        <div>
          <h2 id="appearance-heading">Appearance</h2>
          <p className="muted">Changes apply right away and are saved for this account on this device.</p>
        </div>
        <button type="button" className="ghost" onClick={reset}>
          Reset
        </button>
      </div>

      <div className="appearance-grid">
        <div className="appearance-field">
          <span className="appearance-label" id="accent-label">
            Accent color
          </span>
          <div className="appearance-swatches" role="group" aria-labelledby="accent-label">
            {ACCENT_COLORS.map((accent) => (
              <button
                key={accent.id}
                type="button"
                className={`appearance-swatch${settings.accent === accent.id ? ' appearance-swatch--active' : ''}`}
                style={{ '--swatch-color': accent.color }}
                aria-label={`${accent.name} accent`}
                aria-pressed={settings.accent === accent.id}
                title={accent.name}
                onClick={() => update({ accent: accent.id })}
              />
            ))}
          </div>
        </div>

        <label className="appearance-field" htmlFor="appearance-color-theme">
          <span className="appearance-label">Color theme</span>
          <select
            id="appearance-color-theme"
            value={settings.colorTheme}
            onChange={(event) => update({ colorTheme: event.target.value })}
          >
            {COLOR_THEMES.map((theme) => (
              <option key={theme.id} value={theme.id}>
                {theme.name}
              </option>
            ))}
          </select>
        </label>

        <label className="appearance-field" htmlFor="appearance-font">
          <span className="appearance-label">Font</span>
          <select
            id="appearance-font"
            value={settings.font}
            onChange={(event) => update({ font: event.target.value })}
          >
            {FONT_CHOICES.map((font) => (
              <option key={font.id} value={font.id}>
                {font.name}
              </option>
            ))}
          </select>
        </label>

        <label className="appearance-field" htmlFor="appearance-font-size">
          <span className="appearance-label">Font size</span>
          <select
            id="appearance-font-size"
            value={settings.fontSize}
            onChange={(event) => update({ fontSize: event.target.value })}
          >
            {FONT_SIZES.map((size) => (
              <option key={size.id} value={size.id}>
                {size.name}
              </option>
            ))}
          </select>
        </label>

        <label className="appearance-field" htmlFor="appearance-editor-width">
          <span className="appearance-label">Editor width</span>
          <select
            id="appearance-editor-width"
            value={settings.editorWidth}
            onChange={(event) => update({ editorWidth: event.target.value })}
          >
            {EDITOR_WIDTHS.map((width) => (
              <option key={width.id} value={width.id}>
                {width.name}
              </option>
            ))}
          </select>
        </label>

        <div className="appearance-field">
          <span className="appearance-label" id="density-label">
            Layout density
          </span>
          <div className="appearance-segmented" role="group" aria-labelledby="density-label">
            {DENSITIES.map((density) => (
              <button
                key={density.id}
                type="button"
                className={settings.density === density.id ? 'active' : ''}
                aria-pressed={settings.density === density.id}
                onClick={() => update({ density: density.id })}
              >
                {density.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

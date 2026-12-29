import React, { useRef } from 'react';
import { AppSettings, DataLimitScope, SpeedUnit } from '../types/models';
import { TiltCard } from './TiltCard';
import { Icon3DBadge } from './Icon3D';
import { PWAInstallButton } from './PWAInstallButton';
import { DAILY_LIMIT_PRESETS } from '../utils/speedInsights';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { isNativeAndroid } from '../services/androidBridge';
import { getTodayKey } from '../utils/formatters';

interface SettingsPanelProps {
  settings: AppSettings;
  onToggleSetting: (key: keyof AppSettings) => void;
  onUnitChange: (unit: SpeedUnit) => void;
  onDataLimitChange: (bytes: number) => void;
  onDataLimitScopeChange: (scope: DataLimitScope) => void;
  onTrackingStartDateChange: (dateStr: string) => void;
  onExportCSV: () => void;
  onExportJSON: () => void;
  onImportJSON: (file: File) => void;
  onRestartMonitor: () => void;
  onRequestResetAll: () => void;
  onInstalled?: () => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  onToggleSetting,
  onUnitChange,
  onDataLimitChange,
  onDataLimitScopeChange,
  onTrackingStartDateChange,
  onExportCSV,
  onExportJSON,
  onImportJSON,
  onRestartMonitor,
  onRequestResetAll,
  onInstalled,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const nativeAndroid = isNativeAndroid();
  return (
    <div className="settings-grid">
      <div className="settings-col">
        <TiltCard accent="violet" maxTilt={5.5} aria-label="Monitoring Preferences">
          <div className="card-header">
            <div className="card-title-row">
              <Icon3DBadge accent="violet" size="sm">
                <svg viewBox="0 0 24 24">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </Icon3DBadge>
              <h2 className="card-title">Monitoring</h2>
            </div>
            <span className="card-subtitle">Live tracking</span>
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Network Monitor</div>
              <div className="setting-desc">Continuously poll browser connection status and speed</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.serviceEnabled}
              aria-label="Toggle Network Monitor"
              className={`switch-btn${settings.serviceEnabled ? ' on' : ''}`}
              onClick={() => onToggleSetting('serviceEnabled')}
            />
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Speed Overlay</div>
              <div className="setting-desc">Show a draggable floating download and upload readout</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.overlayEnabled}
              aria-label="Toggle Speed Overlay"
              className={`switch-btn${settings.overlayEnabled ? ' on' : ''}`}
              onClick={() => onToggleSetting('overlayEnabled')}
            />
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Auto Start</div>
              <div className="setting-desc">Automatically begin monitoring when the app opens</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoStart}
              aria-label="Toggle Auto Start"
              className={`switch-btn${settings.autoStart ? ' on' : ''}`}
              onClick={() => onToggleSetting('autoStart')}
            />
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Restart Monitor</div>
              <div className="setting-desc">Refresh network info and restart live polling</div>
            </div>
            <button type="button" className="btn-secondary" onClick={onRestartMonitor}>
              Restart
            </button>
          </div>
        </TiltCard>
      </div>

      <div className="settings-col">
        <TiltCard accent="amber" maxTilt={5.5} aria-label="Display Preferences">
          <div className="card-header">
            <div className="card-title-row">
              <Icon3DBadge accent="amber" size="sm">
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="5" />
                  <line x1="12" y1="1" x2="12" y2="3" />
                  <line x1="12" y1="21" x2="12" y2="23" />
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                  <line x1="1" y1="12" x2="3" y2="12" />
                  <line x1="21" y1="12" x2="23" y2="12" />
                </svg>
              </Icon3DBadge>
              <h2 className="card-title">Display</h2>
            </div>
            <span className="card-subtitle">Appearance &amp; units</span>
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Theme</div>
              <div className="setting-desc">Switch between light and dark interface modes</div>
            </div>
            <div className="segmented" role="group" aria-label="Select theme">
              <button
                type="button"
                className={`seg-btn${!settings.darkMode ? ' active' : ''}`}
                onClick={() => {
                  if (settings.darkMode) onToggleSetting('darkMode');
                }}
              >
                Light
              </button>
              <button
                type="button"
                className={`seg-btn${settings.darkMode ? ' active' : ''}`}
                onClick={() => {
                  if (!settings.darkMode) onToggleSetting('darkMode');
                }}
              >
                Dark
              </button>
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Speed Unit</div>
              <div className="setting-desc">Applied across gauges, test results, and history</div>
            </div>
            <select
              className="select-control"
              aria-label="Speed Unit"
              value={settings.unitPreference}
              onChange={(e) => onUnitChange(e.target.value as SpeedUnit)}
            >
              <option value="kbps">kbps</option>
              <option value="Mbps">Mbps</option>
              <option value="MB/s">MB/s</option>
            </select>
          </div>
        </TiltCard>

        <TiltCard accent="emerald" maxTilt={5.5} aria-label="Data and Optimization">
          <div className="card-header">
            <div className="card-title-row">
              <Icon3DBadge accent="emerald" size="sm">
                <svg viewBox="0 0 24 24">
                  <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
                </svg>
              </Icon3DBadge>
              <h2 className="card-title">Data &amp; Storage</h2>
            </div>
            <span className="card-subtitle">Local browser data</span>
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Data Saver Mode</div>
              <div className="setting-desc">Use smaller test payloads to reduce data usage</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.dataSaver}
              aria-label="Toggle Data Saver Mode"
              className={`switch-btn${settings.dataSaver ? ' on' : ''}`}
              onClick={() => onToggleSetting('dataSaver')}
            />
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Daily Data Limit Alert</div>
              <div className="setting-desc">Show warning progress at 80% and 100% of daily cap</div>
            </div>
            <select
              className="select-control"
              aria-label="Daily Data Limit"
              value={settings.dailyDataLimitBytes}
              onChange={(e) => onDataLimitChange(Number(e.target.value))}
            >
              {DAILY_LIMIT_PRESETS.map((preset) => (
                <option key={preset.label} value={preset.bytes}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          {settings.dailyDataLimitBytes > 0 && (
            <div className="setting-row">
              <div className="setting-meta">
                <div className="setting-title">Limit Applies To</div>
                <div className="setting-desc">Track mobile data only or combined WiFi + mobile</div>
              </div>
              <div className="segmented" role="group" aria-label="Daily limit scope">
                <button
                  type="button"
                  className={`seg-btn${settings.dailyDataScope === 'mobile' ? ' active' : ''}`}
                  onClick={() => onDataLimitScopeChange('mobile')}
                >
                  Mobile
                </button>
                <button
                  type="button"
                  className={`seg-btn${settings.dailyDataScope === 'total' ? ' active' : ''}`}
                  onClick={() => onDataLimitScopeChange('total')}
                >
                  Total
                </button>
              </div>
            </div>
          )}

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Track Usage From</div>
              <div className="setting-desc">Hide older device usage recorded before this date</div>
            </div>
            <input
              type="date"
              className="date-input-control"
              aria-label="Track usage from date"
              value={settings.trackingStartDate}
              max={getTodayKey()}
              onChange={(e) => onTrackingStartDateChange(e.target.value)}
            />
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Backup &amp; Transfer</div>
              <div className="setting-desc">Move history between phone and Windows PC or save CSV</div>
            </div>
            <div className="settings-actions-row">
              <button type="button" className="btn-secondary" onClick={onExportCSV}>
                CSV
              </button>
              <button type="button" className="btn-secondary" onClick={onExportJSON}>
                Export
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                Import
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportJSON(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Install App</div>
              <div className="setting-desc">
                {nativeAndroid
                  ? 'Running natively inside NetSpeed Meter Android APK'
                  : isInstalled
                    ? 'Running as an installed standalone app'
                    : 'Launch offline from Samsung F62 or Windows desktop'}
              </div>
            </div>
            {nativeAndroid ? (
              <span className="card-subtitle">Android APK</span>
            ) : isInstallable || isIOS ? (
              <PWAInstallButton variant="secondary" onInstalled={onInstalled} />
            ) : (
              <span className="card-subtitle">
                {isInstalled ? 'Installed' : 'Browser menu'}
              </span>
            )}
          </div>

          <div className="setting-row">
            <div className="setting-meta">
              <div className="setting-title">Clear All History</div>
              <div className="setting-desc">Permanently delete saved tests and usage logs</div>
            </div>
            <button type="button" className="btn-danger-outline" onClick={onRequestResetAll}>
              Reset Data
            </button>
          </div>
        </TiltCard>
      </div>
    </div>
  );
};

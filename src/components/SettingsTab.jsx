import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n.jsx';
import { THEMES } from '../themes.js';
import * as audio from '../audio.js';

// Wiersz zgody na powiadomienia systemowe: pokazuje stan, prosi o zgodę,
// a gdy Android odmówił na stałe — otwiera ustawienia powiadomień w systemie.
function SystemNotifRow({ t }) {
  const [state, setState] = useState(null);
  const refresh = () => { audio.checkNotificationPermission().then(setState).catch(() => {}); };
  useEffect(refresh, []);
  const enable = async () => {
    try {
      // Na Androidzie zwraca stan dopiero po odpowiedzi w systemowym dialogu.
      const result = await audio.requestNotificationPermissionIfNeeded();
      const current = result || await audio.checkNotificationPermission();
      setState(current);
      // 'denied' = Android przestał pytać; wtedy jedyna droga to ustawienia systemu.
      if (current === 'denied') audio.openSystemNotificationSettings();
    } catch {
      // ignore
    }
  };
  return (
    <div className="settings-row" style={{ display: 'block' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{t('settings.systemNotifs')}</span>
        {state === 'granted'
          ? <span style={{ color: 'var(--accent-gold)', fontWeight: 700, display: 'inline-flex', gap: 10, alignItems: 'center' }}>
              {t('settings.systemNotifsOn')}
              <button type="button" className="btn btn-outline" style={{ fontSize: '0.75rem', padding: '4px 10px' }} onClick={() => audio.openSystemNotificationSettings()}>
                {t('settings.systemNotifsSettings')}
              </button>
            </span>
          : <button type="button" className="btn btn-outline" style={{ borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)', fontSize: '0.8rem', padding: '6px 14px' }} onClick={enable}>
              {t('settings.systemNotifsBtn')}
            </button>}
      </div>
      {state === 'denied' && (
        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.3 }}>
          ℹ️ <em>{t('settings.systemNotifsHint')}</em>
        </p>
      )}
    </div>
  );
}

function Collapse({ id, title, open, onToggle, children }) {
  return (
    <div>
      <button
        type="button"
        id={id}
        className="settings-collapse-header"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span>{title}</span>
        <span className="settings-collapse-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="settings-collapse-body">{children}</div>}
    </div>
  );
}

export function SettingsTab({ settings, onSound, onVibrate, onTest, onExport, onExportCsv, onExportXlsx, onImport, onClear, onUnit, onAutoRest, onShowTutorial, activeTheme, onTheme, drive, driveBusy, onDriveLogin }) {
  const { t, lang, setLang } = useT();
  const fileInput = useRef(null);
  const [openSection, setOpenSection] = useState('locale');
  const toggle = id => setOpenSection(current => (current === id ? null : id));
  return (
    <section className="tab-view active" id="view-settings">
      <div className="card">
        <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--accent-gold)', marginBottom: 16 }}>{t('settings.title')}</h2>

        <div className="settings-collapse-list">
          <Collapse id="settings-collapse-locale" title={t('settings.localeSection')} open={openSection === 'locale'} onToggle={() => toggle('locale')}>
            <div className="settings-row compact">
              <span>{t('common.language')}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" id="langPlBtn" className={`btn btn-mini ${lang === 'pl' ? 'btn-gold' : 'btn-outline'}`} onClick={() => setLang('pl')}>Polski</button>
                <button type="button" id="langEnBtn" className={`btn btn-mini ${lang === 'en' ? 'btn-gold' : 'btn-outline'}`} onClick={() => setLang('en')}>English</button>
              </div>
            </div>
            <div className="settings-row compact" style={{ marginBottom: 0 }}>
              <span>kg / lb</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" id="unitKgBtn" className={`btn btn-mini ${settings.unit !== 'lb' ? 'btn-gold' : 'btn-outline'}`} onClick={() => onUnit('kg')}>kg</button>
                <button type="button" id="unitLbBtn" className={`btn btn-mini ${settings.unit === 'lb' ? 'btn-gold' : 'btn-outline'}`} onClick={() => onUnit('lb')}>lb</button>
              </div>
            </div>
          </Collapse>

          <Collapse id="settings-collapse-sound" title={t('settings.soundSection')} open={openSection === 'sound'} onToggle={() => toggle('sound')}>
            <div className="settings-row">
              <span>{t('settings.sounds')}</span>
              <input type="checkbox" id="settingSoundToggle" style={{ width: 20, height: 20 }} checked={settings.soundEnabled !== false} onChange={event => onSound(event.target.checked)} />
            </div>
            <div className="settings-row">
              <span>{t('settings.vibrate')}</span>
              <input type="checkbox" id="settingVibrateToggle" style={{ width: 20, height: 20 }} checked={settings.vibrateEnabled !== false} onChange={event => onVibrate(event.target.checked)} />
            </div>
            <div className="settings-row">
              <span>{t('settings.autoRest')}</span>
              <input type="checkbox" id="settingAutoRestToggle" style={{ width: 20, height: 20 }} checked={settings.autoStartRest === true} onChange={event => onAutoRest(event.target.checked)} />
            </div>
            <SystemNotifRow t={t} />
            <button type="button" className="btn btn-outline" style={{ marginTop: 10, width: '100%', borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)', fontSize: '0.85rem' }} onClick={onTest}>
              {t('settings.test')}
            </button>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.3 }}>
              ℹ️ <em>{t('settings.iphoneNote')}</em>
            </p>
          </Collapse>

          <Collapse id="settings-collapse-backup" title={t('settings.backup')} open={openSection === 'backup'} onToggle={() => toggle('backup')}>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '10px 0 12px' }}>
              {t('settings.backupInfo')}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" className="btn btn-primary" onClick={onExport}>{t('settings.export')}</button>
              <button type="button" className="btn btn-outline" onClick={() => fileInput.current && fileInput.current.click()}>
                {t('settings.import')}
              </button>
              <input
                type="file"
                id="importJsonFileInput"
                accept=".json"
                style={{ display: 'none' }}
                ref={fileInput}
                onChange={event => {
                  const file = event.target.files[0];
                  if (file) onImport(file);
                  event.target.value = '';
                }}
              />
              <button type="button" id="exportXlsxSettingsBtn" className="btn btn-outline" onClick={onExportXlsx}>{t('settings.exportXlsx')}</button>
              <button type="button" id="exportCsvSettingsBtn" className="btn btn-outline" onClick={onExportCsv}>{t('settings.exportCsv')}</button>
            </div>
          </Collapse>

          <Collapse id="settings-collapse-theme" title={t('settings.themeSection')} open={openSection === 'theme'} onToggle={() => toggle('theme')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '12px 0' }}>
              <span
                aria-hidden="true"
                id="activeThemeSwatch"
                style={{
                  width: 22, height: 22, borderRadius: '50%', flex: '0 0 auto',
                  background: (THEMES.find(theme => theme.id === (activeTheme || 'ocean')) || THEMES[0]).swatch.accent,
                  border: '2px solid var(--border-color)',
                  boxShadow: '0 0 8px rgba(0,0,0,0.4)',
                }}
              />
              <select
                id="themeSelect"
                className="hist-week-select"
                value={activeTheme || 'ocean'}
                onChange={event => onTheme(event.target.value)}
              >
                {THEMES.map(theme => (
                  <option key={theme.id} value={theme.id}>{t(theme.key)}</option>
                ))}
              </select>
            </div>
          </Collapse>

          <Collapse id="settings-collapse-data" title={t('settings.dataSection')} open={openSection === 'data'} onToggle={() => toggle('data')}>
            <div id="driveSection" style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '12px 0' }}>
              {drive && drive.email ? (
                <>
                  <div className="dashboard-card-title">🔐 {drive.email}</div>
                  <p className="dashboard-card-text" style={{ marginBottom: 0 }}>
                    {t('settings.driveOptionsOnStart')}
                  </p>
                </>
              ) : (
                <>
                  <div className="dashboard-card-title">🔐 {t('start.googleTitle')}</div>
                  <p className="dashboard-card-text" style={{ marginBottom: 0 }}>{t('settings.driveSignInHint')}</p>
                  <button type="button" className="btn btn-primary" disabled={driveBusy === 'login'} onClick={onDriveLogin}>
                    {driveBusy === 'login' ? t('settings.driveBusy') : t('start.googleSignIn')}
                  </button>
                </>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
              <button type="button" className="btn btn-danger" onClick={onClear}>{t('settings.clear')}</button>
              <button type="button" id="showTutorialBtn" className="btn btn-outline" style={{ borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' }} onClick={onShowTutorial}>
                {t('settings.showTutorial')}
              </button>
            </div>
          </Collapse>
        </div>

        <div style={{ marginTop: 24, paddingTop: 12, borderTop: '1px solid rgba(var(--border-rgb), 0.3)', fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
          {t('settings.footer')}
        </div>
      </div>
    </section>
  );
}

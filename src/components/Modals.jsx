import { useEffect, useRef, useState } from 'react';
import { EXERCISE_CATEGORIES, EXERCISE_DATABASE, PLAN_TEMPLATES } from '../data.js';
import { sendContact } from '../contact.js';
import { importPlanFromFile, importPlanFromText } from '../plan-import.js';
import { achievementsState, formatWeightDisplay, isBodyweightExercise, isTimedExercise, parseWeightInput, planCounts, platesForWeight, remainingWorkoutsThisWeek, toDisplayWeight, weekStreak, workoutIds } from '../logic.js';
import { useT } from '../i18n.jsx';
import {
  exerciseDisplayName, canonicalExerciseName, workoutDisplayName, categoryDisplayName,
  planDisplayName, templateText, dateLocale,
} from '../i18n/core.js';

const fmt = formatWeightDisplay;

const overlayStyle = { display: 'flex' };

// Add / edit exercise dialog. Form fields are strings, validated by logic.exerciseFromForm on save.
function initialForm(exercise, lang, unit) {
  if (!exercise) {
    return { quick: '', name: '', sets: '3', repsMin: '8', repsMax: '12', tempo: '2010', step: fmt(2.5, lang, unit), rest: '90', progressionType: 'top_all_sets' };
  }
  const known = EXERCISE_DATABASE.find(item => item.name.toLowerCase() === exercise.name.toLowerCase());
  return {
    quick: known ? known.name : '',
    name: exerciseDisplayName(exercise.name, lang),
    sets: String(exercise.sets),
    repsMin: String(exercise.repsMin),
    repsMax: String(exercise.repsMax),
    tempo: exercise.tempo || '2010',
    step: fmt(exercise.progressionStep || 0, lang, unit),
    rest: String(exercise.restSeconds || 90),
    progressionType: exercise.progressionType || 'top_all_sets',
  };
}

export function ExerciseModal({ planName, exercise, onSave, onClose, unit = 'kg' }) {
  const { t, lang } = useT();
  const [form, setForm] = useState(() => initialForm(exercise, lang, unit));
  const editedFields = useRef(new Set());
  const field = key => event => {
    editedFields.current.add(key);
    setForm(prev => ({ ...prev, [key]: event.target.value }));
  };

  // Select values stay canonical (Polish); the visible name uses the display language.
  const pickFromDatabase = name => {
    if (!name) return;
    const known = EXERCISE_DATABASE.find(item => item.name === name);
    setForm(prev => {
      const next = { ...prev, quick: name, name: exerciseDisplayName(name, lang) };
      if (known) {
        if (!prev.tempo || prev.tempo === '2010') next.tempo = known.tempo || '2010';
        next.rest = String(known.rest || 90);
        next.step = fmt(known.step, lang, unit);
      }
      return next;
    });
  };

  const nameChanged = event => {
    const name = event.target.value;
    const known = EXERCISE_DATABASE.find(item =>
      item.name === canonicalExerciseName(name)
      || exerciseDisplayName(item.name, lang).toLowerCase() === name.trim().toLowerCase());
    if (name && known?.step === 0) {
      setForm(prev => ({
        ...prev,
        name,
        quick: known.name,
        ...(!exercise && !editedFields.current.has('tempo') && (!prev.tempo || prev.tempo === '2010') ? { tempo: known.tempo || '2010' } : {}),
        ...(!exercise && !editedFields.current.has('rest') ? { rest: String(known.rest || 90) } : {}),
        ...(!exercise && !editedFields.current.has('step') ? { step: fmt(known.step, lang, unit) } : {}),
      }));
    } else {
      setForm(prev => ({ ...prev, name, quick: known ? known.name : '' }));
    }
  };

  const title = exercise
    ? t('modals.editTitle', { name: exerciseDisplayName(exercise.name, lang) })
    : t('modals.addTitle', { plan: workoutDisplayName(planName, lang) });
  const hideWeightProgression = isBodyweightExercise({ name: form.name })
    && Number(String(form.step).replace(',', '.')) === 0;

  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box">
        <div className="modal-title">{title}</div>

        <div className="form-group" style={{ background: 'rgba(var(--bg-dark-rgb), 0.6)', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(var(--border-rgb), 0.35)' }}>
          <label className="form-label" htmlFor="exerciseLibrary" style={{ marginBottom: 4 }}>{t('modals.library')}</label>
          <select id="exerciseLibrary" className="modal-select" value={form.quick} onChange={event => pickFromDatabase(event.target.value)} style={{ fontSize: '0.85rem' }}>
            <option value="">{t('modals.libraryPlaceholder')}</option>
            {EXERCISE_CATEGORIES.map(([category, items]) => (
              <optgroup label={categoryDisplayName(category, lang)} key={category}>
                {items.map(item => (
                  <option key={item.name} value={item.name}>{exerciseDisplayName(item.name, lang)}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">{t('modals.exerciseName')}</label>
          <input type="text" id="modalExName" className="modal-input" placeholder={t('modals.namePlaceholder')} list="exerciseDatalist" value={form.name} onChange={nameChanged} />
          <datalist id="exerciseDatalist">
            {EXERCISE_DATABASE.map(item => (
              <option key={item.name} value={exerciseDisplayName(item.name, lang)} />
            ))}
          </datalist>
        </div>

        <div className="exercise-rep-fields">
          <div className="form-group">
            <label className="form-label">{t('modals.sets')}</label>
            <input type="number" id="modalExSets" className="modal-input" min="1" max="10" value={form.sets} onChange={field('sets')} />
          </div>
          <div className="form-group">
            <label className="form-label">{isTimedExercise({ name: form.name }) ? t('modals.minSeconds') : t('modals.minReps')}</label>
            <input type="number" id="modalExRepsMin" className="modal-input" min="1" max={isTimedExercise({ name: form.name }) ? 3600 : 50} value={form.repsMin} onChange={field('repsMin')} />
          </div>
          <div className="form-group">
            <label className="form-label">{isTimedExercise({ name: form.name }) ? t('modals.maxSeconds') : t('modals.maxReps')}</label>
            <input type="text" id="modalExRepsMax" className="modal-input" placeholder={t('modals.maxPlaceholder')} value={form.repsMax} onChange={field('repsMax')} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <div className="form-group" style={{ flex: 1 }}>
            <label className="form-label">{t('modals.tempo')}</label>
            <input type="text" id="modalExTempo" className="modal-input" placeholder={t('modals.tempoPlaceholder')} value={form.tempo} onChange={field('tempo')} />
          </div>
          {!hideWeightProgression && <div className="form-group" style={{ flex: 1 }}>
            <label className="form-label">{t('modals.step', { unit })}</label>
            <input type="text" inputMode="decimal" id="modalExStep" className="modal-input" value={form.step} onChange={field('step')} />
          </div>}
        </div>

        <div className="form-group">
          <label className="form-label">{t('modals.rest')}</label>
          <input type="number" id="modalExRest" className="modal-input" min="15" max="600" step="15" value={form.rest} onChange={field('rest')} />
        </div>

        {!hideWeightProgression && <div className="form-group">
          <label className="form-label">{t('modals.progressionRule')}</label>
          <select id="modalExProgressionType" className="modal-select" value={form.progressionType} onChange={field('progressionType')}>
            <option value="top_all_sets">{t('modals.ruleAll')}</option>
            <option value="top_first_set">{t('modals.ruleFirst')}</option>
            <option value="manual">{t('modals.ruleManual')}</option>
          </select>
        </div>}

        <div className="modal-buttons">
          <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-gold" onClick={() => onSave(form)}>{t('modals.saveExercise')}</button>
        </div>
      </div>
    </div>
  );
}

export function WeightModal({ value, onSave, onClose, unit = 'kg' }) {
  const { t, lang } = useT();
  const [text, setText] = useState(() => fmt(value, lang, unit));
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box" style={{ maxWidth: 320, textAlign: 'center' }}>
        <div className="modal-title">{t('modals.enterWeight', { unit })}</div>
        <input
          type="text"
          inputMode="decimal"
          id="modalWeightInput"
          className="modal-input"
          style={{ fontSize: '1.8rem', textAlign: 'center', fontWeight: 900 }}
          value={text}
          autoFocus
          onFocus={event => event.target.select()}
          onChange={event => setText(event.target.value)}
        />
        <div className="modal-buttons" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-gold" onClick={() => onSave(text)}>{t('modals.setWeight')}</button>
        </div>
      </div>
    </div>
  );
}

export function CustomRepsModal({ onSave, onClose, timed = false }) {
  const { t } = useT();
  const [text, setText] = useState('');
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box" style={{ maxWidth: 320, textAlign: 'center' }}>
        <div className="modal-title">{timed ? t('modals.setTime') : t('modals.enterReps')}</div>
        <input
          type="number"
          id="modalCustomRepsInput"
          className="modal-input"
          style={{ fontSize: '1.8rem', textAlign: 'center', fontWeight: 900 }}
          min="1"
          max={timed ? 3600 : 100}
          value={text}
          autoFocus
          onChange={event => setText(event.target.value)}
        />
        <div className="modal-buttons" style={{ justifyContent: 'center' }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-gold" onClick={() => onSave(text)}>{t('modals.saveSet')}</button>
        </div>
      </div>
    </div>
  );
}

export function SummaryModal({ data, history, plan, settings, onClose, onShare }) {
  const { t, lang } = useT();
  const unit = settings?.unit === 'lb' ? 'lb' : 'kg';
  const remaining = remainingWorkoutsThisWeek(history, data.week, plan, settings);
  const advanced = Boolean(data.weekProg && data.weekProg.advanced);
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '3rem', marginBottom: 10 }}>🏆</div>
        <div className="modal-title" style={{ marginBottom: 8 }}>{t('modals.workoutDone')}</div>
        <p id="summarySubtitle" style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: 16 }}>
          {advanced ? (
            <>
              🎉 <strong>{t('modals.great')}</strong> {t('modals.weekDoneAll', { count: Object.keys(plan).length, week: data.weekProg.previousWeek })}
              <br />
              <span style={{ color: 'var(--accent-gold)', fontWeight: 800 }}>
                {t('modals.autoAdvanced', { week: data.weekProg.newWeek })} 🚀
              </span>
            </>
          ) : (
            <>
              {t('modals.savedToHistory')}{' '}
              {remaining.length > 0 && (
                <>
                  {t('modals.remainingPrefix')} <strong>{t('modals.remainingWorkouts', { ids: remaining.join(', ') })}</strong>.
                </>
              )}
            </>
          )}
        </p>

        <div style={{ background: 'rgba(var(--bg-dark-rgb), 0.7)', borderRadius: 10, padding: 14, marginBottom: 20, textAlign: 'left' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.9rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>{t('modals.workoutRow')}</span>
            <span id="sumWorkoutName" style={{ fontWeight: 800, color: '#fff' }}>{workoutDisplayName(data.name, lang)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.9rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>{t('modals.weekRow')}</span>
            <span id="sumWeekNum" style={{ fontWeight: 800, color: '#fff' }}>{t('common.week')} {data.week}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.9rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>{t('modals.totalSetsRow')}</span>
            <span id="sumTotalSets" style={{ fontWeight: 800, color: 'var(--accent-gold)' }}>{t('common.setsCount', { count: data.sets })}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>{t('modals.volumeRow')}</span>
            <span id="sumTotalVolume" style={{ fontWeight: 800, color: 'var(--success-green)' }}>{Math.round(toDisplayWeight(data.volume, unit)).toLocaleString(dateLocale(lang))} {unit}</span>
          </div>
        </div>

        {onShare && data.record && (
          <button type="button" id="summaryShareBtn" className="btn btn-outline btn-large" style={{ marginBottom: 10, borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' }} onClick={onShare}>
            {t('share.button')}
          </button>
        )}

        <button type="button" className="btn btn-gold btn-large" onClick={onClose}>
          {t('modals.goToHistory')}
        </button>
      </div>
    </div>
  );
}

export function SavedPlansModal({ plans, activeId, onLoad, onRename, onDuplicate, onDelete, onImport, onOpenTemplates, onClose }) {
  const { t, lang } = useT();
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box" style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div className="modal-title" style={{ marginBottom: 0 }}>{t('modals.myPlans')}</div>
          <button type="button" className="btn btn-outline btn-mini" onClick={onClose}>✕</button>
        </div>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 12 }}>
          {t('modals.plansIntro')}
        </p>

        <div className="saved-plans-list" id="savedPlansListContainer">
          {plans.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 20 }}>{t('modals.noPlans')}</div>
          ) : (
            plans.map(plan => {
              const isActive = plan.id === activeId;
              const counts = planCounts(plan.workouts, plan.workoutOrder);
              const ids = workoutIds(plan.workouts, plan.workoutOrder);
              const date = plan.updatedAt ? new Date(plan.updatedAt).toLocaleDateString(dateLocale(lang)) : '';
              return (
                <div key={plan.id} className={`saved-plan-card${isActive ? ' active-plan' : ''}`}>
                  <div className="saved-plan-top">
                    <div className="saved-plan-name">{planDisplayName(plan.name, lang)}</div>
                    {isActive && <span className="badge badge-gold saved-plan-active-badge">✓ {t('common.active')}</span>}
                  </div>
                  <div className="saved-plan-meta">
                    {ids.map((id, index) => `${workoutDisplayName(plan.workouts[id].name, lang)}: ${counts[index]} ${t('common.exercisesShort')}`).join(' | ')}
                    {date ? ` • ${date}` : ''}
                  </div>
                  <div className="saved-plan-btns">
                    {isActive ? (
                      <span style={{ fontSize: '0.75rem', color: 'var(--accent-gold)', fontWeight: 700 }}>{t('modals.currentPlan')}</span>
                    ) : (
                      <button type="button" className="btn btn-gold btn-mini" onClick={() => onLoad(plan.id)}>{t('modals.loadPlan')}</button>
                    )}
                    <div className="saved-plan-secondary-actions">
                      <button type="button" className="btn btn-outline btn-mini" onClick={() => onRename(plan.id)}>{t('modals.rename')}</button>
                      <button type="button" className="btn btn-outline btn-mini" onClick={() => onDuplicate(plan.id)}>{t('modals.copy')}</button>
                      {!isActive && (
                        <button type="button" className="btn btn-danger btn-mini saved-plan-delete" onClick={() => onDelete(plan.id)}>{t('modals.delete')}</button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="saved-plans-footer">
          <button type="button" className="btn btn-gold btn-mini" onClick={onImport}>{t('modals.importPlan')}</button>
          <button type="button" className="btn btn-outline btn-mini" onClick={onOpenTemplates}>{t('modals.templates')}</button>
          <button type="button" className="btn btn-outline btn-mini" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </div>
  );
}

// Import planu z pliku (pdf/xlsx/csv/txt) albo wklejonego tekstu.
// Po sparsowaniu pokazuje podgląd, który można poprawić przed zapisem.
function repsTextOf(ex) {
  if (ex.repsMax === 'MAX') return `${ex.repsMin}-max`;
  return ex.repsMax !== ex.repsMin ? `${ex.repsMin}-${ex.repsMax}` : `${ex.repsMin}`;
}

function parseRepsText(raw, fallback) {
  const text = String(raw || '').trim().toLowerCase();
  let match = /^(\d{1,3})\s*[-–—]\s*max$/.exec(text);
  if (match) return { repsMin: parseInt(match[1], 10), repsMax: 'MAX' };
  if (/^max$/.test(text)) return { repsMin: 8, repsMax: 'MAX' };
  match = /^(\d{1,3})\s*[-–—]\s*(\d{1,3})$/.exec(text);
  if (match) return { repsMin: parseInt(match[1], 10), repsMax: parseInt(match[2], 10) };
  match = /^(\d{1,3})$/.exec(text);
  if (match) { const value = parseInt(match[1], 10); return { repsMin: value, repsMax: value }; }
  return fallback;
}

export function ImportPlanModal({ onImport, onClose }) {
  const { t } = useT();
  const [pasted, setPasted] = useState('');
  const [filePlan, setFilePlan] = useState(null);
  const [fileName, setFileName] = useState('');
  const [fileError, setFileError] = useState(null);
  const [useFile, setUseFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  // Robocza kopia podglądu do ręcznych poprawek.
  const [draft, setDraft] = useState(null);

  const parsed = useFile && filePlan
    ? filePlan
    : (pasted.trim() ? importPlanFromText(pasted) : null);
  const sourceKey = `${useFile ? fileName : 'paste'}|${useFile ? 'file' : pasted}`;

  useEffect(() => {
    setDraft(parsed
      ? {
        days: parsed.days.map(day => ({
          name: day.name,
          exercises: day.exercises.map(ex => ({ ...ex, repsText: repsTextOf(ex) })),
        })),
      }
      : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey]);

  const totalExercises = draft
    ? draft.days.reduce((sum, day) => sum + day.exercises.length, 0)
    : 0;

  const handleFile = async event => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    setFileError(null);
    setBusy(true);
    try {
      const plan = await importPlanFromFile(file);
      setFilePlan(plan);
      setFileName(file.name.replace(/\.[^.]+$/, ''));
      setUseFile(true);
      setName(current => current || file.name.replace(/\.[^.]+$/, ''));
    } catch (error) {
      setFilePlan(null);
      setUseFile(false);
      setFileError(error.message === 'xlsx-inflate-unsupported'
        ? t('modals.importOldBrowser')
        : error.message === 'pdf-no-text'
          ? t('modals.importPdfScan')
          : error.message === 'pdf-offline' || error.message === 'pdf-load-failed'
            ? t('modals.importPdfOffline')
            : t('modals.importBadFile'));
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  const updateExercise = (dayIndex, exIndex, patch) => {
    setDraft(current => {
      if (!current) return current;
      const days = current.days.map((day, di) => di !== dayIndex ? day : {
        ...day,
        exercises: day.exercises.map((ex, ei) => ei !== exIndex ? ex : { ...ex, ...patch }),
      });
      return { days };
    });
  };

  const removeExercise = (dayIndex, exIndex) => {
    setDraft(current => {
      if (!current) return current;
      const days = current.days.map((day, di) => di !== dayIndex ? day : {
        ...day,
        exercises: day.exercises.filter((ex, ei) => ei !== exIndex),
      }).filter(day => day.exercises.length > 0);
      return { days };
    });
  };

  const updateDayName = (dayIndex, dayName) => {
    setDraft(current => {
      if (!current) return current;
      return { days: current.days.map((day, di) => di !== dayIndex ? day : { ...day, name: dayName }) };
    });
  };

  const buildFinalPlan = () => ({
    days: (draft?.days || []).map(day => ({
      name: day.name.trim() || day.name,
      exercises: day.exercises.map(ex => {
        const reps = parseRepsText(ex.repsText, { repsMin: ex.repsMin, repsMax: ex.repsMax });
        return {
          name: ex.name.trim() || ex.name,
          sets: Math.min(12, Math.max(1, parseInt(ex.sets, 10) || 3)),
          repsMin: reps.repsMin,
          repsMax: reps.repsMax,
          rest: ex.rest,
          tempo: ex.tempo || null,
          timed: ex.timed,
        };
      }),
    })),
  });

  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box import-modal" style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div className="modal-title" style={{ marginBottom: 0 }}>{t('modals.importTitle')}</div>
          <button type="button" className="btn btn-outline btn-mini" onClick={onClose}>✕</button>
        </div>
        <p className="dashboard-card-text">{t('modals.importIntro')}</p>

        <div className="contact-field-label">{t('modals.importFileLabel')}</div>
        <input
          type="file"
          className="import-file-input"
          accept=".pdf,.xlsx,.csv,.tsv,.txt"
          onChange={handleFile}
        />
        {busy && <p className="import-file-name">{t('modals.importReading')}</p>}
        {fileName && !fileError && !busy && (
          <p className="import-file-name">{fileName} — {t('modals.importFileLoaded')}</p>
        )}
        {fileError && <p className="import-error">{fileError}</p>}

        <div className="contact-field-label">{t('modals.importPasteLabel')}</div>
        <textarea
          className="contact-textarea"
          rows={5}
          value={pasted}
          placeholder={t('modals.importPastePlaceholder')}
          onChange={event => { setPasted(event.target.value); setUseFile(false); }}
        />
        <p className="import-hint">{t('modals.importHint')}</p>

        {draft && totalExercises > 0 && (
          <div className="import-preview">
            <div className="contact-field-label">{t('modals.importPreviewTitle')} — {draft.days.length} × {t('common.dayShort')} · {totalExercises} × {t('common.exercisesShort')}</div>
            <p className="import-hint">{t('modals.importEditHint')}</p>
            {draft.days.map((day, dayIndex) => (
              <div key={dayIndex} className="import-day">
                <input
                  type="text"
                  className="contact-input import-day-name-input"
                  value={day.name}
                  onChange={event => updateDayName(dayIndex, event.target.value)}
                />
                {day.exercises.map((ex, exIndex) => (
                  <div key={exIndex} className="import-ex-row import-ex-edit-row">
                    <span className="import-ex-number">{exIndex + 1}.</span>
                    <input
                      type="text"
                      className="contact-input import-ex-name-input"
                      value={ex.name}
                      onChange={event => updateExercise(dayIndex, exIndex, { name: event.target.value })}
                    />
                    <input
                      type="number"
                      min="1"
                      max="12"
                      className="contact-input import-ex-sets-input"
                      value={ex.sets}
                      title={t('modals.importSetsTitle')}
                      onChange={event => updateExercise(dayIndex, exIndex, { sets: parseInt(event.target.value, 10) })}
                    />
                    <input
                      type="text"
                      className="contact-input import-ex-reps-input"
                      value={ex.repsText}
                      placeholder="8-12"
                      title={t('modals.importRepsTitle')}
                      onChange={event => updateExercise(dayIndex, exIndex, { repsText: event.target.value })}
                    />
                    <button
                      type="button"
                      className="btn btn-outline btn-mini import-ex-delete"
                      title={t('modals.importDeleteExercise')}
                      onClick={() => removeExercise(dayIndex, exIndex)}
                    >✕</button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {draft && totalExercises === 0 && <p className="import-error">{t('modals.importEmpty')}</p>}

        <div className="contact-field-label">{t('modals.importNameLabel')}</div>
        <input
          type="text"
          className="contact-input"
          value={name}
          placeholder={t('modals.importNamePlaceholder')}
          onChange={event => setName(event.target.value)}
        />

        <div className="modal-buttons">
          <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.close')}</button>
          <button
            type="button"
            className="btn btn-gold"
            disabled={totalExercises === 0}
            onClick={() => onImport(buildFinalPlan(), name.trim() || fileName || t('modals.importNameDefault'))}
          >
            {t('modals.importButton')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function SavePlanAsModal({ mode, defaultName, onConfirm, onClose }) {
  const { t, lang } = useT();
  const [name, setName] = useState(defaultName);
  const [nameEdited, setNameEdited] = useState(false);
  const [days, setDays] = useState('3');
  const title = mode === 'create_new' ? t('modals.createNew') : t('modals.saveAs');
  const defaultNameForDays = count => planDisplayName(`Mój Nowy Plan ${count}-Dniowy`, lang);
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box" style={{ maxWidth: 340 }}>
        <div className="modal-title">{title}</div>
        <div className="form-group">
          <label className="form-label">{t('modals.planName')}</label>
          <input
            type="text"
            id="savePlanAsInput"
            className="modal-input"
            placeholder={t('modals.planNamePlaceholder')}
            value={name}
            autoFocus
            onFocus={event => event.target.select()}
            onChange={event => { setName(event.target.value); setNameEdited(true); }}
          />
        </div>
        {mode === 'create_new' && (
          <div className="form-group">
            <label className="form-label">{t('modals.daysPerWeek')}</label>
            <select className="modal-select" value={days} onChange={event => {
              setDays(event.target.value);
              if (!nameEdited) setName(defaultNameForDays(Number(event.target.value)));
            }}>
              <option value="2">{t('modals.days2')}</option>
              <option value="3">{t('modals.days3')}</option>
              <option value="4">{t('modals.days4')}</option>
              <option value="5">{t('modals.days5')}</option>
            </select>
          </div>
        )}
        <div className="modal-buttons">
          <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.cancel')}</button>
          <button type="button" className="btn btn-gold" id="btnConfirmSavePlanAs" onClick={() => onConfirm(name, Number(days))}>{mode === 'create_new' ? t('common.create') : t('common.save')}</button>
        </div>
      </div>
    </div>
  );
}

export function TemplateLibraryModal({ onUse, onClose }) {
  const { t, lang } = useT();
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box template-library-modal" style={{ maxWidth: 460 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div className="modal-title" style={{ marginBottom: 0 }}>{t('modals.libraryTitle')}</div>
          <button type="button" className="btn btn-outline btn-mini" onClick={onClose}>✕</button>
        </div>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>{t('modals.libraryIntro')}</p>
        <div className="template-library-list">
          {PLAN_TEMPLATES.map(template => {
            const tr = templateText(template, lang);
            return (
              <article className="template-card" key={template.id}>
                <div className="template-card-title">{tr.title}</div>
                <div className="template-card-meta">{t('modals.templateMeta', { days: tr.daysPerWeek, level: tr.level, goal: tr.goal })}</div>
                <p>{tr.description}</p>
                <button type="button" className="btn btn-gold btn-mini" onClick={() => onUse(template.id)}>{t('modals.useTemplate')}</button>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function PlanDrawer({ session, index, onSelect, onClose, onFinish }) {
  const { t, lang } = useT();
  return (
    <div className="plan-drawer-overlay" style={overlayStyle} onClick={onClose}>
      <div className="plan-drawer" onClick={event => event.stopPropagation()}>
        <div className="plan-drawer-header">
          <span className="drawer-title">{workoutDisplayName(session.workoutName, lang)} ({t('common.weekShort')} {session.week})</span>
          <button type="button" className="drawer-close-btn" onClick={onClose}>✕</button>
        </div>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
          {t('modals.drawerHint')}
        </p>
        <ul className="drawer-exercises-list">
          {session.exercises.map((ex, idx) => {
            const isCurrent = idx === index;
            const isDone = ex.completedSets.length >= ex.setsTarget;
            const icon = isDone ? '✓' : isCurrent ? '▶' : '○';
            return (
              <li key={`${ex.id}-${idx}`} className={`drawer-ex-item ${isCurrent ? 'current' : ''} ${isDone ? 'done' : ''}`} onClick={() => onSelect(idx)}>
                <span>{icon} {idx + 1}. {exerciseDisplayName(ex.name, lang)}</span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{ex.completedSets.length}/{ex.setsTarget}</span>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn btn-danger" style={{ marginTop: 20 }} onClick={onFinish}>
          {t('modals.finishWorkout')}
        </button>
      </div>
    </div>
  );
}


// Plate calculator: input and results are in DISPLAY units (kg or lb).
// mode: 'barbell' (bar 20 kg / 45 lb) or 'machine' (plate-loaded, no bar).
export function PlatesModal({ weightKg, unit = 'kg', mode = 'barbell', onClose }) {
  const { t, lang } = useT();
  const [text, setText] = useState(() => formatWeightDisplay(weightKg, lang, unit));
  const [plateMode, setPlateMode] = useState(mode === 'machine' ? 'machine' : 'barbell');
  const total = parseWeightInput(text);
  const result = platesForWeight(total, unit, plateMode);
  // bar/plates/remainder are already display-unit numbers — format without converting
  const fmtNum = value => (lang === 'en' ? String(value) : String(value).replace('.', ','));
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box" style={{ maxWidth: 340 }}>
        <div className="modal-title">{t('modals.platesTitle')}</div>
        <div className="plates-mode-row">
          <button type="button" id="platesModeBarbell" className={`btn btn-mini ${plateMode === 'barbell' ? 'btn-gold' : 'btn-outline'}`} onClick={() => setPlateMode('barbell')}>{t('modals.platesModeBarbell')}</button>
          <button type="button" id="platesModeMachine" className={`btn btn-mini ${plateMode === 'machine' ? 'btn-gold' : 'btn-outline'}`} onClick={() => setPlateMode('machine')}>{t('modals.platesModeMachine')}</button>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="modalPlatesInput">{t('modals.platesWeight', { unit })}</label>
          <input
            type="text"
            inputMode="decimal"
            id="modalPlatesInput"
            className="modal-input"
            style={{ fontSize: '1.4rem', textAlign: 'center', fontWeight: 900 }}
            value={text}
            autoFocus
            onFocus={event => event.target.select()}
            onChange={event => setText(event.target.value)}
          />
        </div>
        {plateMode === 'machine'
          ? <p className="plates-bar">{t('modals.platesMachineNote')}</p>
          : <p className="plates-bar">{t('modals.platesBar', { bar: fmtNum(result.bar), unit })}</p>}
        {result.belowBar ? (
          <p className="plates-note plates-warn">{t('modals.platesBelow', { bar: fmtNum(result.bar), unit })}</p>
        ) : result.exact && result.perSide.length === 0 ? (
          <p className="plates-note">{plateMode === 'machine' ? t('modals.platesNone') : t('modals.platesJustBar')}</p>
        ) : (
          <>
            <div className="form-label">{t('modals.platesPerSide')}</div>
            <ul className="plates-list">
              {result.perSide.map(({ plate, count }) => (
                <li key={plate}><strong>{count}×</strong> {fmtNum(plate)} {unit}</li>
              ))}
            </ul>
            {!result.exact && <p className="plates-note plates-warn">{t('modals.platesRemainder', { rest: fmtNum(result.remainder), unit })}</p>}
          </>
        )}
        <p className="plates-total">{t('modals.platesTotal', { total: fmtNum(total), unit })}</p>
        <div className="modal-buttons">
          <button type="button" className="btn btn-gold" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </div>
  );
}

// Contact / feedback form. Sends straight to the team inbox via src/contact.js.
const CONTACT_TOPICS = ['bug', 'idea', 'question', 'other'];

export function ContactModal({ onClose, onNotify }) {
  const { t } = useT();
  const [topic, setTopic] = useState('bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [trap, setTrap] = useState('');
  const [sending, setSending] = useState(false);
  const [topicsOpen, setTopicsOpen] = useState(false);

  const send = async () => {
    if (sending) return;
    setSending(true);
    const result = await sendContact({ topic, topicLabel: t(`modals.contactTopic${topic.charAt(0).toUpperCase()}${topic.slice(1)}`), message, email, trap });
    setSending(false);
    if (result.ok) {
      onNotify(t('modals.contactSent'));
      onClose();
    } else if (result.error === 'empty') {
      onNotify(t('modals.contactEmptyMessage'), 'error');
    } else if (result.error === 'email') {
      onNotify(t('modals.contactBadEmail'), 'error');
    } else {
      onNotify(t('modals.contactFailed'), 'error');
    }
  };

  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box contact-modal" style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div className="modal-title" style={{ marginBottom: 0 }}>{t('modals.contactTitle')}</div>
          <button type="button" className="btn btn-outline btn-mini" onClick={onClose}>✕</button>
        </div>
        <p className="dashboard-card-text">{t('modals.contactIntro')}</p>
        <button
          type="button"
          className="settings-collapse-header"
          style={{ marginTop: 4, marginBottom: topicsOpen ? 10 : 0 }}
          aria-expanded={topicsOpen}
          onClick={() => setTopicsOpen(current => !current)}
        >
          <span>{t('modals.contactTopic')}: {t(`modals.contactTopic${topic.charAt(0).toUpperCase()}${topic.slice(1)}`)}</span>
          <span className="settings-collapse-chevron" aria-hidden="true">{topicsOpen ? '▾' : '▸'}</span>
        </button>
        {topicsOpen && (
          <div className="contact-topics" role="radiogroup" aria-label={t('modals.contactTopic')} style={{ marginBottom: 10 }}>
            {CONTACT_TOPICS.map(id => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={topic === id}
                className={`contact-topic${topic === id ? ' active' : ''}`}
                onClick={() => { setTopic(id); setTopicsOpen(false); }}
              >
                {t(`modals.contactTopic${id.charAt(0).toUpperCase()}${id.slice(1)}`)}
              </button>
            ))}
          </div>
        )}
        <div className="contact-field-label">{t('modals.contactMessage')}</div>
        <textarea
          className="contact-textarea"
          rows={5}
          maxLength={2000}
          value={message}
          placeholder={t('modals.contactMessagePlaceholder')}
          onChange={event => setMessage(event.target.value)}
        />
        <div className="contact-field-label">{t('modals.contactEmail')}</div>
        <input
          type="email"
          className="contact-input"
          value={email}
          maxLength={200}
          placeholder={t('modals.contactEmailPlaceholder')}
          onChange={event => setEmail(event.target.value)}
        />
        {/* Honeypot: hidden from humans, catches bots. */}
        <input
          type="text"
          className="contact-trap"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={trap}
          onChange={event => setTrap(event.target.value)}
        />
        <div className="modal-buttons">
          <button type="button" className="btn btn-outline" onClick={onClose}>{t('common.close')}</button>
          <button type="button" className="btn btn-gold" onClick={send} disabled={sending}>
            {sending ? t('modals.contactSending') : t('modals.contactSend')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AchievementsModal({ history, settings, onClose }) {
  const { t } = useT();
  const badges = achievementsState(history, settings);
  const earned = badges.filter(b => b.earned).length;
  const streak = weekStreak(history, settings?.currentWeek);
  return (
    <div className="modal-overlay" style={overlayStyle}>
      <div className="modal-box" style={{ maxWidth: 440 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
          <div className="modal-title" style={{ marginBottom: 0 }}>{t('start.achievementsTitle')}</div>
          <button type="button" className="btn btn-outline btn-mini" onClick={onClose}>✕</button>
        </div>
        <p className="achievements-streak">{t('start.streakLine', { count: streak })} · {t('start.badgesCount', { earned, total: badges.length })}</p>
        <div className="achievements-list">
          {badges.map(badge => (
            <div key={badge.id} className={`achievement-row${badge.earned ? ' earned' : ''}`}>
              <span className="achievement-icon">{badge.icon}</span>
              <div className="achievement-text">
                <strong>{t(`start.badge.${badge.id}`)}</strong>
                <span>{t(`start.badgeDesc.${badge.id}`)}</span>
              </div>
              <span className="achievement-status">
                {badge.earned ? `✓ ${t('start.badgeEarned')}` : `${Math.min(badge.value, badge.target)}/${badge.target}`}
              </span>
            </div>
          ))}
        </div>
        <div className="modal-buttons">
          <button type="button" className="btn btn-gold" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </div>
  );
}

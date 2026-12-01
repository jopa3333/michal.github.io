// Pure logic ported from the legacy index.html script. No DOM, no React, no storage access here,
// so it can be unit-tested directly.
// Language-aware helpers take an optional lang ('pl' default, 'en') so old callers and data keep working.
import { tFor, dateLocale, canonicalExerciseName, exerciseDisplayName, workoutDisplayName } from './i18n/core.js';
import { BODYWEIGHT_ALIASES_EN, TIMED_ALIASES_EN } from './i18n/names.js';

export const WORKOUT_IDS = ['A', 'B', 'C'];
export const DEFAULT_PLAN_NAME = 'Mój Plan Główny (A/B/C)';

const BODYWEIGHT_NAMES = new Set([
  'wznosy nóg do klatki', 'wznosy nóg w zwisie na drążku', 'wznosy nóg na poręczach stacyjnych',
  'pompki klasyczne', 'plank (deska klasyczna)', 'plank',
  'kółko do brzucha (ab wheel rollout)', 'spięcia brzucha na ławce skośnej',
]);
export function isBodyweightExercise(ex) {
  const name = canonicalExerciseName(String(ex.name || '').trim()).toLocaleLowerCase('pl');
  return BODYWEIGHT_NAMES.has(name) || BODYWEIGHT_ALIASES_EN.includes(name);
}
export function isTimedExercise(ex) {
  const name = canonicalExerciseName(String(ex.name || '').trim()).toLocaleLowerCase('pl');
  return ['plank', 'plank (deska klasyczna)'].includes(name) || TIMED_ALIASES_EN.includes(name);
}
export function formatRecordedSet(set, exercise, lang = 'pl', weightUnit = 'kg') {
  const timed = set.measurement === 'seconds';
  const unit = timed ? 's' : tFor(lang)('common.reps');
  const weighted = set.hasWeight ?? (!isBodyweightExercise(exercise) || Number(set.weight) > 0);
  return weighted ? `${formatWeightDisplay(set.weight, lang, weightUnit)} ${weightUnit} × ${set.reps}${timed ? ' s' : ''}` : `${set.reps} ${unit}`;
}

export const clone = value => JSON.parse(JSON.stringify(value));

// Older backups only contain the A/B/C object. New plans use the same object
// shape, but may have from three to five workout ids.
export function workoutIds(plan, preferredOrder) {
  const available = Object.keys(plan || {}).filter(id => plan[id] && Array.isArray(plan[id].exercises));
  if (!Array.isArray(preferredOrder)) return available;
  const ordered = preferredOrder.filter(id => available.includes(id));
  return [...ordered, ...available.filter(id => !ordered.includes(id))];
}

export const LB_PER_KG = 2.2046226218;

// Storage is ALWAYS kg. Pounds are a display/input layer only (like translations).
export function toDisplayWeight(kg, unit = 'kg') {
  const value = Number(kg) || 0;
  return unit === 'lb' ? Math.round(value * LB_PER_KG * 10) / 10 : value;
}
export function fromDisplayWeight(value, unit = 'kg') {
  const num = Number(value) || 0;
  return unit === 'lb' ? Math.round((num / LB_PER_KG) * 100) / 100 : num;
}
export function weightStepValues(unit = 'kg') {
  return unit === 'lb' ? [1, 2.5, 5] : [0.5, 1, 2.5];
}

export function formatWeightDisplay(num, lang = 'pl', unit = 'kg') {
  if (num === null || num === undefined || isNaN(num)) return '0';
  const value = toDisplayWeight(num, unit);
  return lang === 'en' ? String(value) : String(value).replace('.', ',');
}

export function parseWeightInput(str) {
  if (!str) return 0;
  const clean = String(str).replace(',', '.').trim();
  const val = parseFloat(clean);
  return isNaN(val) ? 0 : val;
}

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function isLegacyLegRaiseRange(ex) {
  const name = String(ex.name || '').trim().toLocaleLowerCase('pl');
  return (name === 'wznosy nóg do klatki' || name === 'wznosy nóg w zwisie na drążku')
    && Number(ex.repsMin) === 10 && ex.repsMax === 'MAX';
}

export function repsDisplay(ex) {
  if (isLegacyLegRaiseRange(ex)) return '8–12';
  if (ex.repsMax === 'MAX') return `${ex.repsMin}+ MAX`;
  if (ex.repsMin === ex.repsMax) return `${ex.repsMin}`;
  return `${ex.repsMin}–${ex.repsMax}`;
}

// Zakres powtórzeń pokazywany w planach i podglądach: spójny z guzikami
// w trakcie treningu — sztywną liczbę (np. 5, guziki 3-4-5) pokazujemy
// jako "3–5", ćwiczenia czasowe i "MAX" zostają bez zmian.
export function planRepsDisplay(ex) {
  if (isTimedExercise(ex) || ex.repsMax === 'MAX') return repsDisplay(ex);
  const min = Number(ex.repsMin);
  const max = Number(ex.repsMax);
  if (min === max && !Number.isNaN(min)) {
    const low = Math.max(1, min - 2);
    return low < min ? `${low}–${min}` : `${min}`;
  }
  return repsDisplay(ex);
}

// Rep buttons shown on the workout screen.
export function repButtonValues(ex) {
  const min = typeof ex.repsMin === 'number' ? ex.repsMin : parseInt(ex.repsMin, 10);
  const max = typeof ex.repsMax === 'number' ? ex.repsMax : parseInt(ex.repsMax, 10);
  const isMaxTag = ex.repsMax === 'MAX' || isNaN(max);
  if (isLegacyLegRaiseRange(ex)) return [8, 9, 10, 11, 12];
  if (isMaxTag) return ['MAX'];
  if (!isNaN(min) && !isNaN(max)) {
    const values = [];
    // Sztywna liczba powtórzeń ("5-5", np. podciąganie): oprócz celu dajemy
    // też guziki poniżej, bo nie zawsze uda się zrobić pełną liczbę.
    if (min === max) {
      for (let r = Math.max(1, min - 2); r <= min; r++) values.push(r);
      return values;
    }
    if (min <= max && max - min <= 7) {
      for (let r = min; r <= max; r++) values.push(r);
    } else {
      for (let r = min; r <= max; r += 2) values.push(r);
    }
    return values;
  }
  return [6, 8, 10, 12];
}

export function getLastExerciseResult(history, exerciseName) {
  if (!history || history.length === 0) return null;
  const wanted = exerciseName.trim().toLowerCase();
  for (const session of history) {
    if (!session.exercises) continue;
    const match = session.exercises.find(e => e.name && e.name.trim().toLowerCase() === wanted);
    if (match && match.sets && match.sets.length > 0) {
      return {
        sessionDate: session.date,
        sessionWeek: session.week,
        sets: match.sets,
        targetSets: match.targetSets || match.sets.length,
      };
    }
  }
  return null;
}

export function calculateProgression(history, def, lang = 'pl', weightUnit = 'kg') {
  const t = tFor(lang);
  const last = getLastExerciseResult(history, def.name);
  if (!last) {
    return {
      hasHistory: false,
      suggestedWeight: 0,
      isProgression: false,
      progressionBadgeText: '',
      lastSummaryText: t('common.noPreviousResult'),
      lastDateText: '',
    };
  }

  const sets = last.sets;
  const lastWeight = sets[0].weight || 0;
  const allSameWeight = sets.every(s => s.weight === lastWeight);
  const lastSummaryText = isBodyweightExercise(def)
    ? sets.map(s => formatRecordedSet(s, def, lang, weightUnit)).join(' / ')
    : allSameWeight
      ? `${formatWeightDisplay(lastWeight, lang, weightUnit)} ${weightUnit} • ${sets.map(s => s.reps).join(' / ')}`
      : sets.map(s => `${formatWeightDisplay(s.weight, lang, weightUnit)}${weightUnit} × ${s.reps}`).join(' / ');

  const dateObj = new Date(last.sessionDate);
  const lastDateText = !isNaN(dateObj)
    ? `${dateObj.toLocaleDateString(dateLocale(lang))} (${t('common.weekShort')} ${last.sessionWeek})`
    : `${t('common.week')} ${last.sessionWeek}`;

  const asNumber = value => (typeof value === 'number' ? value : parseInt(value, 10));
  const maxReps = asNumber(def.repsMax);
  let shouldProgress = false;

  if (def.progressionType === 'top_all_sets') {
    if (!isNaN(maxReps) && maxReps > 0) {
      const completedEnoughSets = sets.length >= def.sets;
      const allAtMax = sets.every(s => {
        const r = asNumber(s.reps);
        return !isNaN(r) && r >= maxReps;
      });
      if (completedEnoughSets && allAtMax) shouldProgress = true;
    }
  } else if (def.progressionType === 'top_first_set') {
    if (!isNaN(maxReps) && maxReps > 0 && sets[0]) {
      const r0 = asNumber(sets[0].reps);
      if (!isNaN(r0) && r0 >= maxReps) shouldProgress = true;
    }
  }

  if (isTimedExercise(def)) shouldProgress = false;
  const step = def.progressionStep || 0;
  let suggestedWeight = lastWeight;
  if (shouldProgress && step > 0) suggestedWeight = Number((lastWeight + step).toFixed(2));

  return {
    hasHistory: true,
    lastWeight,
    suggestedWeight,
    isProgression: shouldProgress,
    progressionBadgeText: shouldProgress ? t('common.progress', { step: formatWeightDisplay(step, lang, weightUnit), unit: weightUnit }) : '',
    lastSummaryText,
    lastDateText,
  };
}

// Exercises for a new workout session, with suggested weights from history.
export function createSessionExercises(workout, history, lang = 'pl', weightUnit = 'kg') {
  return workout.exercises.map(def => {
    const prog = calculateProgression(history, def, lang, weightUnit);
    return {
      id: def.id,
      name: def.name,
      setsTarget: def.sets,
      repsMin: def.repsMin,
      repsMax: def.repsMax,
      tempo: def.tempo,
      restSeconds: def.restSeconds,
      progressionStep: def.progressionStep,
      progressionType: def.progressionType,
      currentWeight: prog.hasHistory ? prog.suggestedWeight : 0,
      suggestedWeight: prog.suggestedWeight ? prog.suggestedWeight : 0,
      isProgressionHit: prog.isProgression,
      ...(isBodyweightExercise(def) ? { weightEnabled: Number(def.progressionStep) > 0 || Number(prog.lastWeight) > 0 } : {}),
      lastSummary: prog.lastSummaryText,
      lastDate: prog.lastDateText,
      completedSets: [],
    };
  });
}

function belongsToActivePlan(session, settings) {
  if (!settings?.activePlanId) return true;
  return session.planId ? session.planId === settings.activePlanId : settings.activePlanId === settings.legacyProgressPlanId;
}

export function remainingWorkoutsThisWeek(history, week, plan, settings) {
  const w = Number(week || 1);
  const done = new Set((history || []).filter(s => Number(s.week) === w && belongsToActivePlan(s, settings)).map(s => (s.workoutId || '').toUpperCase()));
  const ids = workoutIds(plan).length > 0 ? workoutIds(plan) : WORKOUT_IDS;
  return ids.filter(id => !done.has(id.toUpperCase()));
}

// Po starcie apki: jeśli zapisana podpowiedź jest już przerobiona w tym
// tygodniu, wskaż pierwszy jeszcze niezrobiony trening tygodnia. Dzięki temu
// nieaktualny zapis (np. z innego urządzenia) nie wisi na przerobionym treningu.
export function healSuggestedWorkout(history, settings, plan) {
  const remaining = remainingWorkoutsThisWeek(history, settings.currentWeek, plan, settings);
  const selected = String(settings.selectedStartWorkoutId || '').toUpperCase();
  if (remaining.length === 0 || remaining.includes(selected)) return { ...settings };
  return { ...settings, selectedStartWorkoutId: remaining[0] };
}

// Advances the week when every workout of the current week is done.
export function applyWeekProgress(history, settings, plan) {
  const startWeek = Number(settings.currentWeek) || 1;
  const ids = workoutIds(plan).length > 0 ? workoutIds(plan) : WORKOUT_IDS;
  let cur = startWeek;
  let changed = false;
  for (;;) {
    const sessions = history.filter(s => Number(s.week) === cur && belongsToActivePlan(s, settings));
    const done = new Set(sessions.map(s => (s.workoutId || '').toUpperCase()));
    if (!ids.every(id => done.has(id.toUpperCase()))) break;
    cur += 1;
    changed = true;
  }
  if (!changed) return { advanced: false, settings, weekProg: { advanced: false, currentWeek: startWeek } };
  const remaining = remainingWorkoutsThisWeek(history, cur, plan, settings);
  return {
    advanced: true,
    settings: { ...settings, currentWeek: cur, selectedStartWorkoutId: remaining.length > 0 ? remaining[0] : ids[0] },
    weekProg: { advanced: true, newWeek: cur, previousWeek: startWeek },
  };
}

export function nextWorkoutAfter(workoutId, plan) {
  const ids = workoutIds(plan).length > 0 ? workoutIds(plan) : WORKOUT_IDS;
  const index = ids.indexOf(workoutId);
  return ids[(index + 1 + ids.length) % ids.length];
}

// `history` must already contain the finished session.
export function settingsAfterFinish(history, settings, workoutId, plan) {
  const progress = applyWeekProgress(history, settings, plan);
  if (progress.advanced) return { settings: progress.settings, weekProg: progress.weekProg };
  const remaining = remainingWorkoutsThisWeek(history, settings.currentWeek, plan, settings);
  const selected = remaining.length > 0 ? remaining[0] : nextWorkoutAfter(workoutId, plan);
  return { settings: { ...settings, selectedStartWorkoutId: selected }, weekProg: progress.weekProg };
}

export function buildSessionRecord(session, date) {
  let totalSets = 0;
  let totalVolume = 0;
  const exercises = session.exercises.map(ex => {
    const sets = (ex.completedSets || []).map(s => {
      totalSets++;
      const repsNum = typeof s.reps === 'number' ? s.reps : parseInt(s.reps, 10);
      if (!isNaN(repsNum) && s.measurement !== 'seconds') totalVolume += s.weight * repsNum;
      return { weight: s.weight, reps: s.reps, ...(s.hasWeight !== undefined ? { hasWeight: s.hasWeight } : {}), ...(s.measurement ? { measurement: s.measurement } : {}) };
    });
    return { id: ex.id, name: ex.name, targetSets: ex.setsTarget, tempo: ex.tempo, sets };
  });
  const volume = Math.round(totalVolume);
  return {
    totalSets,
    volume,
    record: {
      sessionId: session.sessionId,
      ...(session.planId ? { planId: session.planId } : {}),
      workoutId: session.workoutId,
      workoutName: session.workoutName,
      week: session.week,
      date,
      totalSets,
      totalVolume: volume,
      exercises,
    },
  };
}

export function matchesWorkout(session, workout) {
  if (workout === 'all') return true;
  if (session.workoutId) return String(session.workoutId).toUpperCase() === String(workout).toUpperCase();
  const legacyId = /^TRENING\s+([A-Z])$/i.exec(String(session.workoutName || '').trim())?.[1];
  return Boolean(legacyId && legacyId.toUpperCase() === String(workout).toUpperCase());
}

export function filterHistory(history, workout, week) {
  return history.filter(s => matchesWorkout(s, workout) && (week === 'all' || String(s.week) === String(week)));
}

// ---- History per plan ----
// Tekst podsumowania treningu do udostępnienia (Web Share / schowek).
// Najlepsza seria każdego ćwiczenia (najcięższa, a przy czasie najdłuższa).
export function buildShareText(record, lang = 'pl', unit = 'kg') {
  const t = tFor(lang);
  const formatNumber = value => Math.round(value).toLocaleString(dateLocale(lang));
  const lines = [
    t('share.heading', { name: workoutDisplayName(record.workoutName, lang), week: record.week }),
    t('share.stats', { sets: record.totalSets || 0, volume: formatNumber(toDisplayWeight(record.totalVolume || 0, unit)), unit }),
  ];
  for (const ex of record.exercises || []) {
    const sets = (ex.sets || []).filter(s => s.reps !== undefined && s.reps !== null);
    if (sets.length === 0) continue;
    const best = sets.reduce((top, s) => {
      const value = s.measurement === 'seconds' ? Number(s.reps) : Number(s.weight);
      const topValue = top.measurement === 'seconds' ? Number(top.reps) : Number(top.weight);
      return value > topValue ? s : top;
    });
    lines.push(`• ${exerciseDisplayName(ex.name, lang)}: ${formatRecordedSet(best, ex, lang, unit)}`);
  }
  lines.push(t('share.footer'));
  return lines.join('\n');
}

// Sessions record planId since multi-plan support; older ones belong to the
// plan that was active back then (legacyProgressPlanId). Plans that no longer
// exist are grouped under one "deleted plan" bucket.
export const DELETED_PLAN_ID = '__deleted__';
export function sessionPlanId(session, settings) {
  return session?.planId || settings?.legacyProgressPlanId || settings?.activePlanId || 'plan_default';
}
export function historyPlanGroups(history, savedPlans, settings) {
  const plans = Array.isArray(savedPlans) ? savedPlans : [];
  const known = new Set(plans.map(p => p.id));
  const present = new Set((history || []).map(s => sessionPlanId(s, settings)));
  const activeId = settings?.activePlanId || 'plan_default';
  const groups = [];
  // Active plan first, then every other saved plan — including ones without
  // history yet, so the user can always pick any plan in the history filter.
  const ordered = plans.slice().sort((a, b) => (a.id === activeId ? -1 : b.id === activeId ? 1 : 0));
  for (const p of ordered) {
    groups.push({ id: p.id, name: p.name, deleted: false });
  }
  if (!known.has(activeId)) groups.unshift({ id: activeId, name: settings?.activePlanName || activeId, deleted: false });
  if ([...present].some(id => !known.has(id))) groups.push({ id: DELETED_PLAN_ID, name: null, deleted: true });
  return groups;
}
export function filterHistoryByPlan(history, planFilter, settings, savedPlans) {
  if (!planFilter || planFilter === 'all') return history;
  const known = new Set((savedPlans || []).map(p => p.id));
  return history.filter(s => {
    const id = sessionPlanId(s, settings);
    return planFilter === DELETED_PLAN_ID ? !known.has(id) : id === planFilter;
  });
}

export function weekOptions(history, workout) {
  const base = history.filter(s => matchesWorkout(s, workout));
  return [...new Set(base.map(s => s.week).filter(w => w != null))].sort((a, b) => a - b);
}

export function exerciseNames(history, plan) {
  const names = new Set();
  history.forEach(s => (s.exercises || []).forEach(e => names.add(e.name)));
  Object.values(plan || {}).forEach(workout => (workout.exercises || []).forEach(e => names.add(e.name)));
  return [...names].sort();
}

// Exercise picker scope in Historia follows the workout pill: with Trening A
// selected, only exercises of workout A (from the plan definition and from
// recorded history of A) are offered — never exercises of other workouts.
export function exerciseNamesForWorkout(history, plan, workout) {
  if (!workout || workout === 'all') return exerciseNames(history, plan);
  const scoped = plan && plan[workout] ? { [workout]: plan[workout] } : {};
  return exerciseNames(
    (history || []).filter(s => matchesWorkout(s, workout)),
    scoped
  );
}

export function exerciseEntries(sessions, exerciseName) {
  const wanted = exerciseName.trim().toLowerCase();
  const entries = [];
  sessions.forEach(sess => {
    if (!sess.exercises) return;
    const found = sess.exercises.find(e => e.name && e.name.trim().toLowerCase() === wanted);
    if (found && found.sets && found.sets.length > 0) {
      entries.push({ date: sess.date, week: sess.week, workoutName: sess.workoutName, sets: found.sets });
    }
  });
  return entries;
}

// ---- Progress chart: top set per workout, chronological (oldest first) ----
// measurement: 'weight' (kg canonical), 'reps' when no session ever had weight,
// 'seconds' for timed exercises. isPR marks a strict improvement over all
// previous points (the first point is never a PR).
export function progressSeries(sessions, exerciseName) {
  const entries = exerciseEntries(sessions, exerciseName); // newest-first
  if (entries.length === 0) return { measurement: 'weight', points: [] };
  const timed = entries[0].sets.some(s => s.measurement === 'seconds');
  const hasWeight = entries.some(e => e.sets.some(s => Number(s.weight) > 0));
  const measurement = timed ? 'seconds' : hasWeight ? 'weight' : 'reps';
  const points = entries.slice().reverse().map(entry => {
    const values = entry.sets.map(s => (measurement === 'weight' ? Number(s.weight) || 0 : Number(s.reps) || 0));
    return { date: entry.date, week: entry.week, workoutName: entry.workoutName, value: Math.max(...values) };
  });
  let best = -Infinity;
  points.forEach((p, i) => { p.isPR = i > 0 && p.value > best; best = Math.max(best, p.value); });
  return { measurement, points };
}

// ---- CSV export (UTF-8 BOM; semicolon in PL for Polish Excel, comma in EN) ----
export function historyToCsv(sessions, { lang = 'pl', unit = 'kg', savedPlans = [], settings = null } = {}) {
  const t = tFor(lang);
  const sep = lang === 'en' ? ',' : ';';
  const planById = new Map((savedPlans || []).map(p => [p.id, p.name]));
  const planNameFor = session => {
    const id = sessionPlanId(session, settings);
    return planById.get(id) || (id === settings?.activePlanId && settings?.activePlanName) || t('history.deletedPlan');
  };
  const escapeCell = value => {
    const str = String(value ?? '');
    if (str.includes(sep) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = [
    t('history.csvDate'),
    t('history.csvPlan'),
    t('history.csvWeek'),
    t('history.csvWorkout'),
    t('history.csvExercise'),
    t('history.csvSet'),
    `${t('history.csvWeight')} (${unit})`,
    t('history.csvReps'),
  ].map(escapeCell).join(sep);
  const rows = [header];
  for (const sess of sessions || []) {
    const dateStr = String(sess.date || '').slice(0, 10);
    const planLabel = planNameFor(sess);
    const workoutLabel = workoutDisplayName(sess.workoutName || sess.workoutId || '', lang);
    for (const ex of sess.exercises || []) {
      const exLabel = exerciseDisplayName(ex.name || '', lang);
      (ex.sets || []).forEach((set, idx) => {
        const timed = set.measurement === 'seconds';
        const weighted = !timed && (set.hasWeight ?? (!isBodyweightExercise(ex) || Number(set.weight) > 0));
        const wCell = weighted ? formatWeightDisplay(Number(set.weight) || 0, lang, unit) : '';
        const rCell = timed ? `${set.reps} s` : String(set.reps ?? '');
        rows.push([dateStr, planLabel, sess.week ?? '', workoutLabel, exLabel, idx + 1, wCell, rCell].map(escapeCell).join(sep));
      });
    }
  }
  return '\uFEFF' + rows.join('\r\n');
}

// Dane do eksportu XLSX: dwa arkusze (serie + podsumowanie treningów).
// Zwraca [{ name, columns, rows, numericStyles }] — XML składa src/xlsx.js.
export function historyXlsxSheets(sessions, { lang = 'pl', unit = 'kg', savedPlans = [], settings = null } = {}) {
  const t = tFor(lang);
  const planById = new Map((savedPlans || []).map(p => [p.id, p.name]));
  const planNameFor = session => {
    const id = sessionPlanId(session, settings);
    return planById.get(id) || (id === settings?.activePlanId && settings?.activePlanName) || t('history.deletedPlan');
  };

  const setsColumns = [
    t('history.csvDate'), t('history.csvPlan'), t('history.csvWeek'), t('history.csvWorkout'),
    t('history.csvExercise'), t('history.csvSet'), `${t('history.csvWeight')} (${unit})`, t('history.csvReps'),
  ];
  // W Excelu trzymamy pełną precyzję jednostki (lb z dwoma miejscami),
  // bo liczby liczą kolumny s=2 (format 0.00) — csv/display okrągla inaczej.
  const weightValue = kg => {
    const num = Number(kg) || 0;
    const converted = unit === 'lb' ? num * LB_PER_KG : num;
    return Math.round(converted * 100) / 100;
  };
  const setsRows = [];
  const summaryColumns = [t('history.csvDate'), t('history.csvPlan'), t('history.csvWeek'), t('history.csvWorkout'), t('history.summaryWorkoutSets'), `${t('history.summaryWorkoutVolume')} (${unit})`];
  const summaryRows = [];

  for (const sess of sessions || []) {
    const dateStr = String(sess.date || '').slice(0, 10);
    const planLabel = planNameFor(sess);
    const workoutLabel = workoutDisplayName(sess.workoutName || sess.workoutId || '', lang);
    for (const ex of sess.exercises || []) {
      const exLabel = exerciseDisplayName(ex.name || '', lang);
      (ex.sets || []).forEach((set, idx) => {
        const timed = set.measurement === 'seconds';
        const weighted = !timed && (set.hasWeight ?? (!isBodyweightExercise(ex) || Number(set.weight) > 0));
        const weight = weighted ? weightValue(Number(set.weight) || 0) : '';
        const reps = timed ? Number(set.reps) || 0 : Number(set.reps) || '';
        setsRows.push([dateStr, planLabel, sess.week ?? '', workoutLabel, exLabel, idx + 1, weight, reps]);
      });
    }
    summaryRows.push([
      dateStr, planLabel, sess.week ?? '', workoutLabel,
      Number(sess.totalSets) || 0,
      weightValue(Number(sess.totalVolume) || 0),
    ]);
  }

  return [
    {
      name: t('history.xlsxSetsSheet'),
      columns: setsColumns,
      rows: setsRows,
      numericStyles: { 2: 2, 6: 2, 7: 3 },
    },
    {
      name: t('history.xlsxSummarySheet'),
      columns: summaryColumns,
      rows: summaryRows,
      numericStyles: { 2: 2, 4: 0, 5: 2 },
    },
  ];
}

export function emptyPlan(days = 3) {
  return Object.fromEntries(Array.from({ length: Math.max(2, Math.min(5, Number(days) || 3)) }, (_, index) => {
    const id = String.fromCharCode(65 + index);
    return [id, { id, name: `TRENING ${id}`, exercises: [] }];
  }));
}

export function planCounts(workouts, order) {
  return workoutIds(workouts, order).map(id => workouts[id].exercises.length);
}

export function progressionRuleText(type, lang = 'pl') {
  const t = tFor(lang);
  if (type === 'top_all_sets') return t('common.progressRuleAll');
  if (type === 'top_first_set') return t('common.progressRuleFirst');
  return t('common.progressRuleManual');
}

// Writes the current plan into the saved-plan entry it came from (the legacy "autoSaveCurrentPlan").
export function upsertCurrentPlan(savedPlans, settings, plan, now) {
  const currentId = settings.activePlanId || 'plan_default';
  if (savedPlans.some(p => p.id === currentId)) {
    return savedPlans.map(p => (p.id === currentId ? { ...p, workouts: clone(plan), updatedAt: now } : p));
  }
  return [
    ...savedPlans,
    {
      id: currentId,
      name: settings.activePlanName || DEFAULT_PLAN_NAME,
      createdAt: now,
      updatedAt: now,
      workouts: clone(plan),
      workoutOrder: workoutIds(plan),
      source: { type: 'custom' },
    },
  ];
}

// Full backup payload — the same shape as the JSON export file, reused by
// the Google Drive copy so the cloud restore behaves exactly like file import.
export function buildBackupPayload({ settings, plan, savedPlans, history }, now = new Date().toISOString()) {
  return {
    version: 'trening2026_1.1',
    exportDate: now,
    settings: clone(settings),
    plan: clone(plan),
    savedPlans: clone(savedPlans),
    history: clone(history),
  };
}

// Validates the exercise form exactly like the legacy saveExerciseModal().
export function exerciseFromForm(form, existingId, nowMs, lang = 'pl', weightUnit = 'kg') {
  const t = tFor(lang);
  const name = canonicalExerciseName(form.name.trim());
  const sets = parseInt(form.sets, 10);
  const repsMin = parseInt(form.repsMin, 10);
  const repsMaxInput = form.repsMax.trim();
  const repsMax = repsMaxInput.toUpperCase() === 'MAX' ? 'MAX' : parseInt(repsMaxInput, 10);
  const tempo = form.tempo.trim();
  const step = fromDisplayWeight(parseWeightInput(form.step), weightUnit);
  const rest = parseInt(form.rest, 10);

  if (!name) return { error: t('common.errorExerciseName') };
  if (isNaN(sets) || sets < 1) return { error: t('common.errorSets') };

  return {
    exercise: {
      id: existingId || `ex_${nowMs}`,
      name,
      sets,
      repsMin: isNaN(repsMin) ? 8 : repsMin,
      repsMax,
      tempo: tempo || '2010',
      progressionStep: isNaN(step) ? 2.5 : step,
      restSeconds: isNaN(rest) ? 90 : rest,
      progressionType: form.progressionType,
    },
  };
}

export function clampWeight(value) {
  return value < 0 ? 0 : value;
}


// ---- Plate calculator (display units; bar 20 kg / 45 lb) ----
const PLATE_SETS = {
  kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] },
  lb: { bar: 45, plates: [45, 25, 10, 5, 2.5] },
};
// Which exercises load plates: 'barbell' (bar 20 kg / 45 lb), 'machine'
// (plate-loaded, no bar — the entered weight IS the plates), or null
// (dumbbells, cables, stack machines, bodyweight — no calculator).
// Names are canonical Polish; unknown custom names default to barbell.
export function plateModeForExercise(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  if (n.includes('hantl')) return null;
  if (/(pompki|podciąganie|dipsy|poręczach|plank|deska|wznosy nóg|kółko|brzuszki|spięcia brzucha na ławce)/.test(n)) return null;
  if (/(hammer|leg press|suwnica|hack|t-bar)/.test(n)) return 'machine';
  if (n.includes('sztang')) return 'barbell';
  if (/(wyciąg|bramie|face pull|linką|allahy|narciarz|ściąganie|przyciąganie)/.test(n)) return null;
  if (/(maszyna|butterfly|chest press|shoulder press|modlitewnik)/.test(n)) return null;
  if (/(martwy ciąg|przysiad|wyciskanie|wiosłowanie|szrugsy|hip thrust)/.test(n)) return 'barbell';
  if (/(uginanie ramion|uginanie nóg|prostowanie nóg|odwodzenie|łydk|wspięcia|rozpiętki|wznosy)/.test(n)) return null;
  return 'barbell';
}
export function platesForWeight(total, unit = 'kg', mode = 'barbell') {
  const set = PLATE_SETS[unit] || PLATE_SETS.kg;
  const bar = mode === 'machine' ? 0 : set.bar;
  const plates = set.plates;
  const value = Number(total) || 0;
  if (value < bar) return { bar, perSide: [], remainder: 0, belowBar: true, exact: false };
  let side = Math.round(((value - bar) / 2) * 100) / 100;
  const perSide = [];
  for (const plate of plates) {
    const count = Math.floor((side + 1e-9) / plate);
    if (count > 0) {
      perSide.push({ plate, count });
      side = Math.round((side - count * plate) * 100) / 100;
    }
  }
  return { bar, perSide, remainder: side, belowBar: false, exact: side <= 0.001 };
}

// ---- Personal records (history is newest-first; active session is not in it) ----
export function exerciseRecord(history, exerciseName) {
  const wanted = String(exerciseName || '').trim().toLowerCase();
  const best = { weight: 0, reps: 0, seconds: 0, hasHistory: false };
  for (const session of history || []) {
    for (const ex of session.exercises || []) {
      if (!ex.name || ex.name.trim().toLowerCase() !== wanted) continue;
      for (const set of ex.sets || []) {
        best.hasHistory = true;
        const reps = Number(set.reps);
        if (set.measurement === 'seconds') {
          if (!isNaN(reps) && reps > best.seconds) best.seconds = reps;
        } else {
          if (Number(set.weight) > best.weight) best.weight = Number(set.weight);
          if (!isNaN(reps) && reps > best.reps) best.reps = reps;
        }
      }
    }
  }
  return best;
}
export function isPersonalRecord(set, exercise, history) {
  const best = exerciseRecord(history, exercise.name);
  if (!best.hasHistory) return false;
  if (set.measurement === 'seconds') return Number(set.reps) > best.seconds;
  const weighted = set.hasWeight ?? (!isBodyweightExercise(exercise) || Number(set.weight) > 0);
  if (weighted && Number(set.weight) > 0) return Number(set.weight) > best.weight;
  return Number(set.reps) > best.reps;
}

// ---- Streak: consecutive weeks with at least one workout ----
export function weekStreak(history, currentWeek) {
  const weeks = new Set((history || []).map(s => Number(s.week)));
  let week = Number(currentWeek) || 1;
  // The current week may still be in progress; the streak survives until it ends.
  if (!weeks.has(week)) week -= 1;
  let streak = 0;
  while (weeks.has(week)) {
    streak += 1;
    week -= 1;
  }
  return streak;
}

// ---- Achievements ----
export const ACHIEVEMENTS = [
  { id: 'first', icon: '🎯', type: 'workouts', target: 1 },
  { id: 'w10', icon: '💪', type: 'workouts', target: 10 },
  { id: 'w25', icon: '🏋️', type: 'workouts', target: 25 },
  { id: 'w50', icon: '🔥', type: 'workouts', target: 50 },
  { id: 'w100', icon: '💯', type: 'workouts', target: 100 },
  { id: 'w200', icon: '👑', type: 'workouts', target: 200 },
  { id: 'streak4', icon: '📅', type: 'streak', target: 4 },
  { id: 'streak12', icon: '🗓️', type: 'streak', target: 12 },
  { id: 'vol10k', icon: '🏗️', type: 'volume', target: 10000 },
  { id: 'vol50k', icon: '🚀', type: 'volume', target: 50000 },
  { id: 'pr1', icon: '🏆', type: 'pr', target: 1 },
  { id: 'pr10', icon: '⭐', type: 'pr', target: 10 },
];
export function achievementsState(history, settings) {
  const workouts = Number.isSafeInteger(settings?.completedWorkoutCount) && settings.completedWorkoutCount >= 0
    ? settings.completedWorkoutCount
    : (history || []).length;
  const values = {
    workouts,
    streak: weekStreak(history, settings?.currentWeek),
    volume: (history || []).reduce((sum, s) => sum + (Number(s.totalVolume) || 0), 0),
    pr: Number(settings?.prCount) || 0,
  };
  return ACHIEVEMENTS.map(a => ({ ...a, value: values[a.type], earned: values[a.type] >= a.target }));
}

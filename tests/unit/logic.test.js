import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN, EXERCISE_CATEGORIES, EXERCISE_DATABASE, PLAN_TEMPLATES } from '../../src/data.js';
import { KEYS } from '../../src/storage.js';
import * as logic from '../../src/logic.js';

const session = (week, workoutId, date, exercises) => ({
  sessionId: `s_${week}_${workoutId}_${date}`,
  workoutId,
  workoutName: `TRENING ${workoutId}`,
  week,
  date,
  exercises,
});

const sets = (...pairs) => pairs.map(([weight, reps]) => ({ weight, reps }));

describe('legacy storage keys', () => {
  it('keeps the exact keys used by the legacy app so saved data carries over', () => {
    expect(KEYS).toEqual({
      plan: 'trening2026_plan_v1',
      savedPlans: 'trening2026_saved_plans_v1',
      history: 'trening2026_history_v1',
      settings: 'trening2026_settings_v1',
      active: 'trening2026_active_session_v1',
      tutorialDone: 'trening2026_tutorial_done_v1',
      notifPromptDone: 'trening2026_notif_prompt_done_v1',
    });
  });
});

describe('default plan (port of legacy DEFAULT_PLAN)', () => {
  it('has workouts A, B and C with 7 exercises each', () => {
    expect(Object.keys(DEFAULT_PLAN)).toEqual(['A', 'B', 'C']);
    expect(DEFAULT_PLAN.A.exercises).toHaveLength(7);
    expect(DEFAULT_PLAN.B.exercises).toHaveLength(7);
    expect(DEFAULT_PLAN.C.exercises).toHaveLength(7);
  });

  it('uses the legacy ids and names', () => {
    expect(DEFAULT_PLAN.A.name).toBe('TRENING A');
    expect(DEFAULT_PLAN.A.exercises[0]).toMatchObject({ id: 'ex_a_1', name: 'Przysiad z sztangą na plecach', sets: 3, repsMin: 3, repsMax: 5, tempo: '2010', progressionStep: 2.5, restSeconds: 180 });
    expect(DEFAULT_PLAN.B.exercises[1]).toMatchObject({ id: 'ex_b_2', name: 'Leg press', progressionStep: 5, restSeconds: 120 });
    expect(DEFAULT_PLAN.C.exercises[6]).toMatchObject({ id: 'ex_c_7', repsMin: 8, repsMax: 12 });
  });

  it('shows 8–12 for built-in leg raises while preserving old saved MAX records', () => {
    for (const id of ['A', 'C']) expect(DEFAULT_PLAN[id].exercises.find(e => e.name === 'Wznosy nóg do klatki')).toMatchObject({ repsMin: 8, repsMax: 12 });
    const raises = PLAN_TEMPLATES.flatMap(t => Object.values(t.workouts).flatMap(w => w.exercises)).filter(e => e.name === 'Wznosy nóg w zwisie na drążku');
    expect(raises.length).toBeGreaterThan(0);
    for (const item of raises) expect(item).toMatchObject({ repsMin: 8, repsMax: 12 });
    for (const name of ['Wznosy nóg do klatki', 'Wznosy nóg w zwisie na drążku']) {
      const old = { name, repsMin: 10, repsMax: 'MAX' };
      expect(logic.repsDisplay(old)).toBe('8–12');
      expect(logic.repButtonValues(old)).toEqual([8, 9, 10, 11, 12]);
      expect(old).toEqual({ name, repsMin: 10, repsMax: 'MAX' });
      expect(logic.repsDisplay({ name, repsMin: 15, repsMax: 'MAX' })).toBe('15+ MAX');
    }
  });

  it('marks only zero-step exercises as manual progression', () => {
    const manual = Object.values(DEFAULT_PLAN).flatMap(w => w.exercises).filter(e => e.progressionType === 'manual');
    expect(manual.map(e => e.name)).toEqual(['Wznosy nóg do klatki', 'Wznosy nóg do klatki']);
    expect(manual.every(e => e.progressionStep === 0)).toBe(true);
  });
});

describe('exercise database', () => {
  it('has the six legacy categories and unique names', () => {
    expect(EXERCISE_CATEGORIES.map(([category]) => category)).toEqual([
      'Nogi i Pośladki',
      'Klatka Piersiowa',
      'Plecy',
      'Barki',
      'Ramiona (Biceps & Triceps)',
      'Brzuch & Core',
    ]);
    const names = EXERCISE_DATABASE.map(e => e.name);
    expect(new Set(names).size).toBe(names.length);
    expect(EXERCISE_DATABASE).toHaveLength(62);
  });
});

describe('formatting helpers', () => {
  it('formats weights with a decimal comma, like the legacy app', () => {
    expect(logic.formatWeightDisplay(2.5)).toBe('2,5');
    expect(logic.formatWeightDisplay(100)).toBe('100');
    expect(logic.formatWeightDisplay(undefined)).toBe('0');
    expect(logic.formatWeightDisplay('abc')).toBe('0');
  });

  it('parses typed weights with a comma or a dot, and falls back to 0', () => {
    expect(logic.parseWeightInput('2,5')).toBe(2.5);
    expect(logic.parseWeightInput('2.5')).toBe(2.5);
    expect(logic.parseWeightInput('')).toBe(0);
    expect(logic.parseWeightInput('abc')).toBe(0);
    expect(logic.parseWeightInput('-3')).toBe(-3);
  });

  it('formats timer seconds as m:ss', () => {
    expect(logic.formatTime(180)).toBe('3:00');
    expect(logic.formatTime(65)).toBe('1:05');
    expect(logic.formatTime(0)).toBe('0:00');
  });

  it('shows rep ranges with an en dash and MAX as 10+ MAX', () => {
    expect(logic.repsDisplay({ repsMin: 8, repsMax: 12 })).toBe('8–12');
    expect(logic.repsDisplay({ repsMin: 10, repsMax: 'MAX' })).toBe('10+ MAX');
    expect(logic.repsDisplay({ repsMin: 5, repsMax: 5 })).toBe('5');
  });

  it('planRepsDisplay shows fixed reps as the button range (5 -> 3–5)', () => {
    expect(logic.planRepsDisplay({ name: 'Przysiad', repsMin: 5, repsMax: 5 })).toBe('3–5');
    expect(logic.planRepsDisplay({ name: 'Przysiad', repsMin: 8, repsMax: 12 })).toBe('8–12');
    expect(logic.planRepsDisplay({ name: 'Przysiad', repsMin: 10, repsMax: 'MAX' })).toBe('10+ MAX');
    expect(logic.planRepsDisplay({ name: 'Plank (deska klasyczna)', repsMin: 45, repsMax: 45 })).toBe('45');
    expect(logic.planRepsDisplay({ name: 'Przysiad', repsMin: 2, repsMax: 2 })).toBe('1–2');
    expect(logic.planRepsDisplay({ name: 'Przysiad', repsMin: 1, repsMax: 1 })).toBe('1');
  });
});

describe('repButtonValues', () => {
  it('lists every rep count for ranges up to 8 values wide', () => {
    expect(logic.repButtonValues({ repsMin: 3, repsMax: 5 })).toEqual([3, 4, 5]);
    expect(logic.repButtonValues({ repsMin: 8, repsMax: 12 })).toEqual([8, 9, 10, 11, 12]);
  });

  it('steps by 2 for wider ranges', () => {
    expect(logic.repButtonValues({ repsMin: 5, repsMax: 20 })).toEqual([5, 7, 9, 11, 13, 15, 17, 19]);
  });

  it('offers a single MAX button for open-ended sets', () => {
    expect(logic.repButtonValues({ repsMin: 10, repsMax: 'MAX' })).toEqual(['MAX']);
  });

  it('adds buttons below the target for a fixed rep count (5-5)', () => {
    expect(logic.repButtonValues({ repsMin: 5, repsMax: 5 })).toEqual([3, 4, 5]);
    expect(logic.repButtonValues({ repsMin: 2, repsMax: 2 })).toEqual([1, 2]);
  });

  it('falls back to 6/8/10/12 when the minimum is not a number', () => {
    expect(logic.repButtonValues({ repsMin: 'x', repsMax: 12 })).toEqual([6, 8, 10, 12]);
  });
});

describe('calculateProgression', () => {
  const def = { name: 'Przysiad z sztangą na plecach', sets: 3, repsMin: 3, repsMax: 5, progressionType: 'top_all_sets', progressionStep: 2.5 };

  it('has no suggestion without history', () => {
    expect(logic.calculateProgression([], def)).toEqual({
      hasHistory: false,
      suggestedWeight: 0,
      isProgression: false,
      progressionBadgeText: '',
      lastSummaryText: 'BRAK POPRZEDNIEGO WYNIKU',
      lastDateText: '',
    });
  });

  it('adds the step when every set reached the top of the range', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: def.name, sets: sets([100, 5], [100, 5], [100, 5]) }])];
    const result = logic.calculateProgression(history, def);
    expect(result.isProgression).toBe(true);
    expect(result.suggestedWeight).toBe(102.5);
    expect(result.progressionBadgeText).toBe('PROGRES +2,5 kg');
    expect(result.lastSummaryText).toBe('100 kg • 5 / 5 / 5');
  });

  it('keeps the same weight when one set fell short', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: def.name, sets: sets([100, 5], [100, 4], [100, 5]) }])];
    const result = logic.calculateProgression(history, def);
    expect(result.isProgression).toBe(false);
    expect(result.suggestedWeight).toBe(100);
  });

  it('needs all planned sets for top_all_sets', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: def.name, sets: sets([100, 5], [100, 5]) }])];
    expect(logic.calculateProgression(history, def).isProgression).toBe(false);
  });

  it('only checks the first set for top_first_set', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: def.name, sets: sets([100, 5], [100, 4], [100, 4]) }])];
    const result = logic.calculateProgression(history, { ...def, progressionType: 'top_first_set' });
    expect(result.isProgression).toBe(true);
    expect(result.suggestedWeight).toBe(102.5);
  });

  it('never progresses manual exercises', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: def.name, sets: sets([100, 5], [100, 5], [100, 5]) }])];
    expect(logic.calculateProgression(history, { ...def, progressionType: 'manual' }).isProgression).toBe(false);
  });

  it('shows mixed weights per set, like the legacy summary', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: def.name, sets: sets([100, 8], [90, 8]) }])];
    expect(logic.calculateProgression(history, def).lastSummaryText).toBe('100kg × 8 / 90kg × 8');
  });

  it('matches exercise names ignoring case and surrounding spaces', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: '  PRZYSIAD Z SZTANGĄ NA PLECACH ', sets: sets([60, 4]) }])];
    expect(logic.calculateProgression(history, def).lastWeight).toBe(60);
  });
});

describe('createSessionExercises', () => {
  it('pre-fills weights from history and starts every set list empty', () => {
    const history = [session(1, 'A', '2026-01-05T10:00:00Z', [{ name: 'Przysiad z sztangą na plecach', sets: sets([100, 5], [100, 5], [100, 5]) }])];
    const exercises = logic.createSessionExercises(DEFAULT_PLAN.A, history);
    expect(exercises).toHaveLength(7);
    expect(exercises[0]).toMatchObject({ name: 'Przysiad z sztangą na plecach', setsTarget: 3, currentWeight: 102.5, isProgressionHit: true, completedSets: [] });
    expect(exercises[1]).toMatchObject({ currentWeight: 0, suggestedWeight: 0, lastSummary: 'BRAK POPRZEDNIEGO WYNIKU', isProgressionHit: false });
  });
});

describe('week progression', () => {
  it('advances to the next week once A, B and C are all done', () => {
    const history = [session(1, 'A', 'd1', []), session(1, 'B', 'd2', []), session(1, 'C', 'd3', [])];
    const result = logic.applyWeekProgress(history, { currentWeek: 1, selectedStartWorkoutId: 'C' });
    expect(result.advanced).toBe(true);
    expect(result.settings).toMatchObject({ currentWeek: 2, selectedStartWorkoutId: 'A' });
    expect(result.weekProg).toEqual({ advanced: true, newWeek: 2, previousWeek: 1 });
  });

  it('stays on the same week while a workout is still missing', () => {
    const settings = { currentWeek: 1, selectedStartWorkoutId: 'C' };
    const result = logic.applyWeekProgress([session(1, 'A', 'd1', []), session(1, 'B', 'd2', [])], settings);
    expect(result.advanced).toBe(false);
    expect(result.settings).toBe(settings);
  });

  it('does not advance after repeated sessions when another planned day is missing', () => {
    const history = [session(1, 'A', 'd1', []), session(1, 'A', 'd2', []), session(1, 'A', 'd3', [])];
    expect(logic.applyWeekProgress(history, { currentWeek: 1 }).settings.currentWeek).toBe(1);
  });

  it('suggests the next missing workout after finishing one', () => {
    const history = [session(1, 'A', 'd1', [])];
    const result = logic.settingsAfterFinish(history, { currentWeek: 1 }, 'A');
    expect(result.settings.selectedStartWorkoutId).toBe('B');
    expect(result.weekProg.advanced).toBe(false);
  });

  it('cycles A to B to C when the week is complete but not advanced', () => {
    expect(logic.nextWorkoutAfter('A')).toBe('B');
    expect(logic.nextWorkoutAfter('B')).toBe('C');
    expect(logic.nextWorkoutAfter('C')).toBe('A');
  });

  it('reports remaining workouts for a week', () => {
    expect(logic.remainingWorkoutsThisWeek([session(2, 'B', 'd', [])], 2)).toEqual(['A', 'C']);
    expect(logic.remainingWorkoutsThisWeek([], undefined)).toEqual(['A', 'B', 'C']);
  });

  it('heals a stale suggestion that points at a workout already done this week', () => {
    const history = [session(2, 'A', 'd', [])];
    const settings = { currentWeek: 2, selectedStartWorkoutId: 'A' };
    expect(logic.healSuggestedWorkout(history, settings).selectedStartWorkoutId).toBe('B');
  });

  it('keeps a valid suggestion and an empty week untouched at startup', () => {
    const history = [session(2, 'A', 'd', [])];
    expect(logic.healSuggestedWorkout(history, { currentWeek: 2, selectedStartWorkoutId: 'B' }).selectedStartWorkoutId).toBe('B');
    expect(logic.healSuggestedWorkout(history, { currentWeek: 3, selectedStartWorkoutId: 'A' }).selectedStartWorkoutId).toBe('A');
    // Pusty tydzień: nic nie przerobione, każdy wybór jest poprawny.
    expect(logic.healSuggestedWorkout([], { currentWeek: 2, selectedStartWorkoutId: 'A' }).selectedStartWorkoutId).toBe('A');
  });

  it('keeps progress for each plan separate while retaining legacy records for their original plan', () => {
    const plan = logic.emptyPlan(4);
    const history = [
      ...['A', 'B', 'C'].map(id => ({ ...session(1, id, 'old', []), planId: 'old-plan' })),
      { ...session(1, 'D', 'new', []), planId: 'new-plan' },
      session(1, 'B', 'legacy', []),
    ];
    const settings = { currentWeek: 1, activePlanId: 'new-plan', legacyProgressPlanId: 'old-plan' };
    expect(logic.applyWeekProgress(history, settings, plan).advanced).toBe(false);
    expect(logic.remainingWorkoutsThisWeek(history, 1, plan, settings)).toEqual(['A', 'B', 'C']);
    expect(logic.remainingWorkoutsThisWeek(history, 1, plan, { ...settings, activePlanId: 'old-plan' })).toEqual(['D']);
  });

  it('recognizes a legacy history record with only a workout name', () => {
    expect(logic.matchesWorkout({ workoutName: 'TRENING A' }, 'A')).toBe(true);
    expect(logic.matchesWorkout({ workoutName: 'TRENING AB' }, 'A')).toBe(false);
  });

  it('handles every unique day of a four- and five-day plan in any order', () => {
    const fourDays = logic.emptyPlan(4);
    const fiveDays = logic.emptyPlan(5);
    const fourHistory = ['D', 'B', 'A', 'C'].map((id, index) => session(1, id, `d${index}`, []));
    const fiveHistory = ['E', 'C', 'A', 'D', 'B'].map((id, index) => session(1, id, `d${index}`, []));
    expect(logic.workoutIds(fourDays)).toEqual(['A', 'B', 'C', 'D']);
    expect(logic.remainingWorkoutsThisWeek(fourHistory.slice(0, 3), 1, fourDays)).toEqual(['C']);
    expect(logic.applyWeekProgress(fourHistory, { currentWeek: 1 }, fourDays).settings.currentWeek).toBe(2);
    expect(logic.applyWeekProgress(fiveHistory, { currentWeek: 1 }, fiveDays).settings.currentWeek).toBe(2);
  });

  it('supports a two-day plan', () => {
    const twoDays = logic.emptyPlan(2);
    expect(logic.workoutIds(twoDays)).toEqual(['A', 'B']);
    const history = ['A', 'B'].map((id, index) => session(1, id, `d${index}`, []));
    expect(logic.remainingWorkoutsThisWeek(history.slice(0, 1), 1, twoDays)).toEqual(['B']);
    expect(logic.applyWeekProgress(history, { currentWeek: 1 }, twoDays).settings.currentWeek).toBe(2);
  });
});

describe('buildSessionRecord', () => {
  it('sums volume from numeric reps only and rounds it', () => {
    const built = logic.buildSessionRecord(
      {
        sessionId: 's1',
        workoutId: 'A',
        workoutName: 'TRENING A',
        week: 1,
        exercises: [
          { id: 'ex_a_1', name: 'X', setsTarget: 3, tempo: '2010', completedSets: sets([100, 5], [100, 'MAX']) },
          { id: 'ex_a_2', name: 'Y', setsTarget: 2, tempo: '2010', completedSets: sets([2.5, 3]) },
        ],
      },
      '2026-01-01T00:00:00.000Z',
    );
    expect(built.totalSets).toBe(3);
    expect(built.volume).toBe(508);
    expect(built.record).toMatchObject({ sessionId: 's1', totalSets: 3, totalVolume: 508, date: '2026-01-01T00:00:00.000Z' });
    expect(built.record.exercises[0]).toEqual({ id: 'ex_a_1', name: 'X', targetSets: 3, tempo: '2010', sets: sets([100, 5], [100, 'MAX']) });
    expect(built.record.exercises[1].sets).toEqual(sets([2.5, 3]));
  });

  it('keeps exercises with no completed sets in the record, as legacy does', () => {
    const built = logic.buildSessionRecord({ sessionId: 's', workoutId: 'B', workoutName: 'TRENING B', week: 1, exercises: [{ id: 'e', name: 'N', setsTarget: 2, tempo: '2010', completedSets: [] }] }, 'd');
    expect(built.record.exercises).toEqual([{ id: 'e', name: 'N', targetSets: 2, tempo: '2010', sets: [] }]);
    expect(built.volume).toBe(0);
  });
});

describe('history filters and lists', () => {
  const history = [
    session(1, 'A', 'd1', [{ name: 'Przysiad z sztangą na plecach', sets: sets([100, 5]) }]),
    session(2, 'B', 'd2', [{ name: 'Leg press', sets: sets([120, 10]) }]),
    session(2, 'C', 'd3', [{ name: 'Przysiad z sztangą na plecach', sets: sets([80, 8]) }]),
  ];

  it('filters by workout and week', () => {
    expect(logic.filterHistory(history, 'A', 'all').map(s => s.workoutId)).toEqual(['A']);
    expect(logic.filterHistory(history, 'all', 2).map(s => s.workoutId)).toEqual(['B', 'C']);
    expect(logic.filterHistory(history, 'B', 2).map(s => s.workoutId)).toEqual(['B']);
  });

  it('lists week options for the chosen workout, sorted', () => {
    expect(logic.weekOptions(history, 'all')).toEqual([1, 2]);
    expect(logic.weekOptions(history, 'A')).toEqual([1]);
  });

  it('lists exercise names from history and the plan, sorted and unique', () => {
    const names = logic.exerciseNames(history, DEFAULT_PLAN);
    expect(names.filter(n => n === 'Przysiad z sztangą na plecach')).toHaveLength(1);
    expect(names).toContain('Leg press');
    expect([...names].sort()).toEqual(names);
  });

  it('scopes exercise names to the selected workout pill', () => {
    // 'all' keeps both history names and the full plan definition.
    const all = logic.exerciseNamesForWorkout(history, DEFAULT_PLAN, 'all');
    expect(all).toContain('Leg press');
    expect(all).toContain('Przysiad z sztangą na plecach');

    // Workout A: exercises of A (plan + history of A), nothing from other workouts.
    const a = logic.exerciseNamesForWorkout(history, DEFAULT_PLAN, 'A');
    expect(a).toContain('Przysiad z sztangą na plecach');
    DEFAULT_PLAN.A.exercises.forEach(e => expect(a).toContain(e.name));
    expect(a).not.toContain('Leg press');

    // Workout B: plan definition of B plus history of B, no exercises of A.
    const b = logic.exerciseNamesForWorkout(history, DEFAULT_PLAN, 'B');
    expect(b).toContain('Leg press');
    DEFAULT_PLAN.B.exercises.forEach(e => expect(b).toContain(e.name));
    expect(b).not.toContain('Przysiad z sztangą na plecach');
  });

  it('finds an exercise in each session regardless of case', () => {
    const entries = logic.exerciseEntries(history, '  przysiad z SZTANGĄ na plecach ');
    expect(entries.map(e => e.sets)).toEqual([sets([100, 5]), sets([80, 8])]);
  });
});

describe('plan helpers', () => {
  it('updates the saved entry that matches the active plan', () => {
    const saved = [{ id: 'plan_default', name: 'Mój', workouts: {}, updatedAt: 'old' }];
    const next = logic.upsertCurrentPlan(saved, { activePlanId: 'plan_default', activePlanName: 'Mój' }, DEFAULT_PLAN, 'now');
    expect(next).toHaveLength(1);
    expect(next[0].updatedAt).toBe('now');
    expect(next[0].workouts.A.exercises).toHaveLength(7);
  });

  it('adds an entry when the active plan is not saved yet', () => {
    const next = logic.upsertCurrentPlan([], { activePlanId: 'plan_x', activePlanName: 'Nowy' }, DEFAULT_PLAN, 'now');
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ id: 'plan_x', name: 'Nowy', createdAt: 'now' });
  });

  it('builds an empty three-workout plan and counts exercises', () => {
    expect(logic.planCounts(logic.emptyPlan())).toEqual([0, 0, 0]);
    expect(logic.planCounts(DEFAULT_PLAN)).toEqual([7, 7, 7]);
  });

  it('creates empty plans with four or five editable workout days', () => {
    expect(logic.workoutIds(logic.emptyPlan(4))).toEqual(['A', 'B', 'C', 'D']);
    expect(logic.planCounts(logic.emptyPlan(5))).toEqual([0, 0, 0, 0, 0]);
  });

  it('ships six editable gym templates with complete exercise parameters', () => {
    expect(PLAN_TEMPLATES).toHaveLength(6);
    expect(PLAN_TEMPLATES.map(template => template.daysPerWeek)).toEqual([3, 3, 4, 4, 5, 5]);
    for (const template of PLAN_TEMPLATES) {
      expect(logic.workoutIds(template.workouts)).toHaveLength(template.daysPerWeek);
      Object.values(template.workouts).flatMap(workout => workout.exercises).forEach(exercise => {
        expect(exercise).toMatchObject({ id: expect.any(String), name: expect.any(String), sets: expect.any(Number), tempo: expect.any(String), restSeconds: expect.any(Number), progressionType: expect.any(String) });
      });
    }
  });

  it('validates the exercise form like the legacy modal', () => {
    const base = { name: ' Wyciskanie ', sets: '3', repsMin: '8', repsMax: 'max', tempo: ' ', step: '1,25', rest: '120', progressionType: 'manual' };
    expect(logic.exerciseFromForm({ ...base, name: '  ' }, null, 1).error).toBe('Podaj nazwę ćwiczenia');
    expect(logic.exerciseFromForm({ ...base, sets: '0' }, null, 1).error).toBe('Podaj prawidłową liczbę serii');
    expect(logic.exerciseFromForm(base, 'ex_old', 1).exercise).toEqual({
      id: 'ex_old',
      name: 'Wyciskanie',
      sets: 3,
      repsMin: 8,
      repsMax: 'MAX',
      tempo: '2010',
      progressionStep: 1.25,
      restSeconds: 120,
      progressionType: 'manual',
    });
  });

  it('falls back to legacy defaults for bad numbers and creates ids from the time', () => {
    const { exercise } = logic.exerciseFromForm({ name: 'A', sets: '2', repsMin: 'x', repsMax: '12', tempo: '2111', step: '', rest: 'y', progressionType: 'top_all_sets' }, null, 42);
    expect(exercise).toMatchObject({ id: 'ex_42', repsMin: 8, progressionStep: 0, restSeconds: 90 });
  });

  it('turns an unreadable step into 0, as the legacy parser does (the 2.5 fallback is never reached)', () => {
    const { exercise } = logic.exerciseFromForm({ name: 'A', sets: '2', repsMin: '8', repsMax: '12', tempo: '2010', step: 'x', rest: '60', progressionType: 'manual' }, null, 1);
    expect(exercise.progressionStep).toBe(0);
  });
});

describe('buildShareText', () => {
  const record = {
    workoutId: 'A',
    workoutName: 'TRENING A',
    week: 3,
    date: '2026-03-08T10:00:00.000Z',
    totalSets: 3,
    totalVolume: 999,
    exercises: [
      { name: 'Przysiad z sztangą na plecach', sets: [{ weight: 100, reps: 5 }, { weight: 90, reps: 8 }] },
      { name: 'Plank (deska klasyczna)', sets: [{ weight: 0, reps: 60, measurement: 'seconds' }] },
    ],
  };

  it('buduje polskie podsumowanie z nagłówkiem, statystykami, seriami i stopką', () => {
    const text = logic.buildShareText(record, 'pl', 'kg');
    expect(text).toContain('TRENING A');
    expect(text).toContain('Tydzień 3');
    expect(text).toContain('Serie: 3');
    expect(text).toContain('999 kg');
    expect(text).toContain('Przysiad z sztangą na plecach');
    expect(text).toContain('100 kg × 5');
    expect(text).toContain('60 s');
    expect(text).toContain('Zapisane w Trecord');
  });

  it('wybiera najcięższą serię ćwiczenia (nie pierwszą)', () => {
    const text = logic.buildShareText(record, 'pl', 'kg');
    expect(text).toContain('100 kg × 5');
    expect(text).not.toContain('90 kg');
  });

  it('liczy objętość w funtach i pisze po angielsku', () => {
    const text = logic.buildShareText(record, 'en', 'lb');
    expect(text).toContain('Week 3');
    expect(text).toContain('lb');
    expect(text).toContain('Your progress, your pace.');
  });

  it('pomija ćwiczenia bez zapisanych serii', () => {
    const text = logic.buildShareText({ ...record, exercises: [{ name: 'Pompki', sets: [] }] }, 'pl', 'kg');
    expect(text).not.toContain('Pompki');
    expect(text).toContain('Tydzień 3');
  });
});

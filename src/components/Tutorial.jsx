import { useEffect, useState } from 'react';
import { useT } from '../i18n.jsx';

// Onboarding tutorial: dims the screen and spotlights one element per step,
// with a tooltip, Skip/Back/Next buttons. Steps without a target (welcome,
// finish) show a centered tooltip over a plain dim layer.
//
// Each step: { tab?: 'start'|'workout'|'plan'|'history'|'settings',
//              target?: CSS selector, title, text }.
export function tutorialSteps(t) {
  return [
    { title: t('tutorial.welcomeTitle'), text: t('tutorial.welcomeText') },
    { tab: 'start', target: '#nav-start', title: t('tutorial.startTitle'), text: t('tutorial.startText') },
    { tab: 'workout', target: '#nav-workout', title: t('tutorial.workoutTitle'), text: t('tutorial.workoutText') },
    { tab: 'plan', target: '#nav-plan', title: t('tutorial.planTitle'), text: t('tutorial.planText') },
    { tab: 'plan', target: '#planAddExerciseBtn', title: t('tutorial.planAddTitle'), text: t('tutorial.planAddText') },
    { tab: 'plan', target: '#planSavedPlansBtn', title: t('tutorial.plansTitle'), text: t('tutorial.plansText') },
    { tab: 'history', target: '#nav-history', title: t('tutorial.historyTitle'), text: t('tutorial.historyText') },
    { tab: 'settings', target: '#settings-collapse-backup', title: t('tutorial.backupTitle'), text: t('tutorial.backupText') },
    { tab: 'settings', target: '#settings-collapse-data', title: t('tutorial.driveTitle'), text: t('tutorial.driveText') },
    { tab: 'start', target: '#startContactCard', title: t('tutorial.contactTitle'), text: t('tutorial.contactText') },
    { title: t('tutorial.endTitle'), text: t('tutorial.endText') },
  ];
}

const PAD = 6;
const TIP_WIDTH = 340;

function measure(selector) {
  if (!selector) return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  // The target can sit below the fold — scroll it into view first,
  // otherwise the spotlight would be drawn outside the visible area.
  // Some older browsers reject options — fall back to a plain scroll.
  try {
    el.scrollIntoView({ block: 'center' });
  } catch {
    el.scrollIntoView();
  }
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

export function Tutorial({ steps, onGoTab, onDone, onSkip }) {
  const { t } = useT();
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const step = steps[index];
  const last = index === steps.length - 1;

  // Switch the tab first, then measure the target once it is rendered.
  useEffect(() => {
    if (step.tab) onGoTab(step.tab);
  }, [index]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    let retryTimer = null;
    const update = () => {
      if (cancelled) return;
      setRect(measure(step.target));
    };
    // Phone renders can take longer than one frame after a tab switch,
    // so keep polling briefly until the target element appears.
    const tryMeasure = () => {
      if (cancelled) return;
      const found = measure(step.target);
      if (found || !step.target) {
        setRect(found);
        return;
      }
      attempts += 1;
      if (attempts <= 20) {
        retryTimer = setTimeout(tryMeasure, 100);
      } else {
        setRect(null);
      }
    };
    const frame = requestAnimationFrame(tryMeasure);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      if (retryTimer) clearTimeout(retryTimer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [index, step.target]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 375;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 667;
  const tipWidth = Math.min(TIP_WIDTH, vw - 32);

  let tipStyle = { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };
  if (rect) {
    const below = rect.top + rect.height / 2 < vh / 2;
    const tipHeight = 210; // estimated, clamped afterwards
    const top = below
      ? Math.min(rect.top + rect.height + PAD + 12, vh - tipHeight - 16)
      : Math.max(rect.top - tipHeight - PAD - 12, 16);
    const left = Math.min(Math.max(rect.left + rect.width / 2 - tipWidth / 2, 16), vw - tipWidth - 16);
    tipStyle = { top, left, transform: 'none' };
  }

  return (
    <div className="tutorial-overlay" role="dialog" aria-label={step.title}>
      {rect && (
        <div
          className="tutorial-spotlight"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + 2 * PAD,
            height: rect.height + 2 * PAD,
          }}
        />
      )}
      <div className="tutorial-tip" style={{ ...tipStyle, width: tipWidth }}>
        <div className="tutorial-tip-title">{step.title}</div>
        <p className="tutorial-tip-text">{step.text}</p>
        <div className="tutorial-tip-nav">
          <div className="tutorial-tip-counter">
            {t('tutorial.counter', { current: index + 1, total: steps.length })}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {!last && (
              <button type="button" className="btn btn-outline btn-mini" onClick={onSkip}>
                {t('tutorial.skip')}
              </button>
            )}
            {index > 0 && !last && (
              <button type="button" className="btn btn-outline btn-mini" onClick={() => setIndex(current => current - 1)}>
                {t('tutorial.back')}
              </button>
            )}
            {last ? (
              <button type="button" className="btn btn-gold btn-mini" style={{ flex: 1 }} onClick={onDone}>
                {t('tutorial.finishBtn')}
              </button>
            ) : index === 0 ? (
              <button type="button" className="btn btn-gold btn-mini" onClick={() => setIndex(current => current + 1)}>
                {t('tutorial.startBtn')}
              </button>
            ) : (
              <button type="button" className="btn btn-gold btn-mini" onClick={() => setIndex(current => current + 1)}>
                {t('tutorial.next')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

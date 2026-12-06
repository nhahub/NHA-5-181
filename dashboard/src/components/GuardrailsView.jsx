import { useEffect, useState } from 'react';
import { ShieldCheck, FlaskConical, Save, Check } from 'lucide-react';
import { saveSettings } from '../lib/simulatorEngine';

const FEATURE_LABELS = {
  payment_without_order: 'Payment without order',
  oversell: 'Oversell',
  duplicate_order: 'Duplicate order',
  cod_unremitted_cash: 'COD unremitted cash',
};

function Slider({ label, value, min, max, step = 1, unit, onChange }) {
  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-hull-400">{label}</span>
        <span className="font-mono text-hull-300">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 w-full accent-signal-mint"
      />
    </div>
  );
}

export default function GuardrailsView({ settings, onSaved }) {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setDraft({
      mode: settings.mode ?? 'dry_run',
      refund_auto_limit: settings.refund_auto_limit ?? 200,
      ai_min_confidence: settings.ai_min_confidence ?? 0.8,
      payment_grace_minutes: settings.payment_grace_minutes ?? 10,
      cod_confirm_minutes: settings.cod_confirm_minutes ?? 15,
      features: {
        payment_without_order: true,
        oversell: true,
        duplicate_order: true,
        cod_unremitted_cash: true,
        ...(settings.features ?? {}),
      },
    });
  }, [settings]);

  if (!draft) return <div className="p-6 text-hull-500">Loading settings…</div>;

  const isLive = draft.mode === 'live';

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    try {
      await saveSettings({
        mode: draft.mode,
        refund_auto_limit: draft.refund_auto_limit,
        ai_min_confidence: draft.ai_min_confidence,
        payment_grace_minutes: draft.payment_grace_minutes,
        cod_confirm_minutes: draft.cod_confirm_minutes,
        features: draft.features,
      });
      setSaved(true);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-6 my-6 max-w-3xl space-y-6">
      <div className="rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
        <div className="text-sm font-medium text-hull-400">Execution mode</div>
        <div className="mt-3 flex gap-3">
          <button
            onClick={() => setDraft({ ...draft, mode: 'dry_run' })}
            className={`flex flex-1 flex-col items-center gap-1 rounded-md border px-4 py-3 transition ${
              !isLive
                ? 'border-signal-azure/40 bg-signal-azure/10 text-signal-azure'
                : 'border-hull-700 text-hull-500 hover:text-hull-400'
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <FlaskConical size={16} /> Dry-run
            </span>
            <span className="text-xs opacity-80">Logs what would happen, touches nothing</span>
          </button>
          <button
            onClick={() => setDraft({ ...draft, mode: 'live' })}
            className={`flex flex-1 flex-col items-center gap-1 rounded-md border px-4 py-3 transition ${
              isLive
                ? 'border-signal-rose/40 bg-signal-rose/10 text-signal-rose'
                : 'border-hull-700 text-hull-500 hover:text-hull-400'
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ShieldCheck size={16} /> Live
            </span>
            <span className="text-xs opacity-80">Approved actions write to your store</span>
          </button>
        </div>
      </div>

      <div className="space-y-5 rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
        <div className="text-sm font-medium text-hull-400">Thresholds</div>
        <Slider
          label="Auto-refund limit"
          value={draft.refund_auto_limit}
          min={0}
          max={2000}
          step={50}
          unit=" EGP"
          onChange={(v) => setDraft({ ...draft, refund_auto_limit: v })}
        />
        <Slider
          label="Minimum AI confidence"
          value={Math.round(draft.ai_min_confidence * 100)}
          min={50}
          max={99}
          unit="%"
          onChange={(v) => setDraft({ ...draft, ai_min_confidence: v / 100 })}
        />
        <Slider
          label="Payment grace window"
          value={draft.payment_grace_minutes}
          min={0}
          max={30}
          unit=" min"
          onChange={(v) => setDraft({ ...draft, payment_grace_minutes: v })}
        />
        <Slider
          label="COD confirmation timeout"
          value={draft.cod_confirm_minutes}
          min={5}
          max={60}
          unit=" min"
          onChange={(v) => setDraft({ ...draft, cod_confirm_minutes: v })}
        />
      </div>

      <div className="rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
        <div className="text-sm font-medium text-hull-400">Exception feature switches</div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {Object.entries(FEATURE_LABELS).map(([key, label]) => {
            const on = !!draft.features[key];
            return (
              <button
                key={key}
                onClick={() =>
                  setDraft({ ...draft, features: { ...draft.features, [key]: !on } })
                }
                className={`flex items-center justify-between rounded-md border px-3 py-2 text-sm transition ${
                  on
                    ? 'border-signal-mint/30 bg-signal-mint/10 text-signal-mint'
                    : 'border-hull-700 text-hull-500'
                }`}
              >
                {label}
                <span
                  className={`h-4 w-8 rounded-full p-0.5 transition ${on ? 'bg-signal-mint/40' : 'bg-hull-700'}`}
                >
                  <span
                    className={`block h-3 w-3 rounded-full bg-hull-100 transition ${on ? 'translate-x-4' : ''}`}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 rounded-md bg-signal-mint/10 px-4 py-2 text-sm font-medium text-signal-mint ring-1 ring-signal-mint/30 hover:bg-signal-mint/20 disabled:opacity-50"
      >
        {saved ? <Check size={16} /> : <Save size={16} />}
        {saving ? 'Saving…' : saved ? 'Saved' : 'Save guardrails'}
      </button>
    </div>
  );
}

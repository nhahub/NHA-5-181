import { useCallback, useEffect, useState } from 'react';
import {
  Radar,
  ShieldQuestion,
  Package,
  FlaskConical,
  Truck,
  ShoppingBag,
  Shield,
  X,
  Radio,
} from 'lucide-react';
import { systemDb, storeDb, supabase, TENANT_ID } from './lib/supabase';
import { subscribeWebhookEvents, triggerDiscovery, triggerDailyDigest } from './lib/n8nClient';
import { localTriggerDailyDigest } from './lib/simulatorEngine';
import TopGuardrailBar from './components/TopGuardrailBar';
import KpiCards from './components/KpiCards';
import ExceptionsInsights from './components/ExceptionsInsights';
import ExceptionsTable from './components/ExceptionsTable';
import CaseDrawer from './components/CaseDrawer';
import GuardrailsView from './components/GuardrailsView';
import StoreMonitorView from './components/StoreMonitorView';
import SimulatorLabView from './components/SimulatorLabView';
import ProcurementView from './components/ProcurementView';
import ClientStorefrontView from './components/ClientStorefrontView';

const TABS = [
  { key: 'ops', label: 'Operations', icon: Radar },
  { key: 'guardrails', label: 'Guardrails', icon: ShieldQuestion },
  { key: 'store', label: 'Store monitor', icon: Package },
  { key: 'procurement', label: 'Procurement', icon: Truck },
  { key: 'lab', label: 'Simulator lab', icon: FlaskConical },
];

function getInitialRole() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('role') === 'client' ? 'client' : 'admin';
  } catch {
    return 'admin';
  }
}

function settingsRowsToObject(rows) {
  const out = {};
  for (const r of rows ?? []) out[r.key] = r.value;
  return out;
}

function fallbackKpis(exceptions) {
  const resolved = exceptions.filter((e) => e.status === 'resolved');
  const revenue = resolved
    .filter((e) => e.type === 'payment_without_order')
    .reduce((s, e) => s + Number(e.amount), 0);
  const losses = resolved
    .filter((e) => e.type === 'oversell' || e.type === 'duplicate_order')
    .reduce((s, e) => s + Number(e.amount), 0);
  const actionRequired = exceptions.filter(
    (e) => e.status === 'awaiting_approval' || e.status === 'needs_human'
  ).length;
  const autoResolved = resolved.filter((e) => e.decision !== 'human').length;
  return {
    revenue_recovered_egp: revenue,
    losses_prevented_egp: losses,
    action_required: actionRequired,
    auto_resolution_rate_pct: resolved.length ? Math.round((autoResolved / resolved.length) * 100) : null,
  };
}

export default function App() {
  const [role, setRole] = useState(getInitialRole);
  const [settings, setSettings] = useState(null);
  const [exceptions, setExceptions] = useState([]);
  const [kpis, setKpis] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [view, setView] = useState('ops');
  const [webhookToast, setWebhookToast] = useState(null);

  const fetchSettings = useCallback(async () => {
    const { data } = await systemDb().from('settings').select('*').eq('tenant_id', TENANT_ID);
    setSettings(settingsRowsToObject(data));
  }, []);

  const fetchExceptions = useCallback(async () => {
    const { data, error } = await systemDb()
      .from('exceptions')
      .select('*')
      .eq('tenant_id', TENANT_ID)
      .order('created_at', { ascending: false });
    if (error) setLoadError(error.message);
    else {
      setLoadError(null);
      setExceptions(data ?? []);
    }
  }, []);

  const fetchKpis = useCallback(async () => {
    const { data, error } = await systemDb()
      .from('dashboard_kpis')
      .select('*')
      .eq('tenant_id', TENANT_ID)
      .maybeSingle();
    if (error) setKpis(null); // view probably doesn't exist yet — table falls back
    else setKpis(data);
  }, []);

  useEffect(() => {
    fetchSettings();
    fetchExceptions();
    fetchKpis();

    const channel = supabase
      .channel('exceptiondesk-live-command-center')
      .on('postgres_changes', { event: '*', schema: 'system', table: 'exceptions' }, () => {
        fetchExceptions();
        fetchKpis();
      })
      .on('postgres_changes', { event: '*', schema: 'system', table: 'settings' }, fetchSettings)
      .subscribe();

    return () => channel.unsubscribe();
  }, [fetchSettings, fetchExceptions, fetchKpis]);

  useEffect(() => {
    return subscribeWebhookEvents((evt) => {
      setWebhookToast(evt);
    });
  }, []);

  function switchRole(nextRole) {
    setRole(nextRole);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('role', nextRole);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }
  }

  async function handleRunReconciliation() {
    setRefreshing(true);
    try {
      await triggerDiscovery({ tenant_id: TENANT_ID }, async () => {
        await systemDb()
          .rpc('run_discovery')
          .catch(() => {});
      });
      await fetchExceptions();
      await fetchKpis();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSendDailyDigest() {
    setSendingDigest(true);
    try {
      const { data: poData } = await storeDb().from('purchase_orders').select('status');
      const pos = poData ?? [];
      const openExceptions = exceptions.filter((e) => e.status !== 'resolved' && e.status !== 'rejected').length;
      const activePos = pos.filter((p) => p.status === 'draft' || p.status === 'sent').length;
      const disputedPos = pos.filter((p) => p.status === 'qty_mismatch' || p.status === 'disputed').length;

      const payload = {
        tenant_id: TENANT_ID,
        open_exceptions: openExceptions,
        active_purchase_orders: activePos,
        disputed_purchase_orders: disputedPos,
      };

      await triggerDailyDigest(payload, () =>
        localTriggerDailyDigest({ openExceptions, activePos, disputedPos })
      );
    } finally {
      setSendingDigest(false);
    }
  }

  const selected = exceptions.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="min-h-screen">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-hull-700 bg-hull-900/60 px-6 py-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              <span className="pulse-dot absolute inline-flex h-full w-full rounded-full bg-signal-mint opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-signal-mint" />
            </span>
            <h1 className="text-lg font-semibold text-hull-200">ExceptionDesk</h1>
          </div>
          <p className="mt-1 text-sm text-hull-500">
            {role === 'client' ? (
              <>
                Customer Storefront connected to the{' '}
                <code className="rounded bg-hull-800 px-1 py-0.5 text-hull-400">demo</code> store, live.
              </>
            ) : (
              <>
                Watching the <code className="rounded bg-hull-800 px-1 py-0.5 text-hull-400">demo</code> store for
                exceptions, live. Figures below come from seeded demo data.
              </>
            )}
          </p>
        </div>

        {/* Role Switcher Segmented Pill */}
        <div className="inline-flex rounded-lg border border-hull-700 bg-hull-950/70 p-1">
          <button
            type="button"
            onClick={() => switchRole('admin')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              role === 'admin'
                ? 'bg-hull-800 text-hull-100 shadow-sm ring-1 ring-hull-600'
                : 'text-hull-500 hover:text-hull-300'
            }`}
          >
            <Shield size={13} className={role === 'admin' ? 'text-signal-mint' : ''} />
            Admin Console
          </button>
          <button
            type="button"
            onClick={() => switchRole('client')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              role === 'client'
                ? 'bg-hull-800 text-hull-100 shadow-sm ring-1 ring-hull-600'
                : 'text-hull-500 hover:text-hull-300'
            }`}
          >
            <ShoppingBag size={13} className={role === 'client' ? 'text-signal-azure' : ''} />
            Client Storefront
          </button>
        </div>
      </header>

      {/* Dismissible Webhook Status / Inspection Banner */}
      {webhookToast && (
        <div
          className={`mx-6 mt-4 flex items-start justify-between gap-4 rounded-lg border px-4 py-3 text-xs shadow-panel ${
            webhookToast.mode === 'live'
              ? 'border-signal-mint/30 bg-signal-mint/10 text-signal-mint'
              : 'border-signal-amber/30 bg-signal-amber/10 text-signal-amber'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-medium">
              <Radio size={13} />
              <span>
                {webhookToast.mode === 'live'
                  ? 'Live Webhook Sent'
                  : 'Placeholder / Offline Fallback Used'}
              </span>
              <span className="rounded bg-hull-900/70 px-1.5 py-0.5 font-mono text-[11px] text-hull-300">
                {webhookToast.endpoint}
              </span>
            </div>
            <div className="text-hull-300/90">{webhookToast.message}</div>
            {webhookToast.payload && (
              <pre className="max-h-24 overflow-auto rounded bg-hull-950/80 p-2 font-mono text-[11px] text-hull-300">
                {JSON.stringify(webhookToast.payload, null, 2)}
              </pre>
            )}
          </div>
          <button
            type="button"
            onClick={() => setWebhookToast(null)}
            className="rounded p-1 text-hull-400 hover:bg-hull-800 hover:text-hull-200"
            aria-label="Dismiss webhook status"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {role === 'client' ? (
        <ClientStorefrontView />
      ) : (
        <>
          <TopGuardrailBar
            settings={settings}
            onRunReconciliation={handleRunReconciliation}
            refreshing={refreshing}
            onSendDigest={handleSendDailyDigest}
            sendingDigest={sendingDigest}
          />

          <div className="flex flex-wrap gap-1 border-b border-hull-700 bg-hull-900 px-6">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setView(t.key)}
                className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-3 text-sm font-medium transition ${
                  view === t.key
                    ? 'border-signal-mint text-hull-200'
                    : 'border-transparent text-hull-500 hover:text-hull-400'
                }`}
              >
                <t.icon size={14} />
                {t.label}
              </button>
            ))}
          </div>

          {view === 'ops' && (
            <>
              <KpiCards kpis={kpis} fallback={fallbackKpis(exceptions)} exceptions={exceptions} />

              <ExceptionsInsights exceptions={exceptions} />

              {loadError && (
                <div className="mx-6 mt-4 rounded-md border border-signal-rose/30 bg-signal-rose/10 p-3 text-sm text-signal-rose">
                  Could not load <code>system.exceptions</code>: {loadError}. Check your anon key&apos;s grants on the{' '}
                  <code>system</code> schema.
                </div>
              )}

              <ExceptionsTable exceptions={exceptions} onSelect={setSelectedId} selectedId={selectedId} />

              <CaseDrawer
                exception={selected}
                onClose={() => setSelectedId(null)}
                onChanged={() => {
                  fetchExceptions();
                  fetchKpis();
                }}
              />
            </>
          )}

          {view === 'guardrails' && <GuardrailsView settings={settings} onSaved={fetchSettings} />}
          {view === 'store' && <StoreMonitorView />}
          {view === 'procurement' && <ProcurementView />}
          {view === 'lab' && <SimulatorLabView />}
        </>
      )}

      <footer className="px-6 py-8 text-center text-xs text-hull-600">
        This is the demo tenant. Every figure above comes from simulated data, built for the graduation demo.
      </footer>
    </div>
  );
}

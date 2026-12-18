import 'server-only';
import { createHash } from 'node:crypto';
import { Resend } from 'resend';
import { createSupplierServiceClient } from '@/lib/supabase/supplier-service';

type LatestMonitor = { run_id: number; completed_at: string; expected_next_at: string;
  report: { checks: { id: string; name: string; route: string; status: string; reason: string | null }[] } };
const dashboard = 'https://curtainsuk-production-api.vercel.app/admin/error-centre';

export function monitorAttentionNotification(latest: LatestMonitor | undefined, now = new Date()) {
  if (!latest) return null;
  const day = now.toISOString().slice(0, 10);
  const failures = latest.report.checks.filter(check => check.status === 'FAIL')
    .sort((a, b) => a.id.localeCompare(b.id));
  if (failures.length) {
    const fingerprint = createHash('sha256').update(JSON.stringify(failures.map(check =>
      [check.id, check.name, check.route, check.reason]))).digest('hex');
    return {
      idempotencyKey: `curtainsuk-monitor-failed/${day}/${fingerprint}`,
      subject: 'CurtainsUK shopping checks need attention',
      text: 'Scheduled shopping checks reported failures.\n\n' +
        failures.map(check => `- ${check.name} at ${check.route}: ${check.reason}`).join('\n') +
        `\n\nCurrent run and evidence: ${dashboard}\n\n` +
        'The same set of failures generates at most one email per UTC day. ' +
        'This is a check result, not a count of affected customers.',
    };
  }
  if (Date.parse(latest.expected_next_at) >= now.getTime()) return null;
  return {
    idempotencyKey: `curtainsuk-monitor-overdue/${day}/${latest.run_id}`,
    subject: 'CurtainsUK journey monitoring has stopped reporting',
    text: `The scheduled journey monitor missed its expected follow-up. Last completed run: ${latest.completed_at}; ` +
      `expected next run by ${latest.expected_next_at}. Run ${latest.run_id}. ` +
      `Investigate the private Customer Experience dashboard: ${dashboard}\n\n` +
      'This overdue run generates at most one reminder per UTC day.',
  };
}

/** Retains the existing cron entry point; sends only failed or overdue monitor notices. */
export async function sendMonitorStaleAlert(now = new Date()) {
  const { data, error } = await createSupplierServiceClient().from('customer_synthetic_monitor_runs')
    .select('run_id,completed_at,expected_next_at,report').order('completed_at', { ascending: false }).limit(1);
  if (error) throw Error('MONITOR_STALE_QUERY_FAILED');
  const notification = monitorAttentionNotification(data?.[0] as LatestMonitor | undefined, now);
  if (!notification) return 'current';
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.CURTAINSUK_VISIT_ALERT_FROM;
  const to = process.env.CURTAINSUK_VISIT_ALERT_EMAIL;
  if (!apiKey || !from || !to) throw Error('MONITOR_STALE_ALERT_NOT_CONFIGURED');
  const { idempotencyKey, ...message } = notification;
  const sent = await new Resend(apiKey).emails.send({ from, to: [to], ...message }, { idempotencyKey });
  if (sent.error || !sent.data?.id) throw Error('MONITOR_STALE_ALERT_FAILED');
  return 'sent';
}

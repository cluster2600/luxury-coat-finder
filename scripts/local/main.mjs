import { execFileSync } from 'node:child_process';
import { openLocal } from './db.mjs';
import { serve } from './server.mjs';
import { DEALERS, scanSource } from './sources.mjs';
import { inspectBatch, transcribe } from './vision.mjs';
import { SCHEDULED_PLATFORMS } from '../../src/worker/services/schedule';
import { runMaintenance } from '../../src/worker/services/maintenance';
import { getRatesToChf } from '../../src/worker/utils/fx';
import { getPreferences } from '../../src/worker/services/preferences';

const [command = 'serve', ...args] = process.argv.slice(2);
const env = openLocal();
const { db } = env;
const count = Number(args.find(v => v.startsWith('--items='))?.slice(8) ?? 5);
if (!Number.isInteger(count) || count < 0 || count > 100) throw Error('Use --items=0..100');

if (command === 'serve') {
  serve(env);
} else if (['scan', 'photos', 'details', 'scheduled'].includes(command)) {
  const start = new Date().toISOString();
  // One catalogue pass per six hours, alternating with bounded detail reads.
  const scheduled = command === 'scheduled';
  const tick = Math.floor(Date.now() / 21600000);
  const details = command === 'details' || (scheduled && db.prepare("SELECT 1 FROM cache WHERE key='last-scan' AND value=?").get(String(tick)));
  if (command !== 'photos') {
    const rates = await getRatesToChf(env);
    const sources = details ? SCHEDULED_PLATFORMS : [...Object.keys(DEALERS), ...(args.includes('--dealers') ? [] : SCHEDULED_PLATFORMS)];
    const reports = await Promise.all(sources.map(source => scanSource(env, source, rates, details)));
    if (scheduled && !details) await env.CACHE.put('last-scan', String(tick), { expirationTtl: 21600 });
    console.table(reports);
    if (reports.some(report => report.requests) && reports.every(report => report.error)) process.exitCode = 1;
  }
  if (count > 0) await inspectBatch(env, scheduled && details ? 1 : count);
  await runMaintenance(env);
  const alerts = db.prepare('SELECT count(*) AS n FROM alerts WHERE created_at>=?').get(start).n;
  if (alerts && args.includes('--notify') && process.platform === 'darwin' && (await getPreferences(env)).notificationsEnabled) {
    execFileSync('/usr/bin/osascript', ['-e', 'display notification "' + alerts + ' new alerts" with title "Luxury Coat Finder"']);
  }
  console.log({ alerts });
  db.close();
} else if (command === 'transcribe') {
  await transcribe(env, args[0], Number(args[1]), Number(args[2]), args.slice(3).join(' '));
  await runMaintenance(env);
  db.close();
} else if (command === 'stats') {
  console.table(db.prepare(`WITH visits AS (
    SELECT source, SUM(requests) requests, SUM(added) new_items,
      SUM(error IS NULL AND requests>0) successes, SUM(error IS NOT NULL) failures
    FROM source_runs GROUP BY source
  ), sets AS (
    SELECT platform_id, COUNT(*) live_sets,
      SUM(CASE WHEN json_extract(seller_facts,'$.source') IN ('detail','inventory')
        AND julianday(enriched_at)>=julianday('now','-7 days') THEN 1 ELSE 0 END) checked,
      SUM(CASE WHEN size_eu='52' AND size_length='L' AND closure='double' THEN 1 ELSE 0 END) db_52l
    FROM products WHERE is_active=1 AND is_sold=0 AND duplicate_of IS NULL AND garment='suit'
      AND suit_set='complete' AND COALESCE(gender,'')<>'women' GROUP BY platform_id
  )
  SELECT visits.*, COALESCE(live_sets,0) live_sets, COALESCE(checked,0) checked, COALESCE(db_52l,0) db_52l,
    ROUND(100.0*COALESCE(checked,0)/NULLIF(requests,0),1) checked_per_100_requests,
    (SELECT COUNT(*) FROM alerts a JOIN products p ON a.product_id=p.id WHERE p.platform_id=source) alerts
  FROM visits LEFT JOIN sets ON platform_id=source ORDER BY source`).all());
  db.close();
} else {
  throw Error('Use serve, scan [--dealers] [--notify] [--items=5], details, photos [--items=5], transcribe ID VERSION PHOTO TEXT, or stats');
}

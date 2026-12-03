#!/usr/bin/env node
// Nightly code-and-debug diagnostic runner.
// Runs the repository's unit, browser, event-audit, simulation, economy,
// balance-report, and prudent-nation checks, writes logs and a Markdown summary,
// and exits non-zero if any check fails or reports sanity/runtime errors.
//
// Usage:
//   node tools/nightly-debug.js [options]
//     --out <dir>            Output directory for summary.md, summary.json, and step logs
//                            (default: temporary directory under os.tmpdir())
//     --skip-browser         Skip Playwright browser smoke test (tools/browser-test.js)
//     --balance-seeds <n>    Number of worlds for tools/balance-report.js (default: 6)
//     --prudence-seeds <n>   Number of worlds for tools/prudence.js (default: 6)
//     --years <n>            Years per world for balance and prudence checks (default: 40)
//     --only <ids>           Comma-separated subset of check IDs to run:
//                            unit-tests,browser-tests,events-audit,sim-smoke,
//                            econ-smoke,balance-report,prudence-check
//     --help                 Show this help message
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log([
    'Usage: node tools/nightly-debug.js [options]',
    '  --out <dir>            Directory for summary.md, summary.json, and logs',
    '  --skip-browser         Skip tools/browser-test.js',
    '  --balance-seeds <n>    Seeds for balance-report.js (default: 6)',
    '  --prudence-seeds <n>   Seeds for prudence.js (default: 6)',
    '  --years <n>            Simulated years for balance/prudence (default: 40)',
    '  --only <ids>           Comma-separated check IDs to run',
  ].join('\n'));
  process.exit(0);
}

const opt = (name, fallback) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
};
const posInt = (raw, name) => {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    console.error(`Invalid --${name} value: ${raw}`);
    process.exit(2);
  }
  return n;
};

const skipBrowser = args.includes('--skip-browser');
const balanceSeeds = posInt(opt('balance-seeds', '6'), 'balance-seeds');
const prudenceSeeds = posInt(opt('prudence-seeds', '6'), 'prudence-seeds');
const years = posInt(opt('years', '40'), 'years');
const onlyRaw = opt('only', '');
const onlySet = onlyRaw ? new Set(onlyRaw.split(',').map(s => s.trim()).filter(Boolean)) : null;

const outDir = opt('out', '')
  ? path.resolve(process.cwd(), opt('out', ''))
  : fs.mkdtempSync(path.join(os.tmpdir(), 'twaisb-nightly-debug-'));
fs.mkdirSync(outDir, { recursive: true });

function runNode(scriptArgs) {
  const t0 = Date.now();
  const res = spawnSync(process.execPath, scriptArgs, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: process.env,
  });
  return {
    status: res.status == null ? 1 : res.status,
    signal: res.signal || null,
    error: res.error ? String(res.error.message || res.error) : null,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    ms: Date.now() - t0,
  };
}

function fmtMs(ms) {
  if (ms < 1000) return `${ms}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const min = Math.floor(sec / 60);
  return `${min}m ${(sec - min * 60).toFixed(0)}s`;
}

function tailLines(text, maxLines) {
  const lines = text.trim().split('\n').filter(Boolean);
  return lines.slice(-maxLines).join('\n');
}

const balanceOut = path.join(outDir, 'balance.json');
const prudenceOut = path.join(outDir, 'prudence.json');
const eventsOut = path.join(outDir, 'events-audit.json');
const baselinePath = path.join(ROOT, 'tools', 'baseline.json');

const checks = [
  {
    id: 'unit-tests',
    label: 'Simulation & unit tests (`tools/test.js`)',
    args: ['tools/test.js'],
    evaluate(res) {
      const last = tailLines(res.stdout, 2);
      const ok = res.status === 0 && !res.error;
      return { ok, detail: last || (ok ? 'passed' : `exit ${res.status}`) };
    },
  },
  {
    id: 'browser-tests',
    label: 'Browser smoke test (`tools/browser-test.js`)',
    skip: skipBrowser,
    args: ['tools/browser-test.js'],
    evaluate(res) {
      const ok = res.status === 0 && !res.error;
      const last = tailLines(res.stderr || res.stdout, 2);
      return { ok, detail: ok ? (last || 'passed') : (last || `exit ${res.status}`) };
    },
  },
  {
    id: 'events-audit',
    label: 'Events audit (`tools/events-audit.js --json`)',
    args: ['tools/events-audit.js', '--json'],
    evaluate(res) {
      if (res.status !== 0 || res.error) {
        return { ok: false, detail: res.error || `exit ${res.status}` };
      }
      try {
        const parsed = JSON.parse(res.stdout);
        fs.writeFileSync(eventsOut, JSON.stringify(parsed, null, 2));
        const s = parsed.summary || {};
        const errors = s.errors || 0;
        const pct = ((s.realShare || 0) * 100).toFixed(0);
        const detail = `${s.events} events, ${s.options} options (${s.real} real / ${pct}%, ${s.chain} chain, ${s.flat} flat), ${errors} option errors`;
        const failingOpts = (parsed.rows || []).flatMap(r =>
          (r.opts || []).filter(o => o.error).map(o => `${r.id} / ${o.label}: ${o.error}`)
        );
        return { ok: errors === 0, detail, extra: failingOpts };
      } catch (e) {
        return { ok: false, detail: `invalid JSON output: ${e.message}` };
      }
    },
  },
  {
    id: 'sim-smoke',
    label: '50-year world simulation (`tools/simtest.js`)',
    args: ['tools/simtest.js', 'test', '50'],
    evaluate(res) {
      const ok = res.status === 0 && !res.error && /reload ok/.test(res.stdout);
      const last = tailLines(res.stdout, 1);
      return { ok, detail: last || (ok ? 'reload ok' : `exit ${res.status}`) };
    },
  },
  {
    id: 'econ-smoke',
    label: '20-year economy diagnostics (`tools/econtest.js`)',
    args: ['tools/econtest.js', 'test', '20'],
    evaluate(res) {
      const ok = res.status === 0 && !res.error && /reload ok/.test(res.stdout);
      const last = tailLines(res.stdout, 1);
      return { ok, detail: last || (ok ? 'reload ok' : `exit ${res.status}`) };
    },
  },
  {
    id: 'balance-report',
    label: `Balance report (${balanceSeeds} ${balanceSeeds === 1 ? 'world' : 'worlds'} × ${years}y vs baseline)`,
    args: [
      'tools/balance-report.js',
      '--seeds', String(balanceSeeds),
      '--years', String(years),
      '--compare', 'tools/baseline.json',
      '--out', balanceOut,
    ],
    evaluate(res) {
      if (res.status !== 0 || res.error) {
        return { ok: false, detail: res.error || `exit ${res.status}` };
      }
      if (!fs.existsSync(balanceOut)) {
        return { ok: false, detail: 'balance.json was not written' };
      }
      const data = JSON.parse(fs.readFileSync(balanceOut, 'utf8'));
      const saneIssues = (data.worlds || []).reduce((acc, w) => acc + (w.sane || 0), 0);
      const s = data.summary || {};
      const detail = `sanity issues: ${saneIssues}, stability: ${s.stability}, growth: ${s.growthMean}%/yr, speed: ${s.msPerMonth} ms/mo`;
      return { ok: saneIssues === 0, detail, data };
    },
  },
  {
    id: 'prudence-check',
    label: `Prudent-nation check (${prudenceSeeds} ${prudenceSeeds === 1 ? 'world' : 'worlds'} × ${years}y)`,
    args: [
      'tools/prudence.js',
      '--seeds', String(prudenceSeeds),
      '--years', String(years),
      '--out', prudenceOut,
    ],
    evaluate(res) {
      if (res.status !== 0 || res.error) {
        return { ok: false, detail: res.error || `exit ${res.status}` };
      }
      if (!fs.existsSync(prudenceOut)) {
        return { ok: false, detail: 'prudence.json was not written' };
      }
      const data = JSON.parse(fs.readFileSync(prudenceOut, 'utf8'));
      const s = data.summary || {};
      const stabOk = s.stability && Number.isFinite(s.stability.prudent) && Number.isFinite(s.stability.usual);
      const detail = stabOk
        ? `stability ${s.stability.usual} → ${s.stability.prudent} (better in ${s.stability.better}/${s.stability.of}), survived ${s.survived.usual} → ${s.survived.prudent}/${s.survived.of}`
        : 'missing or non-finite stability summary';
      return { ok: Boolean(stabOk), detail, data };
    },
  },
];

const startedAt = new Date().toISOString();
const totalStart = Date.now();
const results = [];

for (const check of checks) {
  if (onlySet && !onlySet.has(check.id)) continue;
  if (check.skip) {
    results.push({ id: check.id, label: check.label, status: 'skipped', ms: 0, detail: 'skipped via --skip-browser' });
    continue;
  }
  process.stderr.write(`[nightly-debug] Running ${check.id}...\n`);
  const res = runNode(check.args);
  const logText = [
    `$ node ${check.args.join(' ')}`,
    `exit=${res.status}${res.signal ? ` signal=${res.signal}` : ''}${res.error ? ` error=${res.error}` : ''} duration=${fmtMs(res.ms)}`,
    '',
    '--- stdout ---',
    res.stdout,
    res.stderr ? '\n--- stderr ---\n' + res.stderr : '',
  ].join('\n');
  fs.writeFileSync(path.join(outDir, `${check.id}.log`), logText);

  const evalRes = check.evaluate(res);
  results.push({
    id: check.id,
    label: check.label,
    status: evalRes.ok ? 'pass' : 'fail',
    exitCode: res.status,
    ms: res.ms,
    detail: evalRes.detail,
    extra: evalRes.extra || null,
    data: evalRes.data || null,
    tail: evalRes.ok ? null : tailLines((res.stderr ? res.stderr + '\n' : '') + res.stdout, 35),
  });
}

const totalMs = Date.now() - totalStart;
const failed = results.filter(r => r.status === 'fail');
const passed = results.filter(r => r.status === 'pass');
const skipped = results.filter(r => r.status === 'skipped');

// Build Markdown summary.
const md = [];
md.push(`# Nightly Debug Report (${startedAt.slice(0, 10)})`);
md.push('');
md.push(`- **Overall status:** ${failed.length ? `FAIL (${failed.length} failing check${failed.length === 1 ? '' : 's'})` : 'PASS'}`);
md.push(`- **Started (UTC):** ${startedAt}`);
md.push(`- **Total runtime:** ${fmtMs(totalMs)}`);
md.push(`- **Passed / Failed / Skipped:** ${passed.length} / ${failed.length} / ${skipped.length}`);
md.push(`- **Output directory:** \`${outDir}\``);
md.push('');
md.push('## Check Results');
md.push('');
md.push('| Check | Status | Duration | Summary |');
md.push('| --- | --- | ---: | --- |');
for (const r of results) {
  const badge = r.status === 'pass' ? 'PASS' : r.status === 'fail' ? '**FAIL**' : 'SKIP';
  const safeDetail = String(r.detail || '').replace(/\|/g, '\\|').replace(/\n+/g, ' ');
  md.push(`| ${r.label} | ${badge} | ${fmtMs(r.ms)} | ${safeDetail} |`);
}

// Balance comparison highlight table if balance-report ran.
const balResult = results.find(r => r.id === 'balance-report' && r.data);
if (balResult && fs.existsSync(baselinePath)) {
  const base = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const cur = balResult.data.summary || {};
  const b = base.summary || {};
  const keys = [
    ['stability', 'Stability (mean)'],
    ['crisisShare', 'Crisis month share'],
    ['growthMean', 'GDP/cap growth (%/yr)'],
    ['inflation', 'Inflation (%/yr)'],
    ['unemployment', 'Unemployment (%)'],
    ['sol', 'Living standard (end)'],
    ['regimeChanges', 'Regime changes / world'],
    ['wars', 'Wars / world'],
    ['msPerMonth', 'Speed (ms/month)'],
  ];
  md.push('');
  md.push('## Balance vs Baseline (`tools/baseline.json`)');
  md.push('');
  md.push('| Metric | Current | Baseline | Delta |');
  md.push('| --- | ---: | ---: | ---: |');
  for (const [k, name] of keys) {
    if (cur[k] == null || b[k] == null) continue;
    const diff = cur[k] - b[k];
    const pct = b[k] ? ` (${diff >= 0 ? '+' : ''}${((diff / b[k]) * 100).toFixed(0)}%)` : '';
    md.push(`| ${name} | ${cur[k]} | ${b[k]} | ${diff >= 0 ? '+' : ''}${diff.toFixed(3)}${pct} |`);
  }
  md.push('');
  md.push('> Note: per `ROADMAP.md`, war and revanchism metrics have high random-seed variance; verify shifts against a seed-matched control before tuning.');
}

// Prudence highlight if prudence-check ran.
const prudResult = results.find(r => r.id === 'prudence-check' && r.data);
if (prudResult && prudResult.data.summary) {
  const s = prudResult.data.summary;
  md.push('');
  md.push('## Prudent-Nation Check');
  md.push('');
  md.push('| Measure | As usual | Prudent | Better in |');
  md.push('| --- | ---: | ---: | --- |');
  const pKeys = [
    ['stability', 'Stability (mean)'],
    ['crisisShare', 'Crisis share'],
    ['growth', 'Growth/cap (%/yr)'],
    ['bankingCrises', 'Banking crises'],
    ['debtCrises', 'Debt crises'],
    ['payCrises', 'Balance-of-payments crises'],
  ];
  for (const [k, name] of pKeys) {
    if (!s[k]) continue;
    md.push(`| ${name} | ${s[k].usual} | ${s[k].prudent} | ${s[k].better}/${s[k].of} (worse ${s[k].worse}) |`);
  }
}

// Failure diagnostics section.
if (failed.length) {
  md.push('');
  md.push('## Failure Details');
  for (const r of failed) {
    md.push('');
    md.push(`### ${r.id} (exit ${r.exitCode})`);
    if (r.extra && r.extra.length) {
      md.push('');
      for (const item of r.extra) md.push(`- ${item}`);
    }
    if (r.tail) {
      md.push('');
      md.push('```text');
      md.push(r.tail);
      md.push('```');
    }
  }
}

const summaryMd = md.join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'summary.md'), summaryMd);
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify({
  startedAt,
  totalMs,
  ok: failed.length === 0,
  results: results.map(({ data, ...rest }) => rest),
}, null, 2));

process.stdout.write(summaryMd);
process.exit(failed.length ? 1 : 0);

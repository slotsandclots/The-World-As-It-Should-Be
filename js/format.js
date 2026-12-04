'use strict';
// Text formatting shared by the simulation and the interface: money, people, percentages, signs and
// HTML escaping. DOM-free, so simulation files (news lines, alerts, dialogs' texts) can use it in the
// headless tools as in the browser.

function esc(s) { return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch])); }

// Money in billions: $1.23T, $4.5B, $670M.
function fmtMoney(b) {
  const a = Math.abs(b), s = b < 0 ? '−' : '';
  if (a >= 1000) return `${s}$${(a / 1000).toFixed(2)}T`;
  if (a >= 1) return `${s}$${a.toFixed(1)}B`;
  return `${s}$${(a * 1000).toFixed(0)}M`;
}
// Trade flows are often small: keep a decimal below $10M.
function fmtFlow(b) { const a = Math.abs(b); return a > 0 && a < 0.01 ? `$${(a * 1000).toFixed(1)}M` : fmtMoney(b); }
function fmtPop(n) {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(0) + 'k';
  return String(Math.round(n));
}
function fmtSigned(v, d) { const s = v.toFixed(d === undefined ? 1 : d); return v > 0 ? '+' + s : s.replace('-', '−'); }
function pct(v, d) { return (v * 100).toFixed(d === undefined ? 0 : d) + '%'; }
// A share as a whole percentage, rounded (news and notices).
function pct0(v) { return Math.round(v * 100) + '%'; }

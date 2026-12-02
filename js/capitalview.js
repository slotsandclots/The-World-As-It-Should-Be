'use strict';
// Capital & Debt flow view helpers (Visuals and presentation -> Flow views #3).
// Strictly read-only and DOM-free: reads bilateral external loans (payments.js: c.extDebt,
// in real world-money $B) and foreign-held state bonds (fiscal.js: c.debt.foreign,
// deflated by borrower's price level c.econ.pl into real world-money $B so both
// instruments share one real unit comparable to real GDP).

function realForeignBond(borrower, nominalAmt) {
  const pl = borrower && borrower.econ && borrower.econ.pl > 1e-6 ? borrower.econ.pl : 1;
  return (nominalAmt || 0) / pl;
}

// Bilateral Lender (a) -> Borrower (b) capital holdings in real $B.
// kind: 'all' | 'loans' | 'bonds'
function capitalPairs(game, kind) {
  if (!game || !game.countries) return [];
  const map = new Map();
  const add = (a, b, loans, bonds) => {
    if (a === b || a < 0 || b < 0) return;
    const A = game.countries[a], B = game.countries[b];
    if (!A || !B || !A.alive || !B.alive) return;
    const k = a + ':' + b;
    let entry = map.get(k);
    if (!entry) { entry = { a, b, loans: 0, bonds: 0, v: 0 }; map.set(k, entry); }
    entry.loans += loans;
    entry.bonds += bonds;
    entry.v = kind === 'loans' ? entry.loans : kind === 'bonds' ? entry.bonds : (entry.loans + entry.bonds);
  };
  for (const borrower of game.countries) {
    if (!borrower || !borrower.alive) continue;
    for (const k in (borrower.extDebt || {})) {
      const v = borrower.extDebt[k] || 0;
      if (v > 1e-6) add(+k, borrower.id, v, 0);
    }
    if (borrower.debt && borrower.debt.foreign) {
      for (const k in borrower.debt.foreign) {
        const v = realForeignBond(borrower, borrower.debt.foreign[k]);
        if (v > 1e-6) add(+k, borrower.id, 0, v);
      }
    }
  }
  return [...map.values()].filter(x => x.v >= 0.001).sort((x, y) => y.v - x.v);
}

// Net external capital position (in real $B) for one nation:
// lent = loans & real bonds held abroad; owed = loans & real bonds owed abroad.
function capitalNetPosition(game, nation) {
  let lentLoans = 0, lentBonds = 0, owedLoans = 0, owedBonds = 0;
  if (!game || !nation || !nation.alive) {
    return { lentLoans, lentBonds, owedLoans, owedBonds, lent: 0, owed: 0, net: 0, netRatio: 0 };
  }
  for (const o of game.countries) {
    if (!o || !o.alive || o.id === nation.id) continue;
    if (o.extDebt && o.extDebt[nation.id] > 0) lentLoans += o.extDebt[nation.id];
    if (o.debt && o.debt.foreign && o.debt.foreign[nation.id] > 0) {
      lentBonds += realForeignBond(o, o.debt.foreign[nation.id]);
    }
  }
  for (const k in (nation.extDebt || {})) {
    const lender = game.countries[+k];
    if (lender && lender.alive && nation.extDebt[k] > 0) owedLoans += nation.extDebt[k];
  }
  if (nation.debt && nation.debt.foreign) {
    for (const k in nation.debt.foreign) {
      const lender = game.countries[+k];
      if (lender && lender.alive && nation.debt.foreign[k] > 0) {
        owedBonds += realForeignBond(nation, nation.debt.foreign[k]);
      }
    }
  }
  const lent = lentLoans + lentBonds;
  const owed = owedLoans + owedBonds;
  const net = lent - owed;
  const netRatio = clamp(net / Math.max(0.1, nation.gdp) / 0.25, -1, 1);
  return { lentLoans, lentBonds, owedLoans, owedBonds, lent, owed, net, netRatio };
}

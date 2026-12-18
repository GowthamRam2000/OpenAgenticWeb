"""Shared Azure ledger. Rates are worst-case ceilings in cents per million tokens."""
from contextlib import contextmanager, closing
import json
import math
import os
from pathlib import Path
import sqlite3
import time
import uuid

STUDIO = Path(__file__).resolve().parents[2] / 'studio'
RATES = json.loads((STUDIO / 'server/rates.json').read_text())
SCHEMA = (STUDIO / 'server/budget.sql').read_text()
UNIT = 100_000_000


class BudgetExceededError(Exception):
    code = 'BUDGET_EXCEEDED'
    status = 402


def cap():
    path = Path(os.getenv('OAW_ADMIN_SETTINGS', STUDIO / 'runs/admin-settings.json'))
    try:
        value = json.loads(path.read_text())['budgetCapUsd']
    except FileNotFoundError:
        value = float(os.getenv('OAW_BUDGET_CAP_USD', '8'))
    env = float(os.getenv('OAW_BUDGET_CAP_USD', '10'))
    if any(type(n) not in (int, float) or not math.isfinite(n) or n < 0 for n in (value, env)):
        raise ValueError('Invalid cap')
    return min(10, env, value)


@contextmanager
def transaction():
    path = Path(os.getenv('OAW_BUDGET_DB', STUDIO / 'runs/budget.sqlite'))
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, isolation_level=None)) as db:
        db.row_factory = sqlite3.Row
        db.executescript('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;' + SCHEMA)
        db.execute("UPDATE reservations SET state='expired' WHERE state='active' AND createdAt<?",
                   (int(time.time()*1000)-1800000,))
        yield db
        db.commit()


def price(model, inputs, cached, outputs):
    if any(type(n) is not int or n < 0 for n in (inputs, cached, outputs)) or cached > inputs:
        raise ValueError('Invalid usage')
    i, c, o = RATES.get(model, RATES['fallback'])
    return (inputs-cached)*i + cached*c + outputs*o


def reserve(source, deployment, estimatedInputTokens, maxOutputTokens, meta=None):
    amount = price(deployment, estimatedInputTokens, 0, maxOutputTokens)
    rid = str(uuid.uuid4())
    with transaction() as db:
        used = db.execute('SELECT coalesce(sum(spent+held),0) FROM totals').fetchone()[0]
        if used + amount <= round(cap()*UNIT):
            db.execute('INSERT INTO reservations(id,source,deployment,createdAt,reserved,meta) VALUES(?,?,?,?,?,?)',
                       (rid, source, deployment, int(time.time()*1000), amount, json.dumps(meta)))
            return rid
    raise BudgetExceededError('Spend cap exceeded')


def settle(reservationId, inputTokens, outputTokens, cachedInputTokens=0, status='completed', meta=None):
    with transaction() as db:
        row = db.execute("SELECT deployment FROM reservations WHERE id=? AND state IN ('active','expired')",
                         (reservationId,)).fetchone()
        if not row:
            raise ValueError('Unknown or closed reservation')
        cost = price(row['deployment'], inputTokens, cachedInputTokens, outputTokens)
        db.execute("""UPDATE reservations SET state='settled',cost=?,inputTokens=?,cachedInputTokens=?,
                   outputTokens=?,status=?,meta=coalesce(?,meta) WHERE id=?""",
                   (cost, inputTokens, cachedInputTokens, outputTokens, status,
                    json.dumps(meta) if meta is not None else None, reservationId))
        return cost/UNIT


def release(reservationId, reason='failed'):
    with transaction() as db:
        return db.execute("UPDATE reservations SET state='released',status=? WHERE id=? AND state='active'",
                          (reason, reservationId)).rowcount


def getSummary():
    with transaction() as db:
        limit = cap()
        totals = dict(totalRequests=0, totalInputTokens=0, totalCachedTokens=0, totalOutputTokens=0)
        sources = {}
        paid = held = 0
        for row in db.execute('SELECT * FROM totals'):
            paid += row['spent']
            held += row['held']
            for key in totals:
                totals[key] += row[key]
            sources[row['source']] = dict(spentUsd=row['spent']/UNIT, reservedUsd=row['held']/UNIT,
                                          **{k: row[k] for k in totals})
        return dict(capUsd=limit, sealedMaxUsd=10, spentUsd=paid/UNIT, reservedUsd=held/UNIT,
                    remainingUsd=max(0, round(limit*UNIT)-paid-held)/UNIT, **totals, bySource=sources,
                    recentEntries=[dict(r) for r in db.execute('SELECT * FROM recent')])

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

    def __init__(self, scope='total'):
        super().__init__('Job spending ceiling exceeded' if scope == 'job' else 'Spend cap exceeded')
        self.scope = scope


def seal():
    """Hard ceiling, $10 unless the owner raises OAW_BUDGET_SEAL_USD (same as budget.mjs)."""
    value = float(os.getenv('OAW_BUDGET_SEAL_USD', '10'))
    if not math.isfinite(value) or value < 0:
        raise ValueError('Invalid cap')
    return value


def cap():
    path = Path(os.getenv('OAW_ADMIN_SETTINGS', STUDIO / 'runs/admin-settings.json'))
    try:
        value = json.loads(path.read_text())['budgetCapUsd']
    except FileNotFoundError:
        value = float(os.getenv('OAW_BUDGET_CAP_USD', '8'))
    env = float(os.getenv('OAW_BUDGET_CAP_USD', '10'))
    if any(type(n) not in (int, float) or not math.isfinite(n) or n < 0 for n in (value, env)):
        raise ValueError('Invalid cap')
    return min(seal(), env, value)


@contextmanager
def transaction():
    path = Path(os.getenv('OAW_BUDGET_DB', STUDIO / 'runs/budget.sqlite'))
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, isolation_level=None)) as db:
        db.row_factory = sqlite3.Row
        db.executescript('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;' + SCHEMA)
        db.execute("UPDATE reservations SET state='expired' WHERE state='active' AND createdAt<?",
                   (int(time.time()*1000)-1800000,))
        db.execute("UPDATE jobs SET state='expired' WHERE state='open' AND expiresAt<=?",
                   (int(time.time()*1000),))
        yield db
        db.commit()


def price(model, inputs, cached, outputs):
    if any(type(n) is not int or n < 0 for n in (inputs, cached, outputs)) or cached > inputs:
        raise ValueError('Invalid usage')
    i, c, o = RATES.get(model, RATES['fallback'])
    return (inputs-cached)*i + cached*c + outputs*o


# A job's own requests count as spent or held; an open job also holds the
# unused rest of its ceiling, so other spending cannot use it (as budget.mjs).
USED = "coalesce(sum(r.cost+CASE WHEN r.state='active' THEN r.reserved ELSE 0 END),0)"


def job_used(db, job):
    return db.execute(f'SELECT {USED} FROM job_reservations l JOIN reservations r ON r.id=l.reservation '
                      'WHERE l.job=?', (job,)).fetchone()[0]


def committed(db):
    used = db.execute('SELECT coalesce(sum(spent+held),0) FROM totals').fetchone()[0]
    headroom = db.execute(f"""SELECT coalesce(sum(max(0,j.ceiling-coalesce(u.used,0))),0) FROM jobs j
        LEFT JOIN (SELECT l.job, {USED} AS used FROM job_reservations l JOIN reservations r
        ON r.id=l.reservation GROUP BY l.job) u ON u.job=j.id WHERE j.state='open'""").fetchone()[0]
    return used, headroom


def reserve(source, deployment, estimatedInputTokens, maxOutputTokens, meta=None, jobId=None):
    amount = price(deployment, estimatedInputTokens, 0, maxOutputTokens)
    rid = str(uuid.uuid4())
    with transaction() as db:
        used, headroom = committed(db)
        limit = round(cap()*UNIT)
        if jobId is not None:
            job = db.execute("SELECT ceiling FROM jobs WHERE id=? AND state='open'", (jobId,)).fetchone()
            if not job:
                raise ValueError('Unknown or closed job')
            if job_used(db, jobId) + amount > job['ceiling']:
                raise BudgetExceededError('job')
            # Drawn from the job's own headroom, so the committed sum is unchanged.
            if used + headroom > limit:
                raise BudgetExceededError('total')
        elif used + headroom + amount > limit:
            raise BudgetExceededError('total')
        db.execute('INSERT INTO reservations(id,source,deployment,createdAt,reserved,meta) VALUES(?,?,?,?,?,?)',
                   (rid, source, deployment, int(time.time()*1000), amount, json.dumps(meta)))
        if jobId is not None:
            db.execute('INSERT INTO job_reservations(reservation,job) VALUES(?,?)', (rid, jobId))
        return rid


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
        _, headroom = committed(db)
        for row in db.execute('SELECT * FROM totals'):
            paid += row['spent']
            held += row['held']
            for key in totals:
                totals[key] += row[key]
            sources[row['source']] = dict(spentUsd=row['spent']/UNIT, reservedUsd=row['held']/UNIT,
                                          **{k: row[k] for k in totals})
        return dict(capUsd=limit, sealedMaxUsd=seal(), spentUsd=paid/UNIT, reservedUsd=held/UNIT,
                    remainingUsd=max(0, round(limit*UNIT)-paid-held-headroom)/UNIT, **totals, bySource=sources,
                    recentEntries=[dict(r) for r in db.execute('SELECT * FROM recent')])

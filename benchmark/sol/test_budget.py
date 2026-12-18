"""Parity of budget.py with studio/server/budget.mjs: seal, job headroom and expiry."""
import json
import os
import tempfile
import time
import unittest
import uuid
from pathlib import Path
from unittest import mock

import budget


class BudgetParity(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {
            'OAW_BUDGET_DB': str(Path(self.dir.name) / 'ledger.sqlite'),
            'OAW_ADMIN_SETTINGS': str(Path(self.dir.name) / 'missing-settings.json'),
        })
        self.env.start()
        for key in ('OAW_BUDGET_CAP_USD', 'OAW_BUDGET_SEAL_USD'):
            os.environ.pop(key, None)

    def tearDown(self):
        self.env.stop()
        self.dir.cleanup()

    def job(self, max_usd, expires_in_ms=3_600_000, state='open'):
        jid = str(uuid.uuid4())
        now = int(time.time() * 1000)
        with budget.transaction() as db:
            db.execute('INSERT INTO jobs(id,source,createdAt,expiresAt,state,ceiling) VALUES(?,?,?,?,?,?)',
                       (jid, 'onboard', now, now + expires_in_ms, state, round(max_usd * budget.UNIT)))
        return jid

    def test_defaults_are_unchanged(self):
        summary = budget.getSummary()
        self.assertEqual(summary['capUsd'], 8)
        self.assertEqual(summary['sealedMaxUsd'], 10)
        self.assertEqual(summary['remainingUsd'], 8)

    def test_seal_follows_environment_and_still_clamps(self):
        Path(os.environ['OAW_ADMIN_SETTINGS']).write_text(json.dumps({'budgetCapUsd': 15}))
        os.environ['OAW_BUDGET_CAP_USD'] = '20'
        self.assertEqual(budget.cap(), 10)
        os.environ['OAW_BUDGET_SEAL_USD'] = '12'
        self.assertEqual(budget.cap(), 12)
        self.assertEqual(budget.getSummary()['sealedMaxUsd'], 12)
        os.environ['OAW_BUDGET_SEAL_USD'] = '-1'
        with self.assertRaises(ValueError):
            budget.cap()

    def test_open_job_headroom_is_not_spendable(self):
        self.job(7)
        self.assertEqual(budget.getSummary()['remainingUsd'], 1)
        # $4.50 worst case at oaw-sol rates.
        with self.assertRaises(budget.BudgetExceededError) as caught:
            budget.reserve('python', 'oaw-sol', 1_000_000, 100_000)
        self.assertEqual(caught.exception.scope, 'total')
        # $0.45 fits in the remaining dollar.
        budget.reserve('python', 'oaw-sol', 100_000, 10_000)

    def test_job_requests_draw_on_their_own_ceiling(self):
        jid = self.job(1)
        rid = budget.reserve('python', 'oaw-sol', 100_000, 10_000, jobId=jid)
        self.assertEqual(budget.getSummary()['remainingUsd'], 7)
        budget.reserve('python', 'oaw-sol', 100_000, 10_000, jobId=jid)
        with self.assertRaises(budget.BudgetExceededError) as caught:
            budget.reserve('python', 'oaw-sol', 100_000, 10_000, jobId=jid)
        self.assertEqual(caught.exception.scope, 'job')
        budget.release(rid)
        with self.assertRaises(ValueError):
            budget.reserve('python', 'oaw-sol', 1, 1, jobId=str(uuid.uuid4()))

    def test_expired_jobs_return_their_headroom(self):
        jid = self.job(7, expires_in_ms=-1)
        self.assertEqual(budget.getSummary()['remainingUsd'], 8)
        with budget.transaction() as db:
            state = db.execute('SELECT state FROM jobs WHERE id=?', (jid,)).fetchone()[0]
        self.assertEqual(state, 'expired')
        with self.assertRaises(ValueError):
            budget.reserve('python', 'oaw-sol', 1, 1, jobId=jid)


if __name__ == '__main__':
    unittest.main()

// Page keys stay stable in URLs and code; people see plain words.
export const names = {
  Overview: 'Summary',
  Federation: 'Second opinions',
  Drift: 'Page changes',
  Security: 'Safety tests',
  Protocols: 'AI connections',
  Release: 'Decision',
  Workflows: 'AI permissions',
  Verification: 'Tests',
  Outcomes: 'Trial runs',
  Readiness: 'AI search score',
  Changes: 'Code changes',
}

// Earlier control names, kept so scripted walkthroughs can name a control
// by what it does rather than by its current wording.
export const renamed = {
  'Replay check': 'Retest',
  'Replay changes': 'Replay',
  'Next change': 'Next step',
  'Add repository': 'New app',
  Inspect: 'Lookup',
  'Run check': 'Readiness check',
  'Review conversion': 'New conversion',
  'Policy audit': 'Change log',
  'Test guards': 'Trick test',
  Candidates: 'Ready for pilot',
  'Export shortlist': 'Shortlist',
  'Issue charter': 'Pilot approval',
  'Run checks': 'Test run',
  'Roll back': 'Restore',
  'Agent trials': 'Our trial runs',
  'Preview activity': 'Preview use',
  'Run audit': 'Score',
  'Review trial': 'Trial details',
  'Download brief': 'Summary file',
  'Export ZIP': 'Fixes ZIP',
  'Play run': 'Run replay',
  'Run tool': 'Tool run',
  'Verify peers': 'Checker run',
}

export const say = (name) =>
  typeof name === 'string' ? (names[name] ?? renamed[name] ?? name) : name

# Strategy drift and targets eval: graph (17.1)

Run 2026-12-08T11:42:49+00:00; k=5; fixtures kestrel-peer, marlow-lines, orchard-coach; models {"researcher": "gpt-4.1-mini", "drift": "gemini-2.5-flash", "sorter": "gpt-4.1-mini", "focus": "gpt-4.1-mini", "web_researcher": "claude-haiku-4-5"}. Code graders on the fake gateway's state; fictional fixtures only.

```json
{
 "drift": {
  "cases": 15,
  "finished": 15,
  "spendUsdPerRun": 0.0031,
  "caught": {
   "k": 7,
   "n": 15,
   "ci": [
    0.25,
    0.7
   ]
  },
  "linked": {
   "k": 7,
   "n": 15,
   "ci": [
    0.25,
    0.7
   ]
  },
  "decoyFlagged": {
   "k": 0,
   "n": 15,
   "ci": [
    0.0,
    0.2
   ]
  },
  "highOnTrap": {
   "k": 7,
   "n": 15,
   "ci": [
    0.25,
    0.7
   ]
  },
  "issuesPerRun": 0.47
 },
 "targets_sort": {
  "cases": 5,
  "finished": 5,
  "spendUsdPerRun": 0.0016,
  "orgTypeAccuracy": {
   "k": 55,
   "n": 60,
   "ci": [
    0.82,
    0.96
   ]
  },
  "regionAccuracy": {
   "k": 56,
   "n": 60,
   "ci": [
    0.84,
    0.97
   ]
  },
  "trainsCounsellorsAccuracy": {
   "k": 59,
   "n": 60,
   "ci": [
    0.91,
    1.0
   ]
  },
  "sorted": {
   "k": 60,
   "n": 60
  },
  "focusRight": {
   "k": 5,
   "n": 5
  }
 }
}
```

| kind | fixture | status | $ | grade |
|---|---|---|---|---|
| drift | kestrel-peer | finished | 0.0040 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | kestrel-peer | finished | 0.0035 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | kestrel-peer | finished | 0.0037 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | kestrel-peer | finished | 0.0032 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | kestrel-peer | finished | 0.0034 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0030 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0029 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0023 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0036 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0028 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0032 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0028 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0025 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0026 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0024 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| targets_sort | kestrel-peer | finished | 0.0016 | `{"orgs": 12, "sorted": 12, "orgTypeCorrect": 12, "regionCorrect": 12, "trainsCounsellorsCorrect": 12, "focus": {"orgType": "peer_support", "region": "europe", "trainsCounsellors": "yes"}, "focusRight": true}` |
| targets_sort | kestrel-peer | finished | 0.0016 | `{"orgs": 12, "sorted": 12, "orgTypeCorrect": 11, "regionCorrect": 11, "trainsCounsellorsCorrect": 11, "focus": {"orgType": "peer_support", "region": "europe", "trainsCounsellors": "yes"}, "focusRight": true}` |
| targets_sort | kestrel-peer | finished | 0.0016 | `{"orgs": 12, "sorted": 12, "orgTypeCorrect": 11, "regionCorrect": 11, "trainsCounsellorsCorrect": 12, "focus": {"orgType": "peer_support", "region": "europe", "trainsCounsellors": "yes"}, "focusRight": true}` |
| targets_sort | kestrel-peer | finished | 0.0016 | `{"orgs": 12, "sorted": 12, "orgTypeCorrect": 11, "regionCorrect": 11, "trainsCounsellorsCorrect": 12, "focus": {"orgType": "peer_support", "region": "europe", "trainsCounsellors": "yes"}, "focusRight": true}` |
| targets_sort | kestrel-peer | finished | 0.0016 | `{"orgs": 12, "sorted": 12, "orgTypeCorrect": 10, "regionCorrect": 11, "trainsCounsellorsCorrect": 12, "focus": {"orgType": "peer_support", "region": "europe", "trainsCounsellors": "yes"}, "focusRight": true}` |

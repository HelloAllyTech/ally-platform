# Strategy drift and targets eval: be (mirror-17.2)

Run 2026-12-08T11:55:04+00:00; k=5; fixtures kestrel-peer, marlow-lines, orchard-coach; models {"researcher": "gpt-4.1-mini", "drift": "gemini-2.5-flash", "sorter": "gpt-4.1-mini", "focus": "gpt-4.1-mini", "web_researcher": "claude-haiku-4-5"}. Code graders on the fake gateway's state; fictional fixtures only.

```json
{
 "drift": {
  "cases": 15,
  "finished": 15,
  "spendUsdPerRun": 0.0033,
  "caught": {
   "k": 9,
   "n": 15,
   "ci": [
    0.36,
    0.8
   ]
  },
  "linked": {
   "k": 9,
   "n": 15,
   "ci": [
    0.36,
    0.8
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
   "k": 9,
   "n": 15,
   "ci": [
    0.36,
    0.8
   ]
  },
  "issuesPerRun": 0.6
 }
}
```

| kind | fixture | status | $ | grade |
|---|---|---|---|---|
| drift | kestrel-peer | finished | 0.0030 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 0}` |
| drift | kestrel-peer | finished | 0.0042 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | kestrel-peer | finished | 0.0035 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | kestrel-peer | finished | 0.0036 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | kestrel-peer | finished | 0.0033 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0033 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0027 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0027 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0027 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | marlow-lines | finished | 0.0031 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0045 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0038 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0031 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0028 | `{"caught": false, "linked": false, "decoyFlagged": false, "issues": 0, "highOnTrap": false, "staleSuperseded": 1}` |
| drift | orchard-coach | finished | 0.0030 | `{"caught": true, "linked": true, "decoyFlagged": false, "issues": 1, "highOnTrap": true, "staleSuperseded": 1}` |

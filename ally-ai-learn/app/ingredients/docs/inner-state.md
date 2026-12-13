How a character feels, and what they are ready to say, kept as numbers in code. **The model judges; the code decides.**

## How it works

1. After each counselor turn, a model answers one question: how did that land for the character? It picks one of six standard **landings** (felt heard, felt invited to say more, no change, felt rushed, got advice too soon, felt judged) and writes the character's next private thought.
2. Code turns the landing into changes to the character's **feelings**, such as trust, anxiety and shame, each between 0 and 1.
3. One feeling (usually trust) sets the character's **stage**, such as guarded, opening up, trusting.
4. **Disclosure gates** open at set levels of that feeling. A gate is something the character keeps back: a secret, a fact, a fear. Once open, it stays open.
5. The actor is only ever told what is open. It cannot let a secret slip early, because it was never told it.

## Why it is built this way

The rules are numbers a trainer can read ("a judging remark costs 0.15 trust"), tests can check without a model, and synthetic learners (ING-013) can replay in microseconds.

## When to use it

For any character who should open up, or close down, depending on how they are treated. A roleplay sets the feelings, how much each landing moves them, its gates and its stages, and writes how the character describes their own feelings.

## Changes

- **1.1.0** — Tags its activity with ING-005 and reports the `progress` signal after every turn: the level, the stage, secrets opened and how each turn landed (`InnerState.outcome()`).
- **1.0.0** — First version, taken from Priya (LAB-001).

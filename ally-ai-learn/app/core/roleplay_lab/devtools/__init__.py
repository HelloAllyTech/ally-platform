"""Claude Code's tools for building and tuning Lab roleplays.

Each is a command run from a working copy, with real models, that sends
nothing to ally-be: ``probe`` (one counselor move, many times), ``precheck``
(the cases' labels and wording, in seconds), ``chat`` (type as the counselor
and watch the warm lane), ``longcall`` (role slips, repetition and early
insight over long calls) and ``ci`` (the test cases in GitHub Actions). Every
one builds the roleplay's own agents through the same path a call or
:class:`~app.core.roleplay_lab.practice.TextLab` uses, so each agent runs on
the model and temperature the roleplay gives it, and prints which model serves
each agent first. See ``docs/roleplay-lab-tools.md``.
"""

Prompts are kept as files beside the roleplay's code, reviewed and versioned with it. Values are written `{{like_this}}`, so JSON examples in a prompt need no escaping.

## Why strict

Filling a template is strict: a missing value, or a placeholder left over, is an error. Each roleplay's tests render every prompt, so a mistake fails a test rather than being heard by a person training.

## Changes

- **1.0.0** — First version, built with the Lab.

# ai0 Skills

<p align="center">
  <img src="../docs/assets/sb-quality.svg" alt="Quality or That's a Paddlin'" width="512">
</p>

This directory contains the operational skills for `ai0` and `j0`. They enforce disk verification, modular architecture, atomic `_ai0` patches, and strict text hygiene in AI coding sessions.

## Included skills

| File | Language | Purpose |
| --- | --- | --- |
| `ai0-perkele-architect-5.1.01.en.md` | EN | Core architecture and execution protocol for `ai0` and `j0`. Enforces downward stratification, IIFE and EventBus modularity, decision tables, automated verification, and `_ai0` patch syntax. |
| `ai0-perkele-session-handoff.en.json` | EN | Context-saturation recovery prompt. Outputs a continuity manifest and a `_ai0` `DUMP` block to resume work in a clean session. |
| `noslop.md` | EN / ES | Deterministic anti-AI-slop filter for human-facing text. Bans em-dashes, formulaic contrasts, filler openings, and fabricated claims. |
| `noslop-docs.md` | ES | Technical documentation rules for READMEs, guides, and references. Enforces the skeptical-reader model, Diataxis separation, and ASD-STE100 sentence precision. |

## Setup

1. Load `ai0-perkele-architect-5.1.01.en.md`, `noslop.md`, and `noslop-docs.md` in your AI client.
2. Verify that the assistant opens with `[ai0 v5.1.01]` and requests disk reads before editing files.
3. If the assistant truncates code, invents paths, or skips a gate, send `PERKELE`, `PADDLIN`, or `TABLA`.
4. If a long session saturates and repeats errors, run `ai0-perkele-session-handoff.en.json` to start a clean session.

## Forced audit

When you send `PERKELE`, `PADDLIN`, or `TABLA`, the assistant must stop output and run four steps:

1. Halt all code generation, plans, and side tracks.
2. Re-read the active skill and list every violated rule.
3. Classify the root cause as a directive conflict or a skipped pre-emission gate.
4. Propose a structural invariant or workflow gate fix instead of a one-off patch.

## Credits

Created by Santiago Bustelo (Perkele Prompting, inspired by Linus Torvalds' *Management by Perkele*).

- Perkele Coding: https://santiagobustelo.medium.com/perkele-coding-ed60e900e149
- The AI Perkele Suit: https://medium.com/santiago-bustelo-in-english/the-ai-perkele-suit-a-framework-for-measuring-real-world-ai-pain-03e3d64f1ff8
- Gemini's Technical Confession: https://santiagobustelo.medium.com/gemini-just-confirmed-the-effectiveness-of-perkele-prompting-a-technical-confession-c28458df9a2c

---

_ai0 & j0 v5.1.01 • 2026-12-22 • Santiago Bustelo • [Apache 2.0 / CC BY 4.0 License](../LICENSE)_
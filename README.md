# ai0

Skills, libraries, and local tooling for full-stack and front-end developers who want to stop fighting AI-generated slop in their own codebase.

AI coding assistants degrade fast once files grow. They mix HTML, CSS, and JavaScript, duplicate sources of truth, and smuggle technical debt until every fix breaks unrelated code.

`ai0` takes a mechanical approach. You work with any AI chat you already use (paid or free, zero API keys) through a local filesystem workspace with static audits, atomic patches, and rollback. You deploy standard HTML, CSS, Vanilla ES2020+ JavaScript, and PHP 8.2+ on static hosts or USD 2/month shared servers with zero Node/npm build chains.

<p align="center">
  <img src="./docs/assets/sb-quality.svg" alt="Quality or That's a Paddlin'" width="512">
</p>

Zero spyware. Zero AI slop and technical debt under the rug. Zero deployment surprises.

## Quick start (30 seconds)

1. Symlink or copy `ai0/` and `j0/` into your project root as `_ai0` and `_j0`.
2. Add `_*` to `.gitignore` so the leading underscore excludes tooling from dumps and version control.

```bash
cd /path/to/your-project
ln -s /path/to/ai0/ai0 _ai0
ln -s /path/to/ai0/j0 _j0
echo "_*" >> .gitignore
```

3. Open `http(s)://(your-local-server)/_ai0/` in a browser to launch the workspace.
4. Load `skills/ai0-perkele-architect-5.1.01.en.md` together with `skills/noslop.md` and `skills/noslop-docs.md` in your AI chat.

You can also place `j0` inside `_ai0/` because `ai0` checks that path on boot. To scope work to a single subfolder, copy a stub from `ai0/stubs/` (`ai0view.php`, `ai0patch.php`, or `ai0build.php`).

## Three pieces, one distribution

`ai0`, `j0`, and `skills` ship together as one coordinated system:

1. **`ai0` (the tooling, `ai0/`):** A local control panel that turns any AI chat into a project-aware agent. It builds token-efficient context dumps, runs static quality gates (`AUDIT`, `MAP`, `TEST`), and applies multi-file patches atomically with `_📦` backups and rollback.
2. **`j0` (the library, `j0/`):** A 2 KB kernel and zero-dependency PHP 8.2+ and Vanilla JS utilities. You can adopt individual pieces or use it as the backbone to eliminate the [11 Toxic Enterprise Patterns](docs/5000-in-depth/0010-j0-architecture-vs-enterprise-patterns.md).
3. **`skills` (the protocols, `skills/`):** Operational directives tested on real projects. Core files include `ai0-perkele-architect-5.1.01.en.md`, `ai0-perkele-session-handoff.en.json`, `noslop.md`, and `noslop-docs.md`. See [skills/README.md](skills/README.md) for the full list.

## What ships in `ai0/`

| Tool | Purpose |
| --- | --- |
| **`Files`** | File browser with Tree and Miller Column views, `View` inspector, `Dump` context generator, `Purge`, `Restore`, folder color labels, `.ai0root.json` icons, live search, and the topbar Omnibar. |
| **`patcher`** | Atomic multi-file applier for `_ai0` commands (`CREATE`, `PATCH`, `MOVE`, `DISABLE`, `DISCARD`, `DUMP`, `TREE`, `GREP`, `MAP`, `AUDIT`, `TEST`, `FNBASE`, `FNDIFF`) with staged hunk recovery, `=== ROOT` checks, `_📦` backups, Dry-Run preview, and `php -l` validation. |
| **`Settings`** | Interface and file-listing typography (system fonts or Google Fonts), base font size and weight, UI bundle rebuilds, and `DEBUG` mode. |

## Website and documentation

Project home: https://ai0.bustelo.com.ar/

See [docs/README.md](docs/README.md) for the documentation map:

- `docs/0010-quickguides/`: Setup, building a `j0` app, `j0.vfs`, progressive adoption, and customization.
- `docs/0020-ai-reference/`: PHP and JS API references, `j0` and `IPAX` rules, `FS = SSOT` naming contracts, and `ai0` workflows for AI sessions.
- `docs/0030-modules/`: Per-module technical contracts mirrored outside `src/`.
- `docs/5000-in-depth/`: Architectural essays, enterprise pattern comparisons, and AI failure-mode analyses.
- `docs/9000-design-log/`: Chronological release log and design notes.

## Repository layout

```text
skills/  operational protocols (ai0-perkele-architect, handoff, noslop, noslop-docs)
ai0/     local AI development workspace (Files, patcher, audit, Settings, stubs)
j0/      zero-dependency PHP/JS library (required by ai0/ and usable standalone)
docs/    quick guides for humans, reference specs for AI, and design log
```

## License

Source code (`ai0/`, `j0/`) uses the Apache 2.0 license. Documentation, skills, and declarative data use [CC BY 4.0](LICENSE).

## Support and consulting

`ai0` and `j0` are tools I built for my own work and chose to share because the problem is not only mine. Code does not write itself, and every tool that helps an AI produce clean work requires human time and judgment behind it.

This repository provides the core pieces needed to test and validate the approach. More complex modules and private tooling remain reserved for my own work and for people who support the project.

AI is changing software business models, and this project is an active experiment in a different one. Supporting `ai0` is not a transaction to unlock features. It is a way to say thanks for what was already delivered, face to face instead of through an anonymous payment and an email.

Active consulting focus:

- Reducing AI-generated technical debt in real codebases and tightening verification gates.
- Scaling quality in design processes and Design Systems through [IPAX](https://ipax.bustelo.com.ar/).
- Monetization, market acceptance, user research, and design-engineering integration.

Book a consulting session at [bustelo.com.ar](https://bustelo.com.ar/) to review a codebase together, discuss architecture and AI workflows, or back the project directly.

## About the author

I started programming in 1983 and became an interaction designer in 1996, building business simulators for cultural transformation in the Southern Cone.

Over three decades, I have delivered more than 1,000 projects across more than 40 industries and the public sector, leading teams and innovation initiatives for Fortune Global 500 companies including Microsoft, Santander, HSBC, HP, Nestlé, Grupo Itaú, Coca-Cola, Grupo Telefónica, and Mondelez (plus work under NDA).

- Founder and Director at [Kambrica](https://www.kambrica.com/), with more than 20 years working on accessibility and legislation advocacy in Argentina.
- Speaker at [Rosenfeld Media / Rosenverse](https://rosenverse.rosenfeldmedia.com/people/santiago-bustelo) (2026) and creator of [IPAX](https://ipax.bustelo.com.ar/).
- Founder of IxDA Buenos Aires (2009), first IxDA Regional Coordinator for Latin America (2010), and Chair of Interaction South America (2014).
- Jury member for international awards including the Interaction Awards and MIT Innovators Under 35.
- Regional Expert for Latin America on the Oxford Insights Human-Centred Public Services Index (2022), speaker across 38 faculties and institutions, and professor at 11 universities in Argentina, the United States, Chile, and Colombia, with more than 100 talks and workshops across 24 cities.

---

_ai0 & j0 v5.0.19 • 2026-12-22 • Santiago Bustelo • [Apache 2.0 / CC BY 4.0 License](LICENSE)_

# Storybook & UI Config Viewer for VS Code

Inspect `.storybook/main.*`, `.storybook/preview.*`, `chromatic.config.json` and `components.json` files in VS Code without starting Storybook, Chromatic or Node build tooling. Component libraries often accumulate hardcoded `projectToken` values in `chromatic.config.json`, missing `@storybook/addon-a11y` checks, disabled accessibility rules, overly broad story globs, or incomplete shadcn/Tailwind alias maps in `components.json`. This extension parses those configs statically in plain JavaScript with zero network or subprocess calls.

![Storybook & UI Config Viewer showing addons, story globs, design-system aliases and a11y hygiene audit](images/screenshot.png)

## What it opens

- `.storybook/main.*` configs (`framework`, `stories` globs, `addons`, `staticDirs`, `docs.autodocs`, `core.disableTelemetry`).
- `.storybook/preview.*` configs (`parameters`, `controls`, `backgrounds`, `viewport`, `a11y`, `decorators`, `tags`).
- `chromatic.config.json` visual regression configs (`projectId`, `projectToken`, `buildScriptName`, `onlyChanged`, `externals`, `exitZeroOnChanges`, `autoAcceptChanges`).
- `components.json` design-system and shadcn/ui configs (`style`, `rsc`, `tsx`, `tailwind` settings, `iconLibrary` and `aliases`).

## The free part

- Project summary bar: shows format (`Storybook Main`, `Storybook Preview`, `Chromatic Config`, or `UI Components Config`), line count, total entries, addons and story globs, aliases and design settings, hygiene checks, and static findings.
- Entries table: lists every framework, addon, story glob, preview parameter, Chromatic flag, Tailwind setting, or alias with scope, value, posture, and finding status.
- Addons & Globs view: maps registered Storybook addons, story glob patterns, framework adapters, and Chromatic build hooks.
- Aliases & Design view: summarizes `components.json` path aliases (`components`, `utils`, `ui`, `lib`, `hooks`), Tailwind CSS variables, RSC/TSX flags, and preview parameters.
- A11y & Hygiene view: flags hardcoded `projectToken` in `chromatic.config.json`, `autoAcceptChanges: true`, `exitZeroOnChanges: true`, missing `@storybook/addon-a11y`, disabled a11y rules in preview, overly broad story globs, and missing shadcn aliases or CSS variables.

## The Pro tools, with 1 free try

Pro adds the audit, diff and export steps: generate a Markdown Storybook and UI hygiene audit for one file or a folder, compare two Storybook or UI config files in Markdown, or export Markdown and CSV inventories locally. Your first try of each Pro tool is free. Zovo Pro is USD 19 once, and the team licence is USD 59.

## Why not plain text

Frontend monorepos spread Storybook addons, preview parameters, Chromatic CI flags and shadcn aliases across TypeScript and JSON files. A local visual inspector puts the addon matrix, alias map and a11y findings on one screen.

## More tools by Zovo

See full docs and install options at [vscode.zovo.one/extensions/zovo-storybook-chromatic-viewer/](https://vscode.zovo.one/extensions/zovo-storybook-chromatic-viewer/), browse all Zovo VS Code extensions at [vscode.zovo.one](https://vscode.zovo.one/), or explore [Zovo Pro](https://vscode.zovo.one/pro/).

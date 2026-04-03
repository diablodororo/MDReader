# MD Reader

MD Reader is a lightweight Markdown reader built with Tauri.

## Features

- Open `.md` and `.markdown` files from the app
- Drag and drop Markdown files into the window
- Open Markdown files from Finder on macOS
- Multi-tab reading with reload and tab switching shortcuts
- Built-in syntax highlighting
- Native macOS app bundle and DMG packaging

## Development

Requirements:

- Node.js 18+
- Rust toolchain

Install dependencies:

```bash
npm install
```

Run in development:

```bash
npm run start
```

Build the renderer bundle:

```bash
npm run build:renderer
```

Create a production build:

```bash
npm run dist
```

## Packaging

Tauri build outputs are generated under `src-tauri/target/`.

The app version is defined in:

- `package.json`
- `src-tauri/tauri.conf.json`

## Release Notes

See [RELEASE_NOTES.md](./RELEASE_NOTES.md) for the latest release summary.

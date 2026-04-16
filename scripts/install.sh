#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "Installing ts.tonyai.au translation dashboard"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: node is not installed. Install Node.js 20+ first." >&2
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "Error: npm is not installed. Install npm first." >&2
  exit 1
fi

NODE_MAJOR="$(node -p "Number(process.versions.node.split('.')[0])")"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "Error: Node.js 20+ is required. Current version: $(node -v)" >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example. Edit it before production use."
fi

echo "Installing server dependencies"
npm ci

echo "Installing client dependencies"
npm --prefix client ci

if [ "${RUN_DB_INIT:-0}" = "1" ]; then
  echo "Initializing database"
  npm run db:init
else
  echo "Skipping database initialization. Run with RUN_DB_INIT=1 to create tables and seed admin."
fi

echo "Building client"
npm run build

echo "Install complete."
echo "Start the app with: npm start"

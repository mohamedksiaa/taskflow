#!/usr/bin/env bash
# Construire les images et les envoyer sur Docker Hub (Linux / macOS / Git Bash)
# Utilisation : ./scripts/build-push.sh [version] [utilisateur]
set -euo pipefail
VERSION="${1:-v1}"
USER_HUB="${2:-medmohamed}"
cd "$(dirname "$0")/.."

docker login
docker build --build-arg APP_VERSION="$VERSION" -t "$USER_HUB/taskflow-backend:$VERSION" ./backend
docker build -t "$USER_HUB/taskflow-frontend:$VERSION" ./frontend
docker push "$USER_HUB/taskflow-backend:$VERSION"
docker push "$USER_HUB/taskflow-frontend:$VERSION"
echo "Terminé : https://hub.docker.com/u/$USER_HUB"

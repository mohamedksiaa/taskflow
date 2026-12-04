#!/usr/bin/env bash
# Supprime toute l'application du cluster (le namespace contient tout)
set -e
cd "$(dirname "$0")/.."
kubectl delete -f k8s/ --ignore-not-found
kubectl get ns taskflow 2>/dev/null || echo "Namespace taskflow supprimé."

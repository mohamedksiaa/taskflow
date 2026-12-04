# TaskFlow · Gestionnaire de tâches conteneurisé (Docker + Kubernetes)

![CI](../../actions/workflows/ci.yml/badge.svg)

Projet de virtualisation / cloud : une application web complète, découpée en **3 services**, conteneurisée avec **Docker** et déployée sur **Kubernetes**.

![Capture de l'application](docs/captures/00-application.png)

## Fonctionnalités

- **CRUD complet** des tâches : créer, lire, modifier, supprimer
- Priorité (basse / moyenne / haute), statut (à faire / en cours / terminée), date d'échéance
- **Tableau de bord** : total, à faire, en cours, terminées, en retard, barre de progression
- **Recherche** et **filtres** par statut et priorité
- Données **persistantes** dans PostgreSQL
- Bandeau « Servi par le Pod » + bouton **« Tester la répartition de charge »** : on voit en direct quel Pod Kubernetes répond et dans quelle version

## Architecture

```mermaid
flowchart LR
    U[Navigateur] -->|NodePort 30080| F
    subgraph Cluster Kubernetes - namespace taskflow
        F[frontend<br/>Nginx · 2 Pods] -->|/api → Service backend:3000| B[backend<br/>Node.js/Express · 3 Pods<br/>HPA 2→6]
        B -->|Service postgres:5432| D[(PostgreSQL<br/>1 Pod)]
        D --- V[(PVC 1 Go)]
        C[ConfigMap] -.-> B
        S[Secret] -.-> B
        S -.-> D
    end
```

| Service | Technologie | Rôle | Image |
|---|---|---|---|
| `frontend` | Nginx + HTML/CSS/JS | Sert l'interface et redirige `/api` vers le backend (reverse proxy) | `medmohamed/taskflow-frontend` |
| `backend` | Node.js 20 + Express | API REST, validation, accès à la base | `medmohamed/taskflow-backend` |
| `postgres` | PostgreSQL 16 | Stockage des tâches | `postgres:16-alpine` |

### API REST

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/tasks?status=&priority=&q=` | Liste (avec filtres et recherche) |
| GET | `/api/tasks/stats` | Statistiques du tableau de bord |
| GET | `/api/tasks/:id` | Une tâche |
| POST | `/api/tasks` | Créer |
| PUT | `/api/tasks/:id` | Modifier |
| DELETE | `/api/tasks/:id` | Supprimer |
| GET | `/api/info` | Pod qui répond (hostname), version |
| GET | `/api/health/live` · `/api/health/ready` | Santé (probes Kubernetes) |

## Arborescence

```
taskflow/
├── backend/                 API Node.js
│   ├── src/server.js        routes REST
│   ├── src/db.js            connexion PostgreSQL + création de la table
│   └── Dockerfile
├── frontend/                Interface web
│   ├── public/              index.html, style.css, app.js
│   ├── nginx.conf.template  config Nginx (reverse proxy /api)
│   └── Dockerfile
├── docker-compose.yml       toute l'appli en local avec Docker
├── k8s/                     manifests Kubernetes (appliqués dans l'ordre)
│   ├── 00-namespace.yaml
│   ├── 01-configmap.yaml
│   ├── 02-secret.yaml
│   ├── 03-postgres.yaml     PVC + Deployment + Service ClusterIP
│   ├── 04-backend.yaml      Deployment (3 réplicas, probes, rolling update) + Service ClusterIP
│   ├── 05-frontend.yaml     Deployment (2 réplicas) + Service NodePort 30080
│   ├── 06-hpa.yaml          autoscaling du backend
│   └── optional/            ingress.yaml, pv-hostpath.yaml
├── scripts/                 build-push, demo (.sh et .ps1), cleanup
├── .github/workflows/       CI : test Docker + déploiement Kubernetes automatique
└── docs/                    guide de présentation + captures d'écran
```

---

## 1. Lancer avec Docker Compose (sur le PC)

Prérequis : Docker Desktop.

```powershell
cd taskflow
copy .env.example .env          # (Linux/Mac : cp .env.example .env)
docker compose up -d --build
docker compose ps
```

Ouvrir **http://localhost:8080**.

```powershell
docker compose logs -f backend   # logs de l'API
docker compose down              # arrêter (les données restent dans le volume)
docker compose down -v           # arrêter ET supprimer les données
```

Points importants du `docker-compose.yml` :
- **2 réseaux** : le frontend ne peut pas joindre la base directement, seul le backend le peut.
- **Volume** `db-data` : les tâches survivent à l'arrêt des conteneurs.
- **healthcheck** + `depends_on: condition: service_healthy` : l'API démarre seulement quand la base est prête.
- Seul le frontend publie un port (`8080:80`).

## 2. Publier les images sur Docker Hub

```powershell
.\scripts\build-push.ps1 -Version v1
.\scripts\build-push.ps1 -Version v2     # sert pour la démo du rolling update
```

(Linux / Git Bash : `./scripts/build-push.sh v1` puis `./scripts/build-push.sh v2`.)

> Si ton identifiant Docker Hub n'est pas `medmohamed`, remplace-le dans `k8s/04-backend.yaml`, `k8s/05-frontend.yaml` et passe `-User ton-id` au script.

## 3. Déployer sur Kubernetes

Fonctionne sur **Killercoda**, **Kubernetes de Docker Desktop**, minikube ou kind.

```bash
git clone https://github.com/<ton-compte>/taskflow.git
cd taskflow
kubectl apply -f k8s/
kubectl -n taskflow get all,pvc
```

Accès à l'application : **http://IP-DU-NOEUD:30080**
- Docker Desktop / kind : http://localhost:30080
- Killercoda : menu ☰ → **Traffic / Ports** → port `30080`

> Si `kubectl -n taskflow get pvc` reste en `Pending` (cluster sans stockage par défaut) :
> `kubectl apply -f k8s/optional/pv-hostpath.yaml`

### Démo guidée

```bash
./scripts/demo.sh            # Killercoda, Linux, Git Bash
.\scripts\demo.ps1           # PowerShell + Docker Desktop
```

Le script montre étape par étape : déploiement, objets créés, répartition de charge, scaling, auto-réparation, persistance, rolling update v1 → v2, rollback, ConfigMap et logs, HPA.

### Commandes utiles

```bash
kubectl -n taskflow get pods -o wide
kubectl -n taskflow scale deploy/backend --replicas=5
kubectl -n taskflow delete pod <nom-du-pod>                          # auto-réparation
kubectl -n taskflow set image deploy/backend backend=medmohamed/taskflow-backend:v2
kubectl -n taskflow rollout status deploy/backend
kubectl -n taskflow rollout undo deploy/backend                       # rollback
kubectl -n taskflow logs deploy/backend
kubectl delete -f k8s/                                                 # tout supprimer
```

### Bonnes pratiques Kubernetes appliquées

| Élément | Où | Pourquoi |
|---|---|---|
| Namespace | `00-namespace.yaml` | Isoler toute l'application, la supprimer en une commande |
| ConfigMap | `01-configmap.yaml` | Configuration séparée de l'image |
| Secret | `02-secret.yaml` | Identifiants de la base hors du code |
| PVC | `03-postgres.yaml` | Les données survivent à la suppression du Pod |
| Stratégie `Recreate` | PostgreSQL | Un seul Pod écrit sur le disque à la fois |
| Stratégie `RollingUpdate` (`maxUnavailable: 0`) | backend | Mise à jour sans coupure |
| readinessProbe / livenessProbe | backend, frontend, postgres | Pas de trafic vers un Pod pas prêt, redémarrage s'il bloque |
| requests / limits CPU et mémoire | tous | Planification correcte, nécessaire au HPA |
| Service ClusterIP | backend, postgres | Accessibles uniquement dans le cluster |
| Service NodePort | frontend | Seul point d'entrée depuis l'extérieur |
| HPA | `06-hpa.yaml` | Scaling automatique selon le CPU |
| Utilisateur non-root, image alpine | Dockerfiles | Sécurité, images légères |

## 4. Intégration continue (GitHub Actions)

À chaque `git push`, le workflow [`ci.yml`](.github/workflows/ci.yml) :
1. lance l'appli avec **docker compose** et teste le CRUD de l'API ;
2. crée un **vrai cluster Kubernetes** (kind), y déploie les manifests de `k8s/` ;
3. teste l'appli dans le cluster, puis le **scaling**, l'**auto-réparation**, la **persistance** (PVC), le **rolling update v1 → v2** et le **rollback**.

Les journaux de chaque exécution restent consultables dans l'onglet **Actions** du dépôt : c'est une preuve permanente que le déploiement Kubernetes fonctionne, même quand le cluster Killercoda a expiré.

## 5. Captures et vidéo

Voir [docs/PRESENTATION.md](docs/PRESENTATION.md) : liste des captures à faire, plan de démo pour la prof et explication de chaque objet Kubernetes.

| Capture | Contenu |
|---|---|
| ![](docs/captures/00-application.png) | L'application |

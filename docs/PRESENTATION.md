# Comment montrer le travail Kubernetes à la prof

Le problème : le cluster Killercoda disparaît au bout d'une heure. La solution : **avoir plusieurs preuves**, dont certaines permanentes.

| Preuve | Permanente ? | Effort |
|---|---|---|
| 1. Dépôt GitHub (code + manifests + README) | ✅ oui | faible |
| 2. Onglet **Actions** de GitHub : le déploiement Kubernetes refait automatiquement à chaque push, avec tous les logs `kubectl` | ✅ oui | aucun, c'est automatique |
| 3. Captures d'écran dans `docs/captures/` | ✅ oui | 20 min |
| 4. Vidéo de démo (3 à 5 min) | ✅ oui | 15 min |
| 5. Démo en direct sur **Kubernetes de Docker Desktop** (ton PC, pas de minuteur) | tant que le PC est allumé | 5 min d'installation |
| 6. Démo en direct sur Killercoda | ❌ 1 h | `git clone` + `kubectl apply -f k8s/` |

Le jour J, le plus sûr : démo en direct sur ton PC (5), et si quelque chose plante, tu montres la vidéo (4) et l'onglet Actions (2).

---

## Un cluster qui ne disparaît pas : Kubernetes de Docker Desktop

C'est gratuit et déjà sur ton PC.

1. Docker Desktop → ⚙️ **Settings** → **Kubernetes** → coche **Enable Kubernetes** → **Apply & restart** (quelques minutes la première fois).
2. Vérifie dans PowerShell :
   ```powershell
   kubectl config use-context docker-desktop
   kubectl get nodes        # un nœud "docker-desktop" en Ready
   ```
3. Déploie :
   ```powershell
   cd taskflow
   kubectl apply -f k8s/
   kubectl -n taskflow get pods -w      # attendre que tout soit Running, puis Ctrl+C
   ```
4. Ouvre **http://localhost:30080**.

Pour le HPA, il faut metrics-server (optionnel) :
```powershell
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl -n kube-system patch deploy metrics-server --type=json -p '[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'
```

Autres options gratuites : **minikube** ou **kind** (sur le PC, même principe). Les clusters cloud « gratuits » (Oracle Cloud Always Free, crédits étudiants Azure/GCP) demandent souvent une carte bancaire et du temps de configuration : pas nécessaire pour ce projet.

---

## Les captures à faire

Range-les dans `docs/captures/` avec ces noms, puis ajoute-les au tableau du README.

| Fichier | Commande / écran |
|---|---|
| `01-docker-compose.png` | `docker compose ps` (3 conteneurs *healthy*) |
| `02-docker-hub.png` | Page Docker Hub avec `taskflow-backend` (v1, v2) et `taskflow-frontend` |
| `03-apply.png` | `kubectl apply -f k8s/` |
| `04-get-all.png` | `kubectl -n taskflow get deploy,rs,pods,svc -o wide` |
| `05-pvc-config.png` | `kubectl -n taskflow get pvc,configmap,secret,hpa` |
| `06-app-k8s.png` | L'appli dans le navigateur sur le port 30080 + bouton « Tester la répartition de charge » cliqué |
| `07-load-balancing.png` | boucle `curl .../api/info` avec plusieurs hostnames différents |
| `08-scaling.png` | `kubectl -n taskflow scale deploy/backend --replicas=5` puis `get pods` |
| `09-self-healing.png` | `get pods -w` dans un terminal pendant `delete pod` dans l'autre |
| `10-persistance.png` | stats avant / `delete pod -l app=postgres` / stats après (identiques) |
| `11-rolling-update.png` | `set image ...:v2` + `rollout status` + `/api/info` qui affiche v2 |
| `12-rollback.png` | `rollout undo` + `rollout history` |
| `13-github-actions.png` | Onglet Actions de GitHub avec le workflow en vert ✅ |

Astuce : `./scripts/demo.sh` (ou `.\scripts\demo.ps1`) fait toutes ces étapes dans l'ordre, avec une pause entre chacune. Tu n'as qu'à faire une capture à chaque pause (Windows : `Win + Maj + S`).

## La vidéo

- Windows : **Win + Alt + R** (Xbox Game Bar) pour enregistrer, ou **OBS Studio** (gratuit).
- Lance `.\scripts\demo.ps1` et commente chaque étape en une phrase (voir plus bas).
- 3 à 5 minutes suffisent. Mets la vidéo sur YouTube en « non répertoriée » ou sur Google Drive, et ajoute le lien en haut du README.

---

## Plan de la démo devant la prof (≈ 5 min)

1. **L'appli** (30 s) : « C'est un gestionnaire de tâches avec un frontend, une API REST et une base PostgreSQL. » Créer, modifier, supprimer une tâche.
2. **Docker** (1 min) : montrer les deux `Dockerfile` et `docker-compose.yml`. « Chaque service a son image. Compose lance les 3 conteneurs, avec 2 réseaux séparés et un volume pour la base. »
3. **Docker Hub** (15 s) : les images v1 et v2.
4. **Kubernetes** (3 min) : `kubectl apply -f k8s/`, puis `get all`, répartition de charge, scaling, auto-réparation, persistance, rolling update. (`demo.ps1` fait tout.)
5. **GitHub Actions** (30 s) : « À chaque push, GitHub refait le déploiement Kubernetes complet et le teste automatiquement. »

## Ce qu'il faut savoir dire, objet par objet

| Objet | Dans le projet | La phrase à dire |
|---|---|---|
| **Namespace** `taskflow` | `00-namespace.yaml` | « Toute l'appli est rangée dans son propre espace, je peux la supprimer d'un coup. » |
| **ConfigMap** | `01-configmap.yaml` | « La configuration (adresse de la base, nom de la base) est séparée de l'image : je la change sans rebuild. » |
| **Secret** | `02-secret.yaml` | « Le mot de passe de la base n'est pas dans le code, il est injecté dans les Pods comme variable d'environnement. » |
| **PVC** | `03-postgres.yaml` | « Un disque réservé pour la base. Si le Pod PostgreSQL est supprimé, les données restent. » |
| **Deployment** | postgres, backend, frontend | « Je dis combien de copies je veux, Kubernetes les crée et les surveille. » |
| **ReplicaSet** | créé par chaque Deployment | « C'est lui qui garde le bon nombre de Pods et recrée ceux qui meurent. » |
| **Service ClusterIP** | `backend`, `postgres` | « Une adresse fixe interne au cluster. Le frontend appelle `backend`, le backend appelle `postgres`, sans connaître les IP des Pods. » |
| **Service NodePort** | `frontend` (30080) | « La seule porte d'entrée depuis l'extérieur. » |
| **Probes** | backend, frontend, postgres | « *readiness* : un Pod ne reçoit du trafic que quand il est prêt. *liveness* : s'il se bloque, Kubernetes le redémarre. » |
| **requests / limits** | tous les conteneurs | « Je réserve et je limite le CPU et la mémoire de chaque Pod. » |
| **RollingUpdate** | backend | « Les Pods sont remplacés un par un, l'appli ne s'arrête jamais pendant la mise à jour. » |
| **HPA** | `06-hpa.yaml` | « Si le CPU dépasse 50 %, Kubernetes ajoute des Pods tout seul, jusqu'à 6. » |

## Le chemin d'une requête

```
Navigateur
  → http://IP-du-nœud:30080           (Service NodePort "frontend")
  → un des 2 Pods Nginx                (sert la page / redirige /api)
  → http://backend:3000/api/tasks      (Service ClusterIP "backend")
  → un des 3 Pods Node.js              (logique, validation)
  → postgres:5432                      (Service ClusterIP "postgres")
  → le Pod PostgreSQL → disque (PVC)
```

## Questions probables de la prof

**Pourquoi un Service devant la base, alors qu'il n'y a qu'un Pod ?**
Parce que l'IP du Pod change à chaque recréation. Le nom `postgres` reste toujours valable.

**Pourquoi la base n'a qu'une réplique ?**
Plusieurs Pods PostgreSQL écrivant sur le même disque corromprait les données. Pour répliquer une base, il faudrait un StatefulSet avec une réplication propre à PostgreSQL : hors du sujet ici.

**Différence entre ConfigMap et Secret ?**
Même principe (des valeurs injectées dans les Pods), mais le Secret est réservé aux données sensibles : stocké à part, encodé en base64, et on peut en restreindre l'accès.

**Que se passe-t-il si on supprime le Deployment ?**
Le ReplicaSet et les Pods sont supprimés aussi, et personne ne les recrée. Le PVC, lui, reste tant qu'on ne le supprime pas.

**Pourquoi Nginx devant l'API ?**
Il sert les fichiers du site et redirige `/api` vers le backend : le navigateur ne parle qu'à une seule adresse, et le backend n'est pas exposé à l'extérieur.

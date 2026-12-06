# Azure deployment templates

This folder contains the Bicep templates used for the **manual Azure CLI production deployment**, plus `release.yml`, an inactive GitHub workflow kept only as a reference for a future automated release. Automated continuous deployment (GitHub OIDC) was deferred: its managed identity, federated credential, role assignment and verification workflow were removed on 6 December 2026. Deploy with the commands below.

`environment.bicep` sets `environmentMode: 'WorkloadProfiles'` explicitly. When the mode is omitted, Azure creates an **Express** environment, which rejects Azure Files storage registrations with `ExpressEnvironmentResourceNotSupported` and supports no init containers. The original `env-mymoneyin` was created that way and can only run code-only staging. Production runs in `env-mymoneyin-prod`.

## Approval and setup

1. Confirm what may be served through the API, what may be stored on Azure, and who may access it. The backend exposes certain source-derived values including fund histories and actual model inputs. Keep the gate disabled while permissions are unresolved. CORS only governs browser access. An authorized private deployment needs a separate access control such as internal ingress or an approved IP allow list.
2. Review the container benchmark in the readiness report. Choose a supported Azure region for each service. Register the approved runtime share in the Container Apps environment as read-only. It must contain the local serving layout under `data/` and `artifacts/`, including the files referenced by both manifests.
3. Configure the Azure Container Apps environment logging destination and retention. Use built-in Azure Monitor metrics for requests, failures, replica count, CPU and memory. Leave verbose request logging off. Enable a short-retention workspace only if operational logs are necessary and approved. Azure Files, log ingestion and usage beyond included quotas can add costs.
4. Choose the GHCR package visibility. The image is code-only, so a public package needs no runtime credential (see the registry note below). For a private package, use an authorized read-only credential for runtime pulls and pass it through the secure `registryReadToken` parameter. Deploy the `ghcr.io/m-thanu/mymoneyin-api@sha256:...` digest recorded by the publish workflow (`.github/workflows/publish-ghcr.yml`). For rollback, keep the previous digest together with the authorized input version it was verified against.
5. Deploy manually with Azure CLI (below). Automated CD through `release.yml` is a future enhancement: it would need a new federated identity scoped to the app, a protected GitHub environment and approval before being copied into `.github/workflows/`.
6. After the authorized rollout, verify `/live`, `/ready`, the actual frontend origin, deep links and API access from approved and unapproved networks. Check the Azure Monitor resource and readiness metrics after a scale-from-zero request.

For the future automated release only: set `AZURE_APPROVED_IMAGE` in a protected GitHub environment to the reviewed digest from a successful publish run. The manual release checks the requested digest against that variable and tests API health before uploading the frontend.

The templates default to internal ingress and serving disabled. A separately approved code-only staging deployment can enable external HTTPS with serving off so the Static Web Apps frontend can show the disabled-data message. An internal-only API requires client network access or a separate approved access architecture.

[Azure Container Apps ingress](https://learn.microsoft.com/en-us/azure/container-apps/ingress-how-to) · [Azure Files mounts](https://learn.microsoft.com/en-us/azure/container-apps/storage-mounts) · [Azure Static Web Apps routing](https://learn.microsoft.com/en-us/azure/static-web-apps/configuration)

## Deployed resources and cost guardrails

Use the commands below on a subscription with spending protection left in place. See the [deployment report](../../MYMONEYIN_AZURE_DEPLOYMENT_REPORT.md) for the actual inventory, region policy checks and deployed image reference.

| Resource | Name | Configuration |
| --- | --- | --- |
| Resource group | `rg-mymoneyin` | Southeast Asia metadata; resources in East Asia (the subscription policy allows only uaenorth, malaysiawest, indonesiacentral, koreacentral and eastasia) |
| Container Apps environment | `env-mymoneyin-prod` | `environmentMode` WorkloadProfiles, Consumption profile only, no log destination |
| Backend container app | `mymoneyin-ml-api` | 0 to 1 replicas, 0.5 vCPU / 1 GiB, target port 8000, HTTPS only, read-only `/inputs` mount, serving enabled |
| Storage | `stmymoneyinrt` / share `mymoneyin-inputs` | StorageV2 Standard_LRS, TLS 1.2, HTTPS only, anonymous blob access off; 1 GiB TransactionOptimized share holding the 84-file runtime bundle |
| Static Web App | `mymoneyin-web` | Free plan, `eastasia` |

```bash
# 1. Environment (explicit WorkloadProfiles mode; never Express).
az deployment group create -g rg-mymoneyin -f deploy/azure/environment.bicep -p location=eastasia
# 2. Runtime bundle: data/{processed,documentation/source_manifest.csv,research/training_table.csv}
#    and the complete artifacts/behaviour_volatility tree (its manifests hash every file).
export AZURE_STORAGE_ACCOUNT=stmymoneyinrt
export AZURE_STORAGE_KEY="$(az storage account keys list -g rg-mymoneyin -n stmymoneyinrt --query '[0].value' -o tsv)"
az storage file upload-batch --destination mymoneyin-inputs --source <runtime-bundle-dir>
# 3. Register the share read-only (the key stays in a shell variable and is stored by Azure as a secret).
az containerapp env storage set -g rg-mymoneyin -n env-mymoneyin-prod --storage-name mymoneyininputs   --azure-file-account-name stmymoneyinrt --azure-file-account-key "$AZURE_STORAGE_KEY"   --azure-file-share-name mymoneyin-inputs --access-mode ReadOnly
unset AZURE_STORAGE_KEY
# 4. Backend only (deployFrontend=false leaves the Static Web App untouched).
az deployment group create -g rg-mymoneyin -n mymoneyin-ml-api -f deploy/azure/main.bicep   -p containerEnvironmentId=<env-mymoneyin-prod resource id> location=eastasia deployFrontend=false      image=ghcr.io/m-thanu/mymoneyin-api@sha256:<digest> storageName=mymoneyininputs      corsOrigins=https://nice-mud-0f8e5b800.8.azurestaticapps.net servingAuthorized=true externalIngress=true
# 5. Frontend: rebuild with only the API URL changed, then upload to the existing Free Static Web App.
cd frontend && VITE_API_URL=https://<backend-fqdn> npm run build
SWA_CLI_DEPLOYMENT_TOKEN="$(az staticwebapp secrets list -g rg-mymoneyin -n mymoneyin-web --query properties.apiKey -o tsv)"   npx @azure/static-web-apps-cli@2.1.0 deploy ./dist --env production
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before commands that take `/subscriptions/...` IDs.

- **Sizing (measured locally, 6 December 2026).** The code-only image was run with Docker CPU and memory limits and the authorized inputs mounted read-only. At 0.5 vCPU / 1 GiB it was ready about 20 s after container start, peaked at 215 MiB (cgroup high-water mark) and served 118 uncached SHAP explanations at 16-way concurrency with p95 3.5 s. At 0.25 vCPU / 0.5 GiB it also worked (peak 214 MiB) but took about 58 s to start and p95 rose to 11 s. Azure adds image pull and Azure Files mount time to a scale-from-zero start; the startup probe allows 120 s.
- **Free grants.** Consumption billing has a monthly free grant of vCPU-seconds, GiB-seconds and requests per subscription. With minimum replicas 0, idle time is not billed; each wake keeps one replica active for the scale-down cooldown. Check the current grant on the Azure pricing page and set a budget alert before enabling external ingress.
- **Logging.** `--logs-destination none` avoids Log Analytics ingestion charges. Built-in Azure Monitor metrics (requests, replicas, CPU, memory, restarts) remain available. The image disables uvicorn access logs and the template sets `LOG_LEVEL=WARNING`.
- **Registry.** GitHub's Packages billing page (checked 6 December 2026) states that Container registry storage and bandwidth are currently free, with at least one month's notice before any change, and that public packages are free. Private packages could then draw on the plan quota (Free: 500 MB storage, 1 GB transfer per month), and scale-from-zero pulls from Azure happen outside Actions. The image contains only code that is already in this public repository, so a public package needs no runtime credential; leave `registryUsername` empty in that case. Making a package public cannot be undone. Delete superseded image versions periodically either way.
- **Not used.** No virtual machines, Azure ML compute, GPUs, Azure Container Registry, Log Analytics workspace or paid Static Web Apps plan.

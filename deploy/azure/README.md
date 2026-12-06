# Azure release template

This folder contains an inactive release workflow and a Bicep template. The template expects an existing Container Apps environment with a Consumption profile and a registered read-only Azure Files share. Use separate resource groups or approved subscriptions as appropriate. The workflow assumes the app and Static Web App already exist.

## Approval and setup

1. Confirm what may be served through the API, what may be stored on Azure, and who may access it. The backend exposes certain source-derived values including fund histories and actual model inputs. Keep the gate disabled while permissions are unresolved. CORS only governs browser access. An authorized private deployment needs a separate access control such as internal ingress or an approved IP allow list.
2. Review the container benchmark in the readiness report. Choose a supported Azure region for each service. Register the approved runtime share in the Container Apps environment as read-only. It must contain the local serving layout under `data/` and `artifacts/`, including the files referenced by both manifests.
3. Configure the Azure Container Apps environment logging destination and retention. Use built-in Azure Monitor metrics for requests, failures, replica count, CPU and memory. Leave verbose request logging off. Enable a short-retention workspace only if operational logs are necessary and approved. Azure Files, log ingestion and usage beyond included quotas can add costs.
4. Choose the GHCR package visibility. The image is code-only, so a public package needs no runtime credential (see the registry note below). For a private package, use an authorized read-only credential for runtime pulls and pass it through the secure `registryReadToken` parameter. Deploy the `ghcr.io/m-thanu/mymoneyin-api@sha256:...` digest recorded by the publish workflow (`.github/workflows/publish-ghcr.yml`). For rollback, keep the previous digest together with the authorized input version it was verified against.
5. Set up a protected GitHub environment named `azure-production`, restrict deployment to `main` and enable a reviewer where supported. Set environment variables `VITE_API_URL`, `AZURE_RESOURCE_GROUP` and `AZURE_CONTAINER_APP`. Configure Azure federated identity secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, and `AZURE_STATIC_WEB_APPS_API_TOKEN`. Scope the Azure identity to the existing app. After approval, copy the workflow into `.github/workflows/` and use its manual dispatch with the approval value.
6. After the authorized rollout, verify `/live`, `/ready`, the actual frontend origin, deep links and API access from approved and unapproved networks. Check the Azure Monitor resource and readiness metrics after a scale-from-zero request.

The templates default to internal ingress and serving disabled. Enable external HTTPS only for the authorized access model. An internal-only API cannot be reached by ordinary browsers on the public Static Web Apps site. That combination requires client network access to the API or a separate approved access architecture.

[Azure Container Apps ingress](https://learn.microsoft.com/en-us/azure/container-apps/ingress-how-to) · [Azure Files mounts](https://learn.microsoft.com/en-us/azure/container-apps/storage-mounts) · [Azure Static Web Apps routing](https://learn.microsoft.com/en-us/azure/static-web-apps/configuration)

## Proposed resources and zero-cost guardrails

Nothing below has been run. Use it only after the approvals above, on a subscription with spending protection left in place.

| Resource | Proposed name | Configuration |
| --- | --- | --- |
| Resource group | `rg-mymoneyin` | One region close to users |
| Container Apps environment | `env-mymoneyin` | Consumption only, logs destination `none` |
| Backend container app | `mymoneyin-api` | 0 to 1 replicas, 0.5 vCPU / 1 GiB, target port 8000, HTTPS only |
| Static Web App | `mymoneyin-web` | Free plan, `eastasia` (Free is offered in a subset of regions) |

```bash
az group create -n rg-mymoneyin -l <region>
az containerapp env create -n env-mymoneyin -g rg-mymoneyin -l <region> --logs-destination none
# After the authorized Azure Files share is registered as read-only storage:
az deployment group create -g rg-mymoneyin -f deploy/azure/main.bicep \
  -p containerEnvironmentId=<env-resource-id> image=ghcr.io/m-thanu/mymoneyin-api@sha256:<digest> storageName=<storage> \
     corsOrigins=https://<static-web-app-host> servingAuthorized=false externalIngress=false
```

- **Sizing (measured locally, 6 December 2026).** The code-only image was run with Docker CPU and memory limits and the authorized inputs mounted read-only. At 0.5 vCPU / 1 GiB it was ready about 20 s after container start, peaked at 215 MiB (cgroup high-water mark) and served 118 uncached SHAP explanations at 16-way concurrency with p95 3.5 s. At 0.25 vCPU / 0.5 GiB it also worked (peak 214 MiB) but took about 58 s to start and p95 rose to 11 s. Azure adds image pull and Azure Files mount time to a scale-from-zero start; the startup probe allows 120 s.
- **Free grants.** Consumption billing has a monthly free grant of vCPU-seconds, GiB-seconds and requests per subscription. With minimum replicas 0, idle time is not billed; each wake keeps one replica active for the scale-down cooldown. Check the current grant on the Azure pricing page and set a budget alert before enabling external ingress.
- **Logging.** `--logs-destination none` avoids Log Analytics ingestion charges. Built-in Azure Monitor metrics (requests, replicas, CPU, memory, restarts) remain available. The image disables uvicorn access logs and the template sets `LOG_LEVEL=WARNING`.
- **Registry.** GitHub's Packages billing page (checked 6 December 2026) states that Container registry storage and bandwidth are currently free, with at least one month's notice before any change, and that public packages are free. Private packages could then draw on the plan quota (Free: 500 MB storage, 1 GB transfer per month), and scale-from-zero pulls from Azure happen outside Actions. The image contains only code that is already in this public repository, so a public package needs no runtime credential; leave `registryUsername` empty in that case. Making a package public cannot be undone. Delete superseded image versions periodically either way.
- **Not used.** No virtual machines, Azure ML compute, GPUs, Azure Container Registry, Log Analytics workspace or paid Static Web Apps plan.

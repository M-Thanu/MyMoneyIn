// Manual deployment template: review deploy/azure/README.md and the deployment report before use.
@description('Existing non-Express Azure Container Apps environment ID (env-mymoneyin-prod, environmentMode WorkloadProfiles) with a Consumption workload profile. Express environments cannot register Azure Files storage.')
param containerEnvironmentId string
param location string = resourceGroup().location
@description('Static Web Apps Free is offered only in some regions; East Asia is the closest to Sri Lanka.')
@allowed(['eastasia', 'westeurope', 'eastus2', 'centralus', 'westus2'])
param staticWebAppLocation string = 'eastasia'
param backendName string = 'mymoneyin-ml-api'
param frontendName string = 'mymoneyin-web'
@description('Immutable ghcr.io image reference with an @sha256 digest.')
param image string
@description('Existing environment storage registration backed by an authorized read-only Azure Files share.')
param storageName string = ''
param corsOrigins string = ''
param externalIngress bool = false
param servingAuthorized bool = false
@description('Set false to deploy only the backend and leave the existing Static Web App untouched.')
param deployFrontend bool = true
@description('Port uvicorn listens on (the image PORT variable).')
param targetPort int = 8000
@description('Measured locally: 0.5 vCPU starts in about 20 s with a 215 MiB peak; 0.25 vCPU works but starts in about 58 s. Memory follows the Consumption 1:2 ratio.')
@allowed(['0.25', '0.5'])
param cpu string = '0.5'
@description('Leave empty when the code-only GHCR package is public; otherwise supply a read-only token.')
param registryUsername string = ''
@secure()
param registryReadToken string = ''

var usesRegistryCredentials = !empty(registryUsername)
var mountInputs = servingAuthorized && !empty(storageName)
var exposeIngress = externalIngress && (!servingAuthorized || mountInputs)

resource backend 'Microsoft.App/containerApps@2024-03-01' = {
  name: backendName
  location: location
  properties: {
    managedEnvironmentId: containerEnvironmentId
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: exposeIngress
        targetPort: targetPort
        transport: 'auto'
        allowInsecure: false
        corsPolicy: empty(corsOrigins) ? null : {
          allowedOrigins: split(corsOrigins, ',')
          allowedMethods: ['GET', 'POST']
          allowedHeaders: ['Content-Type']
          allowCredentials: false
        }
      }
      secrets: usesRegistryCredentials ? [{ name: 'registry-read', value: registryReadToken }] : []
      registries: usesRegistryCredentials ? [{
        server: 'ghcr.io'
        username: registryUsername
        passwordSecretRef: 'registry-read'
      }] : []
    }
    template: {
      scale: { minReplicas: 0, maxReplicas: 1 }
      volumes: mountInputs ? [{ name: 'inputs', storageType: 'AzureFile', storageName: storageName }] : []
      containers: [{
        name: 'api'
        image: image
        resources: { cpu: json(cpu), memory: cpu == '0.25' ? '0.5Gi' : '1Gi' }
        volumeMounts: mountInputs ? [{ volumeName: 'inputs', mountPath: '/inputs' }] : []
        env: [
          { name: 'PORT', value: string(targetPort) }
          { name: 'SERVING_AUTHORIZED', value: mountInputs ? 'true' : 'false' }
          { name: 'LOG_LEVEL', value: 'WARNING' }
          { name: 'EXPLANATION_CACHE_SIZE', value: '16' }
        ]
        probes: [
          { type: 'Startup', httpGet: { path: '/live', port: targetPort }, periodSeconds: 5, failureThreshold: 24 }
          { type: 'Liveness', httpGet: { path: '/live', port: targetPort }, periodSeconds: 30 }
          { type: 'Readiness', httpGet: { path: mountInputs ? '/ready' : '/live', port: targetPort }, periodSeconds: 10 }
        ]
      }]
    }
  }
}

resource frontend 'Microsoft.Web/staticSites@2023-12-01' = if (deployFrontend) {
  name: frontendName
  location: staticWebAppLocation
  sku: { name: 'Free', tier: 'Free' }
  properties: {}
}

output backendFqdn string = backend.properties.configuration.ingress.fqdn
output frontendHostname string = deployFrontend ? frontend!.properties.defaultHostname : ''

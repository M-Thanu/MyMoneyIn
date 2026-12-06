// Deploy only after the target region and cost plan have been approved.
// environmentMode must be explicit: when it is omitted, Azure creates an Express
// environment, which rejects Azure Files storage registrations
// (ExpressEnvironmentResourceNotSupported). Express is not usable for MyMoneyIn
// because the runtime inputs are mounted read-only from Azure Files.
param location string
param environmentName string = 'env-mymoneyin-prod'

resource environment 'Microsoft.App/managedEnvironments@2025-10-02-preview' = {
  name: environmentName
  location: location
  properties: {
    #disable-next-line BCP037 // Accepted by the API; the bundled Bicep types lag behind it.
    environmentMode: 'WorkloadProfiles'
    // Consumption only: no dedicated profiles, so no dedicated plan management charge.
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
    // No Log Analytics destination, to avoid paid log ingestion.
    appLogsConfiguration: {}
  }
}

output environmentId string = environment.id

# Run only on an idle local demo. Always attempt to recover the worker.
$ErrorActionPreference='Stop'
function Get-WorkerAlert {
    $alerts=(Invoke-RestMethod "http://127.0.0.1:9090/api/v1/alerts" -TimeoutSec 5).data.alerts
    return @($alerts | Where-Object {
        $_.labels.alertname -eq 'BackendDown' -and $_.labels.instance -eq 'worker:9100' -and $_.state -eq 'firing'
    }).Count
}
function Wait-WorkerAlert([int]$Expected) {
    for($i=0;$i -lt 35;$i++){
        if((Get-WorkerAlert) -eq $Expected){return}
        Start-Sleep -Seconds 2
    }
    throw 'Worker alert did not transition'
}
$active=(Invoke-RestMethod 'http://127.0.0.1:9090/api/v1/query?query=volt_active_sessions').data.result
if($active.Count -ne 1 -or $active[0].value[1] -ne '0' -or (Get-WorkerAlert)){throw 'Require healthy idle demo'}
try {
    docker compose stop -t 10 worker
    if($LASTEXITCODE){throw 'Stop failed'}
    Wait-WorkerAlert 1
    Write-Output "Worker firing $([datetime]::UtcNow.ToString('o'))"
    Start-Sleep -Seconds 6
    $received=Invoke-RestMethod 'http://127.0.0.1:9093/api/v2/alerts'
    if(!($received | Where-Object {$_.labels.instance -eq 'worker:9100' -and $_.labels.alertname -eq 'BackendDown'})){throw 'No worker alert in Alertmanager'}
    Write-Output 'Alertmanager received worker outage'
} finally {
    docker compose up -d --no-deps --no-build --wait worker
    if($LASTEXITCODE){throw 'Worker recovery failed'}
}
Wait-WorkerAlert 0
Write-Output "Worker recovered $([datetime]::UtcNow.ToString('o'))"

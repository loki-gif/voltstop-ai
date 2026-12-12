param([switch]$Stop)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $setting = Get-Content apps/mobile/.env.local | Where-Object { $_ -match '^EXPO_PUBLIC_API_URL=' }
    $env:EXPO_PUBLIC_API_URL = ($setting -split '=', 2)[1].Trim()
    $env:LAN_IP = ([uri]$env:EXPO_PUBLIC_API_URL).Host
    if ($Stop) {
        docker compose -f compose.yaml -f compose.lan.yaml stop mobile-bff
    } else {
        if ($env:EXPO_PUBLIC_API_URL -ne "http://$($env:LAN_IP):8000" -or
            $env:LAN_IP -notmatch '^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)' -or
            !(Get-NetIPAddress -IPAddress $env:LAN_IP -AddressFamily IPv4 -ErrorAction SilentlyContinue)) {
            throw 'Set EXPO_PUBLIC_API_URL in apps/mobile/.env.local to http://<local private IPv4>:8000'
        }
        docker compose -f compose.yaml -f compose.lan.yaml up -d --no-deps --wait mobile-bff
    }
    if ($LASTEXITCODE -ne 0) { throw 'Mobile Compose command failed' }
} finally { Pop-Location }

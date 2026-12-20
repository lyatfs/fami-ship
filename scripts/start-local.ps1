param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$backend = Join-Path $root 'backend'
$runtime = Join-Path $backend '.runtime'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
function Listening($port) {
    return @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue).Count -gt 0
}
function Wait-Port($port, $seconds = 40) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) {
        if (Listening $port) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "Port $port did not start. Check logs in backend\.runtime."
}
function Healthy($url) {
    try {
        $result = Invoke-RestMethod $url -TimeoutSec 3
        return $result.data.status -eq 'ok'
    } catch { return $false }
}
function Start-Node($name, $entry, $workingDirectory, $extraArgs = @()) {
    $stdout = Join-Path $runtime "$name.stdout.log"
    $stderr = Join-Path $runtime "$name.stderr.log"
    Start-Process -FilePath $script:node -ArgumentList (@('"' + $entry + '"') + $extraArgs) -WorkingDirectory $workingDirectory -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr | Out-Null
}
try {
    $script:node = (Get-Command node -ErrorAction Stop).Source
    if (!(Test-Path (Join-Path $root 'node_modules/vite/bin/vite.js')) -or !(Test-Path (Join-Path $backend 'node_modules/express'))) {
        throw 'Dependencies missing. Run npm ci in the repo root and in backend first.'
    }
    if (!(Test-Path (Join-Path $backend '.env'))) {
        throw 'Missing backend/.env. Follow backend/docs/ai/KHOA_RIENG_VA_CHAY_LOCAL.md for first-time setup.'
    }
    # Read only the database host/port; never print credentials.
    Push-Location $backend
    try {
        $dbConfig = 'import "dotenv/config"; const u=new URL(process.env.DATABASE_URL); console.log(JSON.stringify({host:u.hostname,port:Number(u.port||5432)}));' | & $script:node --input-type=module
        if ($LASTEXITCODE -ne 0) { throw 'Cannot read DATABASE_URL.' }
        $db = $dbConfig | ConvertFrom-Json
    } finally { Pop-Location }
    if ($db.host -notin @('localhost','127.0.0.1','[::1]')) { throw 'This launcher only starts a local PostgreSQL database.' }
    Write-Host '[1/3] PostgreSQL...'
    if (!(Listening $db.port)) {
        $data = Join-Path $runtime 'postgres'
        if (Test-Path (Join-Path $data 'PG_VERSION')) {
            # Reuse the existing database, never initialize or reset it.
            $postgres = $null
            $opts = Join-Path $data 'postmaster.opts'
            if (Test-Path $opts) {
                $line = Get-Content $opts -Raw
                if ($line -match '^"([^"]+postgres\.exe)"' -or $line -match '^(.+?postgres\.exe)\s') { $postgres = $Matches[1] }
            }
            if (!$postgres -or !(Test-Path $postgres)) {
                $cmd = Get-Command postgres -ErrorAction SilentlyContinue
                if ($cmd) { $postgres = $cmd.Source }
            }
            if (!$postgres -or !(Test-Path $postgres)) { throw 'Existing database found but postgres.exe is missing. Restore the PostgreSQL installation; do not create a replacement database.' }
            Start-Process -FilePath $postgres -ArgumentList @('-D', ('"' + $data + '"'), '-p', $db.port, '-h', '127.0.0.1') -WorkingDirectory $backend -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtime 'postgres.stdout.log') -RedirectStandardError (Join-Path $runtime 'postgres.stderr.log') | Out-Null
        } else {
            if ($db.port -ne 5433) { throw 'Start your configured PostgreSQL service first. Docker database uses port 5433.' }
            Get-Command docker -ErrorAction Stop | Out-Null
            Push-Location $backend
            try {
                & docker compose up -d db
                if ($LASTEXITCODE -ne 0) { throw 'Cannot start PostgreSQL. Open Docker Desktop and retry.' }
            } finally { Pop-Location }
        }
        Wait-Port $db.port
    }
    # Verify connectivity using the actual app credentials, without changing data.
    Push-Location $backend
    try {
        'import "dotenv/config"; import pg from "pg"; let ready=false; const until=Date.now()+40000; while(Date.now()<until&&!ready){const c=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:3000}); try{await c.connect();await c.query("SELECT 1");ready=true;}catch{}finally{await c.end().catch(()=>{});}if(!ready)await new Promise(r=>setTimeout(r,1000));}if(!ready){console.error("Cannot connect to configured PostgreSQL database.");process.exitCode=1;}' | & $script:node --input-type=module
        if ($LASTEXITCODE -ne 0) { throw 'Database connection failed. Check backend/.env and PostgreSQL.' }
    } finally { Pop-Location }
    Write-Host '[2/3] Backend...'
    if (Listening 3300) {
        if (!(Healthy 'http://127.0.0.1:3300/api/health')) { throw 'Port 3300 is occupied by an unhealthy or different service. Stop it before retrying.' }
    } else {
        Start-Node 'backend' (Join-Path $backend 'src/server.js') $backend
        Wait-Port 3300
        if (!(Healthy 'http://127.0.0.1:3300/api/health')) { throw 'Backend health check failed. See backend/.runtime/backend.stderr.log.' }
    }
    Write-Host '[3/3] Frontend...'
    # This process starts a local Vite server even if the calling shell uses the team backend.
    $env:FAMI_API_TARGET = 'http://127.0.0.1:3300'
    if (!(Listening 4173)) {
        Start-Node 'frontend' (Join-Path $root 'node_modules/vite/bin/vite.js') $root @('--host','127.0.0.1')
        Wait-Port 4173
    }
    try { $vite = Invoke-WebRequest 'http://127.0.0.1:4173/@vite/client' -UseBasicParsing -TimeoutSec 5 }
    catch { throw 'Port 4173 is not Vite. Stop the old static/Python server and retry.' }
    if ($vite.Content -notmatch 'WebSocket') { throw 'Port 4173 is not Vite. Stop the old static/Python server and retry.' }
    if (!(Healthy 'http://127.0.0.1:4173/api/health')) { throw 'Frontend cannot reach backend. Stop the old frontend and retry.' }
    Write-Host 'Ready: http://127.0.0.1:4173' -ForegroundColor Green
    Write-Host 'Services run in the background. Closing the browser does not stop them.'
    Write-Host 'Logs: backend/.runtime/*.log'
    if (!$NoBrowser) { Start-Process 'http://127.0.0.1:4173' }
    exit 0
} catch {
    Write-Host ('ERROR: ' + $_.Exception.Message) -ForegroundColor Red
    exit 1
}

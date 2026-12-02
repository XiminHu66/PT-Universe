param([Parameter(Mandatory)][string]$Player)
$ErrorActionPreference = 'Stop'

# Exercise the release executable's real Windows worker with a disposable old and new process.
$root = Join-Path $env:RUNNER_TEMP "YTM update smoke $([guid]::NewGuid())"
$work = Join-Path $root ".ytm-personal-update-$([guid]::NewGuid())"
$workerDir = Join-Path $work 'worker'
$newDir = Join-Path $work 'new'
$profile = Join-Path $root 'data-personal'
$old = Join-Path $root 'Renamed Player.exe'
$worker = Join-Path $workerDir 'ytm-rs-personal.exe'
$staged = Join-Path $newDir 'ytm-rs-personal.exe'
New-Item -ItemType Directory $workerDir, $newDir, $profile | Out-Null
New-Item -ItemType File (Join-Path $root 'portable.txt') | Out-Null
Set-Content (Join-Path $profile 'settings.ron') 'preserved' -NoNewline
Copy-Item -LiteralPath $Player -Destination $worker

@'
fn main() -> std::io::Result<()> {
    use std::{fs, path::Path, thread, time::{Duration, Instant}};

    let base = std::env::current_exe()?.parent().unwrap().to_path_buf();
    if std::env::args().nth(1).as_deref() == Some("--hold") {
        fs::write(base.join("holding"), "")?;
        let deadline = Instant::now() + Duration::from_secs(30);
        while !base.join("release").is_file() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(30));
        }
    } else {
        assert!(std::env::args().any(|arg| arg.starts_with("--personal-update-complete=")));
        fs::write(base.join("relaunched"), "")?;
    }
    Ok(())
}
'@ | Set-Content (Join-Path $root 'fixture.rs')
rustc +stable --crate-name ytm_update_fixture (Join-Path $root 'fixture.rs') -o $staged
if ($LASTEXITCODE -ne 0) { throw "Could not compile the update fixture" }
$expected = (Get-FileHash -LiteralPath $staged).Hash
Copy-Item -LiteralPath $staged -Destination $old
# Leave a harmless PE overlay so old and new executables have distinct hashes.
[IO.File]::AppendAllText($old, 'old fixture')
$before = (Get-FileHash -LiteralPath $old).Hash

function Wait-ForFile([string]$Path) {
    $deadline = (Get-Date).AddSeconds(20)
    while (-not (Test-Path -LiteralPath $Path)) {
        if ((Get-Date) -gt $deadline) { throw "Timed out waiting for $Path" }
        Start-Sleep -Milliseconds 100
    }
}

$previous = Start-Process -FilePath $old -ArgumentList '--hold' -WorkingDirectory $root -PassThru
try {
    Wait-ForFile (Join-Path $root 'holding')
    $updater = Start-Process -FilePath $worker -ArgumentList "--apply-personal-update $($previous.Id) `"Renamed Player.exe`"" -WorkingDirectory $root -PassThru
    if ($updater.WaitForExit(500)) { throw 'The updater exited while the old process was running' }
    if ((Get-FileHash -LiteralPath $old).Hash -ne $before) { throw 'The updater replaced the running player' }
    New-Item -ItemType File (Join-Path $root 'release') | Out-Null
    Wait-ForFile (Join-Path $root 'relaunched')
    if (-not $updater.WaitForExit(10000)) { throw 'The updater failed to exit after relaunch' }
    if ((Get-FileHash -LiteralPath $old).Hash -ne $expected) { throw 'The updated exe does not match the staged exe' }
    if ((Get-Content -Raw (Join-Path $profile 'settings.ron')) -ne 'preserved') { throw 'Settings changed during upgrade' }
    Write-Output 'Portable update waited for exit, installed in place, relaunched and preserved settings.'
} finally {
    if (-not $previous.HasExited) { Stop-Process -Id $previous.Id -Force }
}

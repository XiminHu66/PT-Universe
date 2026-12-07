param([Parameter(Mandatory)][string]$Player)

$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP "DesktopFeed update smoke $([guid]::NewGuid())"
$nonce = [guid]::NewGuid().ToString('N').Substring(0, 24)
$stage = Join-Path $root ".desktopfeed-update-$nonce"
$worker = Join-Path $stage 'update-worker.exe'
$staged = Join-Path $stage 'new.exe'
$old = Join-Path $root 'Renamed DesktopFeed.exe'
$profile = Join-Path $root 'profile'
New-Item -ItemType Directory $stage, $profile | Out-Null
Set-Content (Join-Path $profile 'settings.json') 'preserved' -NoNewline
Copy-Item -LiteralPath $Player -Destination $worker

@'
fn main() -> std::io::Result<()> {
    use std::{fs, thread, time::{Duration, Instant}};
    let root = std::env::current_exe()?.parent().unwrap().to_path_buf();
    match std::env::args().nth(1).as_deref() {
        Some("--hold") => {
            fs::write(root.join("holding"), "")?;
            let deadline = Instant::now() + Duration::from_secs(35);
            while !root.join("release").is_file() && Instant::now() < deadline {
                thread::sleep(Duration::from_millis(30));
            }
        }
        Some("--desktopfeed-update-complete") => fs::write(root.join("relaunched"), "")?,
        _ => std::process::exit(7),
    }
    Ok(())
}
'@ | Set-Content (Join-Path $root 'fixture.rs')
rustc +1.100.1 --crate-name desktop_feed_update_fixture (Join-Path $root 'fixture.rs') -o $staged
if ($LASTEXITCODE -ne 0) { throw 'Could not compile Windows update fixture' }
$hash = (Get-FileHash -LiteralPath $staged -Algorithm SHA256).Hash.ToLowerInvariant()
$length = (Get-Item -LiteralPath $staged).Length
Copy-Item -LiteralPath $staged -Destination $old
[IO.File]::AppendAllText($old, 'old fixture')
$before = (Get-FileHash -LiteralPath $old).Hash.ToLowerInvariant()

function Wait-ForFile([string]$path) {
    $deadline = (Get-Date).AddSeconds(20)
    while (-not (Test-Path -LiteralPath $path)) {
        if ((Get-Date) -gt $deadline) { throw "Timed out waiting for $path" }
        Start-Sleep -Milliseconds 100
    }
}

$previous = Start-Process -FilePath $old -ArgumentList '--hold' -WorkingDirectory $root -PassThru
try {
    Wait-ForFile (Join-Path $root 'holding')
    $badHash = '0' * 64
    $rejected = Start-Process -FilePath $worker -ArgumentList "--desktopfeed-apply-update $($previous.Id) `"Renamed DesktopFeed.exe`" $length $badHash" -WorkingDirectory $root -PassThru
    if (-not $rejected.WaitForExit(8000) -or $rejected.ExitCode -eq 0) { throw 'The updater accepted a bad checksum' }
    if ((Get-FileHash -LiteralPath $old).Hash.ToLowerInvariant() -ne $before) { throw 'The invalid update changed the executable' }

    $update = Start-Process -FilePath $worker -ArgumentList "--desktopfeed-apply-update $($previous.Id) `"Renamed DesktopFeed.exe`" $length $hash" -WorkingDirectory $root -PassThru
    if ($update.WaitForExit(500)) { throw 'The updater exited while DesktopFeed was still running' }
    New-Item -ItemType File (Join-Path $root 'release') | Out-Null
    Wait-ForFile (Join-Path $root 'relaunched')
    if (-not $update.WaitForExit(10000) -or $update.ExitCode -ne 0) { throw 'The updater failed after relaunch' }
    if ((Get-FileHash -LiteralPath $old).Hash.ToLowerInvariant() -ne $hash) { throw 'The installed binary differs from the staged binary' }
    if ((Get-FileHash -LiteralPath (Join-Path $stage 'previous.exe')).Hash.ToLowerInvariant() -ne $before) { throw 'The original binary was not backed up' }
    if ((Get-Content -Raw (Join-Path $profile 'settings.json')) -ne 'preserved') { throw 'The settings file changed during update' }
    Write-Host 'Windows updater verified bad-checksum rejection, exit handoff, replacement, relaunch and settings preservation.'
} finally {
    if (-not $previous.HasExited) {
        New-Item -ItemType File (Join-Path $root 'release') -Force | Out-Null
    }
}

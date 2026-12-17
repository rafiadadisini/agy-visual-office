#Requires -Version 5.1
[CmdletBinding()]
param(
    [string]$EnvFile = "",
    [switch]$NoStart,
    [switch]$EnvOnly,
    [switch]$Help
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = Split-Path -Parent $ScriptDir

if ([string]::IsNullOrWhiteSpace($EnvFile)) {
    $EnvFile = Join-Path $ProjectRoot ".env"
}

$DockerScryptScript = "const fs=require('fs'),c=require('crypto');const p=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'');if(!p)process.exit(1);const s=c.randomBytes(16).toString('hex');c.scrypt(p,s,64,{N:65536,r:8,p:1,maxmem:134217728},(e,k)=>{if(e)process.exit(1);console.log('scrypt`$'+s+'`$'+k.toString('hex'));});"
$DockerSecretScript = "console.log(require('crypto').randomBytes(32).toString('hex'));"

# Menampilkan panduan penggunaan skrip instalasi untuk Windows PowerShell.
function Show-InstallHelp {
    Write-Host "Penggunaan: install.ps1 [parameter]"
    Write-Host ""
    Write-Host "Parameter:"
    Write-Host "  -EnvFile <path>   Menentukan lokasi file .env tujuan (default: $ProjectRoot\.env)"
    Write-Host "  -NoStart          Menulis file .env tanpa menjalankan build, instalasi dependensi, atau layanan"
    Write-Host "  -EnvOnly          Menulis file .env saja dan melewatkan seluruh eksekusi runtime"
    Write-Host "  -Help             Menampilkan bantuan ini"
}

# Memeriksa ketersediaan perintah eksternal di PATH sistem.
function Test-CommandExists {
    param([Parameter(Mandatory = $true)][string]$CommandName)
    return $null -ne (Get-Command $CommandName -ErrorAction SilentlyContinue)
}

# Memeriksa apakah alamat bind termasuk kategori localhost secara case-insensitive.
function Test-LocalhostBind {
    param([Parameter(Mandatory = $true)][string]$Address)
    $normalized = $Address.Trim().ToLowerInvariant()
    return ($normalized -eq "127.0.0.1" -or $normalized -eq "localhost" -or $normalized -eq "::1")
}

# Memvalidasi apakah nilai path bebas dari karakter kontrol, kutip, dan karakter shell berbahaya.
function Test-SafePathValue {
    param([Parameter(Mandatory = $true)][string]$Value)
    if ([string]::IsNullOrWhiteSpace($Value)) {
        return $false
    }
    if ($Value -match '[\x00-\x1F\x7F]') {
        return $false
    }
    if ($Value -match '[''"\$`;|&#]') {
        return $false
    }
    return $true
}

# Memastikan target file .env bukan direktori dan bukan reparse point (symlink atau junction).
function Assert-SafeEnvTarget {
    param([Parameter(Mandatory = $true)][string]$TargetPath)
    if (Test-Path -LiteralPath $TargetPath) {
        $item = Get-Item -LiteralPath $TargetPath -Force
        if ($item.PSIsContainer) {
            throw "Target '$TargetPath' adalah direktori, bukan file."
        }
        if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "Kesalahan keamanan: Target '$TargetPath' adalah reparse point atau symlink."
        }
    }
}

# Menerapkan NTFS ACL ketat pada file sementara agar hanya dapat diakses pemilik saat ini dan SYSTEM.
function Set-RestrictedTempFileAcl {
    param([Parameter(Mandatory = $true)][string]$FilePath)
    $acl = Get-Acl -LiteralPath $FilePath
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]))) {
        [void]$acl.RemoveAccessRule($rule)
    }
    $currentUserSid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
    $systemAccount = New-Object System.Security.Principal.NTAccount("NT AUTHORITY", "SYSTEM")
    $rights = [System.Security.AccessControl.FileSystemRights]::FullControl
    $inheritance = [System.Security.AccessControl.InheritanceFlags]::None
    $propagation = [System.Security.AccessControl.PropagationFlags]::None
    $allow = [System.Security.AccessControl.AccessControlType]::Allow
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($currentUserSid, $rights, $inheritance, $propagation, $allow)))
    $acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($systemAccount, $rights, $inheritance, $propagation, $allow)))
    Set-Acl -LiteralPath $FilePath -AclObject $acl
}

# Meminta input teks dari pengguna dengan nilai default opsional.
function Read-PromptWithDefault {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [string]$DefaultValue = ""
    )
    if ($DefaultValue -ne "") {
        $value = Read-Host "$Label [$DefaultValue]"
        if ([string]::IsNullOrWhiteSpace($value)) {
            return $DefaultValue
        }
        return $value.Trim()
    }
    $value = Read-Host $Label
    if ($null -eq $value) {
        return ""
    }
    return $value.Trim()
}

# Meminta konfirmasi ya atau tidak dari pengguna dengan nilai default.
function Read-YesNo {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [string]$DefaultAnswer = "n"
    )
    $suffix = if ($DefaultAnswer -eq "y") { "[Y/n]" } else { "[y/N]" }
    while ($true) {
        $ans = Read-Host "$Label $suffix"
        if ([string]::IsNullOrWhiteSpace($ans)) {
            $ans = $DefaultAnswer
        }
        switch ($ans.Trim().ToLowerInvariant()) {
            "y" { return $true }
            "yes" { return $true }
            "n" { return $false }
            "no" { return $false }
            default { Write-Host "Masukkan y atau n." -ForegroundColor Yellow }
        }
    }
}

# Meminta pengguna memilih mode runtime antara Docker Compose atau Node.js lokal.
function Read-RuntimeMode {
    while ($true) {
        $mode = Read-PromptWithDefault -Label "Pilih mode runtime (docker/node)" -DefaultValue "docker"
        $normalized = $mode.ToLowerInvariant()
        if ($normalized -eq "docker" -or $normalized -eq "node") {
            return $normalized
        }
        Write-Host "Pilihan tidak valid. Masukkan 'docker' atau 'node'." -ForegroundColor Yellow
    }
}

# Memvalidasi prasyarat alat sesuai mode runtime yang dipilih.
function Assert-RuntimePrerequisites {
    param([Parameter(Mandatory = $true)][string]$Mode)
    if ($Mode -eq "docker") {
        if (-not (Test-CommandExists -CommandName "docker")) {
            throw "Perintah 'docker' tidak ditemukan. Pasang Docker Desktop atau pilih mode node."
        }
        & docker compose version *> $null
        if ($LASTEXITCODE -ne 0) {
            throw "Plugin 'docker compose' tidak tersedia."
        }
    } else {
        if (-not (Test-CommandExists -CommandName "node") -or -not (Test-CommandExists -CommandName "npm")) {
            throw "Node.js dan npm diperlukan untuk mode node lokal."
        }
    }
}

# Meminta path direktori workspace host dan memvalidasi keberadaan serta keamanannya.
function Read-WorkspacePath {
    $parentDir = Split-Path -Parent $ProjectRoot
    $defaultPath = if ([string]::IsNullOrWhiteSpace($parentDir)) { Join-Path $ProjectRoot "dashboard" } else { Join-Path $parentDir "dashboard" }
    while ($true) {
        $inputPath = Read-PromptWithDefault -Label "Path direktori workspace host (HOST_WORKSPACE_PATH)" -DefaultValue $defaultPath
        if (-not (Test-SafePathValue -Value $inputPath)) {
            Write-Host "Path mengandung karakter terlarang (kontrol, kutip, $, backtick, ;, &, |, atau #)." -ForegroundColor Yellow
            continue
        }
        if (Test-Path -LiteralPath $inputPath -PathType Container) {
            $resolved = (Resolve-Path -LiteralPath $inputPath).Path
            if (-not (Test-SafePathValue -Value $resolved)) {
                Write-Host "Path teresolusi mengandung karakter terlarang." -ForegroundColor Yellow
                continue
            }
            return $resolved
        }
        Write-Host "Direktori tidak ditemukan: $inputPath. Masukkan path direktori yang valid." -ForegroundColor Yellow
    }
}

# Mendeteksi dan memvalidasi path direktori runtime Antigravity CLI pada host Windows.
function Read-RuntimePath {
    $detectedPath = Join-Path $env:USERPROFILE ".gemini\antigravity-cli"
    $defaultPath = ""

    if (Test-Path -LiteralPath $detectedPath -PathType Container) {
        Write-Host "Direktori runtime terdeteksi otomatis: $detectedPath"
        $defaultPath = $detectedPath
    } else {
        Write-Host "Direktori default $detectedPath tidak ditemukan. Masukkan path secara manual." -ForegroundColor Yellow
    }

    while ($true) {
        $inputPath = Read-PromptWithDefault -Label "Path direktori runtime Antigravity CLI (HOST_RUNTIME_PATH)" -DefaultValue $defaultPath
        if (-not (Test-SafePathValue -Value $inputPath)) {
            Write-Host "Path tidak boleh kosong atau mengandung karakter terlarang (kontrol, kutip, $, backtick, ;, &, |, atau #)." -ForegroundColor Yellow
            continue
        }
        if (Test-Path -LiteralPath $inputPath -PathType Container) {
            $resolved = (Resolve-Path -LiteralPath $inputPath).Path
            if (-not (Test-SafePathValue -Value $resolved)) {
                Write-Host "Path teresolusi mengandung karakter terlarang." -ForegroundColor Yellow
                continue
            }
            return $resolved
        }
        Write-Host "Peringatan: Direktori '$inputPath' belum ada." -ForegroundColor Yellow
        if (Read-YesNo -Label "Tetap gunakan path tersebut?" -DefaultAnswer "n") {
            return $inputPath
        }
    }
}

# Meminta dan memvalidasi nomor port TCP dalam rentang 1 sampai 65535.
function Read-ServicePort {
    while ($true) {
        $inputPort = Read-PromptWithDefault -Label "Port layanan (PORT)" -DefaultValue "8888"
        $parsed = 0
        if ([int]::TryParse($inputPort, [ref]$parsed) -and $parsed -ge 1 -and $parsed -le 65535) {
            return $parsed
        }
        Write-Host "Port tidak valid. Masukkan angka bulat antara 1 hingga 65535." -ForegroundColor Yellow
    }
}

# Meminta dan memvalidasi alamat IP bind layanan sesuai pola karakter yang diizinkan.
function Read-BindAddress {
    while ($true) {
        $addr = Read-PromptWithDefault -Label "Alamat IP bind layanan (BIND_ADDRESS)" -DefaultValue "127.0.0.1"
        if ($addr -cmatch '^[A-Za-z0-9.:-]+$') {
            return $addr
        }
        Write-Host "Alamat bind tidak valid. Gunakan hanya huruf, angka, titik, titik dua, atau tanda hubung." -ForegroundColor Yellow
    }
}

# Meminta zona waktu IANA opsional dan memvalidasi format karakternya apabila diisi.
function Read-Timezone {
    while ($true) {
        $tz = Read-PromptWithDefault -Label "Zona waktu IANA opsional (APP_TIMEZONE, kosongkan untuk default)" -DefaultValue ""
        if ($tz -eq "" -or ($tz -cmatch '^[A-Za-z0-9_+/.-]+$')) {
            return $tz
        }
        Write-Host "Zona waktu tidak valid. Gunakan format IANA yang hanya berisi [A-Za-z0-9_+/.-]." -ForegroundColor Yellow
    }
}

# Meminta status autentikasi dan memverifikasi konfirmasi keamanan untuk bind non-localhost.
function Read-AuthEnabled {
    param([Parameter(Mandatory = $true)][string]$BindAddress)
    while ($true) {
        $val = (Read-PromptWithDefault -Label "Aktifkan autentikasi login (AUTH_ENABLED: true/false)" -DefaultValue "true").Trim().ToLowerInvariant()
        if ($val -eq "true" -or $val -eq "1" -or $val -eq "y" -or $val -eq "yes") {
            return "true"
        }
        if ($val -eq "false" -or $val -eq "0" -or $val -eq "n" -or $val -eq "no") {
            if (-not (Test-LocalhostBind -Address $BindAddress)) {
                Write-Host "Peringatan keamanan: Menonaktifkan autentikasi pada alamat non-localhost ($BindAddress) berisiko mengekspos layanan tanpa proteksi login." -ForegroundColor Yellow
                if (-not (Read-YesNo -Label "Tetap nonaktifkan autentikasi login pada alamat bind '$BindAddress'?" -DefaultAnswer "n")) {
                    continue
                }
            }
            return "false"
        }
        Write-Host "Masukkan 'true' atau 'false'." -ForegroundColor Yellow
    }
}

# Meminta username autentikasi yang memenuhi pola karakter ketat.
function Read-AuthUsername {
    while ($true) {
        $user = Read-PromptWithDefault -Label "Username login (AUTH_USERNAME)" -DefaultValue "admin"
        if ($user -cmatch '^[A-Za-z0-9._@-]+$') {
            return $user
        }
        Write-Host "Username tidak valid. Gunakan hanya karakter [A-Za-z0-9._@-] tanpa spasi." -ForegroundColor Yellow
    }
}

# Mengonversi SecureString menjadi string plaintext sementara di memori.
function ConvertFrom-SecureStringToPlain {
    param([Parameter(Mandatory = $true)][System.Security.SecureString]$SecureValue)
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

# Meminta kata sandi tersembunyi beserta konfirmasi dan mengembalikan SecureString yang cocok.
function Read-ConfirmedSecurePassword {
    while ($true) {
        $sec1 = Read-Host "Kata sandi login (tidak ditampilkan)" -AsSecureString
        if ($null -eq $sec1 -or $sec1.Length -eq 0) {
            if ($null -ne $sec1) { $sec1.Dispose() }
            Write-Host "Kata sandi tidak boleh kosong." -ForegroundColor Yellow
            continue
        }
        $sec2 = Read-Host "Konfirmasi kata sandi login" -AsSecureString
        $matched = $false
        try {
            $plain1 = ConvertFrom-SecureStringToPlain -SecureValue $sec1
            $plain2 = ConvertFrom-SecureStringToPlain -SecureValue $sec2
            $matched = ($plain1 -ceq $plain2)
        } finally {
            $plain1 = $null
            $plain2 = $null
            if ($null -ne $sec2) { $sec2.Dispose() }
            [System.GC]::Collect()
        }

        if (-not $matched) {
            $sec1.Dispose()
            Write-Host "Konfirmasi kata sandi tidak cocok. Silakan ulangi." -ForegroundColor Yellow
            continue
        }
        return $sec1
    }
}

# Menjalankan proses eksternal dengan input stdin UTF-8 tanpa mengekspos data di argumen.
function Invoke-ProcessWithStdin {
    param(
        [Parameter(Mandatory = $true)][string]$FileName,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [string]$StdinText = ""
    )
    $escapedArgs = $Arguments | ForEach-Object {
        if ($_ -match '[\s"]') {
            '"' + ($_ -replace '"', '\"') + '"'
        } else {
            $_
        }
    }

    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FileName
    $psi.Arguments = ($escapedArgs -join " ")
    $psi.UseShellExecute = $false
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.StandardOutputEncoding = [System.Text.Encoding]::UTF8
    $psi.StandardErrorEncoding = [System.Text.Encoding]::UTF8

    $proc = New-Object System.Diagnostics.Process
    $proc.StartInfo = $psi
    if (-not $proc.Start()) {
        throw "Gagal memulai proses $FileName."
    }

    if ($StdinText -ne "") {
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        $writer = New-Object System.IO.StreamWriter($proc.StandardInput.BaseStream, $utf8NoBom)
        $writer.Write($StdinText)
        $writer.Flush()
        $writer.Close()
    } else {
        $proc.StandardInput.Close()
    }

    $stdout = $proc.StandardOutput.ReadToEnd()
    $stderr = $proc.StandardError.ReadToEnd()
    $proc.WaitForExit()

    if ($proc.ExitCode -ne 0) {
        throw "Eksekusi $FileName gagal (kode $($proc.ExitCode)): $stderr"
    }
    return $stdout.Trim()
}

# Menghasilkan hash scrypt kata sandi melalui stdin menggunakan Node.js lokal atau fallback Docker.
function New-PasswordHashFromSecureString {
    param(
        [Parameter(Mandatory = $true)][System.Security.SecureString]$SecurePassword,
        [Parameter(Mandatory = $true)][string]$Mode
    )
    $hashScript = Join-Path $ProjectRoot "scripts\hash-password.mjs"
    $plain = ConvertFrom-SecureStringToPlain -SecureValue $SecurePassword
    try {
        $stdinPayload = $plain + "`n"
        if ((Test-CommandExists -CommandName "node") -and (Test-Path -LiteralPath $hashScript -PathType Leaf)) {
            return Invoke-ProcessWithStdin -FileName "node" -Arguments @($hashScript, "--stdin", "--hash-only") -StdinText $stdinPayload
        }
        if ($Mode -eq "docker" -and (Test-CommandExists -CommandName "docker")) {
            return Invoke-ProcessWithStdin -FileName "docker" -Arguments @("run", "--rm", "-i", "node:20-alpine", "node", "-e", $DockerScryptScript) -StdinText $stdinPayload
        }
        throw "Node.js tidak tersedia untuk membangkitkan hash kata sandi."
    } finally {
        $plain = $null
        [System.GC]::Collect()
    }
}

# Menghasilkan kunci rahasia AUTH_SECRET acak sepanjang 64 karakter heksadesimal.
function New-AuthSecret {
    param([Parameter(Mandatory = $true)][string]$Mode)
    $hashScript = Join-Path $ProjectRoot "scripts\hash-password.mjs"

    if ((Test-CommandExists -CommandName "node") -and (Test-Path -LiteralPath $hashScript -PathType Leaf)) {
        return Invoke-ProcessWithStdin -FileName "node" -Arguments @($hashScript, "--secret-only")
    }
    if ($Mode -eq "docker" -and (Test-CommandExists -CommandName "docker")) {
        return Invoke-ProcessWithStdin -FileName "docker" -Arguments @("run", "--rm", "-i", "node:20-alpine", "node", "-e", $DockerSecretScript)
    }
    throw "Node.js tidak tersedia untuk membangkitkan AUTH_SECRET."
}

# Menulis file konfigurasi .env secara atomik dengan pembuatan file acak eksklusif, ACL NTFS ketat, dan UTF-8 tanpa BOM.
function Write-EnvFileUtf8NoBom {
    param(
        [Parameter(Mandatory = $true)][string]$TargetPath,
        [Parameter(Mandatory = $true)][string]$BindAddress,
        [Parameter(Mandatory = $true)][int]$Port,
        [Parameter(Mandatory = $true)][string]$HostWorkspacePath,
        [Parameter(Mandatory = $true)][string]$HostRuntimePath,
        [Parameter(Mandatory = $true)][string]$WorkspaceMountPath,
        [Parameter(Mandatory = $true)][string]$RuntimeMountPath,
        [Parameter(Mandatory = $true)][string]$Timezone,
        [Parameter(Mandatory = $true)][string]$AuthEnabled,
        [Parameter(Mandatory = $true)][string]$AuthUsername,
        [Parameter(Mandatory = $true)][string]$AuthPasswordHash,
        [Parameter(Mandatory = $true)][string]$AuthSecret
    )
    Assert-SafeEnvTarget -TargetPath $TargetPath

    $parentDir = Split-Path -Parent $TargetPath
    if ([string]::IsNullOrWhiteSpace($parentDir)) {
        $parentDir = (Get-Location).Path
    } elseif (-not (Test-Path -LiteralPath $parentDir -PathType Container)) {
        New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
    }

    $lines = @(
        "# Konfigurasi lingkungan AGY Visual Office hasil generator instalasi"
        "BIND_ADDRESS=$BindAddress"
        "PORT=$Port"
        "APP_UID=1000"
        "APP_GID=1000"
        ""
        "HOST_WORKSPACE_PATH='$HostWorkspacePath'"
        "HOST_RUNTIME_PATH='$HostRuntimePath'"
        "WORKSPACE_MOUNT_PATH='$WorkspaceMountPath'"
        "RUNTIME_MOUNT_PATH='$RuntimeMountPath'"
        ""
        "APP_TIMEZONE=$Timezone"
        ""
        "AUTH_ENABLED=$AuthEnabled"
        "AUTH_USERNAME=$AuthUsername"
        "AUTH_PASSWORD_HASH='$AuthPasswordHash'"
        "AUTH_SECRET=$AuthSecret"
        "TRUST_PROXY=false"
    )

    $content = ($lines -join "`n") + "`n"
    $tempPath = Join-Path $parentDir (".env.tmp." + [System.IO.Path]::GetRandomFileName())

    $createStream = [System.IO.File]::Open($tempPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    $createStream.Dispose()

    Set-RestrictedTempFileAcl -FilePath $tempPath

    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    $writeStream = [System.IO.File]::Open($tempPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
    try {
        $writer = New-Object System.IO.StreamWriter($writeStream, $utf8NoBom)
        try {
            $writer.Write($content)
            $writer.Flush()
        } finally {
            $writer.Dispose()
        }
    } finally {
        $writeStream.Dispose()
    }

    Move-Item -LiteralPath $tempPath -Destination $TargetPath -Force
}

# Menjalankan container AGY Visual Office menggunakan Docker Compose.
function Start-DockerRuntime {
    param([Parameter(Mandatory = $true)][string]$EnvPath)
    Write-Host "Menjalankan Docker Compose di $ProjectRoot..."
    Push-Location $ProjectRoot
    try {
        & docker compose --env-file $EnvPath up -d --build
        if ($LASTEXITCODE -ne 0) {
            throw "docker compose up gagal dengan kode keluar $LASTEXITCODE."
        }
    } finally {
        Pop-Location
    }
    Write-Host "Layanan Docker Compose berhasil dijalankan."
}

# Memasang dependensi serta build Node.js lokal dan menawarkan eksekusi server.
function Start-NodeRuntime {
    param(
        [Parameter(Mandatory = $true)][string]$EnvPath,
        [Parameter(Mandatory = $true)][string]$BindAddress,
        [Parameter(Mandatory = $true)][int]$Port
    )
    Write-Host "Memasang dependensi dan membangun aplikasi Node.js..."
    Push-Location $ProjectRoot
    try {
        & npm install
        if ($LASTEXITCODE -ne 0) {
            throw "npm install gagal dengan kode keluar $LASTEXITCODE."
        }
        & npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "npm run build gagal dengan kode keluar $LASTEXITCODE."
        }

        Write-Host "Build selesai. Untuk menjalankan server secara manual, jalankan:"
        Write-Host "  node --env-file=`"$EnvPath`" ./node_modules/next/dist/bin/next start -H $BindAddress -p $Port"

        if (Read-YesNo -Label "Jalankan server Node.js sekarang di jendela ini?" -DefaultAnswer "n") {
            & node "--env-file=$EnvPath" "./node_modules/next/dist/bin/next" start -H $BindAddress -p $Port
        }
    } finally {
        Pop-Location
    }
}

# Mengorkestrasi alur instalasi interaktif AGY Visual Office pada Windows.
function Invoke-Installer {
    if ($Help) {
        Show-InstallHelp
        return
    }

    Assert-SafeEnvTarget -TargetPath $EnvFile

    $mode = Read-RuntimeMode
    if (-not $NoStart -and -not $EnvOnly) {
        Assert-RuntimePrerequisites -Mode $mode
    }

    $hostWorkspacePath = Read-WorkspacePath
    $hostRuntimePath = Read-RuntimePath

    if ($mode -eq "docker") {
        $workspaceMountPath = "/host/workspace"
        $runtimeMountPath = "/host/antigravity-cli"
    } else {
        $workspaceMountPath = $hostWorkspacePath
        $runtimeMountPath = $hostRuntimePath
    }

    $port = Read-ServicePort
    $bindAddress = Read-BindAddress
    $appTimezone = Read-Timezone
    $authEnabled = Read-AuthEnabled -BindAddress $bindAddress

    $authUsername = "admin"
    $authPasswordHash = ""
    $authSecret = ""

    if ($authEnabled -eq "true") {
        $authUsername = Read-AuthUsername
        $securePassword = Read-ConfirmedSecurePassword
        try {
            $authPasswordHash = New-PasswordHashFromSecureString -SecurePassword $securePassword -Mode $mode
            $authSecret = New-AuthSecret -Mode $mode
        } finally {
            if ($null -ne $securePassword) {
                $securePassword.Dispose()
            }
        }
    }

    Write-EnvFileUtf8NoBom `
        -TargetPath $EnvFile `
        -BindAddress $bindAddress `
        -Port $port `
        -HostWorkspacePath $hostWorkspacePath `
        -HostRuntimePath $hostRuntimePath `
        -WorkspaceMountPath $workspaceMountPath `
        -RuntimeMountPath $runtimeMountPath `
        -Timezone $appTimezone `
        -AuthEnabled $authEnabled `
        -AuthUsername $authUsername `
        -AuthPasswordHash $authPasswordHash `
        -AuthSecret $authSecret

    Write-Host "File konfigurasi berhasil disimpan ke: $EnvFile (UTF-8 tanpa BOM)."

    if ($NoStart -or $EnvOnly) {
        Write-Host "Mode persiapan saja aktif: build dan eksekusi layanan dilewati."
        return
    }

    if ($mode -eq "docker") {
        Start-DockerRuntime -EnvPath $EnvFile
    } else {
        Start-NodeRuntime -EnvPath $EnvFile -BindAddress $bindAddress -Port $port
    }
}

Invoke-Installer

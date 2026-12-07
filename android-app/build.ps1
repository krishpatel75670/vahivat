param(
    [Parameter(Mandatory=$true)][string]$BuildTools,
    [Parameter(Mandatory=$true)][string]$AndroidJar,
    [Parameter(Mandatory=$true)][string]$KeyStore,
    [Parameter(Mandatory=$true)][string]$OutputApk,
    [string]$KeyAlias='vahivat'
)
$ErrorActionPreference='Stop'
function Run([string]$program, [string[]]$arguments) {
    & $program @arguments
    if ($LASTEXITCODE -ne 0) {throw "$program failed ($LASTEXITCODE)"}
}
if (!$env:JAVA_HOME -or !$env:VAHIVAT_SIGN_PASS) {throw 'Set JAVA_HOME and VAHIVAT_SIGN_PASS before building.'}
$project=(Get-Item $PSScriptRoot).Parent.FullName
$out=[IO.Path]::GetFullPath($OutputApk)
$build=Join-Path $project ('android-app/build/'+[guid]::NewGuid())
$web=Join-Path $build 'web'
$classes=Join-Path $build 'classes'
$dex=Join-Path $build 'dex'
$res=Join-Path $build 'res/drawable-nodpi'
New-Item -ItemType Directory -Force $classes,$dex,$res | Out-Null
Copy-Item "$project/public/vahivat.png" "$res/vahivat.png"
Push-Location $project
try {
    $env:EXPO_PUBLIC_ANDROID_APP='1'
    $env:EXPO_PUBLIC_VAHIVAT_PREVIEW='0'
    $env:EXPO_NO_TELEMETRY='1'
    Run "$project/node_modules/.bin/expo.cmd" @('export','--platform','web','--output-dir',$web)
    Run "$env:JAVA_HOME/bin/javac.exe" @('--release','8','-encoding','UTF-8','-classpath',$AndroidJar,'-d',$classes,"$PSScriptRoot/src/LedgerActivity.java")
    Run "$env:JAVA_HOME/bin/jar.exe" @('cf',"$build/code.jar",'-C',$classes,'.')
    Run "$BuildTools/d8.bat" @('--min-api','26','--lib',$AndroidJar,'--output',$dex,"$build/code.jar")
    Run "$BuildTools/aapt2.exe" @('compile','--dir',"$build/res",'-o',"$build/resources.zip")
    Run "$BuildTools/aapt2.exe" @('link','-I',$AndroidJar,'--manifest',"$PSScriptRoot/AndroidManifest.xml",'-o',"$build/base.apk","$build/resources.zip")
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip=[IO.Compression.ZipFile]::Open("$build/base.apk",'Update')
    try {
        foreach($file in Get-ChildItem $web -Recurse -File){
            $path=$file.FullName.Substring($web.Length+1).Replace('\','/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$file.FullName,"assets/$path") | Out-Null
        }
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$dex/classes.dex",'classes.dex') | Out-Null
    } finally {$zip.Dispose()}
    Run "$BuildTools/zipalign.exe" @('-f','4',"$build/base.apk","$build/aligned.apk")
    Run "$BuildTools/apksigner.bat" @('sign','--ks',$KeyStore,'--ks-key-alias',$KeyAlias,'--ks-pass','env:VAHIVAT_SIGN_PASS','--out',$out,"$build/aligned.apk")
    Run "$BuildTools/apksigner.bat" @('verify','--verbose',$out)
} finally {Pop-Location}

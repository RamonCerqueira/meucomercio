$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$name='Meu Comercio - Publicar Android'
$node=(Get-Command node.exe).Source
$argsForTask='-WindowStyle Hidden -NoProfile -NonInteractive -Command "& '''+$node+''' mobile/publish.mjs; exit $LASTEXITCODE"'
$action=New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument $argsForTask -WorkingDirectory $root
$user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal=New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$timer=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Minutes 5)
$login=New-ScheduledTaskTrigger -AtLogOn -User $user
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 40)
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($timer,$login) -Principal $principal -Settings $settings -Force

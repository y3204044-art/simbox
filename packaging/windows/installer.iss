[Setup]
AppId={{8E9A7B2C-4F1D-4A3E-9C6B-2D5E8F1A3B4C}
AppName=סימבוקס (SimBox)
AppVersion=1.3.0
AppPublisher=SimBox
DefaultDirName={autopf}\SimBox
DefaultGroupName=סימבוקס
UninstallDisplayIcon={app}\SimBox.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
SetupIconFile=AppIcon.ico
OutputDir=..\..\release
OutputBaseFilename=SimBox-Windows-Setup
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "hebrew"; MessagesFile: "compiler:Languages\Hebrew.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "צור קיצור דרך בשולחן העבודה"; GroupDescription: "קיצורי דרך:"

[Files]
Source: "..\..\release\SimBox-Windows\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\סימבוקס"; Filename: "{app}\SimBox.exe"
Name: "{group}\הסר התקנת סימבוקס"; Filename: "{uninstallexe}"
Name: "{autodesktop}\סימבוקס"; Filename: "{app}\SimBox.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\SimBox.exe"; Description: "הפעל את סימבוקס כעת"; Flags: nowait postinstall skipifsilent

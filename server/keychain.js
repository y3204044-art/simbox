import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const execFileAsync = promisify(execFile);
const SERVICE_NAME = 'netstick-hub';
const FALLBACK_DIR = path.join(os.homedir(), '.netstick-hub', 'creds');

function accountKey(url, username) {
  return `${url.replace(/[^a-zA-Z0-9._-]/g, '_')}__${(username || 'admin').replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

export async function saveSecret(url, username, password) {
  const acct = accountKey(url, username);
  if (process.platform === 'darwin') {
    await execFileAsync('security', [
      'add-generic-password',
      '-U',
      '-s',
      SERVICE_NAME,
      '-a',
      acct,
      '-w',
      password,
    ]);
    return { stored: true, backend: 'macOS Keychain' };
  }

  if (process.platform === 'win32') {
    fs.mkdirSync(FALLBACK_DIR, { recursive: true });
    const file = path.join(FALLBACK_DIR, `${acct}.dpapi`);
    const ps = `$sec = ConvertTo-SecureString -String $env:NH_SECRET -AsPlainText -Force; $enc = ConvertFrom-SecureString $sec; Set-Content -Path '${file.replace(/'/g, "''")}' -Value $enc -NoNewline`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], {
      env: { ...process.env, NH_SECRET: password },
    });
    return { stored: true, backend: 'Windows DPAPI' };
  }

  fs.mkdirSync(FALLBACK_DIR, { recursive: true, mode: 0o700 });
  fs.writeFileSync(
    path.join(FALLBACK_DIR, `${acct}.b64`),
    Buffer.from(password, 'utf8').toString('base64'),
    { mode: 0o600 }
  );
  return { stored: true, backend: 'Local Protected File' };
}

export async function getSecret(url, username) {
  const acct = accountKey(url, username);
  try {
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('security', [
        'find-generic-password',
        '-s',
        SERVICE_NAME,
        '-a',
        acct,
        '-w',
      ]);
      return stdout.replace(/\r?\n$/, '');
    }

    if (process.platform === 'win32') {
      const file = path.join(FALLBACK_DIR, `${acct}.dpapi`);
      if (!fs.existsSync(file)) return null;
      const ps = `$enc = Get-Content -Path '${file.replace(/'/g, "''")}' -Raw; $sec = ConvertTo-SecureString $enc; $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec); try { [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }`;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps]);
      return stdout.replace(/\r?\n$/, '');
    }

    const file = path.join(FALLBACK_DIR, `${acct}.b64`);
    if (!fs.existsSync(file)) return null;
    return Buffer.from(fs.readFileSync(file, 'utf8'), 'base64').toString('utf8');
  } catch {
    return null;
  }
}

export async function deleteSecret(url, username) {
  const acct = accountKey(url, username);
  try {
    if (process.platform === 'darwin') {
      await execFileAsync('security', ['delete-generic-password', '-s', SERVICE_NAME, '-a', acct]);
      return true;
    }
    const ext = process.platform === 'win32' ? 'dpapi' : 'b64';
    const file = path.join(FALLBACK_DIR, `${acct}.${ext}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

export async function hasSecret(url, username) {
  const val = await getSecret(url, username);
  return typeof val === 'string' && val.length > 0;
}

export function getPlatformSecurityLabel() {
  if (process.platform === 'darwin') {
    return {
      os: 'macOS',
      vault: 'Apple Keychain',
      biometricLabel: 'Touch ID או סיסמת המק',
    };
  }
  if (process.platform === 'win32') {
    return {
      os: 'Windows',
      vault: 'Windows Credential / DPAPI',
      biometricLabel: 'Windows Hello או סיסמת Windows',
    };
  }
  return {
    os: process.platform,
    vault: 'Local Storage',
    biometricLabel: 'סיסמת המערכת',
  };
}

/**
 * Triggers native OS user-verification (Touch ID / system password on macOS,
 * Windows Hello / credential prompt on Windows).
 */
export async function verifySystemAuth(reason = 'אימות זהות לפתיחת פרטי הנטסטיק השמורים') {
  if (process.platform === 'darwin') {
    // Use Swift LocalAuthentication if available for real Touch ID + system password fallback
    try {
      const swiftScript = `
import LocalAuthentication
import Foundation
let ctx = LAContext()
var err: NSError?
let policy = LAPolicy.deviceOwnerAuthentication
guard ctx.canEvaluatePolicy(policy, error: &err) else {
  print("UNAVAILABLE")
  exit(2)
}
let sem = DispatchSemaphore(value: 0)
var ok = false
ctx.evaluatePolicy(policy, localizedReason: "${reason.replace(/"/g, '')}") { success, _ in
  ok = success
  sem.signal()
}
sem.wait()
if ok {
  print("OK")
  exit(0)
} else {
  print("DENIED")
  exit(1)
}
`;
      const { stdout } = await execFileAsync('swift', ['-e', swiftScript], { timeout: 60000 });
      if (stdout.includes('OK')) {
        return { verified: true, method: 'Touch ID / סיסמת המק' };
      }
      return { verified: false, error: 'האימות בוטל או נכשל' };
    } catch (e) {
      if (e && e.code === 1) {
        return { verified: false, error: 'האימות בוטל או נכשל' };
      }
      // Graceful fallback if swift CLI isn't present
      return {
        verified: false,
        unavailable: true,
        error: 'אימות ביומטרי מובנה לא זמין בסביבה הזו — ניתן להזין סיסמה ידנית',
      };
    }
  }

  if (process.platform === 'win32') {
    try {
      const ps = `
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync('${reason.replace(/'/g, "''")}')
while ($op.Status -eq 'Started') { Start-Sleep -Milliseconds 100 }
Write-Output $op.GetResults().ToString()
`;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], {
        timeout: 60000,
      });
      if (stdout.trim() === 'Verified') {
        return { verified: true, method: 'Windows Hello' };
      }
      return { verified: false, error: 'האימות בוטל או נכשל' };
    } catch {
      return {
        verified: false,
        unavailable: true,
        error: 'Windows Hello לא זמין כרגע — ניתן להזין סיסמה ידנית',
      };
    }
  }

  return {
    verified: false,
    unavailable: true,
    error: 'אימות מערכת לא זמין במערכת ההפעלה הזו',
  };
}

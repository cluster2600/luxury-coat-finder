import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';

if (process.platform !== 'darwin') throw Error('launchd is macOS-only');
const label = 'local.luxury-coat-finder.scan';
const path = join(homedir(), 'Library/LaunchAgents', label + '.plist');
const root = process.cwd();
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
if (existsSync(path)) throw Error('Already installed: ' + path);
mkdirSync(dirname(path), { recursive: true });
mkdirSync('.cache/finder', { recursive: true });
writeFileSync(path, `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>WorkingDirectory</key><string>${escape(root)}</string>
<key>ProgramArguments</key><array>
<string>${escape(process.execPath)}</string><string>scripts/local.mjs</string>
<string>scheduled</string><string>--notify</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
<key>StartInterval</key><integer>1800</integer>
<key>StandardErrorPath</key><string>${escape(root)}/.cache/finder/scan.log</string>
<key>StandardOutPath</key><string>${escape(root)}/.cache/finder/scan.log</string>
</dict></plist>\n`, { flag: 'wx', mode: 0o600 });
execFileSync('launchctl', ['bootstrap', 'gui/' + process.getuid(), path]);
console.log('Scheduled six-hour scans with half-hour detail checks:', path);

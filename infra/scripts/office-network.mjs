/**
 * Red de oficina: el nombre estable es siempre contaduria.local.
 * Si cambia la IP, se regeneran certificados y se actualiza el hosts;
 * las PWA instaladas por ese nombre no hay que reinstalarlas.
 */
import { execFileSync, execSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const root = join(__dirname, '../..');
export const OFFICE_HOSTNAME = 'contaduria.local';
export const certsDir = join(root, 'infra/certs');
export const kitDir = join(certsDir, 'kit-clientes');

const SKIP_IFACE = /vethernet|wsl|hyper-v|virtualbox|vmware|loopback|docker|bluetooth|hamachi|zerotier|radmin/i;
const WIFI_IFACE = /wi-?fi|wlan|wireless/i;
const ETHERNET_IFACE = /ethernet|lan/i;

function scoreLanCandidate({ name, address }) {
  let score = 0;
  if (WIFI_IFACE.test(name)) score += 100;
  else if (ETHERNET_IFACE.test(name) && !SKIP_IFACE.test(name)) score += 40;
  if (address.startsWith('192.168.')) score += 30;
  else if (address.startsWith('10.')) score += 15;
  else if (address.startsWith('172.')) score += 5;
  return score;
}

/** IPs reales de oficina (nunca WSL / Hyper-V). Primero WiFi 192.168. */
export function detectLanCandidates() {
  const nets = networkInterfaces();
  const found = [];
  for (const [name, entries] of Object.entries(nets)) {
    if (!entries) continue;
    if (SKIP_IFACE.test(name)) continue;
    for (const net of entries) {
      const family = String(net.family);
      if (family !== 'IPv4' && family !== '4') continue;
      if (net.internal) continue;
      if (net.address.startsWith('169.254.')) continue;
      if (net.address.startsWith('172.17.')) continue;
      // Máscara típica de WSL (192.168.x.x /20)
      if (net.netmask === '255.255.240.0') continue;
      found.push({
        name,
        address: net.address,
        netmask: net.netmask,
        wifi: WIFI_IFACE.test(name),
        score: scoreLanCandidate({ name, address: net.address }),
      });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const seen = new Set();
  return found.filter((item) => {
    if (seen.has(item.address)) return false;
    seen.add(item.address);
    return true;
  });
}

export function detectLanIps() {
  return detectLanCandidates().map((item) => item.address);
}

export function pickOfficeIp(forcedIp) {
  if (forcedIp) {
    if (!isValidIpv4(forcedIp)) {
      throw new Error(`IP inválida: ${forcedIp}`);
    }
    return forcedIp;
  }
  const best = detectLanCandidates()[0];
  return best?.address;
}

export function openWindowsLanAccess(port = 3000) {
  if (process.platform !== 'win32') return { ok: false, skipped: true };
  const script = join(__dirname, 'abrir-firewall-oficina.ps1');
  if (!existsSync(script)) {
    return { ok: false, skipped: false, error: 'Falta abrir-firewall-oficina.ps1' };
  }
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Port', String(port)],
      { encoding: 'utf8' }
    );
    console.log(out.trim());
    return { ok: true, skipped: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('⚠ No se pudo abrir el firewall (hace falta Administrador).');
    console.warn(`  ${message.split('\n')[0]}`);
    return { ok: false, skipped: false, error: message };
  }
}

function desktopDir() {
  const home = process.env.USERPROFILE || homedir();
  const candidates = [
    join(home, 'Desktop'),
    join(home, 'OneDrive', 'Desktop'),
    process.env.OneDrive ? join(process.env.OneDrive, 'Desktop') : '',
  ].filter(Boolean);
  return candidates.find((path) => existsSync(path)) || null;
}

function copyKitToDesktop() {
  const desktop = desktopDir();
  if (!desktop) return null;
  const dest = join(desktop, 'Kit-Contaduria-PC-trabajo');
  mkdirSync(dest, { recursive: true });
  cpSync(kitDir, dest, { recursive: true });
  return dest;
}

export function isValidIpv4(value) {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(value);
}

export function hasMkcert() {
  try {
    execSync('mkcert -help', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function mkcertCaroot() {
  try {
    return execSync('mkcert -CAROOT', { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

function hostsFilePath() {
  if (process.platform === 'win32') {
    const win = process.env.SystemRoot || 'C:\\Windows';
    return join(win, 'System32', 'drivers', 'etc', 'hosts');
  }
  return '/etc/hosts';
}

/** Reemplaza o agrega la línea de contaduria.local. Requiere permisos de administrador. */
export function upsertHosts(ip, hostname = OFFICE_HOSTNAME) {
  const path = hostsFilePath();
  let text = readFileSync(path, 'utf8');
  const line = `${ip}    ${hostname}`;
  const re = new RegExp(
    `^\\s*\\d{1,3}(?:\\.\\d{1,3}){3}\\s+${hostname.replace(/\./g, '\\.')}\\s*$`,
    'gim'
  );
  if (re.test(text)) {
    text = text.replace(re, line);
  } else {
    if (!text.endsWith('\n')) text += '\n';
    text += `${line}\n`;
  }
  writeFileSync(path, text, 'utf8');
}

export function upsertEnvFile(filePath, entries) {
  let text = existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
  if (text.length && !text.endsWith('\n')) text += '\n';
  for (const [key, value] of Object.entries(entries)) {
    const line = `${key}=${value}`;
    const re = new RegExp(`^${key}=.*$`, 'm');
    if (re.test(text)) text = text.replace(re, line);
    else text += `${line}\n`;
  }
  writeFileSync(filePath, text, 'utf8');
}

function writeClientKit({ ip, port, hostname, keyPath, certPath }) {
  mkdirSync(kitDir, { recursive: true });
  writeFileSync(join(kitDir, 'oficina-ip.txt'), `${ip}\n`, 'utf8');
  writeFileSync(
    join(certsDir, 'red.json'),
    `${JSON.stringify(
      {
        hostname,
        ip,
        port,
        url: `https://${hostname}:${port}`,
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  for (const name of [
    'CONECTAR-PC.bat',
    'configurar-acceso-cliente.bat',
    'configurar-acceso-cliente.ps1',
  ]) {
    const src = join(__dirname, name);
    if (existsSync(src)) copyFileSync(src, join(kitDir, name));
  }

  const caroot = mkcertCaroot();
  const caPem = caroot ? join(caroot, 'rootCA.pem') : '';
  if (caPem && existsSync(caPem)) {
    copyFileSync(caPem, join(kitDir, 'rootCA.pem'));
  }

  const leame = [
    'Kit de acceso — Contaduría Municipal',
    '',
    `URL (usar siempre esta, no la IP): https://${hostname}:${port}`,
    `IP actual del servidor: ${ip}`,
    '',
    'En CADA PC de trabajo (la segunda, la tercera, etc.):',
    '  1. Copie ESTA CARPETA completa (pendrive, Discord, USB).',
    '  2. En esa PC: misma WiFi que el servidor.',
    '  3. Clic derecho en CONECTAR-PC.bat → Ejecutar como administrador.',
    '     (deja el nombre, el certificado y comprueba si llega al servidor)',
    '  4. Abra Chrome o Edge en https://' + hostname + ':' + port,
    '  5. Instale la aplicacion (icono Instalar).',
    '',
    'Si cambia la red de la oficina:',
    '  - En el servidor: Cambiar red (como administrador). Sale un kit nuevo en el Escritorio.',
    '  - En cada PC: vuelva a ejecutar CONECTAR-PC.bat (como administrador).',
    '',
    `Certificados del servidor: ${keyPath} / ${certPath}`,
    '',
  ].join('\n');

  writeFileSync(join(kitDir, 'LEAME.txt'), leame, 'utf8');
  writeFileSync(join(certsDir, 'README.txt'), leame, 'utf8');
}

/**
 * Genera certificados, actualiza .env, hosts del servidor y el kit para las otras PCs.
 */
export function applyOfficeNetwork({ ip, hostname = OFFICE_HOSTNAME, restartPm2 = false } = {}) {
  const candidates = detectLanCandidates();
  const lanIps = candidates.map((item) => item.address);
  const primaryIp = pickOfficeIp(ip);

  if (candidates.length) {
    console.log('Adaptadores de red (se ignora WSL):');
    for (const item of candidates) {
      const mark = item.address === primaryIp ? ' ← se usa esta' : '';
      const kind = item.wifi ? 'WiFi' : item.name;
      console.log(`  ${item.address}  (${kind})${mark}`);
    }
    console.log('');
  }

  if (!primaryIp || !isValidIpv4(primaryIp)) {
    throw new Error(
      'No se detectó una IP de red local. Indíquela: npm run office:red -- 192.168.1.50'
    );
  }

  if (!hasMkcert()) {
    throw new Error(
      'mkcert no está instalado. En PowerShell como administrador: winget install FiloSottile.mkcert && mkcert -install'
    );
  }

  mkdirSync(certsDir, { recursive: true });

  const hosts = Array.from(
    new Set([hostname, 'localhost', '127.0.0.1', primaryIp, ...lanIps])
  );

  const keyPath = join(certsDir, 'contaduria-key.pem');
  const certPath = join(certsDir, 'contaduria-cert.pem');
  const keyForEnv = keyPath.replace(/\\/g, '/');
  const certForEnv = certPath.replace(/\\/g, '/');

  console.log(`Hosts del certificado: ${hosts.join(', ')}`);
  execFileSync('mkcert', ['-key-file', keyPath, '-cert-file', certPath, ...hosts], {
    stdio: 'inherit',
    cwd: root,
  });

  const envPath = join(root, 'apps/backend/.env');
  upsertEnvFile(envPath, {
    HTTPS_KEY_PATH: keyForEnv,
    HTTPS_CERT_PATH: certForEnv,
  });
  console.log(`✓ HTTPS actualizado en ${envPath}`);

  try {
    // En ESTA PC el nombre debe ir a loopback. Si apunta al WiFi, Windows
    // a veces no puede hablar consigo mismo y la app queda en “Conectando…”.
    upsertHosts('127.0.0.1', hostname);
    console.log(`✓ hosts del servidor: 127.0.0.1 → ${hostname}`);
    console.log(`  Las otras PCs usarán ${primaryIp} (kit CONECTAR-PC.bat)`);
  } catch (error) {
    console.warn('⚠ No se pudo editar el archivo hosts de esta PC (hace falta Administrador).');
    console.warn(`  Agregue a mano: 127.0.0.1    ${hostname}`);
    if (error instanceof Error && error.message) {
      console.warn(`  ${error.message}`);
    }
  }

  const port = 3000;
  console.log('');
  console.log('Abriendo firewall (puerto 3000) y marcando la red como Privada...');
  openWindowsLanAccess(port);

  writeClientKit({ ip: primaryIp, port, hostname, keyPath: keyForEnv, certPath: certForEnv });
  console.log(`✓ Kit para otras PCs: ${kitDir}`);

  let desktopKit = null;
  try {
    desktopKit = copyKitToDesktop();
    if (desktopKit) {
      console.log(`✓ Copia en el Escritorio: ${desktopKit}`);
      console.log('  Copie esa carpeta a un pendrive y en la otra PC ejecute CONECTAR-PC.bat');
    }
  } catch (error) {
    console.warn('⚠ No se pudo copiar el kit al Escritorio.');
    if (error instanceof Error && error.message) console.warn(`  ${error.message}`);
  }

  if (restartPm2) {
    try {
      execSync('npx pm2 restart ecosystem.config.cjs --update-env', {
        stdio: 'inherit',
        cwd: root,
      });
      console.log('✓ Aplicación reiniciada (PM2)');
    } catch {
      console.warn('⚠ PM2 no reinició (si aún no lo arrancó, es normal).');
      console.warn('  Luego: npx pm2 start ecosystem.config.cjs   o   npx pm2 restart contaduria-api');
    }
  }

  return {
    ip: primaryIp,
    hostname,
    port,
    url: `https://${hostname}:${port}`,
    kitDir,
    desktopKit,
  };
}

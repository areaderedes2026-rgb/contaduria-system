#!/usr/bin/env node
/**
 * Cuando cambia el WiFi / la IP de la oficina.
 * Regenera certificados, hosts, .env, kit de clientes y reinicia PM2.
 *
 * Uso: npm run office:red
 *      npm run office:red -- 192.168.1.50
 */
import { applyOfficeNetwork } from './office-network.mjs';

const args = process.argv.slice(2).filter((a) => a !== '--');

try {
  console.log('=== Cambiar red de oficina — Contaduría ===\n');
  console.log('El nombre del sistema no cambia: contaduria.local');
  console.log('Las PWA instaladas con esa dirección siguen valiendo.\n');

  const result = applyOfficeNetwork({ ip: args[0], restartPm2: true });

  console.log('\n=== Red actualizada ===');
  console.log(`IP del servidor (WiFi, no WSL): ${result.ip}`);
  console.log(`URL (usar siempre): ${result.url}`);
  console.log('Firewall: puerto 3000 abierto, red Privada.');
  console.log('');
  console.log('Para conectar la 2da, 3ra o cualquier PC de trabajo:');
  console.log(`  1. Copie la carpeta del Escritorio: ${result.desktopKit || result.kitDir}`);
  console.log('  2. Peguela en esa PC (pendrive).');
  console.log('  3. Clic derecho en CONECTAR-PC.bat → Ejecutar como administrador.');
  console.log('  4. Abra la URL de arriba (no hace falta reinstalar la PWA).');
} catch (error) {
  console.error(`\n✗ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

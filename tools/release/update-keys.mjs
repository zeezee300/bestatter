#!/usr/bin/env node
// Erzeugt die Signaturschlüssel für die Versionsdatei (updates.json) – einmalig beim Herausgeber.
//
//   node tools/release/update-keys.mjs neu <Ordner außerhalb des Projekts>
//
// Ergebnis:
//   resources/update-keys/bestatter-update-1.pem   öffentlicher Schlüssel (aktuell)   → gehört ins Repository und ins Paket
//   resources/update-keys/bestatter-update-2.pem   öffentlicher Schlüssel (Reserve)   → ebenso
//   <Ordner>/bestatter-update-1.key                privater Schlüssel (aktuell)       → als GitHub-Secret BESTATTER_UPDATE_KEY
//   <Ordner>/bestatter-update-2.key                privater Schlüssel (Reserve)       → nur offline aufbewahren
//
// Die App akzeptiert jede Versionsdatei, die mit einem der beiden Schlüssel signiert ist. Geht der aktuelle Schlüssel
// verloren oder wird er bekannt, signiert man mit dem Reserveschlüssel weiter und liefert mit dem nächsten Release ein
// neues Paar aus. Private Schlüssel nie ins Repository, nie in ein Paket, nie per E-Mail.
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const [command, target] = process.argv.slice(2)
const fail = (message) => { console.error(`FEHLER: ${message}`); process.exit(1) }

if (command !== 'neu' || !target) {
	console.log('Aufruf: node tools/release/update-keys.mjs neu <Ordner außerhalb des Projekts für die privaten Schlüssel>')
	process.exit(command ? 1 : 0)
}
const privateDir = path.resolve(target)
const relative = path.relative(root, privateDir)
if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) fail('Der Ordner für die privaten Schlüssel muss außerhalb des Projekts liegen (sonst landen sie im Repository).')
const publicDir = path.join(root, 'resources', 'update-keys')
if (existsSync(publicDir) && readdirSync(publicDir).some((name) => name.endsWith('.pem'))) fail('In resources/update-keys liegen bereits Schlüssel. Ein Austausch ist nur bewusst möglich: alte Dateien vorher selbst entfernen.')
mkdirSync(publicDir, { recursive: true })
mkdirSync(privateDir, { recursive: true })

for (const number of [1, 2]) {
	const { publicKey, privateKey } = generateKeyPairSync('ed25519')
	const privateFile = path.join(privateDir, `bestatter-update-${number}.key`)
	if (existsSync(privateFile)) fail(`${privateFile} gibt es schon – nichts überschrieben.`)
	writeFileSync(privateFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
	writeFileSync(path.join(publicDir, `bestatter-update-${number}.pem`), publicKey.export({ type: 'spki', format: 'pem' }))
}
console.log(`Öffentliche Schlüssel: ${publicDir}${path.sep}bestatter-update-1.pem und -2.pem (gehören ins Repository)`)
console.log(`Private Schlüssel:     ${privateDir}${path.sep}bestatter-update-1.key und -2.key`)
console.log('')
console.log('Nächste Schritte:')
console.log('  1. GitHub → Repository → Settings → Secrets and variables → Actions → New repository secret')
console.log('     Name: BESTATTER_UPDATE_KEY, Wert: vollständiger Inhalt von bestatter-update-1.key (mit BEGIN/END-Zeilen)')
console.log('  2. Beide .key-Dateien zusätzlich offline sichern (z. B. Passwortmanager), dann vom Rechner löschen.')
console.log('  3. resources/update-keys/*.pem committen; ab dem nächsten Release meldet die App neue Versionen.')

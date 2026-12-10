#!/usr/bin/env node
// Erzeugt und signiert die Versionsdatei updates.json (+ updates.json.sig) für eine Release.
// Wird vom CI-Job „release“ nach dem Paketbau aufgerufen; lokal genauso nutzbar.
//
//   node tools/release/update-manifest.mjs --dist DIR --repo OWNER/NAME [--key DATEI] [--urgency normal|security]
//
//   --dist DIR       Ordner mit bestatter-<version>.tar.gz (Ausgabe des Paketbaus); dorthin kommen updates.json und .sig
//   --repo O/N       GitHub-Repository (Adressen der Downloads)
//   --key DATEI      privater Ed25519-Schlüssel (PEM). Ohne Angabe aus der Umgebungsvariablen BESTATTER_UPDATE_KEY.
//   --urgency        normal oder security. Ohne Angabe „security“, wenn der Titel der Version „Sicherheitsupdate“ enthält
//                    (z. B. „## 0.93.1 – Sicherheitsupdate: …“).
//   --date JJJJ-MM-TT Datum der Veröffentlichung (Standard: heute, UTC)
//
// Die Signatur wird vor dem Schreiben gegen die öffentlichen Schlüssel in resources/update-keys/ geprüft: passt der
// private Schlüssel nicht zu dem, was die installierte App kennt, bricht das Skript ab (sonst sähen Kunden die Version nie).
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export function changelogSection(changelog, version) {
	const lines = changelog.split(/\r?\n/)
	const start = lines.findIndex((line) => line === `## ${version}` || line.startsWith(`## ${version} `))
	if (start < 0) return null
	const end = lines.findIndex((line, index) => index > start && line.startsWith('## '))
	return { heading: lines[start].replace(/^##\s+/, ''), body: lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim() }
}

/** Kurztext für Benachrichtigung und Hinweisleiste: Überschriften der Punkte („**…:**“), sonst der Anfang des Textes. */
export function summaryOf(body, limit = 300) {
	const titles = [...body.matchAll(/^- \*\*(.+?):?\*\*/gm)].map((match) => match[1].replace(/:$/, '').trim())
	const plain = (titles.length ? titles.join(' · ') : body)
		.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^- /gm, '').replace(/\s+/g, ' ').trim()
	return plain.length > limit ? `${plain.slice(0, limit - 1).replace(/\s+\S*$/, '')} …` : plain
}

export function buildManifest({ version, repo, packageName, sha256, size, changelog, nextcloud, php, urgency, date, generatedAt }) {
	const section = changelogSection(changelog, version)
	if (!section) throw new Error(`CHANGELOG.md hat keinen Abschnitt „## ${version}“`)
	const tag = `v${version}`
	return {
		format: 'bestatter-updates',
		formatVersion: 1,
		generatedAt,
		app: {
			version,
			date,
			title: `Bestatter ${section.heading}`,
			summary: summaryOf(section.body),
			urgency: urgency || (/Sicherheitsupdate/i.test(section.heading) ? 'security' : 'normal'),
			changes: `https://github.com/${repo}/releases/tag/${tag}`,
			nextcloud,
			php: { min: php },
			package: { name: packageName, url: `https://github.com/${repo}/releases/download/${tag}/${packageName}`, sha256, size },
		},
		rulePackages: [],
	}
}

/** Öffentliche Schlüssel aus resources/update-keys/*.pem. */
export function publicKeys(directory = path.join(root, 'resources', 'update-keys')) {
	if (!existsSync(directory)) return []
	return readdirSync(directory).filter((name) => name.endsWith('.pem')).sort().map((name) => ({ name, key: createPublicKey(readFileSync(path.join(directory, name), 'utf8')) }))
}

export function signManifest(text, privateKeyPem, keys) {
	const privateKey = createPrivateKey(privateKeyPem)
	if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Der private Schlüssel ist kein Ed25519-Schlüssel.')
	const signature = sign(null, Buffer.from(text, 'utf8'), privateKey)
	const match = keys.find(({ key }) => verify(null, Buffer.from(text, 'utf8'), key, signature))
	if (!match) throw new Error('Der private Schlüssel passt zu keinem öffentlichen Schlüssel in resources/update-keys – die App würde die Versionsdatei ablehnen.')
	return { signature: signature.toString('base64'), keyName: match.name }
}

function option(name) {
	const index = process.argv.indexOf(`--${name}`)
	return index > 0 ? process.argv[index + 1] : undefined
}

async function main() {
	const dist = path.resolve(option('dist') || 'dist')
	const repo = option('repo') || process.env.GITHUB_REPOSITORY || ''
	if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('--repo OWNER/NAME fehlt')
	const info = readFileSync(path.join(root, 'appinfo', 'info.xml'), 'utf8')
	const version = info.match(/<version>(\d+\.\d+\.\d+)<\/version>/)?.[1]
	if (!version) throw new Error('Keine Version in appinfo/info.xml')
	const nextcloud = { min: Number(info.match(/<nextcloud[^>]*min-version="(\d+)"/)?.[1] || 0), max: Number(info.match(/<nextcloud[^>]*max-version="(\d+)"/)?.[1] || 0) }
	const phpConstraint = JSON.parse(readFileSync(path.join(root, 'composer.json'), 'utf8')).require?.php || ''
	const php = phpConstraint.match(/(\d+\.\d+)/)?.[1] || ''
	const packageName = `bestatter-${version}.tar.gz`
	const packagePath = path.join(dist, packageName)
	if (!existsSync(packagePath)) throw new Error(`${packagePath} fehlt – erst das Paket bauen`)
	const sha256 = createHash('sha256').update(readFileSync(packagePath)).digest('hex')
	const urgency = option('urgency')
	if (urgency && !['normal', 'security'].includes(urgency)) throw new Error('--urgency erwartet normal oder security')
	const manifest = buildManifest({
		version, repo, packageName, sha256, size: statSync(packagePath).size,
		changelog: readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), nextcloud, php, urgency,
		date: option('date') || new Date().toISOString().slice(0, 10), generatedAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
	})
	const text = `${JSON.stringify(manifest, null, 2)}\n`
	const keyFile = option('key')
	const privateKeyPem = keyFile ? readFileSync(keyFile, 'utf8') : (process.env.BESTATTER_UPDATE_KEY || '')
	if (!privateKeyPem.trim()) throw new Error('Kein Signaturschlüssel: GitHub-Secret BESTATTER_UPDATE_KEY einrichten (README, Abschnitt Update-Meldung) oder --key DATEI angeben.')
	const keys = publicKeys()
	if (!keys.length) throw new Error('resources/update-keys enthält keinen öffentlichen Schlüssel (node tools/release/update-keys.mjs neu …)')
	const { signature, keyName } = signManifest(text, privateKeyPem, keys)
	writeFileSync(path.join(dist, 'updates.json'), text)
	writeFileSync(path.join(dist, 'updates.json.sig'), `${signature}\n`)
	console.log(`updates.json für ${version} (${manifest.app.urgency}) geschrieben und signiert (passt zu ${keyName}).`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	main().catch((error) => { console.error(`FEHLER: ${error.message}`); process.exit(1) })
}

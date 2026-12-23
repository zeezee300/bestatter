<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\Http\Client\IClientService;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\Notification\IManager as INotificationManager;
use Psr\Log\LoggerInterface;

/**
 * 0.92.16 (OP-084): Meldung neuer Versionen ohne Nextcloud App Store.
 *
 * Einmal täglich (AppUpdateCheckJob) und auf Knopfdruck liest die App eine kleine Versionsdatei
 * („updates.json“) an einer festen Adresse der GitHub-Releases und die zugehörige Signatur („updates.json.sig“,
 * Ed25519). Gültig ist die Datei nur, wenn sie mit einem der öffentlichen Schlüssel aus resources/update-keys/
 * signiert ist; der private Schlüssel liegt nur beim Herausgeber (GitHub-Secret). Übertragen wird nur die
 * Abfrage selbst (Adresse der Instanz, neutrale Kennung), keine Version, keine Kunden- oder Falldaten.
 *
 * Die App aktualisiert sich nicht selbst: Sie meldet die neue Version (Nextcloud-Benachrichtigung an die
 * Bestatter-Administration, Hinweis in „Mein Arbeitstag“ und in der Systemprüfung). Eingespielt wird auf dem
 * Server mit bin/bestatter-update.sh --latest (lädt dieselbe Datei und prüft Signatur und Prüfsumme).
 */
class AppUpdateService {
	public const DEFAULT_URL = 'https://github.com/zeezee300/bestatter/releases/latest/download/updates.json';
	public const ENABLED_KEY = 'update_check_enabled';
	public const URL_KEY = 'update_check_url';
	public const STATE_KEY = 'update_check_state';
	public const NOTIFICATION_SUBJECT = 'app_update';
	public const FORMAT = 'bestatter-updates';
	/** Neutrale Kennung der Abfrage – bewusst ohne installierte Version. */
	public const USER_AGENT = 'Bestatter-Update-Pruefung';
	/** Ohne erfolgreiche Prüfung seit so vielen Tagen meldet die Systemprüfung einen Hinweis. */
	public const STALE_DAYS = 7;
	private const MAX_BYTES = 65536;
	private const MAX_NOTIFIED_USERS = 50;

	public function __construct(
		private IConfig $config,
		private IClientService $clients,
		private InstallationConfigService $installation,
		private IGroupManager $groups,
		private INotificationManager $notifications,
		private LoggerInterface $logger,
	) {
	}

	public function enabled(): bool {
		return $this->config->getAppValue(Application::APP_ID, self::ENABLED_KEY, '1') !== '0';
	}

	public function setEnabled(bool $enabled): array {
		$this->config->setAppValue(Application::APP_ID, self::ENABLED_KEY, $enabled ? '1' : '0');
		if (!$enabled) {
			$this->withdrawNotifications();
		}
		return $this->status();
	}

	public function url(): string {
		$url = trim((string)$this->config->getAppValue(Application::APP_ID, self::URL_KEY, ''));
		return $url !== '' ? $url : self::DEFAULT_URL;
	}

	/** Ordner mit den öffentlichen Schlüsseln (PEM, Ed25519) – im Paket unter resources/update-keys/. */
	protected function keyDirectory(): string {
		return dirname(__DIR__, 2) . '/resources/update-keys';
	}

	/**
	 * Öffentliche Schlüssel (je 32 Byte) aus *.pem.
	 *
	 * @return array<string, string> Dateiname => Rohschlüssel
	 */
	public function publicKeys(): array {
		$keys = [];
		foreach (glob($this->keyDirectory() . '/*.pem') ?: [] as $file) {
			$key = self::rawPublicKey((string)file_get_contents($file));
			if ($key !== null) {
				$keys[basename($file)] = $key;
			}
		}
		ksort($keys);
		return $keys;
	}

	/** Liest einen Ed25519-Schlüssel im Format „PUBLIC KEY“ (SubjectPublicKeyInfo, 44 Byte DER). */
	public static function rawPublicKey(string $pem): ?string {
		if (!preg_match('/-----BEGIN PUBLIC KEY-----(.+?)-----END PUBLIC KEY-----/s', $pem, $match)) {
			return null;
		}
		$der = base64_decode(preg_replace('/\s+/', '', $match[1]) ?? '', true);
		$prefix = hex2bin('302a300506032b6570032100');
		if ($der === false || strlen($der) !== 44 || !str_starts_with($der, (string)$prefix)) {
			return null;
		}
		return substr($der, 12);
	}

	/** Prüft eine Ed25519-Signatur (Base64) über die unveränderten Bytes der Versionsdatei. */
	public function verify(string $body, string $signature, array $keys): bool {
		if (!function_exists('sodium_crypto_sign_verify_detached')) {
			throw new \RuntimeException('Die PHP-Erweiterung „sodium“ fehlt; die Signatur der Versionsdatei kann nicht geprüft werden.');
		}
		$raw = base64_decode(trim($signature), true);
		if ($raw === false || strlen($raw) !== SODIUM_CRYPTO_SIGN_BYTES) {
			return false;
		}
		foreach ($keys as $key) {
			if (strlen($key) === SODIUM_CRYPTO_SIGN_PUBLICKEYBYTES && sodium_crypto_sign_verify_detached($raw, $body, $key)) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Prüft Aufbau und Werte der Versionsdatei und liefert die verwendeten Angaben der App.
	 *
	 * @return array<string, mixed>
	 */
	public static function parseManifest(string $body): array {
		$data = json_decode($body, true);
		if (!is_array($data) || ($data['format'] ?? '') !== self::FORMAT || (int)($data['formatVersion'] ?? 0) !== 1) {
			throw new \InvalidArgumentException('Die Versionsdatei hat nicht das erwartete Format.');
		}
		$app = is_array($data['app'] ?? null) ? $data['app'] : [];
		$version = (string)($app['version'] ?? '');
		if (!preg_match('/^\d+\.\d+\.\d+$/', $version)) {
			throw new \InvalidArgumentException('Die Versionsdatei nennt keine gültige Version.');
		}
		$package = is_array($app['package'] ?? null) ? $app['package'] : [];
		$url = (string)($package['url'] ?? '');
		$sha = strtolower((string)($package['sha256'] ?? ''));
		if (!str_starts_with($url, 'https://') || !preg_match('/^[0-9a-f]{64}$/', $sha)) {
			throw new \InvalidArgumentException('Die Versionsdatei nennt kein gültiges Paket.');
		}
		$changes = (string)($app['changes'] ?? '');
		$nextcloud = is_array($app['nextcloud'] ?? null) ? $app['nextcloud'] : [];
		return [
			'version' => $version,
			'date' => substr((string)($app['date'] ?? ''), 0, 10),
			'title' => mb_substr(trim((string)($app['title'] ?? '')), 0, 200),
			'summary' => mb_substr(trim((string)($app['summary'] ?? '')), 0, 600),
			'urgency' => ($app['urgency'] ?? '') === 'security' ? 'security' : 'normal',
			'changes' => str_starts_with($changes, 'https://') ? $changes : '',
			'nextcloud' => ['min' => (int)($nextcloud['min'] ?? 0), 'max' => (int)($nextcloud['max'] ?? 0)],
			'php' => ['min' => (string)($app['php']['min'] ?? '')],
			'package' => ['name' => basename((string)($package['name'] ?? basename($url))), 'url' => $url, 'sha256' => $sha, 'size' => (int)($package['size'] ?? 0)],
		];
	}

	/**
	 * Fragt die Versionsdatei ab, speichert das Ergebnis und benachrichtigt die Bestatter-Administration einmal
	 * je neuer Version. Fehler (offline, Signatur ungültig) werden gespeichert und angezeigt, nie geworfen.
	 */
	public function refresh(bool $notify = true): array {
		// Ohne öffentlichen Schlüssel (z. B. lokal gebautes Paket) wird nichts abgefragt.
		if (!$this->enabled() || $this->publicKeys() === []) {
			return $this->status();
		}
		$state = $this->state();
		$state['checkedAt'] = date('c');
		try {
			$keys = $this->publicKeys();
			$url = $this->url();
			$body = $this->download($url);
			$signature = $this->download($url . '.sig');
			if (!$this->verify($body, $signature, $keys)) {
				throw new \RuntimeException('Die Signatur der Versionsdatei ist ungültig – die Angaben werden nicht verwendet.');
			}
			$state['latest'] = self::parseManifest($body);
			$state['lastSuccessAt'] = $state['checkedAt'];
			$state['error'] = '';
		} catch (\Throwable $error) {
			$state['error'] = $error->getMessage();
			$this->logger->info('Bestatter: Prüfung auf neue Versionen fehlgeschlagen: {message}', ['app' => Application::APP_ID, 'message' => $error->getMessage()]);
		}
		$this->saveState($state);
		if ($notify) {
			$this->notifyAdmins();
		}
		return $this->status();
	}

	/** Lesend: Ergebnis der letzten Prüfung, bezogen auf die jetzt installierte Version. */
	public function status(): array {
		$state = $this->state();
		$latest = is_array($state['latest'] ?? null) ? $state['latest'] : null;
		$available = $latest !== null && version_compare((string)$latest['version'], Application::VERSION, '>');
		$installedNewer = $latest !== null && version_compare((string)$latest['version'], Application::VERSION, '<');
		$compatibility = $latest !== null ? $this->compatibility($latest) : ['compatible' => true, 'note' => ''];
		$history = json_decode((string)$this->config->getAppValue(Application::APP_ID, 'update_history', '[]'), true);
		return [
			'enabled' => $this->enabled(),
			'installedVersion' => Application::VERSION,
			'url' => $this->url(),
			'customUrl' => $this->url() !== self::DEFAULT_URL,
			'keys' => count($this->publicKeys()),
			'checkedAt' => (string)($state['checkedAt'] ?? ''),
			'lastSuccessAt' => (string)($state['lastSuccessAt'] ?? ''),
			'error' => (string)($state['error'] ?? ''),
			'latest' => $latest,
			'available' => $available,
			'installedNewer' => $installedNewer,
			'security' => $available && ($latest['urgency'] ?? '') === 'security',
			'compatible' => $compatibility['compatible'],
			'compatibilityNote' => $compatibility['note'],
			'history' => array_slice(is_array($history) ? $history : [], 0, 5),
		];
	}

	/** Eintrag für die Systemprüfung (StabilizationService). */
	public function systemCheck(): array {
		$status = $this->status();
		$details = [
			'Installiert: ' . $status['installedVersion'],
			'Neueste veröffentlichte Version: ' . ($status['latest']['version'] ?? 'noch nicht abgefragt'),
			'Zuletzt geprüft: ' . ($status['checkedAt'] !== '' ? $status['checkedAt'] : 'noch nie'),
			'Quelle: ' . $status['url'],
			'Übertragen wird nur die Abfrage selbst – keine Version, keine Kunden- oder Falldaten.',
		];
		if ($status['keys'] === 0) {
			return ['status' => 'OK', 'message' => 'Dieses Paket enthält keinen Schlüssel zur Prüfung der Versionsdatei; die Meldung neuer Versionen ist darin nicht eingerichtet.', 'hint' => 'Pakete von der Release-Seite enthalten den Schlüssel. Neue Versionen erfahren Sie bis dahin über Ihren Betreuer.', 'details' => $details];
		}
		if (!$status['enabled']) {
			return ['status' => 'OK', 'message' => 'Die tägliche Prüfung auf neue Versionen ist ausgeschaltet.', 'hint' => 'Neue Versionen erfahren Sie dann nur über Ihren Betreuer oder die Release-Seite. Einschalten unter Administration → Systemprüfung → App-Aktualisierung.', 'details' => $details];
		}
		if ($status['available']) {
			$latest = $status['latest'];
			$message = ($status['security'] ? 'Sicherheitsupdate: ' : '') . 'Version ' . $latest['version'] . ' ist verfügbar (installiert ' . $status['installedVersion'] . ').'
				. ($status['compatible'] ? '' : ' ' . $status['compatibilityNote']);
			return ['status' => 'WARN', 'message' => $message, 'hint' => ($status['security'] ? 'Bitte zeitnah einspielen. ' : '') . 'Eingespielt wird auf dem Server: bin/bestatter-update.sh --latest (erst Probelauf, dann mit --execute). Die App aktualisiert sich nicht selbst.', 'details' => $details];
		}
		if ($status['installedNewer']) {
			return ['status' => 'OK', 'message' => 'Installiert ist eine neuere Version als die zuletzt veröffentlichte (installiert: ' . $status['installedVersion'] . ', zuletzt veröffentlicht: ' . $status['latest']['version'] . ').', 'hint' => 'Die Versionsdatei nennt eine ältere Version als die installierte App; die Angaben der letzten Veröffentlichung sind daher nicht maßgeblich.', 'details' => $details];
		}
		$lastSuccess = $status['lastSuccessAt'] !== '' ? (int)strtotime($status['lastSuccessAt']) : 0;
		if ($status['error'] !== '' && ($lastSuccess === 0 || time() - $lastSuccess > self::STALE_DAYS * 86400)) {
			return ['status' => 'WARN', 'message' => 'Die Prüfung auf neue Versionen gelingt nicht: ' . $status['error'], 'hint' => 'Ausgehende HTTPS-Verbindungen zu github.com und objects.githubusercontent.com freigeben bzw. den Proxy in config.php eintragen. Ohne Internetzugang die Prüfung ausschalten.', 'details' => $details];
		}
		if ($status['checkedAt'] === '') {
			return ['status' => 'OK', 'message' => 'Noch nicht geprüft – der Hintergrundjob fragt einmal täglich nach neuen Versionen.', 'hint' => '', 'details' => $details];
		}
		return ['status' => 'OK', 'message' => 'Version ' . $status['installedVersion'] . ' ist aktuell.', 'hint' => '', 'details' => $details];
	}

	/** @return array{compatible: bool, note: string} */
	private function compatibility(array $latest): array {
		$major = (int)explode('.', (string)$this->config->getSystemValue('version', '0'))[0];
		$min = (int)($latest['nextcloud']['min'] ?? 0);
		$max = (int)($latest['nextcloud']['max'] ?? 0);
		if ($major > 0 && (($min > 0 && $major < $min) || ($max > 0 && $major > $max))) {
			return ['compatible' => false, 'note' => 'Diese Version setzt Nextcloud ' . $min . '–' . $max . ' voraus (installiert: ' . $major . ').'];
		}
		$php = (string)($latest['php']['min'] ?? '');
		if ($php !== '' && version_compare(PHP_VERSION, $php, '<')) {
			return ['compatible' => false, 'note' => 'Diese Version setzt PHP ' . $php . ' voraus (installiert: ' . PHP_VERSION . ').'];
		}
		return ['compatible' => true, 'note' => ''];
	}

	private function download(string $url): string {
		$response = $this->clients->newClient()->get($url, [
			'timeout' => 10,
			'headers' => ['User-Agent' => self::USER_AGENT, 'Accept' => 'application/json, text/plain'],
		]);
		$body = $response->getBody();
		$text = is_resource($body) ? (string)stream_get_contents($body, self::MAX_BYTES + 1) : (string)$body;
		if (strlen($text) > self::MAX_BYTES) {
			throw new \RuntimeException('Die Versionsdatei ist unerwartet groß.');
		}
		return $text;
	}

	/** Benachrichtigt die Bestatter-Administration einmal je neuer Version und nimmt ältere Meldungen zurück. */
	private function notifyAdmins(): void {
		$status = $this->status();
		$state = $this->state();
		$notified = (string)($state['notifiedVersion'] ?? '');
		if (!$status['available']) {
			if ($notified !== '') {
				$this->withdrawNotifications();
			}
			return;
		}
		$latest = $status['latest'];
		if ($notified === $latest['version']) {
			return;
		}
		if ($notified !== '') {
			$this->withdrawNotifications();
		}
		$sent = 0;
		foreach ($this->adminUids() as $uid) {
			try {
				$notification = $this->notifications->createNotification();
				$notification->setApp(Application::APP_ID)
					->setUser($uid)
					->setDateTime(new \DateTime())
					->setObject(self::NOTIFICATION_SUBJECT, $latest['version'])
					->setSubject(self::NOTIFICATION_SUBJECT, ['version' => $latest['version'], 'security' => $status['security'], 'summary' => mb_substr((string)$latest['summary'], 0, 300)]);
				$this->notifications->notify($notification);
				$sent++;
			} catch (\Throwable $error) {
				$this->logger->warning('Bestatter: Benachrichtigung über neue Version nicht möglich: {message}', ['app' => Application::APP_ID, 'message' => $error->getMessage()]);
			}
		}
		$state['notifiedVersion'] = $latest['version'];
		$state['notifiedAt'] = date('c');
		$state['notifiedUsers'] = $sent;
		$this->saveState($state);
	}

	/** Nimmt die Meldungen zur zuletzt gemeldeten Version zurück (nach dem Update oder beim Ausschalten). */
	private function withdrawNotifications(): void {
		$state = $this->state();
		$version = (string)($state['notifiedVersion'] ?? '');
		if ($version === '') {
			return;
		}
		try {
			$notification = $this->notifications->createNotification();
			$notification->setApp(Application::APP_ID)->setObject(self::NOTIFICATION_SUBJECT, $version);
			$this->notifications->markProcessed($notification);
		} catch (\Throwable $error) {
			$this->logger->info('Bestatter: Benachrichtigungen zur Version konnten nicht entfernt werden: {message}', ['app' => Application::APP_ID, 'message' => $error->getMessage()]);
		}
		unset($state['notifiedVersion'], $state['notifiedAt'], $state['notifiedUsers']);
		$this->saveState($state);
	}

	/** @return list<string> aktive Mitglieder der Bestatter-Administrationsgruppen */
	private function adminUids(): array {
		$uids = [];
		foreach ($this->installation->adminGroups() as $groupId) {
			$group = $this->groups->get($groupId);
			if ($group === null) {
				continue;
			}
			foreach ($group->getUsers() as $user) {
				if ($user->isEnabled()) {
					$uids[$user->getUID()] = true;
				}
			}
		}
		return array_slice(array_keys($uids), 0, self::MAX_NOTIFIED_USERS);
	}

	private function state(): array {
		$state = json_decode((string)$this->config->getAppValue(Application::APP_ID, self::STATE_KEY, '{}'), true);
		return is_array($state) ? $state : [];
	}

	private function saveState(array $state): void {
		$this->config->setAppValue(Application::APP_ID, self::STATE_KEY, json_encode($state, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
	}
}

<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCA\Bestatter\AppInfo\Application;
use OCP\IConfig;
use OCP\IUserSession;

/**
 * 0.92.17: Betriebsmodus „Testbetrieb“ oder „Produktivbetrieb“.
 *
 * Im Testbetrieb (Testinstanz mit Musterdaten) gehen keine Daten an externe Stellen:
 * - E-Mails aus der App werden an die eigene Adresse der angemeldeten Person umgeleitet (siehe route()),
 *   Betreff mit „[TEST]“, oben im Text die eigentlichen Empfänger;
 * - erzeugte Dokumente tragen auf Wunsch die Kennzeichnung „Testumgebung – Musterdokument“,
 *   DATEV-Exporte beginnen mit „TEST_“;
 * - KI-Dienste (Spracherkennung, Texterkennung, Chat der Bedienhilfe) nur, wenn der Serverbetreiber sie in
 *   config.php ausdrücklich freigibt ('bestatter.test_mode_ai' => true).
 * Drucken bleibt möglich.
 *
 * Speicherort: App-Wert „operating_mode“. Fehlt er, gilt der Testbetrieb – Nextcloud führt bei einer
 * Neuinstallation nur die Schemaschritte der Migrationen aus; bestehende Installationen setzt die Migration
 * 6500 beim Update ausdrücklich auf „production“.
 *
 * Sperre: 'bestatter.operating_mode_locked' => true in config.php hält die Instanz im Testbetrieb (Testinstanzen
 * des Anbieters: kein AV-Vertrag, keine zugesagte Sicherung). Nur der Serverbetreiber kann sie aufheben.
 */
class OperatingModeService {
	public const TEST = 'test';
	public const PRODUCTION = 'production';
	public const CONFIG_KEY = 'operating_mode';
	public const MARK_KEY = 'test_mode_mark_documents';
	public const SINCE_KEY = 'operating_mode_changed_at';
	public const LOCK_SYSTEM_KEY = 'bestatter.operating_mode_locked';
	public const AI_SYSTEM_KEY = 'bestatter.test_mode_ai';
	public const SUBJECT_PREFIX = '[TEST] ';
	public const DOCUMENT_MARK = 'TESTUMGEBUNG – Musterdokument, nicht für den Versand an Dritte';
	public const AI_BLOCKED = 'Im Testbetrieb sind KI-Dienste ausgeschaltet. Der Serverbetreiber kann sie in der config.php freigeben (bestatter.test_mode_ai).';

	public function __construct(
		private IConfig $config,
		private IUserSession $users,
	) {
	}

	/** Gespeicherter Wert; leer oder unbekannt = Testbetrieb (Neuinstallation). */
	public function storedMode(): string {
		$value = strtolower(trim($this->config->getAppValue(Application::APP_ID, self::CONFIG_KEY, '')));
		return in_array($value, [self::TEST, self::PRODUCTION], true) ? $value : '';
	}

	/** Wirksamer Modus. Die Sperre hält die Instanz im Testbetrieb. */
	public function mode(): string {
		if ($this->isLocked()) {
			return self::TEST;
		}
		return $this->storedMode() === self::PRODUCTION ? self::PRODUCTION : self::TEST;
	}

	public function isTest(): bool {
		return $this->mode() === self::TEST;
	}

	public function isLocked(): bool {
		return self::truthy($this->config->getSystemValue(self::LOCK_SYSTEM_KEY, false));
	}

	/** Kennzeichnung erzeugter Dokumente (nur im Testbetrieb, Standard an). */
	public function markDocuments(): bool {
		return $this->isTest() && strtolower(trim($this->config->getAppValue(Application::APP_ID, self::MARK_KEY, 'yes'))) !== 'no';
	}

	public function setMarkDocuments(bool $enabled): void {
		$this->config->setAppValue(Application::APP_ID, self::MARK_KEY, $enabled ? 'yes' : 'no');
	}

	/** KI-Dienste: im Produktivbetrieb wie eingerichtet, im Testbetrieb nur nach Freigabe in config.php. */
	public function aiAllowed(): bool {
		return !$this->isTest() || self::truthy($this->config->getSystemValue(self::AI_SYSTEM_KEY, false));
	}

	/** Grund, warum KI-Dienste nicht genutzt werden (leer = erlaubt). */
	public function aiBlockedReason(): string {
		return $this->aiAllowed() ? '' : self::AI_BLOCKED;
	}

	/** Gültige E-Mail-Adresse der angemeldeten Person aus ihrem Nextcloud-Profil, sonst ''. */
	public function currentUserEmail(): string {
		$email = trim((string)($this->users->getUser()?->getEMailAddress() ?? ''));
		return self::validAddress($email) ? strtolower($email) : '';
	}

	/** Für Oberfläche und Startdaten (für alle Mitglieder lesbar, keine Falldaten). */
	public function status(): array {
		$test = $this->isTest();
		return [
			'mode' => $this->mode(),
			'test' => $test,
			'locked' => $this->isLocked(),
			'stored' => $this->storedMode(),
			'markSetting' => strtolower(trim($this->config->getAppValue(Application::APP_ID, self::MARK_KEY, 'yes'))) !== 'no',
			'markDocuments' => $this->markDocuments(),
			'aiAllowed' => $this->aiAllowed(),
			'userEmail' => $test ? $this->currentUserEmail() : '',
			'changedAt' => $this->config->getAppValue(Application::APP_ID, self::SINCE_KEY, ''),
		];
	}

	/**
	 * Modus speichern. Nur für ProductionStartService (Produktivstart) und den occ-Befehl (Rückweg).
	 * Ohne Prüfungen und ohne Datenänderung – die Abläufe davor liegen bei den Aufrufern.
	 */
	public function setMode(string $mode): void {
		$mode = strtolower(trim($mode));
		if (!in_array($mode, [self::TEST, self::PRODUCTION], true)) {
			throw new \InvalidArgumentException('Unbekannter Betriebsmodus „' . $mode . '“. Erlaubt sind test und production.');
		}
		if ($mode === self::PRODUCTION && $this->isLocked()) {
			throw new \RuntimeException('Diese Instanz ist auf den Testbetrieb festgelegt (config.php: ' . self::LOCK_SYSTEM_KEY . '). Nur der Serverbetreiber kann die Sperre aufheben.');
		}
		$this->config->setAppValue(Application::APP_ID, self::CONFIG_KEY, $mode);
		$this->config->setAppValue(Application::APP_ID, self::SINCE_KEY, date('c'));
	}

	/**
	 * Empfänger einer ausgehenden E-Mail festlegen. Im Produktivbetrieb unverändert; im Testbetrieb an die eigene
	 * Adresse der angemeldeten Person (Betreff mit „[TEST]“, Hinweis mit dem eigentlichen Empfänger oben im Text,
	 * Antworten ebenfalls an die eigene Adresse).
	 *
	 * @return array{to:string, subject:string, body:string, replyTo:string, redirected:bool, originalRecipient:string}
	 */
	public function route(string $recipient, string $subject, string $body, string $replyTo = ''): array {
		if (!$this->isTest()) {
			return ['to' => $recipient, 'subject' => $subject, 'body' => $body, 'replyTo' => $replyTo, 'redirected' => false, 'originalRecipient' => $recipient];
		}
		$own = $this->currentUserEmail();
		if ($own === '') {
			throw new \InvalidArgumentException(self::missingOwnAddress());
		}
		return self::redirect($recipient, $subject, $body, $own);
	}

	/** @return array{to:string, subject:string, body:string, replyTo:string, redirected:bool, originalRecipient:string} */
	public static function redirect(string $recipient, string $subject, string $body, string $own): array {
		$subject = str_starts_with($subject, self::SUBJECT_PREFIX) ? $subject : self::SUBJECT_PREFIX . $subject;
		$notice = "*** TESTBETRIEB ***\n"
			. 'Diese Nachricht wurde von der Bestatter-App im Testbetrieb an Ihre eigene Adresse umgeleitet.' . "\n"
			. 'Eigentlicher Empfänger: ' . $recipient . "\n"
			. "Im Testbetrieb gehen keine E-Mails an externe Stellen.\n"
			. "*******************\n\n";
		return ['to' => $own, 'subject' => mb_substr($subject, 0, 250), 'body' => $notice . $body, 'replyTo' => $own, 'redirected' => true, 'originalRecipient' => $recipient];
	}

	/** Angaben für Versanddialoge: wohin eine Nachricht im Testbetrieb geht. */
	public function mailAvailability(): array {
		if (!$this->isTest()) {
			return ['testMode' => false, 'testRedirect' => '', 'testReason' => ''];
		}
		$own = $this->currentUserEmail();
		return ['testMode' => true, 'testRedirect' => $own, 'testReason' => $own === '' ? self::missingOwnAddress() : ''];
	}

	public static function missingOwnAddress(): string {
		return 'Testbetrieb: E-Mails gehen nur an Ihre eigene Adresse. Bitte in Ihren persönlichen Nextcloud-Einstellungen eine E-Mail-Adresse eintragen.';
	}

	public static function validAddress(string $email): bool {
		return $email !== '' && strlen($email) <= 320 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false && preg_match('/[\r\n,;]/', $email) !== 1;
	}

	/** Dateiname eines Exports im Testbetrieb mit „TEST_“ beginnen lassen. */
	public function exportName(string $name): string {
		return $this->isTest() && !str_starts_with($name, 'TEST_') ? 'TEST_' . $name : $name;
	}

	private static function truthy(mixed $value): bool {
		if (is_bool($value)) {
			return $value;
		}
		return in_array(strtolower(trim((string)$value)), ['1', 'true', 'yes', 'on', 'ja'], true);
	}
}

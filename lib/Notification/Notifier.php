<?php

declare(strict_types=1);

namespace OCA\Bestatter\Notification;

use OCA\Bestatter\AppInfo\Application;
use OCA\Bestatter\Service\AppUpdateService;
use OCP\IURLGenerator;
use OCP\Notification\AlreadyProcessedException;
use OCP\Notification\INotification;
use OCP\Notification\INotifier;
use OCP\Notification\UnknownNotificationException;

/**
 * 0.92.16 (OP-084): Texte der Nextcloud-Benachrichtigungen (Glocke, Push in der Nextcloud-App).
 * Bisher einzige Meldung: neue App-Version. Ist sie inzwischen installiert, verschwindet die Meldung.
 * Fachliche Hinweise (Fälle, Aufgaben, Termine) laufen weiter über die Nextcloud-Aktivitäten.
 */
class Notifier implements INotifier {
	public function __construct(
		private IURLGenerator $urls,
	) {
	}

	public function getID(): string {
		return Application::APP_ID;
	}

	public function getName(): string {
		return 'Bestatter';
	}

	public function prepare(INotification $notification, string $languageCode): INotification {
		if ($notification->getApp() !== Application::APP_ID || $notification->getSubject() !== AppUpdateService::NOTIFICATION_SUBJECT) {
			throw new UnknownNotificationException();
		}
		$parameters = $notification->getSubjectParameters();
		$version = (string)($parameters['version'] ?? '');
		if ($version === '' || version_compare($version, Application::VERSION, '<=')) {
			// Bereits eingespielt: Nextcloud entfernt die Meldung.
			throw new AlreadyProcessedException();
		}
		$security = !empty($parameters['security']);
		$summary = trim((string)($parameters['summary'] ?? ''));
		$notification->setParsedSubject(($security ? 'Sicherheitsupdate: ' : '') . 'Bestatter ' . $version . ' ist verfügbar')
			->setParsedMessage('Installiert ist ' . Application::VERSION . '.' . ($summary !== '' ? ' ' . $summary : '')
				. ' Eingespielt wird auf dem Server (bin/bestatter-update.sh --latest); Einzelheiten unter Administration → Systemprüfung.')
			->setLink($this->urls->linkToRouteAbsolute('bestatter.page.index') . '?open=app-update')
			->setIcon($this->urls->getAbsoluteURL($this->urls->imagePath(Application::APP_ID, 'app.svg')));
		return $notification;
	}
}

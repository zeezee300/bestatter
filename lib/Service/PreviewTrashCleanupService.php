<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCP\IGroupManager;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/**
 * 0.92.19: Entfernt Vorschau-Hilfsdateien („.bestatter-preview-….docx“), die frühere Versionen
 * beim Löschen in den Papierkorb gelegt haben. Seit 0.92.19 löscht DocumentService diese Dateien
 * ohne Papierkorb; der Wartungslauf räumt die Altbestände der Bestatter-Konten auf.
 * Andere Einträge im Papierkorb werden nie angefasst.
 */
class PreviewTrashCleanupService {
	private const TRASH_MANAGER = 'OCA\\Files_Trashbin\\Trash\\ITrashManager';

	public function __construct(
		private IGroupManager $groups,
		private InstallationConfigService $installationConfig,
		private LoggerInterface $logger,
	) {
	}

	/** Nur genau die Hilfsdateien der Vorschau: fester Namensanfang, 24 Hex-Zeichen, DOCX oder PDF. */
	public static function isPreviewFileName(string $name): bool {
		return preg_match('/^' . preg_quote(DocumentService::PREVIEW_FILE_PREFIX, '/') . '[0-9a-f]{24}\.(docx|pdf)$/', $name) === 1;
	}

	/** @return int Anzahl der endgültig entfernten Papierkorb-Einträge */
	public function run(): int {
		if (!interface_exists(self::TRASH_MANAGER)) {
			return 0;
		}
		$trash = \OCP\Server::get(self::TRASH_MANAGER);
		$removed = 0;
		foreach ($this->users() as $user) {
			try {
				$items = $trash->listTrashRoot($user);
			} catch (\Throwable $error) {
				$this->logger->info('Papierkorb eines Bestatter-Kontos konnte für die Bereinigung der Vorschau-Dateien nicht gelesen werden.', ['exceptionClass' => $error::class]);
				continue;
			}
			foreach ($items as $item) {
				if (!self::isPreviewFileName(basename((string)$item->getOriginalLocation()))) {
					continue;
				}
				try {
					$trash->removeItem($item);
					$removed++;
				} catch (\Throwable $error) {
					$this->logger->info('Eine Vorschau-Hilfsdatei konnte nicht aus dem Papierkorb entfernt werden.', ['exceptionClass' => $error::class]);
				}
			}
		}
		return $removed;
	}

	/** @return list<IUser> Mitglieder der Bestatter-Gruppen und der Nextcloud-Administration */
	private function users(): array {
		$users = [];
		foreach (array_unique(array_filter([$this->installationConfig->memberGroup(), ...$this->installationConfig->adminGroups(), 'admin'])) as $groupName) {
			$group = $this->groups->get($groupName);
			if ($group === null) {
				continue;
			}
			foreach ($group->getUsers() as $user) {
				$users[$user->getUID()] = $user;
			}
		}
		return array_values($users);
	}
}

<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCP\IConfig;
use OCP\Server;

/**
 * 0.92.21: „Heute“ und angezeigte Uhrzeiten in der Ortszeit der Installation.
 *
 * Nextcloud setzt die PHP-Zeitzone fest auf UTC. LocalTime::today() lieferte deshalb zwischen Mitternacht und 1 Uhr
 * (Sommer: 2 Uhr) noch den Vortag – z. B. für Rechnungs- und Auftragsdatum, „{{case.current_date}}“ oder Fristen.
 * Maßgeblich ist die Nextcloud-Einstellung „default_timezone“, sonst Europe/Berlin.
 * Gespeicherte Zeitstempel (DATE_ATOM, 'c') bleiben unverändert in UTC.
 */
final class LocalTime {
	private static ?\DateTimeZone $zone = null;

	public static function zone(): \DateTimeZone {
		if (self::$zone !== null) {
			return self::$zone;
		}
		$name = 'Europe/Berlin';
		try {
			$configured = Server::get(IConfig::class)->getSystemValueString('default_timezone', 'Europe/Berlin');
			$name = $configured !== '' ? $configured : 'Europe/Berlin';
		} catch (\Throwable) {
			// außerhalb einer Nextcloud-Umgebung (Tests): Standard
		}
		try {
			self::$zone = new \DateTimeZone($name);
		} catch (\Throwable) {
			self::$zone = new \DateTimeZone('Europe/Berlin');
		}
		return self::$zone;
	}

	/** Heutiges Datum in Ortszeit, Standardformat JJJJ-MM-TT. */
	public static function today(string $format = 'Y-m-d'): string {
		return (new \DateTimeImmutable('now', self::zone()))->format($format);
	}

	/** Zeitpunkt (Unix-Zeit) in Ortszeit formatieren. */
	public static function format(string $format, int $timestamp): string {
		return (new \DateTimeImmutable('@' . $timestamp))->setTimezone(self::zone())->format($format);
	}

	/** Nur für Tests: feste Zeitzone setzen (null = wieder aus der Konfiguration lesen). */
	public static function useZone(?\DateTimeZone $zone): void {
		self::$zone = $zone;
	}
}

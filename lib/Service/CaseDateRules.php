<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.93.5 – Plausibilität von Geburts- und Sterbedatum (reine Regeln ohne Datenbank).
 */
final class CaseDateRules {
	/**
	 * Fehlertexte zu den Kerndaten; leere oder nicht vollständig datierte Angaben werden nicht geprüft.
	 * @param string $latestDay spätester zulässiger Tag JJJJ-MM-TT
	 * @return list<string>
	 */
	public static function problems(string $birth, string $death, string $latestDay): array {
		$birth = self::day($birth);
		$death = self::day($death);
		$problems = [];
		if ($birth !== '' && $birth > $latestDay) {
			$problems[] = 'Das Geburtsdatum liegt in der Zukunft.';
		}
		if ($death !== '' && $death > $latestDay) {
			$problems[] = 'Das Sterbedatum liegt in der Zukunft.';
		}
		if ($birth !== '' && $death !== '' && $death < $birth) {
			$problems[] = 'Das Sterbedatum liegt vor dem Geburtsdatum.';
		}
		return $problems;
	}

	/**
	 * Heute in der am weitesten vorausliegenden Zeitzone: Der Server rechnet in UTC, kurz nach Mitternacht
	 * darf das örtliche Tagesdatum nicht abgelehnt werden.
	 */
	public static function latestDay(?int $now = null): string {
		return gmdate('Y-m-d', ($now ?? time()) + 14 * 3600);
	}

	private static function day(string $value): string {
		$value = trim($value);
		return preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) === 1 ? $value : '';
	}
}

<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.92.21: Frist der Sterbefallanzeige beim Standesamt.
 *
 * Deutschland (§ 28 PStG): spätestens am dritten auf den Tod folgenden Werktag. Gezählt werden Montag bis Freitag –
 * der Samstag gilt hier nicht als Werktag – ohne gesetzliche Feiertage (bundesweit und im Bundesland der Niederlassung).
 * Für andere Länder wird keine Frist berechnet; das Feld bleibt zur Eingabe frei.
 */
final class RegistryDeadline {
	/** Feiertage nur in einzelnen Bundesländern: Kennung => Länder. */
	private const STATE_HOLIDAYS = [
		'EPIPHANY' => ['BW', 'BY', 'ST'],
		'WOMENS_DAY' => ['BE', 'MV'],
		'CORPUS_CHRISTI' => ['BW', 'BY', 'HE', 'NW', 'RP', 'SL'],
		'ASSUMPTION' => ['SL'],
		'CHILDRENS_DAY' => ['TH'],
		'REFORMATION' => ['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'],
		'ALL_SAINTS' => ['BW', 'BY', 'NW', 'RP', 'SL'],
		'REPENTANCE' => ['SN'],
	];

	/** Fälligkeit (JJJJ-MM-TT) oder '' (kein Sterbedatum, anderes Land). */
	public static function dueDate(string $deathDate, string $countryCode = 'DE', string $federalState = ''): string {
		$countryCode = strtoupper(trim($countryCode)) ?: 'DE';
		$deathDate = substr(trim($deathDate), 0, 10);
		if ($countryCode !== 'DE' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $deathDate)) {
			return '';
		}
		$day = \DateTimeImmutable::createFromFormat('!Y-m-d', $deathDate, new \DateTimeZone('UTC'));
		if (!$day instanceof \DateTimeImmutable) {
			return '';
		}
		$counted = 0;
		while ($counted < 3) {
			$day = $day->modify('+1 day');
			if (self::isWorkingDay($day, strtoupper(trim($federalState)))) {
				$counted++;
			}
		}
		return $day->format('Y-m-d');
	}

	public static function isWorkingDay(\DateTimeImmutable $day, string $federalState = ''): bool {
		if ((int)$day->format('N') >= 6) {
			return false;
		}
		return !in_array($day->format('Y-m-d'), self::holidays((int)$day->format('Y'), $federalState), true);
	}

	/**
	 * 0.93.1: Nächster Werktag ab $date (einschließlich). Für Deutschland gelten dieselben gesetzlichen Feiertage
	 * wie für die Frist (Bundesland der Niederlassung), für andere Länder liegen keine Feiertagsdaten vor – dort
	 * zählt nur der Wochenendausschluss. Liefert '' bei ungültigem Datum.
	 */
	public static function nextWorkingDay(string|\DateTimeInterface $date, string $countryCode = 'DE', string $federalState = ''): string {
		if ($date instanceof \DateTimeInterface) {
			$date = $date->format('Y-m-d');
		}
		$countryCode = strtoupper(trim($countryCode)) ?: 'DE';
		$date = substr(trim($date), 0, 10);
		if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
			return '';
		}
		$day = \DateTimeImmutable::createFromFormat('!Y-m-d', $date, new \DateTimeZone('UTC'));
		if (!$day instanceof \DateTimeImmutable || $day->format('Y-m-d') !== $date) {
			return '';
		}
		$federalState = strtoupper(trim($federalState));
		$guard = 0;
		while ($guard++ < 3660) {
			$working = $countryCode === 'DE' ? self::isWorkingDay($day, $federalState) : (int)$day->format('N') < 6;
			if ($working) {
				return $day->format('Y-m-d');
			}
			$day = $day->modify('+1 day');
		}
		return $day->format('Y-m-d');
	}

	/** @return list<string> gesetzliche Feiertage (JJJJ-MM-TT) */
	public static function holidays(int $year, string $federalState = ''): array {
		$easter = self::easterSunday($year);
		$offset = static fn (int $days): string => $easter->modify(($days >= 0 ? '+' : '') . $days . ' days')->format('Y-m-d');
		$fixed = static fn (int $month, int $day): string => sprintf('%04d-%02d-%02d', $year, $month, $day);
		$days = [
			$fixed(1, 1), $offset(-2), $offset(1), $fixed(5, 1), $offset(39), $offset(50), $fixed(10, 3), $fixed(12, 25), $fixed(12, 26),
		];
		$state = [
			'EPIPHANY' => $fixed(1, 6), 'WOMENS_DAY' => $fixed(3, 8), 'CORPUS_CHRISTI' => $offset(60), 'ASSUMPTION' => $fixed(8, 15),
			'CHILDRENS_DAY' => $fixed(9, 20), 'REFORMATION' => $fixed(10, 31), 'ALL_SAINTS' => $fixed(11, 1), 'REPENTANCE' => self::repentanceDay($year),
		];
		foreach (self::STATE_HOLIDAYS as $key => $states) {
			if ($federalState !== '' && in_array($federalState, $states, true)) {
				$days[] = $state[$key];
			}
		}
		return $days;
	}

	private static function easterSunday(int $year): \DateTimeImmutable {
		// Gaußsche Osterformel (gregorianischer Kalender)
		$a = $year % 19;
		$b = intdiv($year, 100);
		$c = $year % 100;
		$d = intdiv($b, 4);
		$e = $b % 4;
		$f = intdiv($b + 8, 25);
		$g = intdiv($b - $f + 1, 3);
		$h = (19 * $a + $b - $d - $g + 15) % 30;
		$i = intdiv($c, 4);
		$k = $c % 4;
		$l = (32 + 2 * $e + 2 * $i - $h - $k) % 7;
		$m = intdiv($a + 11 * $h + 22 * $l, 451);
		$month = intdiv($h + $l - 7 * $m + 114, 31);
		$day = (($h + $l - 7 * $m + 114) % 31) + 1;
		return new \DateTimeImmutable(sprintf('%04d-%02d-%02d', $year, $month, $day), new \DateTimeZone('UTC'));
	}

	/** Buß- und Bettag: Mittwoch vor dem 23. November. */
	private static function repentanceDay(int $year): string {
		$day = new \DateTimeImmutable(sprintf('%04d-11-22', $year), new \DateTimeZone('UTC'));
		while ((int)$day->format('N') !== 3) {
			$day = $day->modify('-1 day');
		}
		return $day->format('Y-m-d');
	}
}

<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.92.18: Abgeleitete Angaben aus den Fall-Stammdaten für Dokumente – Nachweis der Geburt (Geburtsregisternummer),
 * Anzeigender der Sterbefallanzeige und Bezeichnung des Partners je Familienstand. Reine Funktionen (ohne Nextcloud testbar);
 * die Oberfläche verwendet dieselben Regeln (src/modules/case-fields.js).
 */
final class CaseFieldRules {
	public const BIRTH_REGISTRATION = [
		'INLAND' => 'Standesamt in Deutschland',
		'AUSLAND' => 'Standesamt / Behörde im Ausland',
		'NICHT_NACHWEISBAR' => 'Beurkundung nicht nachweisbar',
		'EIDESSTATTLICH' => 'Eidesstattliche Versicherung liegt vor',
	];
	public const REPORTER_TYPES = [
		'BESTATTER' => 'Bestattungsunternehmen',
		'POLIZEI' => 'Polizei',
		'EINRICHTUNG' => 'Einrichtung (Krankenhaus, Pflegeheim)',
		'ANDERE' => 'Andere Person / Stelle',
	];

	private function __construct() {
	}

	public static function birthRegistration(array $m): string {
		$mode = strtoupper(trim((string)($m['birth_registration'] ?? '')));
		return isset(self::BIRTH_REGISTRATION[$mode]) ? $mode : 'INLAND';
	}

	/** „G 1234/1958“ (Inland) bzw. „1234/1958“ (Ausland); leer ohne Registernummer. */
	public static function registerNumber(array $m): string {
		$number = trim((string)($m['birth_register_number'] ?? ''));
		if ($number === '') {
			return '';
		}
		$year = trim((string)($m['birth_register_year'] ?? ''));
		$value = $number . ($year !== '' ? '/' . $year : '');
		return self::birthRegistration($m) === 'INLAND' ? 'G ' . $value : $value;
	}

	/** Zerlegt „G 1234/1958“, „Nr. 1234/1958“, „1234/1958“ oder „1234“; null, wenn die Eingabe nicht passt. */
	public static function parseRegisterNumber(string $text): ?array {
		if (!preg_match('/^\s*(?:G\s*)?(?:Nr\.?\s*)?(\d{1,6}[a-zA-Z]?)\s*(?:\/\s*(\d{4}))?\s*$/i', $text, $match)) {
			return null;
		}
		return ['number' => $match[1], 'year' => $match[2] ?? ''];
	}

	/** Nachweis der Geburt als Satz für Dokumente, z. B. „Standesamt Bremen-Mitte, G 1234/1958“. */
	public static function birthRegisterReference(array $m): string {
		$number = self::registerNumber($m);
		switch (self::birthRegistration($m)) {
			case 'AUSLAND':
				return implode(', ', array_filter([trim((string)($m['birth_registry_foreign'] ?? '')), $number !== '' ? 'Nr. ' . $number : '']));
			case 'NICHT_NACHWEISBAR':
				return 'Beurkundung nicht nachweisbar';
			case 'EIDESSTATTLICH':
				$date = self::germanDate((string)($m['birth_affidavit_date'] ?? ''));
				return 'Eidesstattliche Versicherung' . ($date !== '' ? ' vom ' . $date : '');
			default:
				return implode(', ', array_filter([trim((string)($m['birth_registry_office'] ?? '')), $number]));
		}
	}

	public static function reporterType(array $m): string {
		$type = strtoupper(trim((string)($m['death_reporter_type'] ?? '')));
		return isset(self::REPORTER_TYPES[$type]) ? $type : '';
	}

	/**
	 * Anzeigender der Sterbefallanzeige. Ohne Wahl (Fälle vor 0.92.18) wie bisher die Auftraggeberin bzw. der Auftraggeber.
	 * $branch: Niederlassung des Falls (eigener Betrieb), $contactAddress: Anschrift eines Kontakts (Titel, Kategorie) oder leer.
	 *
	 * @return array{type:string,typeLabel:string,name:string,address:string}
	 */
	public static function reporter(array $m, array $branch, callable $contactAddress): array {
		$type = self::reporterType($m);
		$value = static fn (string $key): string => trim((string)($m[$key] ?? ''));
		$join = static fn (array $parts): string => implode(', ', array_values(array_filter(array_map('trim', $parts), static fn (string $part): bool => $part !== '')));
		if ($type === 'BESTATTER') {
			$contact = $value('death_reporter_undertaker');
			if ($contact !== '') {
				return ['type' => $type, 'typeLabel' => self::REPORTER_TYPES[$type], 'name' => $contact, 'address' => (string)$contactAddress($contact, 'Bestatter')];
			}
			return ['type' => $type, 'typeLabel' => self::REPORTER_TYPES[$type], 'name' => trim((string)($branch['name'] ?? '')),
				'address' => $join([(string)($branch['street'] ?? ''), trim((string)($branch['postalCode'] ?? '') . ' ' . (string)($branch['city'] ?? ''))])];
		}
		if ($type === 'POLIZEI') {
			$station = $value('police_station');
			$name = $join([$station, $value('police_officer')]);
			return ['type' => $type, 'typeLabel' => self::REPORTER_TYPES[$type], 'name' => $name, 'address' => $station !== '' ? (string)$contactAddress($station, 'Polizei') : ''];
		}
		if ($type === 'EINRICHTUNG' || $type === 'ANDERE') {
			$contact = $value('death_reporter_contact');
			$name = $value('death_reporter_name') !== '' ? $value('death_reporter_name') : $contact;
			$hasAddress = $value('death_reporter_street') !== '' || $value('death_reporter_postal_city') !== '';
			$address = $hasAddress ? $join([$value('death_reporter_street'), $value('death_reporter_postal_city'), $value('death_reporter_country')]) : '';
			if ($address === '' && $contact !== '') {
				$address = (string)$contactAddress($contact, '');
			}
			return ['type' => $type, 'typeLabel' => self::REPORTER_TYPES[$type], 'name' => $name, 'address' => $address];
		}
		return ['type' => '', 'typeLabel' => '', 'name' => $join([$value('order_client_first_name') . ' ' . $value('order_client_name')]),
			'address' => $join([$value('order_client_street'), $value('order_client_postal_city'), $value('order_client_country') !== '' ? $value('order_client_country') : 'Deutschland'])];
	}

	/** Bezeichnung des Partners je Familienstand: Ehepartner/in, Lebenspartner/in, frühere/r Ehepartner/in. */
	public static function partnerLabel(array $m): string {
		return match (mb_strtolower(trim((string)($m['civil_status'] ?? '')))) {
			'lebenspartnerschaft' => 'Lebenspartner/in',
			'geschieden' => 'Frühere/r Ehepartner/in',
			'verwitwet' => 'Verstorbene/r Ehepartner/in',
			default => 'Ehepartner/in',
		};
	}

	private static function germanDate(string $value): string {
		return preg_match('/^(\d{4})-(\d{2})-(\d{2})/', trim($value), $match) ? $match[3] . '.' . $match[2] . '.' . $match[1] : trim($value);
	}
}

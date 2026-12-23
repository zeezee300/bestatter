<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.92.23: Erforderliche Unterlagen je Familienstand – Liste (Customizing), Auswertung je Fall und Prüfungen der
 * Versicherungsnummern. Reine Funktionen ohne Nextcloud, damit Fallakte, Ablauf, Vollständigkeit, Dokumente und
 * Tests dieselben Regeln verwenden.
 *
 * Grundlage der mitgelieferten Liste: § 38 PStV (Ehe- bzw. Lebenspartnerschaftsurkunde der letzten Ehe mit Nachweis
 * der Auflösung, Geburtsurkunde, Nachweis des letzten Wohnsitzes, Todesbescheinigung) und die Unterlagen, die für
 * Abmeldungen und Friedhof üblich sind. Die Liste ist im Customizing anpassbar, weil Standesämter abweichen können.
 */
final class RequiredDocumentRules {
	/** Spalten der Liste: Familienstand (Kleinschreibung wie die Werteliste CIVIL_STATUS). */
	public const CIVIL_STATUSES = [
		'ledig' => 'ledig',
		'verheiratet' => 'verheiratet',
		'verwitwet' => 'verwitwet',
		'geschieden' => 'geschieden',
		'lebenspartnerschaft' => 'eingetragene Lebenspartnerschaft',
	];

	/** P = Pflicht, V = wenn vorhanden (Frage ja/nein), C = Pflicht, wenn die Bedingung erfüllt ist, - = entfällt. */
	public const REQUIREMENTS = ['P' => 'Pflicht', 'V' => 'wenn vorhanden', 'C' => 'Pflicht bei Bedingung', '-' => 'entfällt'];

	public const CONDITIONS = [
		'' => 'keine',
		'PENSION' => 'Rente (entfällt bei „Rente: nein“ im Fallcockpit)',
		'DISSOLVED' => 'Ehe bzw. Lebenspartnerschaft aufgehoben (Datum eingetragen)',
		'PARTNER_DECEASED' => 'Partner/in verstorben (Todesdatum eingetragen)',
	];

	public const PURPOSES = [
		'STANDESAMT' => 'Standesamt (Sterbefallanzeige)',
		'ABMELDUNG' => 'Abmeldungen',
		'FRIEDHOF' => 'Friedhof',
		'VERSICHERUNG' => 'Versicherung / Vorsorge',
	];

	/** Gespeicherter Stand je Unterlage (masterData.required_documents[KEY].status). */
	public const STATUSES = [
		'OFFEN' => 'offen',
		'ANGEFORDERT' => 'angefordert',
		'ORIGINAL' => 'Original liegt vor',
		'NICHT_VORHANDEN' => 'gibt es nicht',
		'ENTFAELLT' => 'entfällt',
	];

	/** Mitgelieferte Liste (0.92.23, Entscheidung 17.12.2026). Schlüssel = Dokumentart, sofern eine Datei erwartet wird. */
	public const DEFAULT_CATALOG = [
		['key' => 'PERSONALAUSWEIS', 'name' => 'Personalausweis bzw. Reisepass', 'documentKind' => 'PERSONALAUSWEIS', 'fields' => [],
			'requirements' => ['ledig' => 'P', 'verheiratet' => 'P', 'verwitwet' => 'P', 'geschieden' => 'P', 'lebenspartnerschaft' => 'P'],
			'condition' => '', 'purpose' => 'STANDESAMT', 'alternatives' => 'Reisepass; Meldebescheinigung, wenn der Ausweis nicht die letzte Anschrift trägt', 'waiver' => '', 'active' => true],
		['key' => 'GEBURTSURKUNDE', 'name' => 'Geburtsurkunde', 'documentKind' => 'GEBURTSURKUNDE', 'fields' => [],
			'requirements' => ['ledig' => 'P', 'verheiratet' => 'P', 'verwitwet' => 'P', 'geschieden' => 'P', 'lebenspartnerschaft' => 'P'],
			'condition' => '', 'purpose' => 'STANDESAMT', 'alternatives' => 'Abstammungsurkunde oder beglaubigter Registerausdruck',
			'waiver' => 'Die Angaben zur Geburt stehen in der Ehe- bzw. Lebenspartnerschaftsurkunde (§ 38 PStV).', 'active' => true],
		['key' => 'HEIRATSURKUNDE', 'name' => 'Heirats- bzw. Eheurkunde', 'documentKind' => 'HEIRATSURKUNDE', 'fields' => [],
			'requirements' => ['ledig' => '-', 'verheiratet' => 'P', 'verwitwet' => 'P', 'geschieden' => 'P', 'lebenspartnerschaft' => '-'],
			'condition' => '', 'purpose' => 'STANDESAMT', 'alternatives' => 'Beglaubigter Ausdruck aus dem Eheregister oder Familienbuch (Stammbuch)', 'waiver' => '', 'active' => true],
		['key' => 'LEBENSPARTNERSCHAFTSURKUNDE', 'name' => 'Lebenspartnerschaftsurkunde', 'documentKind' => 'LEBENSPARTNERSCHAFTSURKUNDE', 'fields' => [],
			'requirements' => ['ledig' => '-', 'verheiratet' => '-', 'verwitwet' => '-', 'geschieden' => '-', 'lebenspartnerschaft' => 'P'],
			'condition' => '', 'purpose' => 'STANDESAMT', 'alternatives' => 'Beglaubigter Ausdruck aus dem Lebenspartnerschaftsregister', 'waiver' => '', 'active' => true],
		['key' => 'STERBEURKUNDE_PARTNER', 'name' => 'Sterbeurkunde des Ehepartners bzw. der Lebenspartnerin / des Lebenspartners', 'documentKind' => 'STERBEURKUNDE_PARTNER', 'fields' => [],
			'requirements' => ['ledig' => '-', 'verheiratet' => '-', 'verwitwet' => 'P', 'geschieden' => '-', 'lebenspartnerschaft' => 'C'],
			'condition' => 'PARTNER_DECEASED', 'purpose' => 'STANDESAMT', 'alternatives' => 'Beglaubigter Ausdruck aus dem Sterberegister', 'waiver' => '', 'active' => true],
		['key' => 'SCHEIDUNGSURTEIL', 'name' => 'Rechtskräftiges Scheidungs- bzw. Aufhebungsurteil', 'documentKind' => 'SCHEIDUNGSURTEIL', 'fields' => [],
			'requirements' => ['ledig' => '-', 'verheiratet' => '-', 'verwitwet' => '-', 'geschieden' => 'P', 'lebenspartnerschaft' => 'C'],
			'condition' => 'DISSOLVED', 'purpose' => 'STANDESAMT', 'alternatives' => 'Eheurkunde bzw. Registerausdruck mit Vermerk der Scheidung', 'waiver' => '', 'active' => true],
		['key' => 'VORSORGEVERTRAG', 'name' => 'Bestattungsvorsorgevertrag', 'documentKind' => 'VORSORGEVERTRAG', 'fields' => [],
			'requirements' => ['ledig' => 'V', 'verheiratet' => 'V', 'verwitwet' => 'V', 'geschieden' => 'V', 'lebenspartnerschaft' => 'V'],
			'condition' => '', 'purpose' => 'VERSICHERUNG', 'alternatives' => '', 'waiver' => '', 'active' => true],
		['key' => 'VERSICHERUNGSPOLICE', 'name' => 'Versicherungspolicen (Lebens-, Sterbegeldversicherung)', 'documentKind' => 'VERSICHERUNGSPOLICE', 'fields' => [],
			'requirements' => ['ledig' => 'V', 'verheiratet' => 'V', 'verwitwet' => 'V', 'geschieden' => 'V', 'lebenspartnerschaft' => 'V'],
			'condition' => '', 'purpose' => 'VERSICHERUNG', 'alternatives' => '', 'waiver' => '', 'active' => true],
		['key' => 'KRANKENVERSICHERTENKARTE', 'name' => 'Versichertenkarte der Krankenkasse', 'documentKind' => 'KRANKENVERSICHERTENKARTE', 'fields' => [],
			'requirements' => ['ledig' => 'P', 'verheiratet' => 'P', 'verwitwet' => 'P', 'geschieden' => 'P', 'lebenspartnerschaft' => 'P'],
			'condition' => '', 'purpose' => 'ABMELDUNG', 'alternatives' => 'Name der Krankenkasse und Versichertennummer', 'waiver' => '', 'active' => true],
		['key' => 'RENTENVERSICHERUNGSNUMMER', 'name' => 'Rentenversicherungsnummer', 'documentKind' => '', 'fields' => ['social_security_number', 'pension_insurance_number'],
			'requirements' => ['ledig' => 'C', 'verheiratet' => 'C', 'verwitwet' => 'C', 'geschieden' => 'C', 'lebenspartnerschaft' => 'C'],
			'condition' => 'PENSION', 'purpose' => 'ABMELDUNG', 'alternatives' => 'Postrentennummer aus der Rentenanpassungsmitteilung', 'waiver' => '', 'active' => true],
		['key' => 'GRABURKUNDE', 'name' => 'Graburkunde', 'documentKind' => 'GRABURKUNDE', 'fields' => [],
			'requirements' => ['ledig' => 'V', 'verheiratet' => 'V', 'verwitwet' => 'V', 'geschieden' => 'V', 'lebenspartnerschaft' => 'V'],
			'condition' => '', 'purpose' => 'FRIEDHOF', 'alternatives' => 'Bescheid über das Nutzungsrecht an der Grabstätte', 'waiver' => '', 'active' => true],
	];

	/** Stammdatenfelder, deren Wert für die Unterlagen gebraucht wird (Kennzeichnung in den Stammdaten). */
	public const FIELD_LABELS = [
		'civil_status' => 'Familienstand',
		'marriage_date' => 'Datum der Eheschließung',
		'marriage_place' => 'Ort der Eheschließung',
		'spouse_date_of_death' => 'Todesdatum Ehepartner/in',
		'divorce_date' => 'Datum der Scheidung / Aufhebung',
		'partnership_date' => 'Datum der Begründung der Lebenspartnerschaft',
		'social_security_number' => 'Rentenversicherungsnummer',
		'health_insurance' => 'Krankenkasse',
		'health_insurance_number' => 'Versichertennummer',
	];

	private function __construct() {
	}

	/** Familienstand als Spaltenschlüssel; '' = unbekannt. */
	public static function civilStatus(array $master): string {
		$value = mb_strtolower(trim((string)($master['civil_status'] ?? '')));
		if (str_contains($value, 'lebenspartner')) {
			return 'lebenspartnerschaft';
		}
		return isset(self::CIVIL_STATUSES[$value]) ? $value : '';
	}

	/** Prüft und vervollständigt die Liste aus dem Customizing. */
	public static function normalizeCatalog(array $items): array {
		$result = [];
		$keys = [];
		foreach (array_values($items) as $index => $item) {
			if (!is_array($item)) {
				throw new \InvalidArgumentException('Ungültiger Eintrag in der Liste der erforderlichen Unterlagen.');
			}
			$name = trim((string)($item['name'] ?? ''));
			if ($name === '' || mb_strlen($name) > 150) {
				throw new \InvalidArgumentException('Jede Unterlage braucht eine Bezeichnung mit höchstens 150 Zeichen (Zeile ' . ($index + 1) . ').');
			}
			$key = strtoupper(trim((string)($item['key'] ?? '')));
			if ($key === '') {
				$key = self::keyFromName($name);
			}
			if (!preg_match('/^[A-Z0-9_]{2,60}$/', $key)) {
				throw new \InvalidArgumentException('Der Schlüssel der Unterlage „' . $name . '“ ist ungültig.');
			}
			if (isset($keys[$key])) {
				throw new \InvalidArgumentException('Die Unterlage „' . $name . '“ ist doppelt (Schlüssel ' . $key . ').');
			}
			$keys[$key] = true;
			$documentKind = strtoupper(trim((string)($item['documentKind'] ?? '')));
			if ($documentKind !== '' && !preg_match('/^[A-Z0-9_]{2,80}$/', $documentKind)) {
				throw new \InvalidArgumentException('Die Dokumentart der Unterlage „' . $name . '“ ist ungültig.');
			}
			$fields = array_values(array_filter(array_map(static fn (mixed $field): string => strtolower(trim((string)$field)), (array)($item['fields'] ?? [])), static fn (string $field): bool => (bool)preg_match('/^[a-z0-9_]{1,80}$/', $field)));
			if ($documentKind === '' && $fields === []) {
				throw new \InvalidArgumentException('Die Unterlage „' . $name . '“ braucht eine Dokumentart oder ein Stammdatenfeld.');
			}
			$requirements = [];
			foreach (array_keys(self::CIVIL_STATUSES) as $status) {
				$value = strtoupper(trim((string)($item['requirements'][$status] ?? '-')));
				if (!isset(self::REQUIREMENTS[$value])) {
					throw new \InvalidArgumentException('Ungültige Angabe für „' . self::CIVIL_STATUSES[$status] . '“ bei „' . $name . '“.');
				}
				$requirements[$status] = $value;
			}
			$condition = strtoupper(trim((string)($item['condition'] ?? '')));
			if (!isset(self::CONDITIONS[$condition])) {
				throw new \InvalidArgumentException('Unbekannte Bedingung bei „' . $name . '“.');
			}
			if ($condition === '' && in_array('C', $requirements, true)) {
				throw new \InvalidArgumentException('Bei „' . $name . '“ ist „Pflicht bei Bedingung“ gewählt, aber keine Bedingung.');
			}
			$purpose = strtoupper(trim((string)($item['purpose'] ?? 'STANDESAMT')));
			if (!isset(self::PURPOSES[$purpose])) {
				$purpose = 'STANDESAMT';
			}
			$result[] = [
				'key' => $key, 'name' => $name, 'documentKind' => $documentKind, 'fields' => $fields, 'requirements' => $requirements,
				'condition' => $condition, 'purpose' => $purpose,
				'alternatives' => mb_substr(trim((string)($item['alternatives'] ?? '')), 0, 300),
				'waiver' => mb_substr(trim((string)($item['waiver'] ?? '')), 0, 300),
				'active' => filter_var($item['active'] ?? true, FILTER_VALIDATE_BOOLEAN),
			];
		}
		return $result;
	}

	public static function keyFromName(string $name): string {
		$key = strtoupper(strtr(trim($name), ['ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'Ä' => 'AE', 'Ö' => 'OE', 'Ü' => 'UE', 'ß' => 'SS']));
		$key = trim((string)preg_replace('/[^A-Z0-9]+/', '_', $key), '_');
		return substr($key !== '' ? $key : 'UNTERLAGE', 0, 60);
	}

	/** Ist eine Bedingung im Fall erfüllt? */
	public static function conditionMet(string $condition, array $master, bool $pension): bool {
		return match ($condition) {
			'' => true,
			'PENSION' => $pension,
			'DISSOLVED' => trim((string)($master['divorce_date'] ?? '')) !== '',
			'PARTNER_DECEASED' => trim((string)($master['spouse_date_of_death'] ?? '')) !== '',
			default => false,
		};
	}

	/**
	 * Anforderung einer Unterlage im Fall: REQUIRED, OPTIONAL oder '' (gilt nicht). Bei unbekanntem Familienstand gilt eine
	 * Unterlage nur, wenn sie für alle Familienstände gleich gefordert wird.
	 */
	public static function requirementFor(array $item, string $civilStatus, array $master, bool $pension): string {
		if (!($item['active'] ?? true)) {
			return '';
		}
		$values = $item['requirements'] ?? [];
		if ($civilStatus === '') {
			$distinct = array_values(array_unique(array_map(static fn (mixed $value): string => (string)$value, array_values($values))));
			if (count($distinct) !== 1) {
				return '';
			}
			$value = $distinct[0];
		} else {
			$value = (string)($values[$civilStatus] ?? '-');
		}
		return match ($value) {
			'P' => 'REQUIRED',
			'V' => 'OPTIONAL',
			'C' => self::conditionMet((string)($item['condition'] ?? ''), $master, $pension) ? 'REQUIRED' : '',
			default => '',
		};
	}

	/**
	 * Auswertung im Fall.
	 *
	 * @param array<string,string> $receivedKinds Dokumentart => Eingangsdatum (Y-m-d) der abgelegten Schriftstücke
	 * @param array<string,string> $kindNames Dokumentart => Bezeichnung
	 */
	public static function evaluate(array $master, array $receivedKinds, array $catalog, array $kindNames = []): array {
		$civilStatus = self::civilStatus($master);
		$pension = self::pension($master);
		$stored = is_array($master['required_documents'] ?? null) ? $master['required_documents'] : [];
		$items = [];
		foreach ($catalog as $item) {
			$requirement = self::requirementFor($item, $civilStatus, $master, $pension);
			if ($requirement === '') {
				continue;
			}
			$entry = is_array($stored[$item['key']] ?? null) ? $stored[$item['key']] : [];
			$status = strtoupper((string)($entry['status'] ?? 'OFFEN'));
			if (!isset(self::STATUSES[$status])) {
				$status = 'OFFEN';
			}
			if ($status === 'NICHT_VORHANDEN' && $requirement === 'REQUIRED') {
				$status = 'OFFEN'; // „gibt es nicht“ nur bei Unterlagen „wenn vorhanden“
			}
			$answer = strtoupper((string)($entry['answer'] ?? ''));
			if (!in_array($answer, ['', 'JA', 'NEIN'], true) || $requirement !== 'OPTIONAL') {
				$answer = '';
			}
			if ($status === 'NICHT_VORHANDEN') {
				$answer = 'NEIN';
			}
			$kind = (string)($item['documentKind'] ?? '');
			$receivedAt = $kind !== '' ? ($receivedKinds[$kind] ?? null) : null;
			$filledField = '';
			foreach ((array)($item['fields'] ?? []) as $field) {
				if (trim((string)($master[$field] ?? '')) !== '') {
					$filledField = $field;
					break;
				}
			}
			$done = $status === 'ENTFAELLT' || $status === 'ORIGINAL' || $receivedAt !== null || $filledField !== '' || ($requirement === 'OPTIONAL' && $answer === 'NEIN');
			$state = match (true) {
				$status === 'ENTFAELLT' => 'ENTFAELLT',
				$filledField !== '' => 'ERFASST',
				$status === 'ORIGINAL' => 'ORIGINAL',
				$receivedAt !== null => 'SCAN',
				$requirement === 'OPTIONAL' && $answer === 'NEIN' => 'NICHT_VORHANDEN',
				$status === 'ANGEFORDERT' => 'ANGEFORDERT',
				$requirement === 'OPTIONAL' && $answer === '' => 'UNKLAR',
				default => 'OFFEN',
			};
			$items[] = [
				'key' => (string)$item['key'], 'name' => (string)$item['name'], 'documentKind' => $kind,
				'documentKindName' => $kind !== '' ? (string)($kindNames[$kind] ?? $item['name']) : '',
				'fields' => array_values((array)($item['fields'] ?? [])), 'filledField' => $filledField,
				'requirement' => $requirement, 'requirementLabel' => $requirement === 'REQUIRED' ? 'Pflicht' : 'wenn vorhanden',
				'status' => $status, 'answer' => $answer, 'state' => $state, 'stateLabel' => self::stateLabel($state),
				'receivedAt' => $receivedAt ?? '', 'note' => mb_substr((string)($entry['note'] ?? ''), 0, 500),
				'requestedFrom' => mb_substr((string)($entry['requestedFrom'] ?? ''), 0, 200), 'date' => (string)($entry['date'] ?? ''),
				'changedBy' => (string)($entry['changedBy'] ?? ''),
				'purpose' => (string)($item['purpose'] ?? ''), 'purposeLabel' => self::PURPOSES[(string)($item['purpose'] ?? '')] ?? '',
				'alternatives' => (string)($item['alternatives'] ?? ''), 'waiver' => (string)($item['waiver'] ?? ''),
				'done' => $done, 'open' => !$done,
			];
		}
		$openRequired = array_values(array_filter($items, static fn (array $item): bool => $item['open'] && $item['requirement'] === 'REQUIRED'));
		$openOptional = array_values(array_filter($items, static fn (array $item): bool => $item['open'] && $item['requirement'] === 'OPTIONAL'));
		$complete = (string)($master['documents_complete'] ?? '') === '1';
		return [
			'civilStatus' => $civilStatus, 'civilStatusLabel' => self::CIVIL_STATUSES[$civilStatus] ?? '',
			'civilStatusKnown' => $civilStatus !== '', 'pension' => $pension,
			'items' => $items, 'total' => count($items), 'done' => count(array_filter($items, static fn (array $item): bool => $item['done'])),
			'openRequired' => count($openRequired), 'openOptional' => count($openOptional),
			'openNames' => array_map(static fn (array $item): string => $item['name'], array_merge($openRequired, $openOptional)),
			'openRequiredNames' => array_map(static fn (array $item): string => $item['name'], $openRequired),
			'complete' => $complete,
			'completeNote' => (string)($master['documents_complete_note'] ?? ''),
			'completeBy' => (string)($master['documents_complete_by'] ?? ''),
			'completeAt' => (string)($master['documents_complete_at'] ?? ''),
			'ready' => $complete || ($civilStatus !== '' && $openRequired === [] && $openOptional === []),
			'missingFields' => self::missingFields($master, $catalog),
		];
	}

	public static function stateLabel(string $state): string {
		return [
			'OFFEN' => 'fehlt', 'UNKLAR' => 'noch unklar', 'ANGEFORDERT' => 'angefordert', 'ORIGINAL' => 'Original liegt vor',
			'SCAN' => 'in der Fallakte', 'ERFASST' => 'erfasst', 'NICHT_VORHANDEN' => 'gibt es nicht', 'ENTFAELLT' => 'entfällt',
		][$state] ?? $state;
	}

	/** Rente laut Fallmerkmal (wie ProcessService::facts: eine Postrentennummer gilt als „ja“). */
	public static function pension(array $master): bool {
		// Rentenversicherungsnummer wird gebraucht, solange nicht „bezieht keine Rente“ angegeben ist (Fallcockpit: Rente nein).
		return (string)($master['receives_pension'] ?? '') !== '0';
	}

	/**
	 * Stammdatenfelder, die für den Familienstand bzw. die Unterlagen gebraucht werden und leer sind.
	 * @return list<array{key:string,label:string}>
	 */
	public static function missingFields(array $master, array $catalog = []): array {
		$has = static fn (string $key): bool => trim((string)($master[$key] ?? '')) !== '';
		$keys = [];
		$status = self::civilStatus($master);
		if ($status === '') {
			$keys[] = 'civil_status';
		}
		if (in_array($status, ['verheiratet', 'verwitwet', 'geschieden'], true)) {
			array_push($keys, 'marriage_date', 'marriage_place');
		}
		if ($status === 'verwitwet') {
			$keys[] = 'spouse_date_of_death';
		}
		if ($status === 'geschieden') {
			$keys[] = 'divorce_date';
		}
		if ($status === 'lebenspartnerschaft') {
			$keys[] = 'partnership_date';
		}
		if (self::pension($master) && !$has('pension_insurance_number')) {
			$keys[] = 'social_security_number';
		}
		$cardActive = $catalog === [];
		foreach ($catalog as $item) {
			if (($item['key'] ?? '') === 'KRANKENVERSICHERTENKARTE' && ($item['active'] ?? true)) {
				$cardActive = true;
			}
		}
		if ($cardActive) {
			array_push($keys, 'health_insurance', 'health_insurance_number');
		}
		$result = [];
		foreach ($keys as $key) {
			if (!$has($key)) {
				$result[] = ['key' => $key, 'label' => self::FIELD_LABELS[$key] ?? $key];
			}
		}
		return $result;
	}

	/** Unterlagen für die Liste an Angehörige: offene zuerst (Pflicht, dann wenn vorhanden), je Zeile mit Hinweis. */
	public static function missingListText(array $evaluation, bool $all = false): string {
		$lines = [];
		foreach ($evaluation['items'] ?? [] as $item) {
			if (!$all && !$item['open']) {
				continue;
			}
			$suffix = $item['requirement'] === 'OPTIONAL' ? ' – wenn vorhanden' : '';
			$lines[] = '☐ ' . $item['name'] . $suffix . ($item['alternatives'] !== '' ? ' (ersatzweise: ' . $item['alternatives'] . ')' : '');
		}
		return implode("\n", $lines);
	}

	// ------------------------------------------------------------------ Versicherungsnummern

	/** Rentenversicherungsnummer ohne Leerzeichen in Großbuchstaben, z. B. „65170839J088“. */
	public static function normalizePensionNumber(string $value): string {
		return strtoupper((string)preg_replace('/[\s.\-\/]+/', '', trim($value)));
	}

	/** Prüfziffer nach § 2 Abs. 6 VKVV; null bei falschem Aufbau. */
	public static function pensionCheckDigit(string $number): ?int {
		$number = self::normalizePensionNumber($number);
		if (!preg_match('/^(\d{8})([A-Z])(\d{2})\d?$/', $number, $match)) {
			return null;
		}
		$digits = $match[1] . str_pad((string)(ord($match[2]) - 64), 2, '0', STR_PAD_LEFT) . $match[3];
		$weights = [2, 1, 2, 5, 7, 1, 2, 1, 2, 1, 2, 1];
		$sum = 0;
		foreach (str_split($digits) as $index => $digit) {
			$product = (int)$digit * $weights[$index];
			$sum += intdiv($product, 10) + $product % 10;
		}
		return $sum % 10;
	}

	/**
	 * Hinweise zur Rentenversicherungsnummer (keine Sperre): Aufbau, Prüfziffer, Geburtsdatum (Stellen 3–8) und
	 * Anfangsbuchstabe des Geburtsnamens (Stelle 9).
	 * @return list<string>
	 */
	public static function pensionNumberWarnings(string $value, string $dateOfBirth = '', string $birthName = '', string $label = 'Rentenversicherungsnummer'): array {
		$number = self::normalizePensionNumber($value);
		if ($number === '') {
			return [];
		}
		if (!preg_match('/^(\d{2})(\d{2})(\d{2})(\d{2})([A-Z])(\d{2})(\d)$/', $number, $match)) {
			return ['Die ' . $label . ' hat zwölf Stellen: zwei Ziffern, sechs Ziffern Geburtsdatum, ein Buchstabe, drei Ziffern (z. B. 65 170839 J 088).'];
		}
		$warnings = [];
		if (self::pensionCheckDigit($number) !== (int)$match[7]) {
			$warnings[] = 'Die Prüfziffer der ' . $label . ' passt nicht – bitte die Nummer prüfen.';
		}
		if (preg_match('/^\d{4}-(\d{2})-(\d{2})$/', substr($dateOfBirth, 0, 10), $birth) && preg_match('/^\d{2}(\d{2})-/', substr($dateOfBirth, 0, 10), $year)
			&& ($birth[2] !== $match[2] || $birth[1] !== $match[3] || $year[1] !== $match[4])) {
			$warnings[] = 'Die ' . $label . ' enthält ein anderes Geburtsdatum (' . $match[2] . '.' . $match[3] . '.' . $match[4] . ') als die Stammdaten.';
		}
		$initial = strtoupper(strtr(mb_substr(trim($birthName), 0, 1), ['Ä' => 'A', 'Ö' => 'O', 'Ü' => 'U', 'ä' => 'A', 'ö' => 'O', 'ü' => 'U']));
		if ($initial !== '' && preg_match('/^[A-Z]$/', $initial) && $initial !== $match[5]) {
			$warnings[] = 'Der Buchstabe der ' . $label . ' (' . $match[5] . ') passt nicht zum Anfangsbuchstaben des Geburtsnamens (' . $initial . ').';
		}
		return $warnings;
	}

	/** Krankenversichertennummer: Buchstabe und neun Ziffern (sichtbarer Teil der Gesundheitskarte). */
	public static function healthInsuranceNumberWarnings(string $value): array {
		$number = strtoupper((string)preg_replace('/\s+/', '', trim($value)));
		if ($number === '') {
			return [];
		}
		return preg_match('/^[A-Z]\d{9}$/', $number) ? [] : ['Die Versichertennummer besteht aus einem Großbuchstaben und neun Ziffern (z. B. A123456789).'];
	}
}

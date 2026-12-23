<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.92.23: Angaben aus Unterlagen lesen (Personalausweis/Reisepass, Urkunden, Scheidungsurteil, Versichertenkarte)
 * und mit den Stammdaten abgleichen. Reine Regeln über den erkannten Text (Textebene der PDF, Paperless oder
 * Nextcloud-Texterkennung); nichts wird hier gespeichert.
 *
 * Grundsätze:
 * - Vorschläge nur mit erkennbarer Bezeichnung bzw. festem Aufbau (maschinenlesbare Zone mit Prüfziffern,
 *   Registernummer, Versichertennummer); kein Raten aus Fließtext.
 * - Werte aus der maschinenlesbaren Zone haben keine Umlaute (AE, OE, UE, SS): Sie bestätigen vorhandene Angaben,
 *   als neuer Wert werden sie nur ohne Vorauswahl angeboten.
 * - Der Abgleich überschreibt nie: leere Felder → „übernehmen“, gleiche → bestätigt, abweichende → Hinweis.
 */
final class DocumentDataExtractor {
	public const SUPPORTED_KINDS = [
		'PERSONALAUSWEIS' => 'Personalausweis bzw. Reisepass',
		'GEBURTSURKUNDE' => 'Geburtsurkunde',
		'HEIRATSURKUNDE' => 'Heirats- bzw. Eheurkunde',
		'LEBENSPARTNERSCHAFTSURKUNDE' => 'Lebenspartnerschaftsurkunde',
		'STERBEURKUNDE_PARTNER' => 'Sterbeurkunde des Ehepartners',
		'SCHEIDUNGSURTEIL' => 'Scheidungs- bzw. Aufhebungsurteil',
		'KRANKENVERSICHERTENKARTE' => 'Versichertenkarte der Krankenkasse',
	];

	public const FIELD_LABELS = [
		'last_name' => 'Nachname', 'first_name' => 'Vorname', 'additional_first_names' => 'Weitere Vornamen', 'birth_name' => 'Geburtsname',
		'date_of_birth' => 'Geburtsdatum', 'birth_place' => 'Geburtsort', 'nationality' => 'Staatsangehörigkeit',
		'identity_document_type' => 'Ausweisart', 'identity_document_number' => 'Ausweisnummer', 'identity_document_issue_date' => 'Ausstellungsdatum',
		'identity_document_issuer' => 'Ausstellende Behörde', 'last_residence' => 'Straße / Hausnummer', 'last_residence_postal_code' => 'PLZ', 'last_residence_city' => 'Ort',
		'birth_register_number' => 'Geburtsregisternummer', 'birth_register_year' => 'Registerjahr', 'birth_registry_office' => 'Geburtsstandesamt',
		'marriage_date' => 'Datum der Eheschließung', 'marriage_place' => 'Ort der Eheschließung', 'partnership_date' => 'Datum der Begründung der Lebenspartnerschaft',
		'spouse_first_name' => 'Vorname Ehepartner/in', 'spouse_last_name' => 'Nachname Ehepartner/in', 'spouse_date_of_birth' => 'Geburtsdatum Ehepartner/in',
		'spouse_birth_place' => 'Geburtsort Ehepartner/in', 'spouse_date_of_death' => 'Todesdatum Ehepartner/in', 'spouse_death_place' => 'Sterbeort Ehepartner/in',
		'divorce_date' => 'Datum der Scheidung / Aufhebung', 'health_insurance' => 'Krankenkasse', 'health_insurance_number' => 'Versichertennummer',
		'social_security_number' => 'Rentenversicherungsnummer',
	];

	private const MONTHS = ['januar' => 1, 'jänner' => 1, 'februar' => 2, 'märz' => 3, 'maerz' => 3, 'april' => 4, 'mai' => 5, 'juni' => 6, 'juli' => 7,
		'august' => 8, 'september' => 9, 'oktober' => 10, 'november' => 11, 'dezember' => 12];

	/** Bekannte Krankenkassen (Anfang des Namens), längste zuerst geprüft. */
	private const HEALTH_INSURERS = ['Techniker Krankenkasse', 'Kaufmännische Krankenkasse', 'Handelskrankenkasse', 'Hanseatische Krankenkasse', 'Siemens-Betriebskrankenkasse',
		'AOK Baden-Württemberg', 'AOK Bayern', 'AOK Bremen/Bremerhaven', 'AOK Hessen', 'AOK Niedersachsen', 'AOK Nordost', 'AOK NordWest', 'AOK PLUS', 'AOK Rheinland/Hamburg', 'AOK Rheinland-Pfalz/Saarland', 'AOK Sachsen-Anhalt',
		'BARMER', 'DAK-Gesundheit', 'IKK classic', 'IKK gesund plus', 'IKK - Die Innovationskasse', 'IKK Südwest', 'Knappschaft', 'KKH', 'hkk', 'HEK', 'SBK', 'TK', 'AOK', 'DAK', 'IKK', 'BKK', 'SVLFG', 'mhplus', 'Audi BKK', 'BKK firmus', 'Mobil Krankenkasse', 'Viactiv', 'Pronova BKK', 'R+V BKK', 'Debeka BKK', 'Novitas BKK', 'BIG direkt gesund'];

	private function __construct() {
	}

	public static function supports(string $kind): bool {
		return isset(self::SUPPORTED_KINDS[strtoupper($kind)]);
	}

	/**
	 * Vorschläge aus dem Text einer Unterlage.
	 * @return list<array{field:string,label:string,value:string,display:string,confidence:float,source:string,mrz?:bool}>
	 */
	public static function extract(string $kind, string $text, array $master = [], string $today = ''): array {
		$text = self::cleanText($text);
		if ($text === '') {
			return [];
		}
		$today = $today !== '' ? $today : date('Y-m-d');
		$suggestions = match (strtoupper($kind)) {
			'PERSONALAUSWEIS' => self::identityDocument($text, $today),
			'GEBURTSURKUNDE' => self::birthCertificate($text),
			'HEIRATSURKUNDE' => self::marriageCertificate($text, $master, false),
			'LEBENSPARTNERSCHAFTSURKUNDE' => self::marriageCertificate($text, $master, true),
			'STERBEURKUNDE_PARTNER' => self::partnerDeathCertificate($text),
			'SCHEIDUNGSURTEIL' => self::divorceJudgement($text),
			'KRANKENVERSICHERTENKARTE' => self::healthInsuranceCard($text),
			default => [],
		};
		// Je Feld nur der sicherste Vorschlag.
		$best = [];
		foreach ($suggestions as $suggestion) {
			$field = $suggestion['field'];
			if (trim($suggestion['value']) === '') {
				continue;
			}
			if (!isset($best[$field]) || $suggestion['confidence'] > $best[$field]['confidence']) {
				$best[$field] = $suggestion + ['label' => self::FIELD_LABELS[$field] ?? $field, 'display' => self::display($field, $suggestion['value'])];
			}
		}
		return array_values($best);
	}

	/**
	 * Abgleich mit den Stammdaten: state EMPTY (Feld leer), SAME (stimmt überein) oder DIFFERENT (weicht ab).
	 * select = Vorauswahl zum Übernehmen (nur leere Felder mit sicheren Werten).
	 */
	public static function compare(array $suggestions, array $master): array {
		$result = [];
		foreach ($suggestions as $suggestion) {
			$field = (string)$suggestion['field'];
			$current = trim((string)($master[$field] ?? ''));
			$value = (string)$suggestion['value'];
			if ($current === '') {
				$state = 'EMPTY';
			} elseif (self::same($field, $current, $value, !empty($suggestion['mrz']))) {
				$state = 'SAME';
			} else {
				$state = 'DIFFERENT';
			}
			$result[] = $suggestion + [
				'current' => $current, 'currentDisplay' => self::display($field, $current), 'state' => $state,
				'select' => $state === 'EMPTY' && (float)$suggestion['confidence'] >= 0.8 && empty($suggestion['mrz']),
			];
		}
		return $result;
	}

	/** Gleich trotz Schreibweise (Groß/klein, Umlaut ↔ AE, Leerzeichen); Daten als ISO. */
	public static function same(string $field, string $current, string $value, bool $mrz = false): bool {
		if (self::isDateField($field)) {
			return (self::parseDate($current) ?? $current) === (self::parseDate($value) ?? $value);
		}
		$a = self::fold($current);
		$b = self::fold($value);
		if ($a === $b) {
			return true;
		}
		// Maschinenlesbare Zone: nur der erste Vorname bzw. gekürzte Namen
		return $mrz && $b !== '' && str_starts_with($a, $b);
	}

	public static function fold(string $value): string {
		$value = mb_strtolower(trim($value));
		$value = strtr($value, ['ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'ß' => 'ss', 'é' => 'e', 'è' => 'e', 'á' => 'a', 'à' => 'a', 'ç' => 'c', 'ñ' => 'n', 'ó' => 'o', 'í' => 'i']);
		return (string)preg_replace('/[^a-z0-9]/', '', $value);
	}

	/** Datum „12.08.1958“, „12.8.58“ (Jahrhundert), „12. August 1958“ → ISO; null wenn kein Datum. */
	public static function parseDate(string $value): ?string {
		$value = trim($value);
		if (preg_match('/^(\d{4})-(\d{2})-(\d{2})/', $value, $match)) {
			return checkdate((int)$match[2], (int)$match[3], (int)$match[1]) ? $match[1] . '-' . $match[2] . '-' . $match[3] : null;
		}
		if (preg_match('/(\d{1,2})\s*\.\s*(\d{1,2})\s*\.\s*(\d{4})/u', $value, $match)) {
			[$day, $month, $year] = [(int)$match[1], (int)$match[2], (int)$match[3]];
		} elseif (preg_match('/(\d{1,2})\s*\.?\s*(januar|jänner|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)\s+(\d{4})/iu', $value, $match)) {
			[$day, $month, $year] = [(int)$match[1], self::MONTHS[mb_strtolower($match[2])], (int)$match[3]];
		} else {
			return null;
		}
		return checkdate($month, $day, $year) && $year > 1850 ? sprintf('%04d-%02d-%02d', $year, $month, $day) : null;
	}

	// ------------------------------------------------------------------ Ausweis / Pass

	private static function identityDocument(string $text, string $today): array {
		$suggestions = [];
		$mrz = self::mrz($text, $today);
		if ($mrz !== null) {
			$isPassport = $mrz['type'] === 'P';
			$suggestions[] = ['field' => 'identity_document_type', 'value' => $isPassport ? 'Reisepass' : 'Personalausweis', 'confidence' => 0.9, 'source' => 'Maschinenlesbare Zone'];
			if ($mrz['documentNumberValid']) {
				$suggestions[] = ['field' => 'identity_document_number', 'value' => $mrz['documentNumber'], 'confidence' => 0.95, 'source' => 'Maschinenlesbare Zone (Prüfziffer stimmt)'];
			}
			if ($mrz['birthDateValid'] && $mrz['birthDate'] !== '') {
				$suggestions[] = ['field' => 'date_of_birth', 'value' => $mrz['birthDate'], 'confidence' => 0.95, 'source' => 'Maschinenlesbare Zone (Prüfziffer stimmt)'];
			}
			if ($mrz['nationality'] === 'D') {
				$suggestions[] = ['field' => 'nationality', 'value' => 'deutsch', 'confidence' => 0.9, 'source' => 'Maschinenlesbare Zone'];
			}
			if ($mrz['surname'] !== '') {
				$suggestions[] = ['field' => 'last_name', 'value' => self::titleCase($mrz['surname']), 'confidence' => 0.6, 'source' => 'Maschinenlesbare Zone (ohne Umlaute – Schreibweise prüfen)', 'mrz' => true];
			}
			if ($mrz['givenNames'] !== '') {
				$given = preg_split('/\s+/', $mrz['givenNames']) ?: [];
				$suggestions[] = ['field' => 'first_name', 'value' => self::titleCase((string)$given[0]), 'confidence' => 0.6, 'source' => 'Maschinenlesbare Zone (ohne Umlaute – Schreibweise prüfen)', 'mrz' => true];
			}
		}
		// Klartext der Vorder- und Rückseite (deutsch/englisch beschriftet)
		$value = static fn (string $labels): string => self::labelValue($text, $labels);
		if (($name = $value('Name|Surname|Familienname')) !== '' && self::plausibleName($name)) {
			$suggestions[] = ['field' => 'last_name', 'value' => self::titleCase($name), 'confidence' => 0.75, 'source' => 'Ausweis: Name'];
		}
		if (($given = $value('Vornamen|Vorname|Given names')) !== '' && self::plausibleName($given)) {
			$parts = preg_split('/\s+/', self::titleCase($given)) ?: [];
			$suggestions[] = ['field' => 'first_name', 'value' => (string)array_shift($parts), 'confidence' => 0.75, 'source' => 'Ausweis: Vornamen'];
			if ($parts !== []) {
				$suggestions[] = ['field' => 'additional_first_names', 'value' => implode(' ', $parts), 'confidence' => 0.7, 'source' => 'Ausweis: Vornamen'];
			}
		}
		if (($birthName = $value('Geburtsname|Name at birth')) !== '' && self::plausibleName($birthName)) {
			$suggestions[] = ['field' => 'birth_name', 'value' => self::titleCase(preg_replace('/^geb\.?\s*/i', '', $birthName) ?? $birthName), 'confidence' => 0.8, 'source' => 'Ausweis: Geburtsname'];
		}
		if (($birth = self::parseDate($value('Geburtstag|Geburtsdatum|Date of birth'))) !== null) {
			$suggestions[] = ['field' => 'date_of_birth', 'value' => $birth, 'confidence' => 0.85, 'source' => 'Ausweis: Geburtstag'];
		}
		if (($place = $value('Geburtsort|Place of birth')) !== '' && self::plausibleName($place)) {
			$suggestions[] = ['field' => 'birth_place', 'value' => self::titleCase($place), 'confidence' => 0.8, 'source' => 'Ausweis: Geburtsort'];
		}
		if (($issuer = $value('Behörde|Authority|Ausstellende Behörde')) !== '' && mb_strlen($issuer) >= 4) {
			$suggestions[] = ['field' => 'identity_document_issuer', 'value' => self::titleCase($issuer), 'confidence' => 0.75, 'source' => 'Ausweis: Behörde'];
		}
		if (($issued = self::parseDate($value('Ausstellungsdatum|Date of issue|Datum'))) !== null && $issued <= $today) {
			$suggestions[] = ['field' => 'identity_document_issue_date', 'value' => $issued, 'confidence' => 0.7, 'source' => 'Ausweis: Datum'];
		}
		// Anschrift der Rückseite: „12345 KÖLN“ und darunter bzw. darüber „HEIDESTRASSE 17“
		$address = self::address($text);
		if ($address !== null) {
			$suggestions[] = ['field' => 'last_residence_postal_code', 'value' => $address['postalCode'], 'confidence' => 0.75, 'source' => 'Ausweis: Anschrift'];
			$suggestions[] = ['field' => 'last_residence_city', 'value' => $address['city'], 'confidence' => 0.75, 'source' => 'Ausweis: Anschrift'];
			if ($address['street'] !== '') {
				$suggestions[] = ['field' => 'last_residence', 'value' => $address['street'], 'confidence' => 0.75, 'source' => 'Ausweis: Anschrift'];
			}
		}
		return $suggestions;
	}

	/**
	 * Maschinenlesbare Zone: Personalausweis (TD1, 3 × 30 Zeichen) oder Reisepass (TD3, 2 × 44 Zeichen).
	 * @return array{type:string,documentNumber:string,documentNumberValid:bool,birthDate:string,birthDateValid:bool,nationality:string,surname:string,givenNames:string}|null
	 */
	public static function mrz(string $text, string $today = ''): ?array {
		$lines = [];
		foreach (preg_split('/\R/u', strtoupper($text)) ?: [] as $line) {
			$line = (string)preg_replace('/\s+/', '', $line);
			$line = strtr($line, ['«' => '<<', '‹' => '<']);
			if (strlen($line) >= 28 && preg_match('/^[A-Z0-9<]+$/', $line) && substr_count($line, '<') >= 2) {
				$lines[] = $line;
			}
		}
		$today = $today !== '' ? $today : date('Y-m-d');
		// TD3: P<D<<NACHNAME<<VORNAME + Zeile 2 mit Passnummer, Geburtsdatum
		foreach ($lines as $index => $line) {
			if (str_starts_with($line, 'P') && isset($lines[$index + 1]) && strlen($lines[$index + 1]) >= 42) {
				$second = str_pad($lines[$index + 1], 44, '<');
				[$surname, $given] = self::mrzNames(substr($line, 5));
				return [
					'type' => 'P', 'documentNumber' => rtrim(substr($second, 0, 9), '<'), 'documentNumberValid' => self::mrzCheck(substr($second, 0, 9), $second[9]),
					'birthDate' => self::mrzDate(substr($second, 13, 6), $today), 'birthDateValid' => self::mrzCheck(substr($second, 13, 6), $second[19]),
					'nationality' => rtrim(substr($second, 10, 3), '<'), 'surname' => $surname, 'givenNames' => $given,
				];
			}
		}
		// TD1: IDD<<Dokumentnummer… / Geburtsdatum… / NACHNAME<<VORNAME
		foreach ($lines as $index => $line) {
			if (preg_match('/^(ID|I<|A|C)/', $line) && isset($lines[$index + 1], $lines[$index + 2])) {
				$first = str_pad($line, 30, '<');
				$second = str_pad($lines[$index + 1], 30, '<');
				[$surname, $given] = self::mrzNames($lines[$index + 2]);
				return [
					'type' => 'ID', 'documentNumber' => rtrim(substr($first, 5, 9), '<'), 'documentNumberValid' => self::mrzCheck(substr($first, 5, 9), $first[14]),
					'birthDate' => self::mrzDate(substr($second, 0, 6), $today), 'birthDateValid' => self::mrzCheck(substr($second, 0, 6), $second[6]),
					'nationality' => rtrim(substr($second, 15, 3), '<'), 'surname' => $surname, 'givenNames' => $given,
				];
			}
		}
		return null;
	}

	/** Prüfziffer der maschinenlesbaren Zone (Gewichte 7, 3, 1; < = 0, A = 10 … Z = 35). */
	public static function mrzCheck(string $field, string $digit): bool {
		if (!ctype_digit($digit)) {
			return false;
		}
		$weights = [7, 3, 1];
		$sum = 0;
		foreach (str_split($field) as $index => $char) {
			$value = ctype_digit($char) ? (int)$char : ($char === '<' ? 0 : ord($char) - 55);
			$sum += $value * $weights[$index % 3];
		}
		return $sum % 10 === (int)$digit;
	}

	/** JJMMTT → ISO; Jahrhundert so, dass das Datum nicht in der Zukunft liegt. */
	private static function mrzDate(string $value, string $today): string {
		if (!preg_match('/^(\d{2})(\d{2})(\d{2})$/', $value, $match)) {
			return '';
		}
		$year = 2000 + (int)$match[1];
		if (sprintf('%04d-%s-%s', $year, $match[2], $match[3]) > $today) {
			$year -= 100;
		}
		return checkdate((int)$match[2], (int)$match[3], $year) ? sprintf('%04d-%s-%s', $year, $match[2], $match[3]) : '';
	}

	/** @return array{0:string,1:string} [Nachname, Vornamen] aus „MUSTERMANN<<ERIKA<MARIA<<<“ */
	private static function mrzNames(string $value): array {
		$parts = explode('<<', trim($value, '<'), 2);
		$clean = static fn (string $part): string => trim((string)preg_replace('/<+/', ' ', $part));
		return [$clean($parts[0]), $clean($parts[1] ?? '')];
	}

	// ------------------------------------------------------------------ Urkunden

	private static function birthCertificate(string $text): array {
		$suggestions = [];
		$value = static fn (string $labels): string => self::labelValue($text, $labels);
		if (($last = $value('Familienname|Name')) !== '' && self::plausibleName($last)) {
			$suggestions[] = ['field' => 'last_name', 'value' => self::titleCase($last), 'confidence' => 0.6, 'source' => 'Geburtsurkunde: Familienname'];
		}
		if (($birthName = $value('Geburtsname')) !== '' && self::plausibleName($birthName)) {
			$suggestions[] = ['field' => 'birth_name', 'value' => self::titleCase($birthName), 'confidence' => 0.8, 'source' => 'Geburtsurkunde: Geburtsname'];
		}
		if (($given = $value('Vornamen|Vorname')) !== '' && self::plausibleName($given)) {
			$parts = preg_split('/\s+/', self::titleCase($given)) ?: [];
			$suggestions[] = ['field' => 'first_name', 'value' => (string)array_shift($parts), 'confidence' => 0.75, 'source' => 'Geburtsurkunde: Vornamen'];
			if ($parts !== []) {
				$suggestions[] = ['field' => 'additional_first_names', 'value' => implode(' ', $parts), 'confidence' => 0.7, 'source' => 'Geburtsurkunde: Vornamen'];
			}
		}
		if (($birth = self::parseDate($value('Geburtstag|Tag der Geburt|Geburtsdatum|geboren am'))) !== null) {
			$suggestions[] = ['field' => 'date_of_birth', 'value' => $birth, 'confidence' => 0.85, 'source' => 'Geburtsurkunde: Geburtstag'];
		}
		if (($place = self::placeOnly($value('Geburtsort|Ort der Geburt|geboren in'))) !== '') {
			$suggestions[] = ['field' => 'birth_place', 'value' => $place, 'confidence' => 0.8, 'source' => 'Geburtsurkunde: Geburtsort'];
		}
		$register = self::registerNumber($text, 'G');
		if ($register !== null) {
			$suggestions[] = ['field' => 'birth_register_number', 'value' => $register['number'], 'confidence' => 0.85, 'source' => 'Geburtsurkunde: Registernummer'];
			if ($register['year'] !== '') {
				$suggestions[] = ['field' => 'birth_register_year', 'value' => $register['year'], 'confidence' => 0.85, 'source' => 'Geburtsurkunde: Registernummer'];
			}
		}
		if (preg_match('/^\s*(Standesamt\s+[\p{L}][\p{L}\p{M}\s\.\-\/]{2,60}?)\s*$/mu', $text, $match)) {
			$suggestions[] = ['field' => 'birth_registry_office', 'value' => trim($match[1]), 'confidence' => 0.7, 'source' => 'Geburtsurkunde: Standesamt'];
		}
		return $suggestions;
	}

	private static function marriageCertificate(string $text, array $master, bool $partnership): array {
		$suggestions = [];
		$dateField = $partnership ? 'partnership_date' : 'marriage_date';
		$dateLabels = $partnership ? 'Tag der Begründung|Begründung der Lebenspartnerschaft|Datum der Begründung' : 'Tag der Eheschließung|Eheschließung|Datum der Eheschließung|Heiratsdatum';
		$placeLabels = $partnership ? 'Ort der Begründung' : 'Ort der Eheschließung|Heiratsort';
		$line = self::labelValue($text, $dateLabels);
		if (($date = self::parseDate($line)) !== null) {
			$suggestions[] = ['field' => $dateField, 'value' => $date, 'confidence' => 0.85, 'source' => $partnership ? 'Urkunde: Begründung' : 'Urkunde: Eheschließung'];
			// „Eheschließung am 16. September 1961 in Musterstadt“
			if (preg_match('/\d{4}\s+in\s+([\p{L}][\p{L}\p{M}\s\.\-]{1,60})/u', $line, $match)) {
				$suggestions[] = ['field' => 'marriage_place', 'value' => self::placeOnly($match[1]), 'confidence' => 0.75, 'source' => 'Urkunde: Ort'];
			}
		} elseif (preg_match('/haben\s+am\s+(.{6,30}?\d{4})\s+(?:vor\s+dem\s+Standesbeamten\s+)?(?:in\s+([\p{L}][\p{L}\p{M}\s\.\-]{1,60}?)\s+)?die\s+(?:Ehe|Lebenspartnerschaft)/isu', $text, $match)
			&& ($date = self::parseDate($match[1])) !== null) {
			$suggestions[] = ['field' => $dateField, 'value' => $date, 'confidence' => 0.8, 'source' => 'Urkunde: Text'];
			if (!empty($match[2])) {
				$suggestions[] = ['field' => 'marriage_place', 'value' => self::placeOnly($match[2]), 'confidence' => 0.7, 'source' => 'Urkunde: Text'];
			}
		}
		if (($place = self::placeOnly(self::labelValue($text, $placeLabels))) !== '') {
			$suggestions[] = ['field' => 'marriage_place', 'value' => $place, 'confidence' => 0.8, 'source' => 'Urkunde: Ort'];
		}
		// Angaben zur anderen Person: Abschnitt, dessen Name bzw. Geburtsdatum nicht zur verstorbenen Person passt
		$partner = self::otherPerson($text, $master);
		if ($partner !== null) {
			foreach (['first_name' => 'spouse_first_name', 'last_name' => 'spouse_last_name', 'date_of_birth' => 'spouse_date_of_birth', 'birth_place' => 'spouse_birth_place'] as $from => $to) {
				if (($partner[$from] ?? '') !== '') {
					$suggestions[] = ['field' => $to, 'value' => $partner[$from], 'confidence' => 0.7, 'source' => 'Urkunde: andere/r Ehegatte/Lebenspartner/in'];
				}
			}
		}
		return $suggestions;
	}

	private static function partnerDeathCertificate(string $text): array {
		$suggestions = [];
		$value = static fn (string $labels): string => self::labelValue($text, $labels);
		if (($date = self::parseDate($value('Sterbetag|Tag des Todes|Todestag|Sterbedatum|verstorben am|gestorben am'))) !== null) {
			$suggestions[] = ['field' => 'spouse_date_of_death', 'value' => $date, 'confidence' => 0.85, 'source' => 'Sterbeurkunde: Sterbetag'];
		}
		if (($place = self::placeOnly($value('Sterbeort|Ort des Todes|verstorben in|gestorben in'))) !== '') {
			$suggestions[] = ['field' => 'spouse_death_place', 'value' => $place, 'confidence' => 0.8, 'source' => 'Sterbeurkunde: Sterbeort'];
		}
		if (($last = $value('Familienname|Name')) !== '' && self::plausibleName($last)) {
			$suggestions[] = ['field' => 'spouse_last_name', 'value' => self::titleCase($last), 'confidence' => 0.65, 'source' => 'Sterbeurkunde: Familienname'];
		}
		if (($given = $value('Vornamen|Vorname')) !== '' && self::plausibleName($given)) {
			$suggestions[] = ['field' => 'spouse_first_name', 'value' => self::titleCase($given), 'confidence' => 0.65, 'source' => 'Sterbeurkunde: Vornamen'];
		}
		if (($birth = self::parseDate($value('Geburtstag|Tag der Geburt|Geburtsdatum'))) !== null) {
			$suggestions[] = ['field' => 'spouse_date_of_birth', 'value' => $birth, 'confidence' => 0.75, 'source' => 'Sterbeurkunde: Geburtstag'];
		}
		return $suggestions;
	}

	private static function divorceJudgement(string $text): array {
		$suggestions = [];
		// Rechtskraft vor Verkündung: maßgeblich für die Auflösung der Ehe ist die Rechtskraft
		if (preg_match('/rechtskr(?:ä|ae)ftig\s+(?:seit|ab|am|mit\s+Ablauf\s+des)\s+(.{6,25}?\d{4})/iu', $text, $match) && ($date = self::parseDate($match[1])) !== null) {
			$suggestions[] = ['field' => 'divorce_date', 'value' => $date, 'confidence' => 0.85, 'source' => 'Urteil: Rechtskraftvermerk'];
		} elseif (($date = self::parseDate(self::labelValue($text, 'Verkündet am|Beschluss vom|Urteil vom'))) !== null) {
			$suggestions[] = ['field' => 'divorce_date', 'value' => $date, 'confidence' => 0.55, 'source' => 'Urteil: Datum (Rechtskraft bitte prüfen)'];
		}
		if (preg_match('/am\s+(.{6,25}?\d{4})\s+(?:vor\s+dem\s+Standesbeamten|vor\s+dem\s+Standesamt)[^\n]{0,80}?geschlossene\s+Ehe/isu', $text, $match) && ($date = self::parseDate($match[1])) !== null) {
			$suggestions[] = ['field' => 'marriage_date', 'value' => $date, 'confidence' => 0.7, 'source' => 'Urteil: geschlossene Ehe'];
		}
		return $suggestions;
	}

	private static function healthInsuranceCard(string $text): array {
		$suggestions = [];
		if (preg_match('/\b([A-Z])\s?(\d{9})\b/', $text, $match)) {
			$suggestions[] = ['field' => 'health_insurance_number', 'value' => $match[1] . $match[2], 'confidence' => 0.85, 'source' => 'Versichertenkarte: Versichertennummer'];
		}
		$insurers = self::HEALTH_INSURERS;
		usort($insurers, static fn (string $a, string $b): int => mb_strlen($b) <=> mb_strlen($a));
		foreach ($insurers as $insurer) {
			if (preg_match('/(?<![\p{L}])' . preg_quote($insurer, '/') . '(?![\p{L}])/iu', $text)) {
				$suggestions[] = ['field' => 'health_insurance', 'value' => $insurer, 'confidence' => 0.8, 'source' => 'Versichertenkarte: Krankenkasse'];
				break;
			}
		}
		return $suggestions;
	}

	// ------------------------------------------------------------------ Hilfen

	private static function cleanText(string $text): string {
		$text = str_replace(["\r\n", "\r", "\u{00A0}"], ["\n", "\n", ' '], $text);
		return trim(mb_substr($text, 0, 50000));
	}

	/**
	 * Wert hinter einer Bezeichnung: „Bezeichnung: Wert“, „Bezeichnung   Wert“, „Bezeichnung / English Wert“ oder Wert in der
	 * nächsten nicht leeren Zeile.
	 */
	public static function labelValue(string $text, string $labels): string {
		$lines = preg_split('/\n/u', $text) ?: [];
		$pattern = '/^\s*(?:' . $labels . ')(?:\s*\/\s*[A-Za-z][A-Za-z ]{2,30})?\s*(?::|\s{2,}|\t|\s(?=\d)|\s+(?=\p{Lu})|\s+(?=(?:am|vom|in)\s)|\s*$)\s*(.*)$/u';
		foreach ($lines as $index => $line) {
			if (!preg_match($pattern, $line, $match)) {
				continue;
			}
			$value = trim((string)$match[1]);
			if ($value === '') {
				for ($next = $index + 1; $next < count($lines) && $next <= $index + 2; $next++) {
					if (trim($lines[$next]) !== '') {
						$value = trim($lines[$next]);
						break;
					}
				}
			}
			$value = trim((string)preg_replace('/\s{2,}.*$/u', '', $value)); // Nachbarspalte abschneiden
			if ($value !== '') {
				return mb_substr($value, 0, 120);
			}
		}
		return '';
	}

	/** @return array{number:string,year:string}|null aus „G 1234/1958“, „Geburtenregister Nr. 1234/1958“ */
	private static function registerNumber(string $text, string $letter): ?array {
		if (preg_match('/\b' . $letter . '\s+(\d{1,6}[a-z]?)\s*\/\s*(\d{4})\b/iu', $text, $match)
			|| preg_match('/(?:register|registernummer|Nr\.)\s*(?:Nr\.?\s*)?(?:' . $letter . '\s*)?(\d{1,6}[a-z]?)\s*\/\s*(\d{4})\b/iu', $text, $match)) {
			return ['number' => $match[1], 'year' => $match[2]];
		}
		return null;
	}

	/** Anschrift „12345 Köln“ mit Straße in der Zeile davor oder danach. */
	private static function address(string $text): ?array {
		$lines = array_values(array_filter(array_map('trim', preg_split('/\n/u', $text) ?: []), static fn (string $line): bool => $line !== ''));
		$street = '/^([\p{L}][\p{L}\p{M}\.\-\s]{2,50}?(?:str\.?|straße|strasse|weg|allee|platz|gasse|ring|damm|ufer|chaussee|markt|steig|pfad|höhe|hof|feld|berg)?\s+\d{1,4}\s?[a-zA-Z]?)$/iu';
		foreach ($lines as $index => $line) {
			if (!preg_match('/^(\d{5})\s+([\p{L}][\p{L}\p{M}\.\-\s\/]{1,50})$/u', $line, $match)) {
				continue;
			}
			$streetValue = '';
			foreach ([$index - 1, $index + 1] as $candidate) {
				if (isset($lines[$candidate]) && preg_match($street, $lines[$candidate], $streetMatch) && !preg_match('/^\d{5}/', $lines[$candidate])) {
					$streetValue = self::titleCase($streetMatch[1]);
					break;
				}
			}
			return ['postalCode' => $match[1], 'city' => self::titleCase(trim($match[2])), 'street' => $streetValue];
		}
		return null;
	}

	/** Abschnitte „Ehegatte 1/2“, „Ehemann/Ehefrau“, „Lebenspartner/in 1/2“ – der Abschnitt, der nicht zur verstorbenen Person passt. */
	private static function otherPerson(string $text, array $master): ?array {
		$parts = preg_split('/^\s*(?:Ehegatte|Ehegattin|Ehemann|Ehefrau|Lebenspartner(?:in)?|Ehepartner(?:in)?)\s*(?:\d)?\s*:?\s*$/mu', $text) ?: [];
		if (count($parts) < 3) {
			return null;
		}
		$people = [];
		foreach (array_slice($parts, 1) as $part) {
			$given = self::labelValue($part, 'Vornamen|Vorname');
			$people[] = [
				'last_name' => self::plausibleName($name = self::labelValue($part, 'Familienname|Name')) ? self::titleCase($name) : '',
				'first_name' => self::plausibleName($given) ? (string)((preg_split('/\s+/', self::titleCase($given)) ?: [''])[0]) : '',
				'date_of_birth' => self::parseDate(self::labelValue($part, 'Geburtstag|Tag der Geburt|Geburtsdatum')) ?? '',
				'birth_place' => self::placeOnly(self::labelValue($part, 'Geburtsort|Ort der Geburt')),
			];
		}
		$birth = (string)($master['date_of_birth'] ?? '');
		$first = self::fold((string)($master['first_name'] ?? ''));
		$matches = array_map(static fn (array $person): bool => ($birth !== '' && $person['date_of_birth'] === substr($birth, 0, 10)) || ($first !== '' && self::fold($person['first_name']) === $first), $people);
		$deceased = array_keys(array_filter($matches));
		if (count($deceased) !== 1 || count($people) !== 2) {
			return null;
		}
		return $people[1 - $deceased[0]];
	}

	private static function plausibleName(string $value): bool {
		$value = trim($value);
		return $value !== '' && mb_strlen($value) <= 80 && preg_match('/^[\p{L}][\p{L}\p{M}\s\.\-\']*$/u', $value) === 1 && preg_match_all('/\p{L}/u', $value) >= 2;
	}

	private static function placeOnly(string $value): string {
		$value = trim((string)preg_replace('/\s*(?:,|\(|Kreis|Landkreis).*$/u', '', $value));
		return self::plausibleName($value) ? self::titleCase($value) : '';
	}

	/** „MUSTERMANN-MÜLLER“ → „Mustermann-Müller“; gemischte Schreibweise bleibt. */
	public static function titleCase(string $value): string {
		$value = trim((string)preg_replace('/\s+/u', ' ', $value));
		if ($value === '' || mb_strtoupper($value) !== $value) {
			return $value;
		}
		return (string)preg_replace_callback('/(^|[\s\-\'\.\/])(\p{L})/u', static fn (array $m): string => $m[1] . mb_strtoupper($m[2]), mb_strtolower($value));
	}

	public static function isDateField(string $field): bool {
		return str_contains($field, 'date') || in_array($field, ['date_of_birth', 'date_of_death'], true);
	}

	private static function display(string $field, string $value): string {
		if (self::isDateField($field) && preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $value, $match)) {
			return $match[3] . '.' . $match[2] . '.' . $match[1];
		}
		return $value;
	}
}

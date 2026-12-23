<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.79.0 – Auswertung des erkannten Texts eines Auftrags- oder Erfassungsbogens (OCR, KI-Abschrift).
 *
 * Reine Regeln ohne Nextcloud (prüfbar mit tests/form-text-0790-fixture.php):
 *  - Spalten trennen, bevor Leerzeichen zusammengefasst werden (zweispaltige Bögen: „Geburtsdatum: … Geburtsort: …“).
 *  - Nur beschriftete Felder übernehmen („Etikett: Wert“); gedruckte Vordrucktexte (z. B. Positionsnamen) werden nie als Angabe gewertet.
 *  - Jeder Wert wird nach Feldart auf Plausibilität geprüft; Zeichensalat aus unlesbarer Handschrift wird verworfen statt vorgeschlagen.
 *  - Abschnitte: Angaben nach „Auftraggeber“ gehören zur beauftragenden Person (deren Geburtsdatum/Anschrift sind nicht die der verstorbenen Person).
 *  - 0.92.24: Anrede, Geschlecht, Anschrift und E-Mail der Auftraggeberin, Rente/Krankenkasse, Trauerfeier. Im Abschnitt „Notizen“
 *    (freier Text) gelten wenige feste Stichwörter (Abholung, Grab/Beisetzung); der Notiztext selbst wird als Fallnotiz angeboten.
 *    Ableitungen ohne eigenes Etikett (Anrede aus Beziehung, Geschlecht aus Anrede oder unsicher aus dem Vornamen) liefert derived().
 *  - 0.92.25: Anrede und Geschlecht werden wechselseitig abgeleitet. Aus „Anrede: Frau“ bzw. „Anrede: Herr“ folgt das Geschlecht
 *    sicher und angehakt; nur ohne Anrede und Geschlecht bleibt die Vornamensableitung ein unsicherer, nicht vorausgewählter Vorschlag.
 */
final class FormTextExtractor {
	public const CONFIDENCE = 0.8;
	public const CONFIDENCE_DATE = 0.85;
	/** Kleingeschriebene Wörter, die in Namen und Orten vorkommen dürfen. */
	private const PARTICLES = '/^(?:von|van|vom|zu|zum|zur|de|der|den|des|di|du|la|le|ten|ter|am|an|auf|bei|im|in|ob|a\\.|d\\.|i\\.|und)$/u';

	/** Feld → Bezeichnung für die Oberfläche. */
	public const FIELD_LABELS = [
		'first_name' => 'Vorname', 'last_name' => 'Nachname', 'birth_name' => 'Geburtsname', 'date_of_birth' => 'Geburtsdatum', 'birth_place' => 'Geburtsort',
		'date_of_death' => 'Sterbedatum', 'place_of_death' => 'Sterbeort / Einrichtung', 'birth_registry_office' => 'Geburtsstandesamt', 'profession' => 'Beruf',
		'pension_insurance_number' => 'Postrentennummer', 'civil_status' => 'Familienstand', 'religion' => 'Religion', 'last_residence' => 'Straße / Hausnummer',
		'last_residence_postal_code' => 'PLZ', 'last_residence_city' => 'Letzter Wohnort', 'funeral_type' => 'Bestattungsart', 'cemetery_contact' => 'Friedhof',
		'order_client_first_name' => 'Vorname Auftraggeber/in', 'order_client_name' => 'Nachname Auftraggeber/in', 'order_client_relation' => 'Beziehung der Auftraggeberin / des Auftraggebers',
		'order_client_mobile' => 'Telefon Auftraggeber/in', 'certificate_free_count' => 'Sterbeurkunden gebührenfrei', 'certificate_paid_count' => 'Sterbeurkunden gebührenpflichtig',
		// 0.92.24
		'salutation' => 'Anrede', 'gender' => 'Geschlecht', 'order_client_salutation' => 'Anrede Auftraggeber/in', 'order_client_street' => 'Straße Auftraggeber/in',
		'order_client_postal_city' => 'PLZ / Ort Auftraggeber/in', 'order_client_email' => 'E-Mail Auftraggeber/in', 'pension_institution' => 'Rentenversicherungsträger',
		'receives_pension' => 'Rente', 'health_insurance' => 'Krankenkasse', 'with_funeral_ceremony' => 'Trauerfeier', 'ceremony_kind' => 'Art der Trauerfeier',
		'current_body_location' => 'Aufenthaltsort des Leichnams', 'transfer_pickup_wish' => 'Wunsch zur Abholung', 'burial_variant_hint' => 'Beisetzung laut Notiz',
		'case_note' => 'Notizen aus dem Gespräch (als Fallnotiz)',
	];

	/** 0.92.24: Werte von „Beisetzung laut Notiz“ (burial_variant_hint) – die Oberfläche ordnet sie einer Bestattungsvariante zu. */
	public const BURIAL_HINT_LABELS = [
		'URN_FAMILY' => 'Urnenbeisetzung im Familien-/Urnengrab', 'URN_ANONYMOUS' => 'anonyme Urnenbeisetzung', 'TREE' => 'Baumbestattung',
		'FOREST' => 'Waldbestattung', 'SEA_BALTIC' => 'Seebestattung Ostsee', 'SEA_NORTH' => 'Seebestattung Nordsee', 'SEA' => 'Seebestattung',
		'URN_HANDOVER' => 'Urne an Angehörige', 'EARTH_FAMILY' => 'Erdbestattung im Familiengrab',
	];

	/** Beziehungen, aus denen die Anrede der beauftragenden Person sicher folgt. */
	private const FEMALE_RELATIONS = ['tochter', 'ehefrau', 'witwe', 'mutter', 'schwester', 'enkelin', 'nichte', 'tante', 'schwiegertochter', 'schwiegermutter', 'cousine', 'lebensgefährtin', 'großmutter', 'oma', 'stieftochter', 'stiefmutter', 'halbschwester', 'patentante', 'betreuerin', 'bevollmächtigte'];
	private const MALE_RELATIONS = ['sohn', 'ehemann', 'witwer', 'vater', 'bruder', 'enkel', 'neffe', 'onkel', 'schwiegersohn', 'schwiegervater', 'cousin', 'lebensgefährte', 'großvater', 'opa', 'stiefsohn', 'stiefvater', 'halbbruder', 'patenonkel', 'betreuer', 'bevollmächtigter'];

	/**
	 * Etiketten in Prüfreihenfolge (längere zuerst). Ziel: Feld, Sonderart (FULLNAME, CLIENT_FULLNAME, ADDRESS) oder IGNORE
	 * (bekannte Etiketten ohne Feld – sie trennen Spalten und beenden den vorherigen Wert). „section“ wechselt den Abschnitt.
	 * @var list<array{0:string,1:string,2?:string}>
	 */
	private const LABELS = [
		['Name\s+(?:des|der)\s*\/\s*(?:der|des)\s+Verstorbenen', 'FULLNAME', 'DECEASED'], ['Name\s+(?:des|der)\s+Verstorbenen', 'FULLNAME', 'DECEASED'], ['Verstorbene[rn]?', 'FULLNAME', 'DECEASED'],
		['Vorname\s+(?:des\s+|der\s+)?Auftraggeber(?:s|in)?', 'order_client_first_name', 'CLIENT'], ['Nachname\s+(?:des\s+|der\s+)?Auftraggeber(?:s|in)?', 'order_client_name', 'CLIENT'],
		['Name\s+(?:des\s+|der\s+)?Auftraggeber(?:s|in)?', 'CLIENT_FULLNAME', 'CLIENT'], ['Auftraggeber(?:\s*\/\s*in|in)?', 'CLIENT_FULLNAME', 'CLIENT'],
		['Beziehung(?:\s+(?:zum|zur)\s+Verstorbenen|\s+Auftraggeber(?:in)?)?', 'order_client_relation'], ['Verwandtschafts(?:verhältnis|grad)', 'order_client_relation'], ['Verhältnis', 'order_client_relation'],
		['(?:Mobil(?:funknummer)?|Telefon|Handy)\s+Auftraggeber(?:in)?', 'order_client_mobile', 'CLIENT'], ['Mobil(?:funknummer)?|Handy', 'order_client_mobile'], ['Telefon|Tel\.', 'PHONE'],
		['E-?Mail(?:\s+Auftraggeber(?:in)?)?', 'EMAIL'], ['Anrede\s+(?:des\s+|der\s+)?Auftraggeber(?:s|in)?', 'order_client_salutation', 'CLIENT'], ['Anrede', 'SALUTATION'], ['Geschlecht', 'gender'],
		['Vornamen?', 'first_name', 'DECEASED'], ['Nachname|Familienname', 'last_name', 'DECEASED'], ['Geburtsname|geb(?:\.|orene[rs]?)\s+Name', 'birth_name'],
		['Geburtsdatum|geboren\s+am', 'date_of_birth'], ['Geburtsort|geboren\s+in', 'birth_place'], ['Geburtsstandesamt', 'birth_registry_office'],
		['Sterbedatum|Todesdatum|Todestag|verstorben\s+am', 'date_of_death', 'DECEASED'], ['Sterbeort(?:\s*\/\s*Einrichtung)?|verstorben\s+in', 'place_of_death', 'DECEASED'],
		['Beruf', 'profession'], ['Postrentennummer|Renten(?:versicherungs)?nummer', 'pension_insurance_number'], ['Familienstand', 'civil_status'], ['Religion|Konfession', 'religion'],
		['Rentenversicherungsträger|Rentenversicherung|Rententräger|Rentenkasse|Rente', 'PENSION'], ['Krankenkasse|Krankenversicherung|Pflegekasse', 'HEALTH_INSURANCE'],
		['Straße(?:\s+und\s+Hausnummer|\s*\/\s*Hausnummer|\s*,\s*Nr\.?)?|(?:letzte\s+|Wohn)?Anschrift|letzter\s+Wohnsitz', 'ADDRESS'], ['PLZ|Postleitzahl', 'last_residence_postal_code'], ['Wohnort|Ort', 'last_residence_city'],
		['Bestattungsart|Bestattungsform', 'funeral_type'], ['Privatkapelle\s*\/\s*Friedhof|Friedhof|Beisetzungsort', 'cemetery_contact'],
		['Sterbeurkunden\s+gebührenfrei', 'certificate_free_count'], ['Sterbeurkunden\s+gebührenpflichtig', 'certificate_paid_count'],
		['Trauerfeier(?:\s+am)?', 'CEREMONY'],
		['Einäscherung\s+am|Urnenbeisetzung\s+am|Beisetzung\s+am|Grabstelle|Unterschrift|Geburtsdatum\s+Auftraggeber(?:in)?', 'IGNORE'],
		['Notizen(?:\s+aus\s+dem\s+Gespräch)?|Gesprächsnotiz(?:en)?|Bemerkungen|Sonstige\s+Hinweise', 'NOTES', 'NOTES'],
	];

	/**
	 * @return list<array{field:string,label:string,value:string,confidence:float,source:string,origin:string}>
	 */
	public static function extract(string $text, ?\DateTimeImmutable $today = null): array {
		$today ??= new \DateTimeImmutable('today');
		$suggestions = [];
		$add = static function (string $field, string $value, float $confidence, string $source) use (&$suggestions): void {
			if ($value === '' || isset($suggestions[$field])) {
				return;
			} // erster gültiger Wert gewinnt (Bögen nennen ein Feld einmal)
			$suggestions[$field] = ['field' => $field, 'label' => self::FIELD_LABELS[$field] ?? $field, 'value' => $value, 'confidence' => $confidence, 'source' => mb_substr(trim($source), 0, 200), 'origin' => 'FORM_LABEL'];
		};
		$section = 'DECEASED';
		$notes = [];
		$noteRows = []; // 0.92.24: ganze Zeilen des Abschnitts „Notizen“ (für die Fallnotiz)
		$notesBulleted = null;
		$rows = explode("\n", str_replace(["\r\n", "\r"], "\n", $text));
		foreach ($rows as $row) {
			$bulleted = (bool)preg_match('/^\s*[–—•*·\-]\s/u', $row);
			if ($section === 'NOTES' && trim($row) !== '') {
				// Aufzählung im Abschnitt „Notizen“: die erste Zeile legt fest, ob nur Aufzählungspunkte dazugehören (Fußzeilen des Bogens nicht)
				$notesBulleted ??= $bulleted;
				if ($notesBulleted && !$bulleted && !self::isLabelRow($row)) {
					$section = 'END';
				} else {
					$noteRows[] = trim(preg_replace('/^\s*[–—•*·\-]\s*/u', '', $row) ?? $row);
				}
			}
			foreach (self::lines($row) as $line) {
				// 0.92.24: Aufzählungszeichen und Abschnittsnummern („– Abholung …“, „4 Notizen aus dem Gespräch“) gehören nicht zum Etikett.
				$line = preg_replace('/^[–—•*·\-]\s*/u', '', $line) ?? $line;
				$hit = self::matchLabel($line);
				if ($hit === null && preg_match('/^\d{1,2}\s+(\p{L}.*)$/u', $line, $numbered)) {
					$candidate = self::matchLabel($numbered[1]);
					$hit = $candidate !== null && $candidate[1] === '' ? $candidate : null;
				}
				if ($section === 'END') {
					if ($hit === null) {
						continue; // Fußzeilen nach den Notizen
					}
					$section = 'AFTER_NOTES'; // ein weiteres Etikett: die Notizen sind zu Ende, ausgewertet wird weiter
				}
				if ($section === 'NOTES' && $hit === null) {
					$notes[] = trim($line); // freier Text: nur Stichwörter (noteSuggestions)
					continue;
				}
				if ($hit === null) {
					continue;
				}
				[$target, $value, $sectionChange] = $hit;
				if ($sectionChange !== null) {
					$section = $sectionChange;
					if ($section === 'NOTES' && trim($value) !== '') {
						$noteRows[] = trim($value);
					}
				}
				$value = self::clean($value);
				switch ($target) {
					case 'IGNORE':
						break;
					case 'NOTES':
						if ($value !== '') {
							$notes[] = $value;
						}
						break;
					case 'SALUTATION':
						$salutation = self::salutation($value);
						if ($salutation !== null) {
							$add($section === 'CLIENT' ? 'order_client_salutation' : 'salutation', $salutation, self::CONFIDENCE, $line);
						}
						break;
					case 'order_client_salutation':
						$salutation = self::salutation($value);
						if ($salutation !== null) {
							$add('order_client_salutation', $salutation, self::CONFIDENCE, $line);
						}
						break;
					case 'EMAIL':
						if ($section === 'CLIENT' && preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u', $value)) {
							$add('order_client_email', mb_strtolower($value), self::CONFIDENCE, $line);
						}
						break;
					case 'PENSION':
						$pension = rtrim($value, '. ');
						if (preg_match('/^(?:nein|keine|keine\s+rente|-)$/iu', $pension)) {
							$add('receives_pension', '0', self::CONFIDENCE, $line);
						} elseif (preg_match('/^(?:ja|bezieht\s+rente)$/iu', $pension)) {
							$add('receives_pension', '1', self::CONFIDENCE, $line);
						} elseif (($organisation = self::organisation($pension)) !== null) {
							$add('pension_institution', $organisation, self::CONFIDENCE, $line);
							$add('receives_pension', '1', self::CONFIDENCE, $line);
						}
						break;
					case 'HEALTH_INSURANCE':
						$organisation = self::organisation(rtrim($value, '. '));
						if ($organisation !== null) {
							$add('health_insurance', $organisation, self::CONFIDENCE, $line);
						}
						break;
					case 'CEREMONY':
						$ceremony = self::ceremony($value);
						if ($ceremony !== null) {
							$add('with_funeral_ceremony', $ceremony[0], self::CONFIDENCE, $line);
							if ($ceremony[1] !== '') {
								$add('ceremony_kind', $ceremony[1], self::CONFIDENCE, $line);
							}
						}
						break;
					case 'FULLNAME':
					case 'CLIENT_FULLNAME':
						$name = self::name($value);
						if ($name === null) {
							break;
						}
						[$first, $last] = self::splitName($name);
						$client = $target === 'CLIENT_FULLNAME';
						if ($first !== '') {
							$add($client ? 'order_client_first_name' : 'first_name', $first, self::CONFIDENCE, $line);
						}
						if ($last !== '') {
							$add($client ? 'order_client_name' : 'last_name', $last, self::CONFIDENCE, $line);
						}
						// 0.92.24: „Auftraggeberin: …“ nennt die Anrede gleich mit
						if ($client && preg_match('/^(?:Name\s+der\s+)?Auftraggeberin\s*:/iu', $line)) {
							$add('order_client_salutation', 'Frau', self::CONFIDENCE, $line);
						}
						break;
					case 'ADDRESS':
						$address = self::address($value);
						if ($address === null) {
							break;
						}
						// Die Anschrift im Abschnitt „Auftraggeber“ ist die der beauftragenden Person, nicht der letzte Wohnsitz (0.92.24: dort übernehmen).
						if ($section === 'CLIENT') {
							$add('order_client_street', $address['street'], self::CONFIDENCE, $line);
							$postalCity = trim($address['postalCode'] . ' ' . $address['city']);
							if ($postalCity !== '') {
								$add('order_client_postal_city', $postalCity, self::CONFIDENCE, $line);
							}
							break;
						}
						$add('last_residence', $address['street'], self::CONFIDENCE, $line);
						if ($address['postalCode'] !== '') {
							$add('last_residence_postal_code', $address['postalCode'], self::CONFIDENCE, $line);
						}
						if ($address['city'] !== '') {
							$add('last_residence_city', $address['city'], self::CONFIDENCE, $line);
						}
						break;
					case 'PHONE':
						if ($section !== 'CLIENT') {
							break;
						}
						$phone = self::phone($value);
						if ($phone !== null) {
							$add('order_client_mobile', $phone, self::CONFIDENCE, $line);
						}
						break;
					case 'date_of_birth':
						if ($section === 'CLIENT') {
							break;
						}
						$date = self::date($value);
						if ($date !== null && $date >= '1900-01-01' && $date <= $today->format('Y-m-d')) {
							$add($target, $date, self::CONFIDENCE_DATE, $line);
						}
						break;
					case 'date_of_death':
						$date = self::date($value);
						if ($date !== null && $date >= '1900-01-01' && $date <= $today->modify('+1 day')->format('Y-m-d')) {
							$add($target, $date, self::CONFIDENCE_DATE, $line);
						}
						break;
					default:
						$checked = self::validate($target, $value);
						if ($checked !== null) {
							$add($target, $checked, self::CONFIDENCE, $line);
						}
				}
			}
		}
		// „Sterbeurkunden ____ Stück 3“ (Anzahl hinter „Stück“, Gebührenbereich des Papierauftrags)
		if (!isset($suggestions['certificate_paid_count']) && preg_match('/^\s*Sterbeurkunden\b(?!\s+gebührenfrei)[^\n\d]{0,40}?Stück\s*[:_\-.]*\s*(\d{1,2})\b/imu', $text, $match) && (int)$match[1] > 0) {
			$add('certificate_paid_count', $match[1], self::CONFIDENCE, $match[0]);
		}
		if (isset($suggestions['date_of_birth'], $suggestions['date_of_death']) && $suggestions['date_of_death']['value'] < $suggestions['date_of_birth']['value']) {
			unset($suggestions['date_of_birth'], $suggestions['date_of_death']); // widersprüchlich → beide prüfen lassen
		}
		self::noteSuggestions($notes, $noteRows, $suggestions, $add);
		return array_values($suggestions);
	}

	/**
	 * 0.92.24: Freier Text aus dem Abschnitt „Notizen“ – nur wenige, eindeutige Stichwörter:
	 *  - „Abholung/Überführung …“ → Wunsch zur Abholung (Hinweis für den Termin, nie als Datum eingetragen). Nennt die Zeile dieselbe
	 *    Einrichtung wie der Sterbeort („aus dem Seniorenheim“ ↔ „Seniorenheim Am Lindenpark“), wird der Sterbeort als Aufenthaltsort
	 *    des Leichnams vorgeschlagen – nur dann ist der Abholort eindeutig.
	 *  - Grab/Beisetzung → Hinweis auf die Untervariante (Familien-/Urnengrab, anonym, Baum, Wald, See, Urne an Angehörige).
	 *  - Der ganze Notiztext als Fallnotiz.
	 *
	 * @param list<string> $notes freie Notizzeilen (ohne Etikett)
	 * @param list<string> $noteRows alle Zeilen des Abschnitts, wie auf dem Bogen
	 */
	private static function noteSuggestions(array $notes, array $noteRows, array &$suggestions, callable $add): void {
		if ($notes === [] && $noteRows === []) {
			return;
		}
		$place = (string)($suggestions['place_of_death']['value'] ?? '');
		foreach ($notes as $note) {
			$lower = mb_strtolower($note);
			if (preg_match('/\b(?:abholung|abholen|abzuholen|überführung)\b/u', $lower)) {
				$add('transfer_pickup_wish', rtrim($note, '. '), self::CONFIDENCE, $note);
				if ($place !== '' && self::sameInstitution($note, $place)) {
					$add('current_body_location', $place, self::CONFIDENCE, $note);
				}
			}
			$hint = self::burialHint($lower);
			if ($hint !== null) {
				$add('burial_variant_hint', $hint, self::CONFIDENCE, $note);
			}
		}
		$rows = array_values(array_filter($noteRows, static fn (string $row): bool => $row !== ''));
		if ($rows !== []) {
			$add('case_note', implode("\n", array_map(static fn (string $row): string => '– ' . $row, $rows)), self::CONFIDENCE, implode(' ', $rows));
		}
	}

	/** Gehört eine Zeile ohne Aufzählungszeichen noch zu den Notizen („Rente: …“, „Krankenkasse: …“)? Andere Etiketten beenden sie. */
	private static function isLabelRow(string $row): bool {
		$first = self::lines($row)[0] ?? '';
		$hit = $first !== '' ? self::matchLabel($first) : null;
		return $hit !== null && in_array($hit[0], ['PENSION', 'HEALTH_INSURANCE'], true);
	}

	/** Teilt die Notiz mit dem Sterbeort ein kennzeichnendes Wort (mind. 5 Buchstaben, kein Füllwort)? */
	private static function sameInstitution(string $note, string $place): bool {
		$stop = ['abholung', 'gewünscht', 'möglichst', 'morgen', 'vormittag', 'nachmittag', 'heute', 'bitte', 'überführung'];
		$noteWords = preg_split('/[^\p{L}]+/u', mb_strtolower($note)) ?: [];
		foreach (preg_split('/[^\p{L}]+/u', mb_strtolower($place)) ?: [] as $word) {
			if (mb_strlen($word) >= 5 && !in_array($word, $stop, true) && in_array($word, $noteWords, true)) {
				return true;
			}
		}
		return false;
	}

	private static function burialHint(string $lower): ?string {
		return match (true) {
			(bool)preg_match('/\bostsee\b/u', $lower) => 'SEA_BALTIC',
			(bool)preg_match('/\bnordsee\b/u', $lower) => 'SEA_NORTH',
			(bool)preg_match('/seebestattung|\bauf\s+see\b/u', $lower) => 'SEA',
			(bool)preg_match('/friedwald|ruheforst|baumbestattung|\bam\s+baum\b|\bunter\s+einem\s+baum\b/u', $lower) => 'TREE',
			(bool)preg_match('/waldbestattung|bestattungswald/u', $lower) => 'FOREST',
			(bool)preg_match('/urne\s+(?:an|für)\s+(?:die\s+)?angehörige|urnenübergabe|urne\s+(?:mit)?nehmen|urne\s+mit\s+nach\s+hause/u', $lower) => 'URN_HANDOVER',
			(bool)preg_match('/\banonym/u', $lower) => 'URN_ANONYMOUS',
			(bool)preg_match('/urnengrab|urnenwahlgrab|urnenbeisetzung|urnenstelle|kolumbarium|urne.*familiengrab|familiengrab.*urne/u', $lower) => 'URN_FAMILY',
			(bool)preg_match('/familiengrab|vorhandene[sn]?\s+grab|grab\s+der\s+familie|wahlgrab/u', $lower) => 'URN_FAMILY',
			default => null,
		};
	}

	/**
	 * 0.92.25: Ableitungen ohne eigenes Etikett (nach extract()):
	 *  - Anrede der beauftragenden Person aus der Beziehung („Tochter“ → Frau) – sicher.
	 *  - Geschlecht der verstorbenen Person aus ihrer Anrede („Frau“ → weiblich, „Herr“ → männlich) – sicher und angehakt.
	 *  - Anrede der verstorbenen Person aus einem erkannten Geschlecht (weiblich → Frau, männlich → Herr), falls die Anrede fehlt.
	 *  - Ohne Anrede und Geschlecht: Geschlecht aus dem Vornamen – nur ein unsicherer Vorschlag (nicht vorausgewählt), aus einer
	 *    Liste häufiger, eindeutiger Vornamen (FirstNameGender). Erkannte Werte werden nie überschrieben.
	 *
	 * @param list<array<string,mixed>> $suggestions
	 * @return list<array<string,mixed>>
	 */
	public static function derived(array $suggestions): array {
		$byField = array_column($suggestions, null, 'field');
		$out = [];
		$relation = mb_strtolower(trim((string)($byField['order_client_relation']['value'] ?? '')));
		if ($relation !== '' && !isset($byField['order_client_salutation'])) {
			$salutation = in_array($relation, self::FEMALE_RELATIONS, true) ? 'Frau' : (in_array($relation, self::MALE_RELATIONS, true) ? 'Herr' : '');
			if ($salutation !== '') {
				$out[] = ['field' => 'order_client_salutation', 'label' => self::FIELD_LABELS['order_client_salutation'], 'value' => $salutation, 'confidence' => self::CONFIDENCE, 'source' => 'Verhältnis: ' . (string)$byField['order_client_relation']['value'], 'origin' => 'DERIVED'];
			}
		}
		$salutation = trim((string)($byField['salutation']['value'] ?? ''));
		if ($salutation !== '' && !isset($byField['gender'])) {
			$gender = match (mb_strtolower($salutation)) {
				'frau' => 'weiblich',
				'herr' => 'männlich',
				default => '',
			};
			if ($gender !== '') {
				// 0.93.1: Herkunft kennzeichnen, damit die Vorschlagsliste das Geschlecht direkt unter „Anrede“ zeigt.
				$out[] = ['field' => 'gender', 'label' => self::FIELD_LABELS['gender'], 'value' => $gender, 'confidence' => self::CONFIDENCE, 'source' => 'Anrede: ' . $salutation, 'origin' => 'DERIVED', 'derivedFrom' => 'salutation'];
			}
		}
		$genderValue = trim((string)($byField['gender']['value'] ?? ''));
		if ($genderValue !== '' && !isset($byField['salutation'])) {
			$salutationFromGender = match (mb_strtolower($genderValue)) {
				'weiblich' => 'Frau',
				'männlich' => 'Herr',
				default => '',
			};
			if ($salutationFromGender !== '') {
				$out[] = ['field' => 'salutation', 'label' => self::FIELD_LABELS['salutation'], 'value' => $salutationFromGender, 'confidence' => self::CONFIDENCE, 'source' => 'Geschlecht: ' . $genderValue, 'origin' => 'DERIVED'];
			}
		}
		$firstName = trim((string)($byField['first_name']['value'] ?? ''));
		if ($firstName !== '' && $salutation === '' && $genderValue === '') {
			$gender = FirstNameGender::guess($firstName);
			if ($gender !== '') {
				$out[] = ['field' => 'gender', 'label' => self::FIELD_LABELS['gender'], 'value' => $gender === 'w' ? 'weiblich' : 'männlich', 'confidence' => 0.5, 'source' => 'aus dem Vornamen „' . $firstName . '“ – bitte prüfen', 'origin' => 'FIRST_NAME', 'preselect' => false];
			}
		}
		return $out;
	}

	/** Zeilen mit getrennten Spalten: Tabulator/zwei Leerzeichen und eingebettete „Etikett:“ beginnen eine neue Zeile. */
	public static function lines(string $text): array {
		$text = str_replace(["\r\n", "\r", "\t"], ["\n", "\n", '  '], $text);
		$text = preg_replace('/[ \x{00A0}]{2,}/u', "\n", $text) ?? $text;
		$lines = [];
		foreach (explode("\n", $text) as $row) {
			foreach (self::splitEmbeddedLabels($row) as $line) {
				$line = trim(preg_replace('/\s+/u', ' ', $line) ?? $line, " \t|");
				if ($line !== '') {
					$lines[] = $line;
				}
			}
		}
		return $lines;
	}

	/**
	 * Eingebettete „Etikett:“ beginnen eine neue Spalte („Geburtsdatum: … Geburtsort: …“). 0.92.21: nicht, wenn das
	 * eingebettete Etikett nur das Ende eines längeren Etiketts ist, das am Anfang derselben Spalte steht
	 * („Vorname Auftraggeberin:“, „Beziehung zum Verstorbenen:“, „Telefon Auftraggeberin:“). Bis 0.92.20 wurde dort getrennt,
	 * der Wert landete im falschen Feld („Vorname Auftraggeberin: Claudia“ → Nachname „Claudia“) oder ging verloren.
	 *
	 * @return list<string>
	 */
	private static function splitEmbeddedLabels(string $row): array {
		$labels = implode('|', array_map(static fn (array $label): string => $label[0], self::LABELS));
		if (!preg_match_all('/(?<=\S)[ \x{00A0}]+(?=(?:' . $labels . ')\s*:)/iu', $row, $matches, PREG_OFFSET_CAPTURE)) {
			return [$row];
		}
		$parts = [];
		$start = 0;
		foreach ($matches[0] as [$space, $offset]) {
			// Reicht das Etikett am Anfang der laufenden Spalte über diese Stelle hinaus, gehört das eingebettete Etikett dazu.
			if (preg_match('/^\s*(?:' . $labels . ')\s*:/iu', substr($row, $start), $head) === 1 && strlen($head[0]) > $offset - $start) {
				continue;
			}
			$parts[] = substr($row, $start, $offset - $start);
			$start = $offset + strlen($space);
		}
		$parts[] = substr($row, $start);
		return $parts;
	}

	/** @return array{0:string,1:string,2:?string}|null Ziel, Wert, neuer Abschnitt – „Etikett: Wert“ oder ein Etikett allein (Abschnittswechsel). */
	private static function matchLabel(string $line): ?array {
		foreach (self::LABELS as $label) {
			if (preg_match('/^(?:' . $label[0] . ')\s*:\s*(.*)$/iu', $line, $match)) {
				return [$label[1], $match[1], $label[2] ?? null];
			}
			if (preg_match('/^(?:' . $label[0] . ')\s*$/iu', $line)) {
				return [$label[1], '', $label[2] ?? null];
			}
		}
		return null;
	}

	/** Formularlinien, Ankreuzzeichen und Satzzeichen am Rand entfernen. */
	public static function clean(string $value): string {
		$value = preg_replace('/[_…]{2,}|\.{3,}/u', ' ', $value) ?? $value;
		$value = preg_replace('/\s+/u', ' ', $value) ?? $value;
		return trim($value, " \t\n\r\0\x0B:;,-–—_|=~*");
	}

	/** Personenname: nur Buchstaben, Leerzeichen, Bindestrich, Apostroph, Punkt; keine einzelnen Buchstaben (außer Initialen mit Punkt). */
	public static function name(string $value): ?string {
		if (!preg_match('/^[\p{L}][\p{L}\'’.\- ,]{1,79}$/u', $value)) {
			return null;
		}
		$words = preg_split('/[\s,]+/u', trim($value)) ?: [];
		if ($words === [] || count($words) > 6) {
			return null;
		}
		$letters = 0;
		foreach ($words as $word) {
			$plain = preg_replace('/[^\p{L}]/u', '', $word) ?? '';
			if (mb_strlen($plain) < 2 && !preg_match('/^\p{L}\.$/u', $word)) {
				return null;
			}
			if (self::mixedCase($word)) {
				return null;
			} // „StriXerhältnis“
			// Namen beginnen groß (Zusätze wie „von“ ausgenommen); kleingeschriebene Fetzen stammen aus unlesbarer Handschrift.
			if (!preg_match('/^\p{Lu}/u', $word) && !preg_match(self::PARTICLES, $word)) {
				return null;
			}
			$letters += mb_strlen($plain);
		}
		return $letters >= 2 ? self::capitalize($value) : null;
	}

	/** @return array{0:string,1:string} Vorname(n), Nachname – „Müller, Gerd“ oder „Gerd Müller“, Namenszusätze gehören zum Nachnamen. */
	public static function splitName(string $name): array {
		$name = trim($name);
		if (str_contains($name, ',')) {
			[$last, $first] = array_map('trim', explode(',', $name, 2));
			return [$first, $last];
		}
		$parts = preg_split('/\s+/u', $name) ?: [];
		if (count($parts) === 1) {
			return ['', $parts[0]];
		}
		$lastStart = count($parts) - 1;
		while ($lastStart > 1 && preg_match('/^(?:von|van|vom|zu|zur|de|der|den|di|du|la|le|ten|ter)$/iu', $parts[$lastStart - 1])) {
			$lastStart--;
		}
		return [implode(' ', array_slice($parts, 0, $lastStart)), implode(' ', array_slice($parts, $lastStart))];
	}

	/** @return array{street:string,postalCode:string,city:string}|null „Stundenweg 2, 28357 Bremen“ */
	public static function address(string $value): ?array {
		if (!preg_match('/^([\p{L}][\p{L}.\'’\- ]{2,60}?)\s+(\d{1,4}\s?[a-zA-Z]?(?:\s?[-\/]\s?\d{1,4}[a-zA-Z]?)?)(?:\s*,\s*|\s+)?(?:(\d{4,5})\s+([\p{L}][\p{L}.\- ]{1,60}))?$/u', $value, $match)) {
			return null;
		}
		$street = trim($match[1]) . ' ' . preg_replace('/\s+/u', '', $match[2]);
		if (self::place(trim($match[1])) === null) {
			return null;
		}
		$city = isset($match[4]) ? self::place(trim($match[4])) : null;
		return ['street' => self::capitalize($street), 'postalCode' => (string)($match[3] ?? ''), 'city' => $city ?? ''];
	}

	/** 0.92.24: „Frau“/„Herr“ (auch „Fr.“, „Hr.“, „Herrn“); sonst null. */
	public static function salutation(string $value): ?string {
		$value = mb_strtolower(rtrim(trim($value), '.'));
		return match ($value) {
			'frau', 'fr' => 'Frau',
			'herr', 'herrn', 'hr' => 'Herr',
			default => null,
		};
	}

	/** 0.92.24: Name einer Kasse/eines Trägers („AOK“, „IKK classic“, „Deutsche Rentenversicherung Bund“, „DRV Knappschaft-Bahn-See“). */
	public static function organisation(string $value): ?string {
		$value = trim(preg_replace('/\s+/u', ' ', $value) ?? $value);
		if (!preg_match('/^[\p{L}][\p{L}0-9 .&\/\-+()]{1,79}$/u', $value)) {
			return null;
		}
		$letters = preg_match_all('/\p{L}/u', $value);
		$visible = mb_strlen(preg_replace('/\s/u', '', $value) ?? $value);
		if ($visible < 2 || $letters / $visible < 0.7 || preg_match('/^(?:unbekannt|keine\s+angabe|nicht\s+bekannt)$/iu', $value)) {
			return null;
		}
		return $value;
	}

	/**
	 * 0.92.24: „Trauerfeier am: …“ – nur eindeutige Angaben. Ein Datum allein sagt nichts über die Art (Termin, nicht Stammdaten).
	 * @return array{0:string,1:string}|null [mit Trauerfeier '1'/'0', Art URN|COFFIN|'']
	 */
	public static function ceremony(string $value): ?array {
		$lower = mb_strtolower($value);
		if ($lower === '') {
			return null;
		}
		if (preg_match('/\b(?:keine|ohne)\b|entfällt|nicht\s+gewünscht/u', $lower)) {
			return ['0', ''];
		}
		if (preg_match('/urnen(?:trauer)?feier|trauerfeier\s+mit\s+(?:der\s+)?urne|vor\s+der\s+urne/u', $lower)) {
			return ['1', 'URN'];
		}
		if (preg_match('/\bsarg|sargfeier|vor\s+der\s+einäscherung/u', $lower)) {
			return ['1', 'COFFIN'];
		}
		if (preg_match('/\b(?:ja|gewünscht)\b/u', $lower)) {
			return ['1', ''];
		}
		return null;
	}

	public static function phone(string $value): ?string {
		$value = trim($value);
		if (!preg_match('/^\+?[0-9 ()\/\-]{6,25}$/', $value)) {
			return null;
		}
		return preg_match_all('/\d/', $value) >= 6 ? preg_replace('/\s+/', ' ', $value) : null;
	}

	/** Ort, Einrichtung, Friedhof: überwiegend Buchstaben, keine Sonderzeichen aus Zeichensalat. */
	public static function place(string $value): ?string {
		if (!preg_match('/^[\p{L}][\p{L}0-9.\'’\-\/() ]{1,79}$/u', $value)) {
			return null;
		}
		$letters = preg_match_all('/\p{L}/u', $value);
		$visible = mb_strlen(preg_replace('/\s/u', '', $value) ?? $value);
		if ($visible === 0 || $letters / $visible < 0.75) {
			return null;
		}
		foreach (preg_split('/\s+/u', $value) ?: [] as $word) {
			$plain = preg_replace('/[^\p{L}]/u', '', $word) ?? '';
			if ($plain !== '' && mb_strlen($plain) < 2 && !preg_match('/^\p{L}\.$/u', $word) && !in_array(mb_strtolower($word), ['a', 'i'], true)) {
				return null;
			}
			if (self::mixedCase($word)) {
				return null;
			}
			if ($plain !== '' && !preg_match('/^[\p{Lu}0-9(]/u', $word) && !preg_match(self::PARTICLES, $word)) {
				return null;
			}
		}
		return $value;
	}

	/**
	 * 0.93.2: Einrichtung oder Friedhof, optional mit Ort bzw. Zusatz nach Komma („Seniorenheim Am Lindenpark, Musterstadt“,
	 * „Klinikum Nord, Station 4“). Höchstens drei Teile; jeder Teil muss für sich wie ein Ort aussehen (place()).
	 */
	public static function institution(string $value): ?string {
		$value = trim((string)(preg_replace('/\s*,\s*/u', ', ', $value) ?? $value));
		if ($value === '' || mb_strlen($value) > 80) {
			return null;
		}
		$parts = explode(', ', $value);
		if (count($parts) > 3) {
			return null;
		}
		foreach ($parts as $part) {
			if (self::place($part) === null) {
				return null;
			}
		}
		return $value;
	}

	public static function date(string $value): ?string {
		if (!preg_match('/(\d{1,2})\s*[.]\s*(\d{1,2})\s*[.]\s*(\d{2,4})/u', $value, $match)) {
			$months = ['januar' => 1, 'februar' => 2, 'märz' => 3, 'maerz' => 3, 'april' => 4, 'mai' => 5, 'juni' => 6, 'juli' => 7, 'august' => 8, 'september' => 9, 'oktober' => 10, 'november' => 11, 'dezember' => 12];
			if (preg_match('/(\d{1,2})\.?\s*(\p{L}+)\s*(\d{4})/u', mb_strtolower($value), $m) && isset($months[$m[2]]) && checkdate($months[$m[2]], (int)$m[1], (int)$m[3])) {
				return sprintf('%04d-%02d-%02d', $m[3], $months[$m[2]], $m[1]);
			}
			return null;
		}
		$year = (int)$match[3];
		if ($year < 100) {
			$year += $year > 30 ? 1900 : 2000;
		}
		return checkdate((int)$match[2], (int)$match[1], $year) ? sprintf('%04d-%02d-%02d', $year, $match[2], $match[1]) : null;
	}

	private static function validate(string $field, string $value): ?string {
		if ($value === '' || preg_match('/^(?:-|—|unbekannt|keine angabe|nicht bekannt|entfällt)$/iu', $value)) {
			return null;
		}
		switch ($field) {
			case 'first_name': case 'last_name': case 'birth_name': case 'order_client_first_name': case 'order_client_name':
				return self::name($value);
			case 'place_of_death': case 'cemetery_contact':
				// 0.93.2: Einrichtungen stehen auf Bögen oft mit Ort („Seniorenheim Am Lindenpark, Musterstadt“).
				return self::institution($value);
			case 'birth_place': case 'last_residence_city': case 'birth_registry_office': case 'profession':
				return self::place($value);
			case 'last_residence_postal_code':
				return preg_match('/^\d{4,5}$/', $value) ? $value : null;
			case 'order_client_mobile':
				return self::phone($value);
			case 'gender':
				// 0.92.24: Werte wie in der Werteliste „Geschlecht“
				return match (mb_strtolower(rtrim($value, '.'))) {
					'm', 'männlich', 'mann' => 'männlich',
					'w', 'weiblich', 'frau' => 'weiblich',
					'd', 'divers' => 'divers',
					default => null,
				};
			case 'order_client_relation': case 'civil_status': case 'religion':
				// 0.92.21: Auf Bögen stehen diese Angaben meist klein („verwitwet“, „evangelisch“); vor der Prüfung angleichen.
				$value = self::capitalize($value);
				return preg_match('/^\p{L}[\p{L}\- \/]{2,39}$/u', $value) && self::place($value) !== null ? $value : null;
			case 'pension_insurance_number':
				return preg_match('/^[A-Z0-9][A-Z0-9 ]{5,24}$/i', $value) && preg_match('/\d/', $value) ? strtoupper($value) : null;
			case 'certificate_free_count': case 'certificate_paid_count':
				return preg_match('/^(\d{1,2})\b/', $value, $match) ? $match[1] : null;
			case 'funeral_type':
				$normalized = mb_strtolower($value);
				if (str_contains($normalized, 'feuer') || str_contains($normalized, 'urne') || str_contains($normalized, 'einäscher')) {
					return 'FEUERBESTATTUNG';
				}
				if (str_contains($normalized, 'erd') || str_contains($normalized, 'sarg')) {
					return 'ERDBESTATTUNG';
				}
				if (str_contains($normalized, 'see')) {
					return 'SEEBESTATTUNG';
				}
				return null;
		}
		return null;
	}

	/** Großbuchstabe mitten im Wort (je Teil eines Doppelnamens geprüft): typisch für Erkennungsfehler. */
	private static function mixedCase(string $word): bool {
		foreach (preg_split('/[-\/\'’.]/u', $word) ?: [] as $part) {
			if (preg_match('/\p{Ll}\p{Lu}/u', $part) && !preg_match('/^(?:Mc|Mac)\p{Lu}/u', $part)) {
				return true;
			}
		}
		return false;
	}

	private static function capitalize(string $value): string {
		$value = trim(preg_replace('/\s+/u', ' ', $value) ?? $value);
		// Nur reine Groß- oder Kleinschreibung angleichen („MÜLLER“ → „Müller“); gemischte Schreibweise bleibt.
		if ($value === mb_strtoupper($value) || $value === mb_strtolower($value)) {
			$value = mb_convert_case(mb_strtolower($value), MB_CASE_TITLE, 'UTF-8');
		}
		return $value;
	}
}

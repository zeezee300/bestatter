<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

/**
 * 0.93.0 – Transportauftrag am Termin mit Transportart je Terminart: Verstorbene, Urne oder Waren und Ausstattung.
 * Reine Regeln ohne Nextcloud.
 *
 * Der Termin behält genau einen Ort – den Abholort (dort muss man hin; so auch im Kalender). Alles Weitere steht im
 * Transportauftrag des Termins (data.transport): Zielort, Ansprechpartner, was transportiert wird, mitzunehmende Unterlagen,
 * Hinweise und Kilometer. Daraus entsteht das PDF „Transportauftrag“ (bei Überführungen mit Übernahmeprotokoll zum
 * Unterschreiben auf Papier, sonst als Lieferschein).
 *
 * Prüfbar mit tests/transport-order-09224-fixture.php.
 */
final class TransportOrderRules {
	public const TEMPLATE_KEY = 'TRANSPORTAUFTRAG';
	/** Bisherige Standard-Terminart; für Abwärtskompatibilität auch Schlüssel für Transportart „Verstorbene“. */
	public const TRANSFER_TYPE_KEY = 'UEBERFUEHRUNG';
	public const KIND_DECEASED = 'VERSTORBENE';
	public const KIND_URN = 'URNE';
	public const KIND_GOODS = 'WAREN';
	public const KINDS = [self::KIND_DECEASED, self::KIND_URN, self::KIND_GOODS];
	public const KIND_LABELS = [self::KIND_DECEASED => 'Verstorbene', self::KIND_URN => 'Urne', self::KIND_GOODS => 'Waren und Ausstattung'];
	private const TEXT_LIMITS = ['destination' => 300, 'pickupContact' => 200, 'destinationContact' => 200, 'goods' => 500, 'urnNumber' => 100, 'documents' => 500, 'notes' => 1000];
	private const MAX_KM = 9999.9;

	/**
	 * Angaben aus dem Formular bereinigen. Das erzeugte Dokument (document) setzt nur der Server; es wird aus dem bisherigen
	 * Stand übernommen und nie aus der Eingabe.
	 *
	 * @param array<string,mixed> $input
	 * @param array<string,mixed> $previous
	 * @return array<string,mixed>
	 */
	public static function normalize(array $input, array $previous = []): array {
		$result = [];
		foreach (self::TEXT_LIMITS as $field => $limit) {
			$value = trim(str_replace("\r\n", "\n", (string)($input[$field] ?? '')));
			if (mb_strlen($value) > $limit) {
				throw new \InvalidArgumentException('Transportauftrag: Die Angabe „' . self::label($field) . '“ ist zu lang (höchstens ' . $limit . ' Zeichen).');
			}
			$result[$field] = $value;
		}
		$result['distanceKm'] = self::distance((string)($input['distanceKm'] ?? ''));
		$sources = [];
		foreach ((array)($input['sources'] ?? []) as $field => $source) {
			if (in_array($field, ['pickup', 'destination'], true) && is_string($source) && trim($source) !== '') {
				$sources[$field] = mb_substr(trim($source), 0, 100);
			}
		}
		$result['sources'] = $sources;
		if (is_array($previous['document'] ?? null)) {
			$result['document'] = $previous['document'];
		}
		// 0.92.29: Der Versandnachweis (Zeit, Empfänger, Fassung) ist kein Benutzerfeld und bleibt beim späteren Speichern erhalten.
		if (is_array($previous['mailed'] ?? null)) {
			$result['mailed'] = $previous['mailed'];
		}
		return $result;
	}

	/** Kilometer: leer oder Zahl 0–9999,9 (Komma oder Punkt); Ergebnis mit Punkt, ohne unnötige Nachkommastelle. */
	public static function distance(string $value): string {
		$value = trim(str_replace([' ', 'km'], '', mb_strtolower($value)));
		if ($value === '') {
			return '';
		}
		if (!preg_match('/^\d{1,4}(?:[.,]\d{1,2})?$/', $value)) {
			throw new \InvalidArgumentException('Transportauftrag: Bitte die Kilometer als Zahl angeben (z. B. 12 oder 12,5).');
		}
		$number = round((float)str_replace(',', '.', $value), 1);
		if ($number > self::MAX_KM) {
			throw new \InvalidArgumentException('Transportauftrag: Die Kilometerangabe ist unplausibel.');
		}
		return rtrim(rtrim(number_format($number, 1, '.', ''), '0'), '.');
	}

	public static function formatKm(string $value): string {
		return $value === '' ? '' : str_replace('.', ',', $value) . ' km';
	}

	/** Transportart aus Eingabe, Einrichtungspaket oder Datenbank; leer oder unbekannt ergibt leer. */
	public static function normalizeTransportKind(mixed $value): string {
		$kind = strtoupper(trim((string)$value));
		if ($kind === '') {
			return '';
		}
		if (!in_array($kind, self::KINDS, true)) {
			throw new \InvalidArgumentException('Unbekannte Transportart „' . trim((string)$value) . '“. Erlaubt sind: Verstorbene, Urne, Waren und Ausstattung.');
		}
		return $kind;
	}

	/**
	 * Transportart eines Termins. Neue Termine tragen sie ausdrücklich in data.transportKind. Für ältere gespeicherte
	 * Termine gilt die bisherige Regel: UEBERFUEHRUNG bzw. Kategorie „Überführung“ ist Verstorbene, ein sonstiger
	 * Transportauftrag ist Waren und Ausstattung.
	 */
	public static function kindOf(array $data): string {
		$explicit = strtoupper(trim((string)($data['transportKind'] ?? $data['transport_kind'] ?? '')));
		if ($explicit !== '') {
			return in_array($explicit, self::KINDS, true) ? $explicit : '';
		}
		$key = strtoupper(trim((string)($data['scheduleTypeKey'] ?? $data['schedulePresetKey'] ?? '')));
		if ($key === self::TRANSFER_TYPE_KEY || mb_strtolower(trim((string)($data['appointmentCategory'] ?? ''))) === 'überführung') {
			return self::KIND_DECEASED;
		}
		return is_array($data['transport'] ?? null) ? self::KIND_GOODS : '';
	}

	/** Überführung des Leichnams (fließt in die Stammdaten zurück)? Andere Transportarten nicht. */
	public static function isTransfer(array $data): bool {
		return self::kindOf($data) === self::KIND_DECEASED;
	}

	/** Die erste nicht abgesagte Überführung eines Falls – nur aus ihr fließen Überführungs-Stammdaten zurück. */
	public static function firstDeceasedTransfer(array $schedules): ?array {
		$candidates = [];
		foreach ($schedules as $schedule) {
			if (strtoupper(trim((string)($schedule['status'] ?? ''))) === 'ABGESAGT') {
				continue;
			}
			$data = is_array($schedule['data'] ?? null) ? $schedule['data'] : $schedule;
			if (self::kindOf($data) === self::KIND_DECEASED) {
				$candidates[] = $schedule;
			}
		}
		usort($candidates, static fn (array $left, array $right): int => strcmp((string)($left['date'] ?? ''), (string)($right['date'] ?? ''))
			?: ((int)($left['id'] ?? PHP_INT_MAX) <=> (int)($right['id'] ?? PHP_INT_MAX)));
		return $candidates[0] ?? null;
	}

	/** Ablauf-Terminart: die bisherige Terminart „Überführung“ steht seit 0.93.0 für alle Termine der Art Verstorbene. */
	public static function scheduleMatchesPreset(array $schedule, string $presetKey): bool {
		$presetKey = strtoupper(trim($presetKey));
		if ($presetKey === '') {
			return false;
		}
		if ($presetKey === self::TRANSFER_TYPE_KEY) {
			return self::kindOf($schedule) === self::KIND_DECEASED;
		}
		$scheduleKey = strtoupper((string)($schedule['presetKey'] ?? $schedule['scheduleTypeKey'] ?? $schedule['schedulePresetKey'] ?? ''));
		return $scheduleKey === $presetKey;
	}

	/**
	 * Rückfluss in die Stammdaten: leere „Überführung von/nach“ aus dem Termin, Status aus dem Terminstatus
	 * (bestätigt → beauftragt, erledigt → durchgeführt). Eingetragene Werte werden nie überschrieben.
	 *
	 * Urnenübergabe: Ist der Termin erledigt und das Urnenübergabedatum leer, wird das Termindatum übernommen.
	 * Waren und Ausstattung haben keinen Rückfluss.
	 *
	 * @return array<string,string> nur die geänderten Felder
	 */
	public static function masterDataChanges(array $master, array $data, string $scheduleStatus, string $scheduleDate = '', bool $firstTransfer = true): array {
		if (!is_array($data['transport'] ?? null)) {
			return [];
		}
		$kind = self::kindOf($data);
		if ($kind === self::KIND_URN) {
			if ($scheduleDate === '') {
				$scheduleDate = (string)($data['date'] ?? '');
			}
			if (strtoupper(trim($scheduleStatus)) !== 'ERLEDIGT' || trim((string)($master['urn_handover_date'] ?? '')) !== '') {
				return [];
			}
			return preg_match('/^(\d{4}-\d{2}-\d{2})/', trim($scheduleDate), $match) === 1 ? ['urn_handover_date' => $match[1]] : [];
		}
		if ($kind !== self::KIND_DECEASED || !$firstTransfer) {
			return [];
		}
		$changes = [];
		$from = trim((string)($data['location'] ?? ''));
		$to = trim((string)($data['transport']['destination'] ?? ''));
		if ($from !== '' && trim((string)($master['transfer_from'] ?? '')) === '') {
			$changes['transfer_from'] = $from;
		}
		if ($to !== '' && trim((string)($master['transfer_to'] ?? '')) === '') {
			$changes['transfer_to'] = $to;
		}
		$current = strtoupper(trim((string)($master['transfer_status'] ?? '')));
		$status = strtoupper($scheduleStatus);
		if ($status === 'ERLEDIGT' && $current !== 'DURCHGEFUEHRT') {
			$changes['transfer_status'] = 'DURCHGEFUEHRT';
		} elseif (in_array($status, ['BESTAETIGT', 'GEAENDERT'], true) && in_array($current, ['', 'OFFEN'], true)) {
			$changes['transfer_status'] = 'BEAUFTRAGT';
		}
		return $changes;
	}

	/**
	 * Zusätzliche Zeilen der Kalenderbeschreibung („Strecke …“, „Entfernung …“, „Transportauftrag: <Link>“).
	 * Beim Einlesen aus dem Kalender werden sie wieder entfernt (CALENDAR_PREFIXES).
	 *
	 * @return list<string>
	 */
	public static function calendarLines(array $data): array {
		$transport = is_array($data['transport'] ?? null) ? $data['transport'] : null;
		if ($transport === null) {
			return [];
		}
		$lines = [];
		$from = trim((string)($data['location'] ?? ''));
		$to = trim((string)($transport['destination'] ?? ''));
		if ($from !== '' || $to !== '') {
			$lines[] = 'Strecke: ' . ($from !== '' ? $from : 'Abholort offen') . ' → ' . ($to !== '' ? $to : 'Zielort offen');
		}
		if ((string)($transport['distanceKm'] ?? '') !== '') {
			$lines[] = 'Entfernung: ' . self::formatKm((string)$transport['distanceKm']);
		}
		$url = (string)($transport['document']['url'] ?? '');
		if ($url !== '') {
			$lines[] = 'Transportauftrag: ' . $url;
		}
		return $lines;
	}

	public const CALENDAR_PREFIXES = ['Strecke: ', 'Entfernung: ', 'Transportauftrag: '];
	public const CALENDAR_ATTACHMENT_PREFIX = 'ATTACH;FMTTYPE=application/pdf;FILENAME=/';
	public const CALENDAR_TRANSPORT_FILE_PROPERTY = 'X-BESTATTER-TRANSPORT-FILE-ID';

	/**
	 * 0.92.29: Echter Kalenderanhang des aktuellen Transportauftrags. Nextcloud Kalender schreibt für eine
	 * Datei aus dem Nextcloud-Speicher genau diese ATTACH-Form; X-NC-FILE-ID/<Kennung> nennt die Datei.
	 * Der Anhang ersetzt beim Neuerzeugen den vorherigen Transportauftrag (nicht weitere Anhänge).
	 *
	 * @return array{fileId:int,fileName:string,url:string,line:string}|null
	 */
	public static function calendarAttachment(array $data): ?array {
		$document = is_array($data['transport']['document'] ?? null) ? $data['transport']['document'] : [];
		$fileId = (int)($document['pdfFileId'] ?? 0);
		if ($fileId <= 0) {
			$path = trim((string)($document['path'] ?? ''));
			$fileId = ($path === '' || preg_match('/\.pdf$/i', $path)) ? (int)($document['fileId'] ?? 0) : 0;
		}
		if ($fileId <= 0) {
			return null;
		}
		$name = trim(str_replace('\\', '/', (string)($document['fileName'] ?? $document['path'] ?? '')));
		$name = $name !== '' ? basename($name) : '';
		if ($name === '') {
			$name = trim((string)($document['title'] ?? 'Transportauftrag'));
		}
		if (strtolower(pathinfo($name, PATHINFO_EXTENSION)) !== 'pdf') {
			$name = preg_replace('/\.[A-Za-z0-9]{1,8}$/', '', $name) . '.pdf';
		}
		$name = self::calendarFileName($name);
		$url = '/f/' . $fileId;
		$line = 'ATTACH;FMTTYPE=application/pdf;FILENAME=/' . $name . ';X-NC-FILE-ID=' . $fileId . ';X-NC-HAS-PREVIEW=true:' . $url;
		return ['fileId' => $fileId, 'fileName' => $name, 'url' => $url, 'line' => $line];
	}

	/** Dateiname als iCalendar-Parameterwert: Zeilenumbrüche und Trennzeichen dürfen die ATTACH-Zeile nicht zerlegen. */
	private static function calendarFileName(string $name): string {
		$clean = trim(preg_replace('/[\r\n";:,]+/', ' ', str_replace('\\', '/', $name)) ?? $name);
		return $clean !== '' ? $clean : 'Transportauftrag.pdf';
	}

	/**
	 * 0.92.29: iCalendar-Zeile nach RFC 5545 auf höchstens 75 Oktette falten, ohne ein UTF-8-Zeichen zu zerteilen.
	 * Fortsetzungszeilen beginnen mit genau einem Leerzeichen. Ergebnis enthält kein abschließendes CRLF.
	 */
	public static function foldICalLine(string $line): string {
		$chunks = [];
		$first = true;
		while ($line !== '') {
			$limit = $first ? 75 : 74;
			if (strlen($line) <= $limit) {
				$chunks[] = $line;
				break;
			}
			$cut = $limit;
			while ($cut > 0 && (ord($line[$cut]) & 0xC0) === 0x80) {
				$cut--;
			}
			if ($cut === 0) {
				$cut = $limit;
			}
			$chunks[] = substr($line, 0, $cut);
			$line = substr($line, $cut);
			$first = false;
		}
		return array_shift($chunks) . ($chunks === [] ? '' : "\r\n " . implode("\r\n ", $chunks));
	}

	/** @return list<array{raw:string,fileId:int,fileName:string,url:string}> */
	public static function parseCalendarAttachments(string $ics): array {
		$unfolded = preg_replace('/\r?\n[ \t]/', '', $ics) ?? $ics;
		preg_match_all('/^ATTACH(?:;[^\r\n:]*)?:[^\r\n]*/mi', $unfolded, $matches);
		$result = [];
		foreach ($matches[0] as $raw) {
			$separator = strpos($raw, ':');
			if ($separator === false) {
				continue;
			}
			$parameters = substr($raw, 0, $separator);
			$url = trim(substr($raw, $separator + 1));
			$header = [];
			preg_match_all('/;([A-Z0-9-]+)=("[^"]*"|[^;:]*)/i', $parameters, $parts, PREG_SET_ORDER);
			foreach ($parts as $part) {
				$header[strtoupper($part[1])] = trim($part[2], '"');
			}
			$fileId = (int)($header['X-NC-FILE-ID'] ?? 0);
			if ($fileId <= 0 && preg_match('~(?:^|/)f/(\d+)(?:$|[?#])~', $url, $match)) {
				$fileId = (int)$match[1];
			}
			$fileName = (string)($header['FILENAME'] ?? '');
			$result[] = ['raw' => trim($raw), 'fileId' => $fileId, 'fileName' => ltrim($fileName, '/'), 'url' => $url];
		}
		return $result;
	}

	/** Die Kennung, die die App selbst zuletzt als Transportauftrag in den Kalender geschrieben hat. */
	public static function calendarTransportFileId(string $ics): int {
		$unfolded = preg_replace('/\r?\n[ \t]/', '', $ics) ?? $ics;
		return preg_match('/^\s*' . preg_quote(self::CALENDAR_TRANSPORT_FILE_PROPERTY, '/') . ':(\d+)\s*$/mi', $unfolded, $match) ? (int)$match[1] : 0;
	}

	/**
	 * Von Hand ergänzte bzw. fremde Anhänge, die beim nächsten Schreiben erhalten bleiben. Der eigene
	 * Transportauftrag (aktuelle Kennung, frühere App-Kennung aus dem X-BESTATTER-Feld oder die als
	 * Transportauftrag gespeicherte Datei) wird nicht als fremder Anhang übernommen.
	 *
	 * @param list<int> $ownFileIds
	 * @return list<string>
	 */
	public static function foreignCalendarAttachments(string $ics, array $ownFileIds = []): array {
		$own = array_fill_keys(array_map('intval', array_filter([...$ownFileIds, self::calendarTransportFileId($ics)], static fn (int $id): bool => $id > 0)), true);
		$result = [];
		foreach (self::parseCalendarAttachments($ics) as $attachment) {
			if (($own[(int)$attachment['fileId']] ?? false)) {
				continue;
			}
			$result[] = $attachment['raw'];
		}
		return array_values(array_unique($result));
	}

	/** 0.92.29: Betreff ohne Personenname; Datum/Uhrzeit und Fallnummer genügen zur Zuordnung. */
	public static function mailSubject(array $schedule, string $caseNumber): string {
		return 'Transportauftrag ' . self::germanDateTime((string)($schedule['date'] ?? '')) . ' – Fall ' . trim($caseNumber);
	}

	/** 0.92.29: Nachrichtentext ausschließlich mit Termin, Abholort, Zielort und Löschhinweis. */
	public static function mailBody(array $schedule): string {
		$data = is_array($schedule['data'] ?? null) ? $schedule['data'] : [];
		return 'Termin: ' . self::germanDateTime((string)($schedule['date'] ?? ''))
			. "\nAbholort: " . trim((string)($data['location'] ?? ''))
			. "\nZielort: " . trim((string)($data['transport']['destination'] ?? ''))
			. "\nVertraulich – nach Erledigung löschen";
	}

	private static function germanDateTime(string $date): string {
		if (trim($date) === '') {
			return '';
		}
		try {
			return (new \DateTimeImmutable($date, new \DateTimeZone('Europe/Berlin')))->format('d.m.Y H:i');
		} catch (\Throwable) {
			return trim($date);
		}
	}

	/** 0.93.1: Terminanzeige in der Mail-Vorschau, z. B. „22.12.2026, 14:00 Uhr“ (Betreff und Text bleiben „22.12.2026 14:00“). */
	public static function previewDateTime(string $date): string {
		if (trim($date) === '') {
			return '';
		}
		try {
			return (new \DateTimeImmutable($date, new \DateTimeZone('Europe/Berlin')))->format('d.m.Y, H:i') . ' Uhr';
		} catch (\Throwable) {
			return trim($date);
		}
	}

	/**
	 * Platzhalter {{transport.*}} der Vorlage „Transportauftrag“.
	 *
	 * @param array{id?:int,title?:string,date?:string,status?:string,data?:array} $schedule
	 * @param list<string> $staffNames
	 * @return array<string,string>
	 */
	/**
	 * 0.93.3: Nutzlast des Dokumenteintrags für den Transportauftrag eines Termins. Der Kontextschlüssel „schedule:<id>“
	 * gibt jedem Termin einen eigenen Eintrag in der Fallakte (RecordService::saveDocument gleicht über Vorlage und
	 * Kontextschlüssel ab); vorher ersetzte der Auftrag für einen weiteren Termin den Eintrag des vorigen. Termin-ID und
	 * Schlüssel ersetzen die Werte, die DocumentService::generateTemplate() aus dem Trauerfeier-Bezug mitgibt.
	 */
	public static function documentPayload(array $file, int $scheduleId): array {
		return array_replace($file, [
			'sourceScheduleId' => $scheduleId,
			'documentContextKey' => $scheduleId > 0 ? 'schedule:' . $scheduleId : '',
		]);
	}

	public static function placeholders(array $schedule, array $master, array $staffNames, string $timezone = 'Europe/Berlin'): array {
		$data = is_array($schedule['data'] ?? null) ? $schedule['data'] : [];
		$transport = is_array($data['transport'] ?? null) ? $data['transport'] : [];
		$date = null;
		try {
			$raw = trim((string)($schedule['date'] ?? ''));
			$date = $raw !== '' ? new \DateTimeImmutable($raw, new \DateTimeZone($timezone)) : null;
		} catch (\Throwable) {
			$date = null;
		}
		$duration = max(15, (int)($data['durationMinutes'] ?? 60));
		$vehicles = array_map(static fn (mixed $entry): string => SchedulingRules::resourceLabel(is_array($entry) ? $entry : ['name' => (string)$entry]), (array)($data['resourceSummary'] ?? []));
		$kind = self::kindOf($data);
		$transfer = $kind === self::KIND_DECEASED;
		$person = trim(implode(' ', array_filter([(string)($master['first_name'] ?? ''), (string)($master['last_name'] ?? '')])));
		$goods = (string)($transport['goods'] ?? '');
		if ($goods === '' && $transfer && $person !== '') {
			$goods = 'Verstorbene Person: ' . $person;
		} elseif ($goods === '' && $kind === self::KIND_URN) {
			$goods = 'Urne';
		}
		// 0.93.2: Datensparsamkeit – Lieferschein (Waren) und Urnenbegleitschein brauchen weder das Geburtsdatum der
		// verstorbenen Person noch die Telefonnummer des Auftraggebers; die Platzhalter überschreiben die Falldaten.
		$minimized = $kind === self::KIND_DECEASED ? [] : ['{{case.date_of_birth}}' => '', '{{case.order_client_mobile}}' => ''];
		return $minimized + [
			'{{transport.title}}' => (string)($schedule['title'] ?? ''),
			'{{transport.kind}}' => $transfer ? 'Überführung' : (string)($data['appointmentCategory'] ?? (self::KIND_LABELS[$kind] ?? 'Transport')),
			'{{transport.kind_code}}' => $kind,
			'{{transport.kind_label}}' => self::KIND_LABELS[$kind] ?? '',
			'{{transport.date}}' => $date?->format('d.m.Y') ?? '',
			'{{transport.time}}' => $date?->format('H:i') ?? '',
			'{{transport.end_time}}' => $date?->modify('+' . $duration . ' minutes')->format('H:i') ?? '',
			'{{transport.from}}' => trim((string)($data['location'] ?? '')),
			'{{transport.to}}' => (string)($transport['destination'] ?? ''),
			'{{transport.from_contact}}' => (string)($transport['pickupContact'] ?? ''),
			'{{transport.to_contact}}' => (string)($transport['destinationContact'] ?? ''),
			'{{transport.goods}}' => $goods,
			'{{transport.urn_number}}' => (string)($transport['urnNumber'] ?? ''),
			'{{transport.documents}}' => (string)($transport['documents'] ?? ''),
			'{{transport.notes}}' => (string)($transport['notes'] ?? ''),
			'{{transport.distance_km}}' => self::formatKm((string)($transport['distanceKm'] ?? '')),
			'{{transport.vehicle}}' => implode('; ', array_filter($vehicles)),
			'{{transport.staff}}' => implode(', ', array_filter($staffNames)),
			'{{transport.external}}' => (string)($data['externalParticipants'] ?? ''),
			'{{transport.wish}}' => (string)($master['transfer_pickup_wish'] ?? ''),
		];
	}

	private static function label(string $field): string {
		return match ($field) {
			'destination' => 'Zielort', 'pickupContact' => 'Ansprechpartner am Abholort', 'destinationContact' => 'Ansprechpartner am Zielort',
			'goods' => 'Was wird transportiert', 'urnNumber' => 'Einäscherungs-/Urnennummer', 'documents' => 'Mitzunehmende Unterlagen', 'notes' => 'Hinweise', default => $field,
		};
	}
}

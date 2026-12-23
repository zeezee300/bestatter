<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

use OCP\IDBConnection;
use OCP\IUserSession;
use OCP\Mail\IMailer;

/**
 * 0.92.29 – Transportauftrag zusätzlich per E-Mail an die eingeteilten Mitarbeitenden.
 *
 * Der Versand nutzt denselben Geschäfts-Postfach-Betriebsmodus wie der Dokumentversand, einziges
 * Anlagenformat ist das aktuelle Transportauftrags-PDF. Empfänger können nur eingeteilte Personen
 * mit E-Mail-Adresse aus ihrem Nextcloud-Konto sein. Der Nachweis steht im Versandverlauf des Falls
 * (bestatter_mail_outbox) und im Fall-Verlauf.
 */
class TransportOrderMailService {
	private const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

	public function __construct(
		private BusinessMailService $businessMail,
		private RecordService $records,
		private CaseFileService $files,
		private TeamService $team,
		private AuditService $audit,
		private GroupwareService $groupware,
		private IMailer $mailer,
		private IUserSession $users,
		private IDBConnection $db,
	) {
	}

	/**
	 * @return array<string,mixed>
	 */
	public function preview(array $case, int $scheduleId): array {
		$schedule = $this->schedule($case, $scheduleId);
		[$file, $content, $document] = $this->transportPdf($case, $schedule);
		$availability = $this->businessMail->availability();
		$people = $this->recipientOptions($schedule);
		$recipients = $people['recipients'];
		$sendEnabled = $availability['enabled'] && $recipients !== [];
		// 0.93.1: Der Hinweis auf fehlende E-Mail-Adressen steht einmal in der Empfängerliste; sendReason nennt nur die
		// Sperre durch das Geschäfts-Postfach.
		$sendReason = !$availability['enabled'] ? (string)$availability['reason'] : '';
		$mailed = is_array($schedule['data']['transport']['mailed'] ?? null) ? $schedule['data']['transport']['mailed'] : null;
		return [
			'caseId' => (int)$case['id'], 'caseNumber' => (string)($case['caseNumber'] ?? ''), 'scheduleId' => $scheduleId,
			'scheduleTitle' => (string)$schedule['title'], 'scheduleDate' => TransportOrderRules::previewDateTime((string)$schedule['date']), 'location' => (string)($schedule['data']['location'] ?? ''),
			'destination' => (string)($schedule['data']['transport']['destination'] ?? ''),
			'fileId' => $file->getId(), 'fileName' => $file->getName(), 'fileSize' => strlen($content), 'fileSha256' => hash('sha256', $content),
			'subject' => TransportOrderRules::mailSubject($schedule, (string)($case['caseNumber'] ?? '')),
			'body' => TransportOrderRules::mailBody($schedule),
			'recipients' => $recipients, 'missingEmail' => $people['missingEmail'],
			'enabled' => (bool)$availability['enabled'], 'reason' => (string)$availability['reason'],
			'sender' => (string)$availability['sender'], 'replyTo' => (string)$availability['replyTo'],
			'testMode' => (bool)($availability['testMode'] ?? false), 'testRedirect' => (string)($availability['testRedirect'] ?? ''), 'testReason' => (string)($availability['testReason'] ?? ''),
			'sendEnabled' => $sendEnabled, 'sendReason' => $sendReason, 'lastMailed' => $mailed,
		];
	}

	/**
	 * Sendet an die ausgewählten, eingeteilten Personen. Die Versandkennung schützt vor Doppelversand;
	 * dieselbe Kennung mit demselben Inhalt liefert den bereits gespeicherten Stand, ohne erneut zu senden.
	 * @return array<string,mixed>
	 */
	public function send(array $case, int $scheduleId, array $input): array {
		$availability = $this->businessMail->availability();
		if (!$availability['enabled']) {
			throw new \InvalidArgumentException((string)$availability['reason']);
		}
		$uid = $this->users->getUser()?->getUID() ?? '';
		if ($uid === '') {
			throw new \RuntimeException('Keine angemeldete Person.');
		}
		$key = strtolower(trim((string)($input['requestKey'] ?? '')));
		if (!preg_match('/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/', $key)) {
			throw new \InvalidArgumentException('Ungültige Versandkennung.');
		}
		if (!filter_var($input['confirmed'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
			throw new \InvalidArgumentException('Bitte die geprüften Empfänger, den Betreff, den Text und die Anlage bestätigen.');
		}
		$schedule = $this->schedule($case, $scheduleId);
		[$file, $content, $document] = $this->transportPdf($case, $schedule);
		$hash = hash('sha256', $content);
		if (!hash_equals($hash, strtolower(trim((string)($input['fileSha256'] ?? ''))))) {
			throw new \InvalidArgumentException('Die PDF hat sich seit der Vorschau geändert. Bitte Vorschau erneut öffnen.');
		}
		$selected = array_values(array_unique(array_map(static fn (mixed $value): string => trim((string)$value), (array)($input['recipientUids'] ?? []))));
		if ($selected === []) {
			throw new \InvalidArgumentException('Bitte mindestens eine eingeteilte Person mit E-Mail-Adresse auswählen.');
		}
		$people = $this->recipientOptions($schedule);
		$eligible = [];
		foreach ($people['recipients'] as $person) {
			$eligible[(string)$person['uid']] = $person;
		}
		$recipients = [];
		foreach ($selected as $personUid) {
			if (!isset($eligible[$personUid])) {
				throw new \InvalidArgumentException('Empfänger sind nur eingeteilte Mitarbeitende mit E-Mail-Adresse im Nextcloud-Konto.');
			}
			$recipients[] = $eligible[$personUid];
		}
		$existingRequest = $this->byBaseKey(substr($key, 0, 32));
		if ($existingRequest !== []) {
			$existingEmails = array_map(static fn (array $row): string => strtolower((string)$row['recipient']), $existingRequest);
			$selectedEmails = array_map(static fn (array $person): string => strtolower((string)$person['email']), $recipients);
			sort($existingEmails);
			sort($selectedEmails);
			if ($existingEmails !== $selectedEmails) {
				throw new \InvalidArgumentException('Die Versandkennung gehört zu einer anderen Empfängerauswahl. Bitte den Versandverlauf prüfen.');
			}
		}
		$subject = TransportOrderRules::mailSubject($schedule, (string)($case['caseNumber'] ?? ''));
		$body = TransportOrderRules::mailBody($schedule);
		$documentRecordId = (int)($document['recordId'] ?? 0);
		$caseId = (int)$case['id'];
		$newlyAccepted = [];
		$allAccepted = true;
		$idempotent = true;
		try {
			foreach ($recipients as $person) {
				$recipientKey = substr($key, 0, 32) . substr(hash('sha256', (string)$person['uid']), 0, 32);
				$existing = $this->byKey($recipientKey);
				if ($existing !== null) {
					if ((int)$existing['case_id'] !== $caseId || (int)$existing['record_id'] !== $documentRecordId || (string)$existing['created_by'] !== $uid
						|| (string)$existing['recipient'] !== strtolower((string)$person['email']) || (string)$existing['subject'] !== $subject || (string)$existing['body'] !== $body || (string)$existing['file_sha256'] !== $hash) {
						throw new \InvalidArgumentException('Die Versandkennung gehört zu einem anderen Nachrichteninhalt. Bitte den Versandverlauf prüfen.');
					}
					if ((string)$existing['status'] !== 'ACCEPTED') {
						$allAccepted = false;
					}
					continue;
				}
				$idempotent = false;
				$route = $this->businessMail->route((string)$person['email'], $subject, $body, (string)$availability['replyTo']);
				$now = date('c');
				$dedupe = hash('sha256', implode('|', [$caseId, $scheduleId, (string)$person['uid'], $key]));
				$insert = $this->db->getQueryBuilder();
				try {
					$insert->insert('bestatter_mail_outbox')->values([
						'case_id' => $insert->createNamedParameter($caseId), 'record_id' => $insert->createNamedParameter($documentRecordId),
						'file_id' => $insert->createNamedParameter($file->getId()), 'request_key' => $insert->createNamedParameter($recipientKey), 'dedupe_key' => $insert->createNamedParameter($dedupe),
						'recipient' => $insert->createNamedParameter(strtolower((string)$person['email'])), 'sender' => $insert->createNamedParameter((string)$availability['sender']),
						'reply_to' => $insert->createNamedParameter($availability['replyTo'] ?: null), 'subject' => $insert->createNamedParameter($subject), 'body' => $insert->createNamedParameter($body),
						'file_name' => $insert->createNamedParameter($file->getName()), 'file_sha256' => $insert->createNamedParameter($hash),
						'status' => $insert->createNamedParameter('SENDING'), 'repeat_reason' => $insert->createNamedParameter(null),
						'created_by' => $insert->createNamedParameter($uid), 'created_at' => $insert->createNamedParameter($now), 'updated_at' => $insert->createNamedParameter($now),
					])->executeStatement();
				} catch (\Throwable $error) {
					$existing = $this->byKey($recipientKey);
					if ($existing === null || (int)$existing['case_id'] !== $caseId || (int)$existing['record_id'] !== $documentRecordId || (string)$existing['created_by'] !== $uid
						|| (string)$existing['recipient'] !== strtolower((string)$person['email']) || (string)$existing['subject'] !== $subject || (string)$existing['body'] !== $body || (string)$existing['file_sha256'] !== $hash) {
						throw $error;
					}
					if ((string)$existing['status'] !== 'ACCEPTED') {
						$allAccepted = false;
					}
					continue;
				}
				$outboxId = (int)$this->db->lastInsertId('bestatter_mail_outbox');
				try {
					$message = $this->mailer->createMessage();
					$displayName = trim((string)($this->users->getUser()?->getDisplayName() ?? ''));
					$displayName = mb_substr(trim(preg_replace('/[\r\n]+/', ' ', $displayName)), 0, 120);
					$message->setFrom([(string)$availability['sender'] => $displayName !== '' ? $displayName . ' via Bestatter' : 'Bestatter']);
					if ($route['replyTo'] !== '') {
						$message->setReplyTo([$route['replyTo'] => $displayName ?: $route['replyTo']]);
					}
					$message->setTo([$route['to']]);
					$message->setSubject($route['subject']);
					$message->setPlainBody($route['body']);
					$message->attach($this->mailer->createAttachment($content, $file->getName(), 'application/pdf'));
					$failed = $this->mailer->send($message);
					if ($failed !== []) {
						throw new \RuntimeException('Der Mailserver hat den Empfänger nicht angenommen.');
					}
					$this->setStatus($outboxId, 'ACCEPTED');
					$newlyAccepted[] = $person;
					try {
						$auditAfter = ['recipient' => strtolower((string)$person['email']), 'scheduleId' => $scheduleId, 'fileId' => $file->getId(), 'fileSha256' => $hash, 'replyTo' => $route['replyTo']];
						if ($route['redirected']) {
							$auditAfter['testRedirect'] = $route['to'];
						}
						$this->audit->log($caseId, 'MAIL_DISPATCH', $outboxId, 'SMTP_ACCEPTED', null, $auditAfter);
						$this->audit->log($caseId, 'SCHEDULE', $scheduleId, 'TRANSPORT_ORDER_MAILED', null, ['recipientName' => (string)$person['name'], 'recipient' => strtolower((string)$person['email']), 'fileSha256' => $hash, 'fileId' => $file->getId()]);
					} catch (\Throwable) {
						// Der Postausgang bleibt maßgeblich, wenn die Protokollierung fehlschlägt.
					}
				} catch (\Throwable $error) {
					try {
						$this->setStatus($outboxId, 'UNCERTAIN');
					} catch (\Throwable) {
					}
					$allAccepted = false;
					break;
				}
			}
		} finally {
			if ($newlyAccepted !== []) {
				$this->markMailed($case, $scheduleId, $newlyAccepted, $file, $hash);
			}
		}
		if (!$allAccepted) {
			throw new \RuntimeException('Der Versandstatus ist unklar. Bitte das Geschäfts-Postfach prüfen und nicht sofort erneut senden.');
		}
		$updated = $this->records->get($scheduleId);
		return [
			'status' => 'ACCEPTED', 'idempotent' => $idempotent, 'recipients' => array_map(static fn (array $person): array => ['uid' => (string)$person['uid'], 'name' => (string)$person['name'], 'email' => (string)$person['email']], $recipients),
			'testRedirect' => ($availability['testMode'] ?? false) ? (string)($availability['testRedirect'] ?? '') : '', 'schedule' => $updated,
		];
	}

	/** @return array{recipients:list<array{uid:string,name:string,email:string}>,missingEmail:list<array{uid:string,name:string,reason:string}>} */
	private function recipientOptions(array $schedule): array {
		$recipients = [];
		$missing = [];
		$seen = [];
		foreach ((array)($schedule['data']['assigneeUids'] ?? []) as $rawUid) {
			$memberUid = trim((string)$rawUid);
			if ($memberUid === '' || isset($seen[$memberUid])) {
				continue;
			}
			$seen[$memberUid] = true;
			$member = $this->team->member($memberUid);
			$name = trim((string)($member['displayName'] ?? $member['name'] ?? $memberUid));
			$email = strtolower(trim((string)($member['email'] ?? '')));
			if ($member === null) {
				$missing[] = ['uid' => $memberUid, 'name' => $name, 'reason' => 'nicht mehr in der Bestatter-Gruppe'];
			} elseif ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false || strlen($email) > 320 || preg_match('/[\r\n,;]/', $email)) {
				$missing[] = ['uid' => $memberUid, 'name' => $name, 'reason' => 'keine gültige E-Mail-Adresse im Nextcloud-Konto'];
			} else {
				$recipients[] = ['uid' => $memberUid, 'name' => $name, 'email' => $email];
			}
		}
		return ['recipients' => $recipients, 'missingEmail' => $missing];
	}

	private function schedule(array $case, int $scheduleId): array {
		$schedule = $this->records->get($scheduleId);
		if (($schedule['type'] ?? '') !== 'schedule' || (int)($schedule['caseId'] ?? 0) !== (int)$case['id']) {
			throw new \InvalidArgumentException('Der Transportauftrag gehört nicht zu diesem Termin und Fall.');
		}
		if (!is_array($schedule['data']['transport'] ?? null)) {
			throw new \InvalidArgumentException('Dieser Termin hat keinen Transportauftrag.');
		}
		return $schedule;
	}

	/** @return array{0:\OCP\Files\File,1:string,2:array<string,mixed>} */
	private function transportPdf(array $case, array $schedule): array {
		$document = is_array($schedule['data']['transport']['document'] ?? null) ? $schedule['data']['transport']['document'] : [];
		$fileId = (int)($document['pdfFileId'] ?? 0);
		if ($fileId <= 0) {
			$fileId = (int)($document['fileId'] ?? 0);
		}
		if ($fileId <= 0) {
			throw new \InvalidArgumentException('Bitte zuerst den Transportauftrag erzeugen; ohne PDF ist kein Versand möglich.');
		}
		$file = $this->files->pdf($case, $fileId);
		$content = (string)$file->getContent();
		if (!str_starts_with($content, '%PDF-') || strlen($content) > self::MAX_ATTACHMENT_BYTES) {
			throw new \InvalidArgumentException('Die PDF ist ungültig oder für den E-Mail-Versand zu groß (maximal 15 MB).');
		}
		return [$file, $content, $document];
	}

	/** @param list<array{uid:string,name:string,email:string}> $recipients */
	private function markMailed(array $case, int $scheduleId, array $recipients, \OCP\Files\File $file, string $hash): void {
		$schedule = $this->records->get($scheduleId);
		$data = is_array($schedule['data'] ?? null) ? $schedule['data'] : [];
		if (!is_array($data['transport'] ?? null)) {
			return;
		}
		$data['transport']['mailed'] = [
			'at' => date('c'),
			'recipients' => array_map(static fn (array $person): array => ['uid' => (string)$person['uid'], 'name' => (string)$person['name'], 'email' => (string)$person['email']], $recipients),
			'document' => ['fileId' => $file->getId(), 'fileName' => $file->getName(), 'sha256' => $hash],
		];
		try {
			$updated = $this->records->update($scheduleId, (string)$schedule['title'], (string)($schedule['date'] ?? ''), (string)($schedule['status'] ?? 'BESTAETIGT'), json_encode($data, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), (int)$case['id']);
			try {
				$this->groupware->update($updated);
			} catch (\Throwable) {
				// Der Nachweis steht lokal; der Kalender wird beim nächsten Abgleich nachgezogen.
			}
		} catch (\Throwable) {
			// Der Versand ist bereits erfolgt; der Postausgang bleibt als Nachweis erhalten.
		}
	}

	private function byKey(string $key): ?array {
		$query = $this->db->getQueryBuilder();
		$row = $query->select('id', 'case_id', 'record_id', 'created_by', 'status', 'recipient', 'subject', 'body', 'file_sha256')->from('bestatter_mail_outbox')
			->where($query->expr()->eq('request_key', $query->createNamedParameter($key)))->executeQuery()->fetchAssociative();
		return $row === false ? null : $row;
	}

	/** @return list<array<string,mixed>> */
	private function byBaseKey(string $prefix): array {
		$query = $this->db->getQueryBuilder();
		return $query->select('recipient')->from('bestatter_mail_outbox')
			->where($query->expr()->like('request_key', $query->createNamedParameter($prefix . '%')))->executeQuery()->fetchAllAssociative();
	}

	private function setStatus(int $id, string $status): void {
		$query = $this->db->getQueryBuilder();
		$query->update('bestatter_mail_outbox')->set('status', $query->createNamedParameter($status))
			->set('updated_at', $query->createNamedParameter(date('c')))->where($query->expr()->eq('id', $query->createNamedParameter($id)))->executeStatement();
	}
}

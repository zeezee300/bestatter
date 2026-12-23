<?php

declare(strict_types=1);

namespace OCA\Bestatter\Service;

class TemplateFieldCatalogService {
	public function __construct(
		private ?LabelService $labels = null,
		private ?OrderChoiceService $orderChoices = null,
	) {
	}

	private const SCHEMA_FILE = __DIR__ . '/../../resources/case-field-schema.json';
	private const TEMPLATE_DIRECTORY = __DIR__ . '/../../resources/templates';
	private const PLACEHOLDER_SOURCES = [__DIR__ . '/DocumentService.php', __DIR__ . '/DeregistrationService.php', __DIR__ . '/ProcessActionService.php'];

	public function fields(): array {
		$labels = [];
		$schema = is_file(self::SCHEMA_FILE) ? json_decode((string)file_get_contents(self::SCHEMA_FILE), true, 512, JSON_THROW_ON_ERROR) : [];
		foreach ($schema as $field) {
			$labels['{{case.' . $field['key'] . '}}'] = (string)$field['label'];
		}
		$placeholders = array_keys($labels);
		$source = '';
		foreach (self::PLACEHOLDER_SOURCES as $file) {
			if (is_file($file)) {
				$source .= "\n" . (string)file_get_contents($file);
			}
		}
		foreach (glob(self::TEMPLATE_DIRECTORY . '/*.txt') ?: [] as $file) {
			$source .= "\n" . (string)file_get_contents($file);
		}
		foreach (glob(self::TEMPLATE_DIRECTORY . '/*.docx') ?: [] as $file) {
			$archive = new \ZipArchive();
			if ($archive->open($file) !== true) {
				continue;
			}
			for ($index = 0; $index < $archive->numFiles; $index++) {
				$name = (string)$archive->getNameIndex($index);
				if (!str_starts_with($name, 'word/') || !str_ends_with($name, '.xml')) {
					continue;
				}
				$content = $archive->getFromIndex($index);
				if (is_string($content)) {
					$source .= "\n" . strip_tags($content);
				}
			}
			$archive->close();
		}
		preg_match_all('/\{\{[A-Za-z0-9_.]+\}\}/', $source, $matches);
		// 0.75.2: Platzhalter brauchen einen Namen aus Buchstaben (kein „{{...}}“ aus Kommentaren).
		$found = array_filter($matches[0], static fn (string $placeholder): bool => preg_match('/^\{\{[A-Za-z]/', $placeholder) === 1);
		$placeholders = array_values(array_unique(array_merge($placeholders, $found)));
		sort($placeholders, SORT_NATURAL | SORT_FLAG_CASE);
		$special = [
			'{{deceased_name}}' => 'Name der verstorbenen Person', '{{branch.name}}' => 'Niederlassung', '{{standesamt}}' => 'Standesamt',
			'{{case.pension_insurance_number}}' => 'Postrentennummer', '{{case.pension_insurance_number_2}}' => 'Weitere Postrentennummer',
			'{{case.invoice_number}}' => 'Rechnungsnummer', '{{case.invoice_date}}' => 'Rechnungsdatum', '{{case.invoice_due_date}}' => 'Fälligkeitsdatum der Rechnung', '{{case.invoice_service_period_from}}' => 'Leistungszeitraum von', '{{case.invoice_service_period_to}}' => 'Leistungszeitraum bis', '{{case.invoice_service_period}}' => 'Leistungszeitraum als Text',
			'{{case.invoice_type}}' => 'Rechnungsart (PARTIAL/FINAL)', '{{case.invoice_type_label}}' => 'Rechnungsart (Teilrechnung/Schlussrechnung)',
			'{{case.invoice_sequence}}' => 'Laufende Rechnungsfolge im Fall', '{{case.invoice_prior_gross}}' => 'Summe früherer, nicht stornierter Rechnungen', '{{case.invoice_current_gross}}' => 'Bruttobetrag dieser Rechnung',
			'{{case.invoice_recipient_name}}' => 'Name des Rechnungsempfängers (mit Anrede, z. B. „Herrn Max Muster“)', '{{case.invoice_subject}}' => 'Bezug der Rechnung (z. B. „Bestattung von …, verstorben am …“)', '{{case.invoice_recipient_address}}' => 'Anschrift des Rechnungsempfängers',
			'{{case.invoice_payment_reference}}' => 'Zahlungsreferenz', '{{case.invoice_qr_payload}}' => 'EPC-QR-Code-Zahlungsdaten',
			'{{case.invoice_reference_label}}' => 'Bezugsrechnung eines Korrekturbelegs (Nummer und Datum)', '{{case.invoice_reference_number}}' => 'Nummer der Bezugsrechnung', '{{case.invoice_reference_date}}' => 'Datum der Bezugsrechnung',
			'{{case.invoice_correction_reason}}' => 'Grund der Stornierung bzw. Gutschrift', '{{case.invoice_correction_title}}' => 'Belegart des Korrekturbelegs', '{{case.invoice_correction_amount}}' => 'Korrekturbetrag (brutto, ohne Vorzeichen)',
			'{{case.invoice_payment_method}}' => 'Zahlungsart der Rechnung', '{{case.invoice_payment_instruction}}' => 'Zahlungs- oder SEPA-Einzugshinweis', '{{case.invoice_payment_qr_label}}' => 'Beschriftung des Zahlungs-QR-Bereichs',
			'{{case.sepa_mandate_reference}}' => 'SEPA-Mandatsreferenz', '{{case.sepa_collection_date}}' => 'Geplantes SEPA-Einzugsdatum', '{{case.branch_creditor_id}}' => 'Gläubiger-ID der Niederlassung',
			'{{case.branch_name}}' => 'Name der Niederlassung', '{{case.branch_address}}' => 'Anschrift der Niederlassung',
			'{{case.bank_account_holder}}' => 'Kontoinhaber', '{{case.bank_name}}' => 'Bankname', '{{case.bank_iban}}' => 'IBAN', '{{case.bank_bic}}' => 'BIC',
			'{{case.branch_vat_id}}' => 'Umsatzsteuer-ID', '{{case.branch_tax_number}}' => 'Steuernummer', '{{case.branch_register}}' => 'Registerangaben', '{{case.branch_managing_directors}}' => 'Geschäftsführung', '{{case.branch_legal_line}}' => 'Pflichtangaben in einer Zeile (USt-IdNr., Steuernummer, Register, Geschäftsführung; leere entfallen)',
			'{{funeral_event.date}}' => 'Datum der Trauerfeier', '{{funeral_event.date_iso}}' => 'Datum der Trauerfeier (ISO)',
			'{{funeral_event.time}}' => 'Beginn der Trauerfeier', '{{funeral_event.end_time}}' => 'Ende der Trauerfeier',
			'{{funeral_event.location}}' => 'Ort der Trauerfeier', '{{funeral_event.category}}' => 'Art der Trauerfeier',
			'{{funeral_event.external_participants}}' => 'Externe Beteiligte der Trauerfeier',
			'{{service.position}}' => 'Leistungsposition', '{{service.article_number}}' => 'Artikelnummer', '{{service.title}}' => 'Leistungsbezeichnung',
			'{{service.quantity}}' => 'Menge und Einheit', '{{service.unit_price}}' => 'Einzelpreis', '{{service.vat_rate}}' => 'Umsatzsteuersatz',
			'{{service.net}}' => 'Nettobetrag der Position', '{{service.gross}}' => 'Bruttobetrag der Position', '{{service.package}}' => 'Paketname',
			'{{order.total_net}}' => 'Gesamtsumme netto', '{{order.total_vat}}' => 'Umsatzsteuer gesamt', '{{order.total_gross}}' => 'Gesamtsumme brutto',
			'{{order.services_heading}}' => 'Überschrift des Leistungsbereichs', '{{order.cost_note}}' => 'Preis- und Schätzhinweis für Auftrag oder Kostenvoranschlag', '{{order.price_terms}}' => 'Hinweis zu Schätzbeträgen (ca.) und Gebühren nach Bescheid mit Abweichungsschwelle', '{{order.tax_heading}}' => 'Überschrift der Umsatzsteuerübersicht',
			'{{order.taxable_net_label}}' => 'Bezeichnung steuerpflichtiges Netto', '{{order.total_vat_label}}' => 'Bezeichnung Umsatzsteuer', '{{order.pass_through_label}}' => 'Bezeichnung durchlaufende Posten', '{{order.total_gross_label}}' => 'Bezeichnung Gesamtbetrag',
			'{{order.taxable_net}}' => 'Umsatzsteuerliches Entgelt netto', '{{order.pass_through_total}}' => 'Summe echter durchlaufender Posten',
			'{{service.group_heading}}' => 'Überschrift des Rechnungsblocks', '{{service.group_subtotal}}' => 'Bezeichnung der Blockzwischensumme', '{{service.group_subtotal_amount}}' => 'Blockzwischensumme',
			'{{tax.rate}}' => 'Umsatzsteuersatz der Steuergruppe', '{{tax.net}}' => 'Steuerpflichtiges Netto der Steuergruppe', '{{tax.vat}}' => 'Umsatzsteuer der Steuergruppe',
			'{{case.date_of_death|date:DD.MM.YYYY}}' => 'Beispiel: Datum in deutschem Format TT.MM.JJJJ',
			'{{case.date_of_death|date:YYYY-MM-DD}}' => 'Beispiel: Datum im ISO-Format JJJJ-MM-TT',
			'{{recipient.name}}' => 'Name des Empfängers', '{{recipient.address}}' => 'Anschrift des Empfängers',
			'{{advance.application}}' => 'Vorschussantrag Witwe/Witwer (Ja/Nein)', '{{advance.applicant_name}}' => 'Name Antragsteller/in Vorschuss',
			'{{advance.applicant_birth_date}}' => 'Geburtsdatum Antragsteller/in Vorschuss', '{{advance.applicant_address}}' => 'Anschrift Antragsteller/in Vorschuss',
			'{{advance.applicant_pension_number}}' => 'Renten-/Versicherungsnummer Antragsteller/in',
			'{{advance.application_mark}}' => 'Ankreuzfeld Vorschussantrag (☒/☐)', '{{advance.applicant_name_address}}' => 'Name und Anschrift Antragsteller/in Vorschuss',
			// 0.75.2: verständliche Bezeichnungen für bisher nur technisch benannte Felder
			'{{anzeigende_anschrift}}' => 'Anschrift der anzeigenden Person (Sterbefallanzeige)',
			'{{anzeigende_person}}' => 'Anzeigende Person (Sterbefallanzeige)',
			'{{auftrag_telefon}}' => 'Telefon der Auftraggeberin / des Auftraggebers',
			'{{branch.account_holder}}' => 'Kontoinhaber der Niederlassung',
			'{{branch.address}}' => 'Anschrift der Niederlassung',
			'{{branch.bic}}' => 'BIC der Niederlassung',
			'{{branch.iban}}' => 'IBAN der Niederlassung',
			'{{case.branch_city}}' => 'Ort der Niederlassung',
			'{{case.branch_federal_state}}' => 'Bundesland der Niederlassung (Länderprofil, leer wenn keines gewählt)',
			// 0.92.15: Krematorium/Friedhof aus den Nextcloud-Kontakten, Termine des Falls je Terminart
			// 0.92.18: Nachweis der Geburt, Anzeigender, Partner je Familienstand
			'{{case.birth_register}}' => 'Geburtsregisternummer, z. B. „G 1234/1958“',
			'{{case.birth_register_reference}}' => 'Nachweis der Geburt, z. B. „Standesamt Bremen-Mitte, G 1234/1958“ oder „Beurkundung nicht nachweisbar“',
			'{{case.birth_registration_label}}' => 'Art des Geburtsnachweises (Standesamt in Deutschland, Ausland, nicht nachweisbar, eidesstattliche Versicherung)',
			'{{case.death_reporter}}' => 'Anzeigender der Sterbefallanzeige (Name bzw. Dienststelle)',
			'{{case.death_reporter_address}}' => 'Anschrift des Anzeigenden',
			'{{case.death_reporter_type_label}}' => 'Art des Anzeigenden (Bestattungsunternehmen, Polizei, Einrichtung, andere)',
			'{{case.partner_label}}' => 'Bezeichnung des Partners je Familienstand (Ehepartner/in, Lebenspartner/in …)',
			// 0.92.23: Unterlagen je Familienstand (Customizing → Erforderliche Unterlagen)
			'{{case.documents_missing_list}}' => 'Noch fehlende Unterlagen je Familienstand, je Zeile „☐ Unterlage“ (Vorlage „Benötigte Unterlagen“)',
			'{{case.documents_required_list}}' => 'Alle erforderlichen Unterlagen je Familienstand, je Zeile „☐ Unterlage“',
			'{{urkunden_international}}' => 'Anzahl internationaler Sterbeurkunden (gebührenpflichtig)',
			// 0.92.24: Transportauftrag am Termin (Vorlage „Transportauftrag“)
			'{{transport.title}}' => 'Bezeichnung des Termins', '{{transport.kind}}' => 'Art des Transports (z. B. Überführung)',
			'{{transport.kind_code}}' => 'Transportart-Schlüssel (VERSTORBENE, URNE, WAREN)', '{{transport.kind_label}}' => 'Transportart (Verstorbene, Urne, Waren und Ausstattung)',
			'{{transport.date}}' => 'Datum des Transports', '{{transport.time}}' => 'Beginn des Transports', '{{transport.end_time}}' => 'Ende (geplant)',
			'{{transport.from}}' => 'Abholort', '{{transport.to}}' => 'Zielort', '{{transport.from_contact}}' => 'Ansprechpartner am Abholort',
			'{{transport.to_contact}}' => 'Ansprechpartner am Zielort', '{{transport.goods}}' => 'Was wird transportiert',
			'{{transport.urn_number}}' => 'Einäscherungs-/Urnennummer',
			'{{transport.documents}}' => 'Mitzunehmende Unterlagen', '{{transport.notes}}' => 'Hinweise (Zugang, Etage, Trage …)',
			'{{transport.distance_km}}' => 'Entfernung in km', '{{transport.vehicle}}' => 'Fahrzeug bzw. Ressourcen des Termins',
			'{{transport.staff}}' => 'Fahrer/Mitarbeitende des Termins', '{{transport.external}}' => 'Externe Beteiligte des Termins',
			'{{transport.wish}}' => 'Wunsch zur Abholung laut Erfassung',
			'{{case.crematorium}}' => 'Krematorium (Name aus den Nextcloud-Kontakten)',
			'{{case.crematorium_address}}' => 'Anschrift des Krematoriums (aus den Nextcloud-Kontakten)',
			'{{case.cemetery_address}}' => 'Anschrift des Friedhofs (aus den Nextcloud-Kontakten)',
			'{{schedule.beisetzung.date}}' => 'Datum des Termins „Beisetzung“ (nächster, sonst letzter, nicht abgesagt)',
			'{{schedule.beisetzung.time}}' => 'Uhrzeit des Termins „Beisetzung“',
			'{{schedule.beisetzung.location}}' => 'Ort des Termins „Beisetzung“',
			'{{schedule.einaescherung.date}}' => 'Datum des Termins „Einäscherung“',
			'{{schedule.einaescherung.time}}' => 'Uhrzeit des Termins „Einäscherung“',
			'{{schedule.einaescherung.location}}' => 'Ort des Termins „Einäscherung“',
			'{{schedule.trauerfeier.date}}' => 'Datum der (ersten) Trauerfeier',
			'{{schedule.trauerfeier.time}}' => 'Uhrzeit der Trauerfeier',
			'{{schedule.trauerfeier.location}}' => 'Ort der Trauerfeier',
			'{{case.branch_email}}' => 'E-Mail der Niederlassung',
			'{{case.branch_phone}}' => 'Telefon der Niederlassung',
			'{{case.branch_postal_city}}' => 'PLZ und Ort der Niederlassung',
			'{{case.branch_street}}' => 'Straße der Niederlassung',
			'{{case.cemetery}}' => 'Friedhof (wie Friedhof aus Nextcloud-Kontakten)',
			'{{case.current_date}}' => 'Heutiges Datum (TT.MM.JJJJ)',
			'{{case.id}}' => 'Fallnummer (wie case.number)',
			'{{case.invoice_has_prior}}' => 'Frühere Teilrechnungen vorhanden (1 = ja)',
			'{{case.number}}' => 'Fallnummer',
			'{{case.notes}}' => 'Notizen zum Fall: Gesprächsnotizen und angeheftete Notizen (mit Datum, eine Zeile)',
			'{{case.order_client_email}}' => 'E-Mail Auftraggeber/in',
			'{{case.order_client_first_name}}' => 'Vorname Auftraggeber/in',
			'{{case.order_client_mobile}}' => 'Mobilnummer Auftraggeber/in',
			'{{case.order_client_name}}' => 'Nachname Auftraggeber/in',
			'{{case.order_client_phone}}' => 'Telefon Auftraggeber/in',
			'{{case.order_client_postal_city}}' => 'PLZ / Ort Auftraggeber/in',
			'{{case.order_client_relation}}' => 'Beziehung Auftraggeber/in zur verstorbenen Person',
			'{{case.order_client_street}}' => 'Straße Auftraggeber/in',
			'{{case.pension_number}}' => 'Postrentennummer (Abmeldung)',
			'{{case.pension_number_2}}' => 'Weitere Postrentennummer (Abmeldung)',
			'{{case.religion}}' => 'Religion',
			'{{client.name}}' => 'Vor- und Nachname Auftraggeber/in',
			'{{deposit.amount}}' => 'Vereinbarte Anzahlung',
			'{{ehe_register_hinweis}}' => 'Hinweis zum Eheregister',
			'{{eingang_am}}' => 'Eingangsvermerk (leer, zum Ausfüllen)',
			'{{geburtsregister_hinweis}}' => 'Hinweis zum Geburtsregister',
			'{{invoice.amount}}' => 'Rechnungsbetrag brutto',
			'{{invoice.due_date}}' => 'Fälligkeit der Rechnung',
			'{{invoice.number}}' => 'Rechnungsnummer',
			'{{lebenspartnerschaft_register_hinweis}}' => 'Hinweis zum Lebenspartnerschaftsregister',
			'{{minderjaehrige_kinder}}' => 'Anzahl minderjähriger Kinder',
			'{{nachweise}}' => 'Vorgelegte Nachweise / Urkunden',
			'{{order.certificate_free_count}}' => 'Anzahl gebührenfreie Sterbeurkunden',
			// 0.88.0: Bestattungsauftrag und Vollmacht, Widerrufsbelehrung
			'{{order.client_address}}' => 'Anschrift Auftraggeber/in (Straße, PLZ Ort)',
			'{{order.client_phone_line}}' => 'Telefon / Mobil Auftraggeber/in',
			'{{order.contractor_contact}}' => 'Telefon und E-Mail des Bestattungsunternehmens (Niederlassung)',
			'{{order.contractor_legal}}' => 'USt-IdNr., Register und Vertretung des Bestattungsunternehmens',
			'{{order.scope_transfer}}' => 'Kästchen: Überführung/Versorgung beauftragt (☒/☐)',
			'{{order.scope_ceremony}}' => 'Kästchen: Trauerfeier/Bestattung organisieren (☒/☐)',
			'{{order.scope_formalities}}' => 'Kästchen: Abmeldungen/Behördengänge (☒/☐)',
			'{{order.payment_terms}}' => 'Zahlungsweise und Zahlungsziel/Abschläge',
			'{{order.special_terms}}' => 'Besondere Abreden / Kostenobergrenze',
			'{{order.poa_registry}}' => 'Vollmacht: Standesamt, Friedhofsverwaltung (☒)',
			'{{order.poa_crematorium}}' => 'Vollmacht: Krematorium, Überführung (☒ bei Feuerbestattung)',
			'{{order.poa_ceremony}}' => 'Vollmacht: Kirche, Redner/in, Trauerhalle (☒ bei Trauerfeier)',
			'{{order.poa_deregistration}}' => 'Vollmacht: Abmeldungen bei Kassen, Versicherungen, Vertragspartnern (☒/☐)',
			'{{order.poa_other}}' => 'Vollmacht: weitere Stellen (☒ wenn angegeben)',
			'{{order.poa_other_text}}' => 'Vollmacht: weitere Stellen (Text)',
			'{{order.contract_conclusion}}' => 'Ort des Vertragsschlusses (Geschäftsräume, außerhalb, Fernabsatz)',
			'{{order.withdrawal_note}}' => 'Hinweis zum Widerrufsrecht je nach Vertragsschluss',
			'{{order.withdrawal_request_box}}' => 'Kästchen zur Erklärung „Beginn vor Ablauf der Widerrufsfrist“ (nur bei Widerrufsrecht)',
			'{{order.withdrawal_request}}' => 'Erklärung „Beginn vor Ablauf der Widerrufsfrist“ (nur bei Widerrufsrecht)',
			'{{order.withdrawal_ack_box}}' => 'Kästchen zur Kenntnisnahme Wertersatz/Erlöschen (nur bei Widerrufsrecht)',
			'{{order.withdrawal_ack}}' => 'Kenntnisnahme Wertersatz und Erlöschen des Widerrufsrechts (nur bei Widerrufsrecht)',
			'{{order.digital_signature_line}}' => 'Vermerk zur Unterschrift am Tablet (Uhrzeit, Prüfwert) bzw. digitale Bestätigung, sonst leer',
			'{{order.client_signature}}' => 'Unterschriftsbild bei der Unterschrift am Tablet (eigener Absatz über der Linie)',
			'{{order.signed_place_date}}' => 'Ort und Datum der Unterschrift am Tablet',
			'{{order.contractor_place_date}}' => 'Ort und Datum der Annahme durch das Bestattungsunternehmen (Unterschrift am Tablet)',
			'{{order.contractor_acceptance}}' => 'Annahme durch das Bestattungsunternehmen (angemeldete Person, Unterschrift am Tablet)',
			'{{order.withdrawal_enclosure}}' => 'Zusatz „sowie der Widerrufsbelehrung …“ (nur bei Widerrufsrecht)',
			'{{order.client_phone}}' => 'Telefon Auftraggeber/in',
			'{{order.confirmation_text}}' => 'Bestätigungstext (Kostenvoranschlag bzw. Auftrag)',
			'{{order.document_title}}' => 'Dokumenttitel (Kostenvoranschlag / Bestattungsauftrag)',
			'{{order.invoice_recipient_address}}' => 'Anschrift Rechnungsempfänger/in',
			'{{order.kva_date}}' => 'Datum des Kostenvoranschlags',
			'{{order.kva_number}}' => 'Nummer des Kostenvoranschlags',
			'{{order.order_client_email}}' => 'E-Mail Auftraggeber/in',
			'{{order.order_client_mobile}}' => 'Mobilnummer Auftraggeber/in',
			'{{order.order_client_name}}' => 'Name Auftraggeber/in',
			'{{order.order_client_phone}}' => 'Telefon Auftraggeber/in',
			'{{order.order_client_relation}}' => 'Beziehung Auftraggeber/in',
			'{{order.order_signature_date}}' => 'Datum der Unterschrift',
			'{{order.order_signature_name}}' => 'Name der unterschreibenden Person',
			'{{order.status}}' => 'Auftragsstatus',
			'{{order.urkunden_gebuehrenpflichtig}}' => 'Anzahl gebührenpflichtige Sterbeurkunden',
			'{{order.urkunden_international}}' => 'Anzahl internationaler Sterbeurkunden (gebührenpflichtig)',
			'{{order.workflow_detail}}' => 'Gültig bis (Kostenvoranschlag) bzw. Beauftragungsart (Auftrag)',
			'{{ort_datum}}' => 'Ort und Datum (Niederlassung, heute)',
			'{{pruefvermerk}}' => 'Prüfvermerk (leer, zum Ausfüllen)',
			'{{religion}}' => 'Religion',
			'{{source.title}}' => 'Titel des auslösenden Eintrags (Abläufe)',
			'{{sterberegister_nr}}' => 'Sterberegisternummer',
			'{{todesort_anschrift}}' => 'Anschrift des Sterbeorts',
			'{{urkunden_gebuehrenfrei}}' => 'Anzahl gebührenfreie Sterbeurkunden',
			'{{urkunden_gebuehrenpflichtig}}' => 'Anzahl gebührenpflichtige Sterbeurkunden',
		];
		$placeholders = array_values(array_unique(array_merge($placeholders, array_keys($special))));
		sort($placeholders, SORT_NATURAL | SORT_FLAG_CASE);
		$result = array_map(function (string $placeholder) use ($labels, $special): array {
			$key = trim($placeholder, '{}');
			$source = str_starts_with($key, 'schedule.') ? 'Termin des Falls je Terminart' : (str_starts_with($key, 'case.') ? 'Fallstammdaten / berechnete Falldaten' : (str_starts_with($key, 'funeral_event.') ? 'Verknüpfter Trauerfeier-Termin' : (str_starts_with($key, 'service.') ? 'Leistungsposition' : (str_starts_with($key, 'order.') ? 'Auftrag / KVA' : (str_starts_with($key, 'recipient.') ? 'Empfänger der Abmeldung' : (str_starts_with($key, 'advance.') ? 'Rentenservice / Vorschussantrag' : (str_starts_with($key, 'source.') ? 'Workflow-Ausgangseintrag' : (str_starts_with($key, 'transport.') ? 'Transportauftrag des Termins' : 'Berechnetes Feld'))))))));
			$name = $labels[$placeholder] ?? $special[$placeholder] ?? ucfirst(str_replace(['case.', 'order.', 'service.', '_', '.'], ['', '', '', ' ', ' – '], $key));
			return ['placeholder' => $placeholder, 'name' => $name, 'source' => $source];
		}, $placeholders);
		// 0.76.0: Marker-Platzhalter (ein Eintrag je Marker, auch für inaktive).
		if ($this->labels !== null) {
			$known = array_column($result, 'placeholder');
			foreach ($this->labels->placeholderCatalog() as $entry) {
				if (!in_array($entry['placeholder'], $known, true)) {
					$result[] = $entry;
				}
			}
		}
		// 0.89.3: Ankreuzfelder im Auftrag (Customizing), je Feld {{order.choice.SCHLÜSSEL}} bzw. der bisherige Platzhalter.
		if ($this->orderChoices !== null) {
			$known = array_column($result, 'placeholder');
			$index = array_flip($known);
			foreach ($this->orderChoices->placeholderCatalog() as $entry) {
				if (isset($index[$entry['placeholder']])) {
					$result[$index[$entry['placeholder']]] = $entry;
					continue;
				}
				$result[] = $entry;
			}
		}
		return $result;
	}

	/** 0.77.1: frühere Platzhalternamen, die Vorlagen weiter verwenden dürfen (nicht im Feldkatalog). @return list<string> */
	public function legacyPlaceholders(): array {
		return $this->labels !== null ? $this->labels->legacyPlaceholders() : [];
	}

	public function csv(): string {
		$stream = fopen('php://temp', 'w+');
		fputcsv($stream, ['Platzhalter', 'Sprechender Klarname', 'Datenquelle'], ';');
		foreach ($this->fields() as $field) {
			fputcsv($stream, [$field['placeholder'], $field['name'], $field['source']], ';');
		}
		rewind($stream);
		return "\xEF\xBB\xBF" . (string)stream_get_contents($stream);
	}
}

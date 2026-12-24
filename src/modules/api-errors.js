/** 0.93.5: Verständliche Meldungen bei Verbindungsabbruch, abgelaufener Anmeldung und veraltetem Sicherheitsschlüssel. */
export const OFFLINE_MESSAGE = 'Keine Verbindung zum Server. Ihre Eingaben bleiben stehen – bitte die Verbindung prüfen und erneut versuchen.'
export const SESSION_MESSAGE = 'Ihre Anmeldung ist abgelaufen. Bitte in einem neuen Browser-Tab bei Nextcloud anmelden und hier erneut versuchen – Ihre Eingaben bleiben stehen.'

/** Fehler von fetch() selbst (kein HTTP-Status): Verbindung getrennt, Server nicht erreichbar. */
export function connectionError(error) {
	if (error?.name === 'AbortError') return error
	return Object.assign(new Error(OFFLINE_MESSAGE), { status: 0, cause: error })
}

/** Meldung zu einer fehlgeschlagenen Antwort; eigene Meldungen der App bleiben unverändert. */
export function responseMessage(status, message = '') {
	if (status === 401) return SESSION_MESSAGE
	return message || 'Die Anfrage konnte nicht verarbeitet werden.'
}

/** Nach einer erneuten Anmeldung passt der Sicherheitsschlüssel der offenen Seite nicht mehr (HTTP 412). */
export function isStaleToken(status, message = '') {
	return status === 412 && /csrf/i.test(String(message))
}

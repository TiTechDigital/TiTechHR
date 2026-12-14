"""Lingua dell'interfaccia: inglese di base, italiano o albanese in base al browser.

Regola per ogni richiesta:
1. se l'utente ha scelto una lingua nel suo profilo, vale quella;
2. altrimenti si usa la lingua preferita dal browser, se è italiano (it) o albanese (sq);
3. in tutti gli altri casi, inglese.

Gli ospiti (pagina di accesso) sono già gestiti da Frappe con l'intestazione Accept-Language
e il cookie della lingua scelta; qui si copre l'utente già entrato che non ha una lingua nel profilo.
"""

import frappe

SUPPORTED = ("it", "sq", "en")


def set_language_from_browser():
	if not frappe.request or frappe.session.user == "Guest":
		return
	if frappe.form_dict.get("_lang"):
		return
	if frappe.get_cached_value("User", frappe.session.user, "language"):
		return
	best = frappe.request.accept_languages.best_match(SUPPORTED)
	frappe.local.lang = best or "en"


def enable_languages():
	"""Rende selezionabili inglese, italiano e albanese; la lingua di sistema resta l'inglese."""
	for code in SUPPORTED:
		if frappe.db.exists("Language", code):
			frappe.db.set_value("Language", code, "enabled", 1, update_modified=False)

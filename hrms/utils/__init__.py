from collections.abc import Generator

import requests

import frappe
from frappe.rate_limiter import rate_limit
from frappe.utils import add_days, date_diff

country_info = {}


@frappe.whitelist(allow_guest=True, methods=["GET", "POST"])  # nosemgrep: guest-whitelisted-method
@rate_limit(limit=60, seconds=60)
def get_country(fields: list | None = None) -> dict:
	global country_info
	ip = frappe.local.request_ip

	if ip not in country_info:
		fields = ["countryCode", "country", "regionName", "city"]
		res = requests.get(
			"https://pro.ip-api.com/json/{ip}?key={key}&fields={fields}".format(
				ip=ip, key=frappe.conf.get("ip-api-key"), fields=",".join(fields)
			)
		)

		try:
			country_info[ip] = res.json()

		except Exception:
			country_info[ip] = {}

	return country_info[ip]


def get_date_range(start_date: str, end_date: str) -> list[str]:
	"""returns list of dates between start and end dates"""
	no_of_days = date_diff(end_date, start_date) + 1
	return [add_days(start_date, i) for i in range(no_of_days)]


def generate_date_range(start_date: str, end_date: str, reverse: bool = False) -> Generator[str, None, None]:
	no_of_days = date_diff(end_date, start_date) + 1

	date_field = end_date if reverse else start_date
	direction = -1 if reverse else 1

	for n in range(no_of_days):
		yield add_days(date_field, direction * n)


def get_employee_email(employee_id: str) -> str | None:
	"""Indirizzo email del dipendente: preferito, poi quello dell'utente, poi aziendale e personale.

	Su alcuni siti i nomi utente sono codici casuali e non indirizzi: `user_id` allora non è una email e
	va tradotto con l'email dell'utente, altrimenti la richiesta di ferie (e altri documenti) non si salva.
	"""
	employee_emails = frappe.db.get_value(
		"Employee",
		employee_id,
		["prefered_email", "user_id", "company_email", "personal_email"],
		as_dict=True,
	)
	if not employee_emails:
		return None

	def valid(value):
		return value if value and "@" in value else None

	user_email = None
	if employee_emails.user_id:
		user_email = valid(employee_emails.user_id) or valid(frappe.db.get_value("User", employee_emails.user_id, "email"))

	return (
		valid(employee_emails.prefered_email)
		or user_email
		or valid(employee_emails.company_email)
		or valid(employee_emails.personal_email)
	)

	return (
		employee_emails.prefered_email
		or employee_emails.user_id
		or employee_emails.company_email
		or employee_emails.personal_email
	)


def only_hr_in_apps_screen(bootinfo):
	"""cloudhr shows only TiTech HR. The app menu with the other tiles lives on cloud.titechdigital.it.

	Active only when the site has `titech_hr_only` in site_config, so other installs are unchanged."""
	if not frappe.conf.get("titech_hr_only"):
		return
	app_data = bootinfo.get("app_data")
	if app_data:
		app_data[:] = [a for a in app_data if a.get("app_name") == "hrms"]


def extend_bootinfo(bootinfo):
	bootinfo.hr_only_setup = bool(frappe.conf.sk_hrms)

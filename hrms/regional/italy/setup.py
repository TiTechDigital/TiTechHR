"""Impostazione dell'Italia: campi del dipendente e della busta, componenti di retribuzione."""

import frappe
from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

from hrms.setup import delete_custom_fields

COMPONENTS = [
	# (nome, abbr, tipo, imponibile)
	("Retribuzione base", "RB", "Earning"),
	("Tredicesima", "T13", "Earning"),
	("Quattordicesima", "T14", "Earning"),
	("Bonus cuneo fiscale (somma esente)", "CUN", "Earning"),
	("INPS lavoratore", "INPSL", "Deduction"),
	("IRPEF", "IRPEF", "Deduction"),
	("Addizionali regionale e comunale", "ADDIZ", "Deduction"),
	("INPS azienda", "INPSA", "Employer Contribution"),
	("Altri contributi azienda", "ALTRA", "Employer Contribution"),
	("INAIL", "INAIL", "Employer Contribution"),
	("TFR (accantonamento)", "TFR", "Employer Contribution"),
	("Trattamento integrativo", "TINT", "Earning"),
	("Straordinario", "STRAO", "Earning"),
	("Trasferta esente", "TRESE", "Earning"),
	("Trasferta (parte imponibile)", "TRIMP", "Earning"),
	("Indennità INPS/INAIL anticipata", "INDEN", "Earning"),
	("Integrazione assenze a carico azienda", "INTEG", "Earning"),
	("Trattenuta assenze (malattia, maternità, infortunio)", "TRATT", "Deduction"),
	("Recupero bonus e trattamento integrativo", "RECUP", "Deduction"),
]
# Componenti che non sono soggetti a INPS e IRPEF (solo nel netto)
EXEMPT_COMPONENTS = ("Bonus cuneo fiscale (somma esente)", "Trattamento integrativo", "Trasferta esente")


def setup():
	make_custom_fields()
	make_components()
	make_ccnl_profiles()
	make_leave_types()
	make_holiday_lists()
	assign_holiday_lists()
	make_print_format()
	frappe.get_single("Italy Payroll Settings").save(ignore_permissions=True)


def after_migrate():
	"""Dopo ogni aggiornamento: crea i componenti nuovi sui siti che usano già le paghe Italia (non tocca quelli esistenti)."""
	if frappe.db.exists("DocType", "Italy Payroll Settings") and frappe.db.exists("Salary Component", "Retribuzione base"):
		# i campi nuovi non nascono da soli sui siti già installati: si creano (o aggiornano) a ogni migrazione
		make_ccnl_profiles()
		make_custom_fields(update=True)
		make_components()
		make_leave_types()
		assign_holiday_lists()
		if not frappe.db.exists("Print Format", "Libro Unico Italia"):
			_print_format("Libro Unico Italia", LUL_HTML)


def uninstall():
	delete_custom_fields(get_custom_fields())


# campi personalizzati che cambiano tipo tra una versione e l'altra: Frappe non permette di cambiare il tipo di un campo esistente, quindi si cancella
# il vecchio e si ricrea (solo se il tipo è diverso; i valori già scritti in un campo cambiato di tipo non si conservano)
FIELD_TYPE_CHANGES = (("Company", "it_ccnl_profilo", "Link"),)


def drop_changed_fields():
	for dt, fieldname, new_type in FIELD_TYPE_CHANGES:
		row = frappe.db.get_value("Custom Field", {"dt": dt, "fieldname": fieldname}, ["name", "fieldtype"])
		if row and row[1] != new_type:
			frappe.delete_doc("Custom Field", row[0], force=True, ignore_permissions=True)
			frappe.clear_cache(doctype=dt)


def make_custom_fields(update=True):
	drop_changed_fields()
	create_custom_fields(get_custom_fields(), update=update)


def get_custom_fields():
	return {
		"Employee": [
			{"fieldname": "it_section", "fieldtype": "Section Break", "label": "Italy payroll", "insert_after": "bank_ac_no", "collapsible": 1},
			{"fieldname": "it_codice_fiscale", "fieldtype": "Data", "label": "Tax code (codice fiscale)", "insert_after": "it_section"},
			{"fieldname": "it_mensilita", "fieldtype": "Select", "label": "Salaries per year", "options": "12\n13\n14", "default": "13", "insert_after": "it_codice_fiscale"},
			{"fieldname": "it_tempo_determinato", "fieldtype": "Check", "label": "Fixed-term contract", "insert_after": "it_mensilita"},
			{"fieldname": "it_cb", "fieldtype": "Column Break", "insert_after": "it_tempo_determinato"},
			{"fieldname": "it_addizionali_pct", "fieldtype": "Float", "label": "Regional + municipal surcharge (%)", "insert_after": "it_cb", "description": "Sum of the two rates of the region and municipality of residence"},
			{"fieldname": "it_altre_detrazioni", "fieldtype": "Currency", "label": "Other annual tax credits (€)", "insert_after": "it_addizionali_pct", "description": "Family dependants and other credits declared by the employee"},
			{"fieldname": "it_addizionale_regionale_pct", "fieldtype": "Float", "label": "Regional surcharge (%)", "insert_after": "it_altre_detrazioni", "description": "Rate of the region. With the municipal rate it replaces the sum above."},
			{"fieldname": "it_addizionale_comunale_pct", "fieldtype": "Float", "label": "Municipal surcharge (%)", "insert_after": "it_addizionale_regionale_pct", "description": "Rate of the municipality. Needed for the advance (acconto)."},
			{"fieldname": "it_addizionale_comunale_pct_prec", "fieldtype": "Float", "label": "Municipal surcharge, last year (%)", "insert_after": "it_addizionale_comunale_pct", "description": "Rate of the previous year: the advance is computed with it."},
			{"fieldname": "it_fam_cb", "fieldtype": "Column Break", "insert_after": "it_addizionale_comunale_pct_prec"},
			{"fieldname": "it_coniuge_a_carico", "fieldtype": "Check", "label": "Spouse dependent", "insert_after": "it_fam_cb"},
			{"fieldname": "it_figli_21_a_carico", "fieldtype": "Int", "label": "Dependent children aged 21 to 29 (or 30 and over with disability)", "insert_after": "it_coniuge_a_carico", "description": "Children under 21 are covered by the single allowance (assegno unico)."},
			{"fieldname": "it_figli_totali_a_carico", "fieldtype": "Int", "label": "All dependent children (any age)", "insert_after": "it_figli_21_a_carico", "description": "Only for the income threshold of the credit: it rises by 15,000 € for every child after the first."},
			{"fieldname": "it_quota_figli_pct", "fieldtype": "Float", "label": "Share of the children credit (%)", "default": "50", "insert_after": "it_figli_totali_a_carico", "description": "50 by law between the parents; 100 by agreement or if the other parent has no right."},
			{"fieldname": "it_altri_familiari_a_carico", "fieldtype": "Int", "label": "Other dependants", "insert_after": "it_quota_figli_pct"},
			{"fieldname": "it_qualifica", "fieldtype": "Select", "label": "Worker category", "options": "White-collar worker (impiegato)\nBlue-collar worker (operaio)", "default": "White-collar worker (impiegato)", "insert_after": "it_tempo_determinato", "description": "Sick, maternity and injury days are calculated automatically only for white-collar workers."},
			{"fieldname": "it_comune_nascita", "fieldtype": "Data", "label": "Place of birth (municipality or country)", "insert_after": "it_codice_fiscale", "description": "For the annual tax certificate (CU)."},
			{"fieldname": "it_provincia_nascita", "fieldtype": "Data", "label": "Province of birth (two letters, EE if abroad)", "insert_after": "it_comune_nascita"},
			{"fieldname": "it_codice_regione", "fieldtype": "Data", "label": "Region code for the F24 (regional surcharge)", "insert_after": "it_addizionale_regionale_pct", "description": "Four-digit code of the region of tax residence, from the F24 tables of the Agenzia delle Entrate."},
			{"fieldname": "it_codice_comune", "fieldtype": "Data", "label": "Municipality code for the F24 (cadastral code)", "insert_after": "it_addizionale_comunale_pct", "description": "Cadastral code of the municipality of tax residence (for example F952)."},
			{"fieldname": "it_part_time_tipo", "fieldtype": "Select", "label": "Part-time type", "options": "\nHorizontal\nVertical\nMixed", "insert_after": "it_tempo_determinato", "description": "Empty = full time. For UniEmens."},
			{"fieldname": "it_part_time_pct", "fieldtype": "Float", "label": "Part-time percentage (%)", "insert_after": "it_part_time_tipo", "description": "Contract percentage compared with the full-time worker, for UniEmens (for example 50)."},
			{"fieldname": "it_orario_settimanale", "fieldtype": "Float", "label": "Weekly contract hours (full-time equivalent)", "default": "40", "insert_after": "it_part_time_pct", "description": "For UniEmens: for part-time workers the hours of the full-time worker."},
			{"fieldname": "it_tfr_31_12", "fieldtype": "Currency", "label": "Severance pay (TFR) accrued at 31 December of last year (€)", "insert_after": "it_orario_settimanale", "description": "Revalued, kept in the company. UniEmens of February."},
			{"fieldname": "it_part_time_verticale", "fieldtype": "Check", "label": "Vertical or mixed part-time", "insert_after": "it_qualifica", "description": "Changes the daily divisor of the sick and maternity allowances of blue-collar workers to 26 (INPS circular 30/2010)."},
			{"fieldname": "it_imponibile_anno_prec", "fieldtype": "Currency", "label": "Taxable income of the previous year (from the CU) (€)", "insert_after": "it_addizionale_comunale_pct_prec", "description": "Only for people who started this year or come from another employer: base of the municipal surcharge advance when we have no payslips of last year."},
			{"fieldname": "it_quota_altri_pct", "fieldtype": "Float", "label": "Share of the other dependants credit (%)", "default": "100", "insert_after": "it_altri_familiari_a_carico", "description": "The 750 € is split among those who have the right."},
		],
		"Salary Slip": [
			{"fieldname": "it_section", "fieldtype": "Section Break", "label": "Italy payroll", "insert_after": "net_pay", "collapsible": 1},
			{"fieldname": "it_imponibile_fiscale", "fieldtype": "Currency", "label": "Monthly taxable income", "read_only": 1, "no_copy": 1, "insert_after": "it_section"},
			{"fieldname": "it_irpef_trattenuta", "fieldtype": "Currency", "label": "Income tax (IRPEF) withheld", "read_only": 1, "no_copy": 1, "insert_after": "it_imponibile_fiscale"},
			{"fieldname": "it_giorni", "fieldtype": "Float", "label": "Days of the period", "read_only": 1, "no_copy": 1, "insert_after": "it_irpef_trattenuta"},
			{"fieldname": "it_addizionali_anno", "fieldtype": "Currency", "label": "Annual surcharges (balance)", "read_only": 1, "no_copy": 1, "insert_after": "it_giorni"},
			{"fieldname": "it_lordo", "fieldtype": "Currency", "label": "Gross counted for INPS", "read_only": 1, "no_copy": 1, "insert_after": "it_addizionali_anno"},
			{"fieldname": "it_trattamento_integrativo", "fieldtype": "Currency", "label": "Integrative treatment", "read_only": 1, "no_copy": 1, "insert_after": "it_lordo"},
			{"fieldname": "it_acconto_comunale", "fieldtype": "Currency", "label": "Municipal surcharge advance withheld", "read_only": 1, "no_copy": 1, "insert_after": "it_trattamento_integrativo"},
			{"fieldname": "it_addizionali_anno_reg", "fieldtype": "Currency", "label": "Annual regional surcharge (balance)", "read_only": 1, "no_copy": 1, "insert_after": "it_acconto_comunale"},
			{"fieldname": "it_addizionali_anno_com", "fieldtype": "Currency", "label": "Annual municipal surcharge (balance)", "read_only": 1, "no_copy": 1, "insert_after": "it_addizionali_anno_reg"},
			{"fieldname": "it_f24_add_reg", "fieldtype": "Currency", "label": "F24: regional surcharge withheld (3802)", "read_only": 1, "no_copy": 1, "insert_after": "it_addizionali_anno_com"},
			{"fieldname": "it_f24_add_com_saldo", "fieldtype": "Currency", "label": "F24: municipal surcharge balance withheld (3848)", "read_only": 1, "no_copy": 1, "insert_after": "it_f24_add_reg"},
			{"fieldname": "it_f24_add_com_acconto", "fieldtype": "Currency", "label": "F24: municipal surcharge advance withheld (3847)", "read_only": 1, "no_copy": 1, "insert_after": "it_f24_add_com_saldo"},
			{"fieldname": "it_indennita_malattia", "fieldtype": "Currency", "label": "Sickness allowance advanced (INPS, for UniEmens)", "read_only": 1, "no_copy": 1, "insert_after": "it_f24_add_com_acconto"},
			{"fieldname": "it_indennita_maternita", "fieldtype": "Currency", "label": "Maternity allowance advanced (INPS, for UniEmens)", "read_only": 1, "no_copy": 1, "insert_after": "it_indennita_malattia"},
			{"fieldname": "it_bonus", "fieldtype": "Currency", "label": "Tax wedge bonus given (signed)", "read_only": 1, "no_copy": 1, "insert_after": "it_indennita_maternita"},
			{"fieldname": "it_recupero_residuo", "fieldtype": "Currency", "label": "Amount still to be recovered", "read_only": 1, "no_copy": 1, "insert_after": "it_bonus", "description": "Bonus or integrative treatment no longer due: over 60 € it is recovered in 10 instalments."},
			{"fieldname": "it_recupero_rata", "fieldtype": "Currency", "label": "Recovery instalment", "read_only": 1, "no_copy": 1, "insert_after": "it_recupero_residuo"},
			{"fieldname": "it_var_section", "fieldtype": "Section Break", "label": "Italy payroll: overtime, business trips, absences", "insert_after": "it_recupero_rata", "collapsible": 1},
			{"fieldname": "it_ore_straordinario", "fieldtype": "Float", "label": "Overtime hours", "no_copy": 1, "insert_after": "it_var_section", "description": "Paid at the hourly rate × (1 + surcharge). The company needs the CCNL hourly divisor and surcharge."},
			{"fieldname": "it_ore_straordinario_oltre", "fieldtype": "Float", "label": "Overtime hours beyond the weekly threshold", "no_copy": 1, "insert_after": "it_ore_straordinario", "description": "Surcharge from the CCNL profile (for example Terziario: beyond the 48th weekly hour)."},
			{"fieldname": "it_ore_festivo", "fieldtype": "Float", "label": "Holiday or Sunday overtime hours", "no_copy": 1, "insert_after": "it_ore_straordinario_oltre"},
			{"fieldname": "it_ore_notturno", "fieldtype": "Float", "label": "Night overtime hours", "no_copy": 1, "insert_after": "it_ore_festivo"},
			{"fieldname": "it_trasferta_importo", "fieldtype": "Currency", "label": "Flat-rate business trip allowance paid (€)", "no_copy": 1, "insert_after": "it_ore_straordinario", "description": "Split into tax-free part (up to the daily limit) and taxable part."},
			{"fieldname": "it_giorni_trasferta_italia", "fieldtype": "Float", "label": "Business trip days in Italy", "no_copy": 1, "insert_after": "it_trasferta_importo"},
			{"fieldname": "it_giorni_trasferta_estero", "fieldtype": "Float", "label": "Business trip days abroad", "no_copy": 1, "insert_after": "it_giorni_trasferta_italia"},
			{"fieldname": "it_trasferta_rimborsi", "fieldtype": "Select", "label": "Meals or lodging paid separately", "options": "\nMeals or lodging provided\nMeals and lodging provided", "no_copy": 1, "insert_after": "it_giorni_trasferta_estero", "description": "The tax-free limit drops by one third (one of the two) or two thirds (both)."},
			{"fieldname": "it_var_cb", "fieldtype": "Column Break", "insert_after": "it_trasferta_rimborsi"},
			{"fieldname": "it_giorni_malattia", "fieldtype": "Int", "label": "Sick days this month (calendar days)", "no_copy": 1, "insert_after": "it_var_cb"},
			{"fieldname": "it_malattia_evento_n", "fieldtype": "Int", "label": "Illness event of the year (number)", "no_copy": 1, "insert_after": "it_giorni_malattia", "description": "Counts the illness events of the year for the waiting days integration. Filled from the leave requests if empty."},
			{"fieldname": "it_giorni_malattia_prec", "fieldtype": "Int", "label": "Sick days already counted in the same illness", "no_copy": 1, "insert_after": "it_malattia_evento_n", "description": "Needed for the percentage bands and the 180-day limit."},
			{"fieldname": "it_giorni_maternita", "fieldtype": "Int", "label": "Maternity days this month", "no_copy": 1, "insert_after": "it_giorni_malattia_prec"},
			{"fieldname": "it_giorni_maternita_prec", "fieldtype": "Int", "label": "Maternity days already counted", "no_copy": 1, "insert_after": "it_giorni_maternita"},
			{"fieldname": "it_giorni_infortunio", "fieldtype": "Int", "label": "Injury days this month (counting from the day of the accident)", "no_copy": 1, "insert_after": "it_giorni_maternita_prec"},
			{"fieldname": "it_giorni_infortunio_prec", "fieldtype": "Int", "label": "Injury days already counted", "no_copy": 1, "insert_after": "it_giorni_infortunio"},
		],
		"Company": [
			{"fieldname": "it_section", "fieldtype": "Section Break", "label": "Italy payroll", "insert_after": "default_holiday_list", "collapsible": 1},
			{"fieldname": "it_ccnl", "fieldtype": "Data", "label": "Collective agreement (CCNL)", "insert_after": "it_section", "description": "Information for the payroll consultant."},
			{"fieldname": "it_inps_azienda_rate", "fieldtype": "Float", "label": "Employer INPS (%)", "insert_after": "it_ccnl", "description": "Leave empty to use the general rate of the Italy Payroll Settings."},
			{"fieldname": "it_altri_contributi_rate", "fieldtype": "Float", "label": "Other employer contributions (%)", "insert_after": "it_inps_azienda_rate", "description": "Depends on sector and CCNL. Leave empty to use the general rate."},
			{"fieldname": "it_inail_rate", "fieldtype": "Float", "label": "INAIL (%)", "insert_after": "it_altri_contributi_rate", "description": "Depends on the tariff item. Leave empty to use the general rate."},
			{"fieldname": "it_ccnl_profilo", "fieldtype": "Link", "options": "Italy CCNL Profile", "label": "Collective agreement profile (CCNL)", "insert_after": "it_inail_rate", "description": "Hourly divisor, overtime surcharges and integrations of the contract applied by this client. They fill the fields below and the settings only where those are empty."},
			{"fieldname": "it_comune_sede", "fieldtype": "Data", "label": "Municipality of the registered office", "insert_after": "it_cf_mittente", "description": "For the annual tax certificate (CU)."},
			{"fieldname": "it_provincia_sede", "fieldtype": "Data", "label": "Province of the registered office (two letters)", "insert_after": "it_comune_sede"},
			{"fieldname": "it_codice_contratto_inps", "fieldtype": "Data", "label": "INPS contract code (CCNL code for UniEmens)", "insert_after": "it_ccnl_profilo", "description": "From the INPS table of contract codes (or the CNEL code): ask INPS or the consultant."},
			{"fieldname": "it_matricola_inps", "fieldtype": "Data", "label": "INPS employer number (matricola)", "insert_after": "it_ccnl_profilo", "description": "For UniEmens and the INPS section of the F24."},
			{"fieldname": "it_sede_inps", "fieldtype": "Data", "label": "INPS office code (4 digits)", "insert_after": "it_matricola_inps"},
			{"fieldname": "it_cf_mittente", "fieldtype": "Data", "label": "Tax code of the legal representative (sender of UniEmens)", "insert_after": "it_sede_inps"},
			{"fieldname": "it_divisore_orario", "fieldtype": "Float", "label": "Hourly divisor of the CCNL (hours per month)", "insert_after": "it_provincia_sede", "description": "Monthly pay / this number = hourly pay. It comes from the collective agreement: ask the consultant. Needed for overtime."},
			{"fieldname": "it_magg_straordinario", "fieldtype": "Float", "label": "Overtime surcharge of the CCNL (%)", "insert_after": "it_divisore_orario", "description": "Surcharge on the hourly pay for ordinary overtime, from the collective agreement."},
		],
	}


def make_ccnl_profiles():
	"""Profili dei contratti letti da fonti ufficiali (vedi ccnl_profiles.py). Quelli già presenti non si toccano: chi li ha modificati li tiene."""
	from hrms.regional.italy.ccnl_profiles import SEEDS

	if not frappe.db.exists("DocType", "Italy CCNL Profile"):
		return
	for name, values in SEEDS.items():
		if not frappe.db.exists("Italy CCNL Profile", name):
			frappe.get_doc({"doctype": "Italy CCNL Profile", "profile_name": name, **values}).insert(ignore_permissions=True)


def make_components():
	for name, abbr, kind in COMPONENTS:
		if frappe.db.exists("Salary Component", name):
			continue
		doc = frappe.get_doc(
			{
				"doctype": "Salary Component",
				"salary_component": name,
				"salary_component_abbr": abbr,
				"type": kind,
				"depends_on_payment_days": 1 if name == "Retribuzione base" else 0,
				"is_tax_applicable": 1 if kind == "Earning" and name not in EXEMPT_COMPONENTS else 0,
			}
		)
		doc.insert(ignore_permissions=True, ignore_mandatory=True, ignore_if_duplicate=True)


# ---- ferie, permessi e festività -------------------------------------------------------------

# Le quantità annue dipendono dal CCNL e dal contratto individuale: qui si creano solo i tipi,
# l'assegnazione dei giorni/ore si fa con una Leave Policy o con le assegnazioni per dipendente.
LEAVE_TYPES = [
	{"leave_type_name": "Ferie", "include_holiday": 0},
	{"leave_type_name": "Permessi ROL", "include_holiday": 0},
	{"leave_type_name": "Malattia", "include_holiday": 0},
	{"leave_type_name": "Congedo di maternità", "include_holiday": 0},
	{"leave_type_name": "Infortunio sul lavoro", "include_holiday": 0},
	{"leave_type_name": "Congedo di paternità", "include_holiday": 0},
	{"leave_type_name": "Permesso Legge 104", "include_holiday": 0},
	{"leave_type_name": "Permesso non retribuito", "include_holiday": 0, "is_lwp": 1},
]


def make_leave_types():
	for d in LEAVE_TYPES:
		if frappe.db.exists("Leave Type", d["leave_type_name"]):
			continue
		frappe.get_doc({"doctype": "Leave Type", **d}).insert(ignore_permissions=True, ignore_mandatory=True)


def easter(year: int):
	"""Data della Pasqua (algoritmo di Gauss/Meeus per il calendario gregoriano)."""
	import datetime

	a, b, c = year % 19, year // 100, year % 100
	d, e = b // 4, b % 4
	f = (b + 8) // 25
	g = (b - f + 1) // 3
	h = (19 * a + b - d - g + 15) % 30
	i, k = c // 4, c % 4
	l = (32 + 2 * e + 2 * i - h - k) % 7
	m = (a + 11 * h + 22 * l) // 451
	month = (h + l - 7 * m + 114) // 31
	day = ((h + l - 7 * m + 114) % 31) + 1
	return datetime.date(year, month, day)


def italian_holidays(year: int):
	import datetime

	pasquetta = easter(year) + datetime.timedelta(days=1)
	return [
		(datetime.date(year, 1, 1), "Capodanno"),
		(datetime.date(year, 1, 6), "Epifania"),
		(pasquetta, "Lunedì dell'Angelo (Pasquetta)"),
		(datetime.date(year, 4, 25), "Festa della Liberazione"),
		(datetime.date(year, 5, 1), "Festa del Lavoro"),
		(datetime.date(year, 6, 2), "Festa della Repubblica"),
		(datetime.date(year, 8, 15), "Assunzione (Ferragosto)"),
		(datetime.date(year, 11, 1), "Ognissanti"),
		(datetime.date(year, 12, 8), "Immacolata Concezione"),
		(datetime.date(year, 12, 25), "Natale"),
		(datetime.date(year, 12, 26), "Santo Stefano"),
	]


def make_holiday_lists(years=(2026, 2027, 2028)):
	"""Festività nazionali. Il patrono locale non è incluso: si aggiunge per sede."""
	for y in years:
		name = f"Festività Italia {y}"
		if frappe.db.exists("Holiday List", name):
			continue
		doc = frappe.get_doc(
			{
				"doctype": "Holiday List",
				"holiday_list_name": name,
				"from_date": f"{y}-01-01",
				"to_date": f"{y}-12-31",
				"weekly_off": "Sunday",
				"holidays": [{"holiday_date": d, "description": desc} for d, desc in italian_holidays(y)],
			}
		)
		doc.get_weekly_off_dates()
		doc.insert(ignore_permissions=True)


# ---- cedolino ---------------------------------------------------------------------------------

CEDOLINO_HTML = """
<style>
.cd{font-family:Helvetica,Arial,sans-serif;font-size:11.5px;color:#1a1a1a}
.cd h2{margin:0;font-size:16px;letter-spacing:.08em;text-transform:uppercase}
.cd table{width:100%;border-collapse:collapse}
.cd th{font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:#666;text-align:left;border-bottom:1.5px solid #1a1a1a;padding:5px 4px}
.cd td{padding:5px 4px;border-bottom:1px solid #e5e5e5}
.cd .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.cd .tot td{font-weight:bold;border-top:1.5px solid #1a1a1a}
.cd .net td{font-size:15px;font-weight:bold;border-top:2px solid #1a1a1a;border-bottom:none;padding-top:9px}
.cd .meta td{border:none;padding:2px 4px}
.cd .k{color:#666}
.cd .note{margin-top:14px;font-size:10px;color:#666}
</style>
{%- macro m(v) -%}{{ frappe.utils.fmt_money(v or 0, currency=doc.currency) }}{%- endmacro -%}
{%- set emp = frappe.get_doc("Employee", doc.employee) -%}
<div class="cd">
<h2>Cedolino paga</h2>
<div class="k">{{ doc.company }} &middot; periodo {{ frappe.format(doc.start_date, {"fieldtype": "Date"}) }} - {{ frappe.format(doc.end_date, {"fieldtype": "Date"}) }} &middot; n. {{ doc.name }}</div>
<table class="meta" style="margin:12px 0">
<tr><td class="k">Dipendente</td><td><b>{{ doc.employee_name }}</b></td><td class="k">Codice fiscale</td><td>{{ emp.get("it_codice_fiscale") or "-" }}</td></tr>
<tr><td class="k">Matricola</td><td>{{ doc.employee }}</td><td class="k">Mansione</td><td>{{ doc.designation or "-" }}</td></tr>
<tr><td class="k">Data di assunzione</td><td>{{ frappe.format(emp.date_of_joining, {"fieldtype": "Date"}) if emp.date_of_joining else "-" }}</td><td class="k">Mensilit&agrave; annue</td><td>{{ emp.get("it_mensilita") or "-" }}</td></tr>
</table>
<table>
<thead><tr><th>Competenze</th><th class="r">Importo</th></tr></thead>
<tbody>{% for r in doc.earnings %}<tr><td>{{ r.salary_component }}</td><td class="r">{{ m(r.amount) }}</td></tr>{% endfor %}
<tr class="tot"><td>Totale competenze</td><td class="r">{{ m(doc.gross_pay) }}</td></tr></tbody>
</table>
<table style="margin-top:12px">
<thead><tr><th>Trattenute</th><th class="r">Importo</th></tr></thead>
<tbody>{% for r in doc.deductions %}<tr><td>{{ r.salary_component }}</td><td class="r">{{ m(r.amount) }}</td></tr>{% endfor %}
<tr class="tot"><td>Totale trattenute</td><td class="r">{{ m(doc.total_deduction) }}</td></tr></tbody>
</table>
<table style="margin-top:12px"><tbody><tr class="net"><td>NETTO A PAGARE</td><td class="r">{{ m(doc.net_pay) }}</td></tr></tbody></table>
<table style="margin-top:14px">
<thead><tr><th>Dati fiscali e previdenziali</th><th class="r"></th></tr></thead>
<tbody>
<tr><td>Imponibile fiscale del mese</td><td class="r">{{ m(doc.get("it_imponibile_fiscale")) }}</td></tr>
<tr><td>IRPEF trattenuta nel mese</td><td class="r">{{ m(doc.get("it_irpef_trattenuta")) }}</td></tr>
{% for r in doc.employer_contributions %}<tr><td>{{ r.salary_component }} (a carico azienda)</td><td class="r">{{ m(r.amount) }}</td></tr>{% endfor %}
</tbody></table>
<div class="note">Documento di lavoro generato da TiTech HR. Il Libro Unico del Lavoro, il flusso UniEmens, l'F24 e la Certificazione Unica sono predisposti dal consulente del lavoro.</div>
</div>
"""


LUL_HTML = """
<style>
.lu{font-family:Helvetica,Arial,sans-serif;font-size:10.5px;color:#1a1a1a}
.lu h2{margin:0;font-size:14px;letter-spacing:.06em;text-transform:uppercase}
.lu h3{margin:14px 0 4px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;border-bottom:1.5px solid #1a1a1a;padding-bottom:3px}
.lu table{width:100%;border-collapse:collapse}
.lu th{font-size:9px;text-transform:uppercase;color:#666;text-align:left;border-bottom:1px solid #999;padding:3px}
.lu td{padding:3px;border-bottom:1px solid #e5e5e5}
.lu .r{text-align:right;white-space:nowrap}
.lu .k{color:#666}
.lu .f{font-size:9px;color:#666;margin-top:12px}
</style>
{%- macro m(v) -%}{{ frappe.utils.fmt_money(v or 0, currency=doc.currency) }}{%- endmacro -%}
{%- set emp = frappe.get_doc("Employee", doc.employee) -%}
{%- set co = frappe.get_doc("Company", doc.company) -%}
<div class="lu">
<h2>Libro Unico del Lavoro &middot; {{ frappe.utils.formatdate(doc.start_date, "MMMM yyyy") }}</h2>
<div class="k">Registrazione n. {{ doc.name }} &middot; {{ co.company_name }} &middot; C.F./P.IVA {{ co.tax_id or "-" }} &middot; Matricola INPS {{ co.get("it_matricola_inps") or "-" }} &middot; CCNL {{ co.get("it_ccnl_profilo") or co.get("it_ccnl") or "-" }}</div>

<h3>Lavoratore</h3>
<table><tr><td class="k">Cognome e nome</td><td><b>{{ doc.employee_name }}</b></td><td class="k">Codice fiscale</td><td>{{ emp.get("it_codice_fiscale") or "-" }}</td></tr>
<tr><td class="k">Matricola aziendale</td><td>{{ doc.employee }}</td><td class="k">Qualifica</td><td>{{ emp.get("it_qualifica") or "-" }} &middot; {{ doc.designation or "-" }}</td></tr>
<tr><td class="k">Data di assunzione</td><td>{{ frappe.format(emp.date_of_joining, {"fieldtype": "Date"}) if emp.date_of_joining else "-" }}</td><td class="k">Cessazione</td><td>{{ frappe.format(emp.relieving_date, {"fieldtype": "Date"}) if emp.relieving_date else "-" }}</td></tr>
<tr><td class="k">Contratto</td><td>{{ "tempo determinato" if emp.get("it_tempo_determinato") else "tempo indeterminato" }}</td><td class="k">Mensilit&agrave; annue</td><td>{{ emp.get("it_mensilita") or "-" }}</td></tr></table>

<h3>Presenze</h3>
<table><thead><tr><th>Giorni lavorativi del periodo</th><th class="r">Giorni retribuiti</th><th class="r">Assenze non retribuite</th><th class="r">Assenze ingiustificate</th><th class="r">Malattia</th><th class="r">Maternit&agrave;</th><th class="r">Infortunio</th><th class="r">Ore straordinario</th></tr></thead>
<tbody><tr><td>{{ doc.total_working_days }}</td><td class="r">{{ doc.payment_days }}</td><td class="r">{{ doc.leave_without_pay or 0 }}</td><td class="r">{{ doc.absent_days or 0 }}</td>
<td class="r">{{ doc.get("it_giorni_malattia") or 0 }}</td><td class="r">{{ doc.get("it_giorni_maternita") or 0 }}</td><td class="r">{{ doc.get("it_giorni_infortunio") or 0 }}</td>
<td class="r">{{ (doc.get("it_ore_straordinario") or 0) + (doc.get("it_ore_straordinario_oltre") or 0) + (doc.get("it_ore_festivo") or 0) + (doc.get("it_ore_notturno") or 0) }}</td></tr></tbody></table>
<div class="k">Ferie e permessi del mese: vedi le richieste di assenza approvate del dipendente.</div>

<h3>Retribuzione</h3>
<table><thead><tr><th>Competenze</th><th class="r">Importo</th></tr></thead>
<tbody>{% for r in doc.earnings %}<tr><td>{{ r.salary_component }}</td><td class="r">{{ m(r.amount) }}</td></tr>{% endfor %}
<tr><td><b>Totale competenze</b></td><td class="r"><b>{{ m(doc.gross_pay) }}</b></td></tr></tbody></table>
<table style="margin-top:8px"><thead><tr><th>Trattenute</th><th class="r">Importo</th></tr></thead>
<tbody>{% for r in doc.deductions %}<tr><td>{{ r.salary_component }}</td><td class="r">{{ m(r.amount) }}</td></tr>{% endfor %}
<tr><td><b>Totale trattenute</b></td><td class="r"><b>{{ m(doc.total_deduction) }}</b></td></tr></tbody></table>
<table style="margin-top:8px"><tr><td><b>NETTO A PAGARE</b></td><td class="r"><b>{{ m(doc.net_pay) }}</b></td></tr>
<tr><td class="k">Imponibile previdenziale</td><td class="r">{{ m(doc.get("it_lordo")) }}</td></tr>
<tr><td class="k">Imponibile fiscale</td><td class="r">{{ m(doc.get("it_imponibile_fiscale")) }}</td></tr>
{% for r in doc.employer_contributions %}<tr><td class="k">{{ r.salary_component }} (a carico azienda)</td><td class="r">{{ m(r.amount) }}</td></tr>{% endfor %}</table>
<div class="f">Il Libro Unico del Lavoro deve avere numerazione unica e progressiva per azienda, essere conservato per cinque anni e tenuto nel rispetto della normativa (art. 39 D.L. 112/2008, D.M. 9 luglio 2008). La registrazione porta il numero del cedolino; l'azienda verifica la numerazione e l'eventuale autorizzazione INAIL alla tenuta con sistemi informatici. Stampa dal menu Stampa del cedolino confermato, formato «Libro Unico Italia».</div>
</div>
"""


def assign_holiday_lists(company: str | None = None):
	"""Assegna all'azienda le liste "Festività Italia 2026-2028". Senza assegnazione nessun dipendente può chiedere ferie
	("No Holiday List was found for Employee..."). Non duplica quelle già presenti."""
	if not frappe.db.exists("DocType", "Holiday List Assignment"):
		return
	companies = [company] if company else frappe.get_all("Company", filters={"country": "Italy"}, pluck="name")
	submittable = frappe.get_meta("Holiday List Assignment").is_submittable
	for comp in companies:
		for year in (2026, 2027, 2028):
			name = f"Festività Italia {year}"
			if not frappe.db.exists("Holiday List", name):
				continue
			if frappe.db.exists("Holiday List Assignment", {"applicable_for": "Company", "assigned_to": comp, "holiday_list": name, "docstatus": ["<", 2]}):
				continue
			doc = frappe.get_doc({"doctype": "Holiday List Assignment", "applicable_for": "Company", "assigned_to": comp, "holiday_list": name, "from_date": f"{year}-01-01"})
			doc.insert(ignore_permissions=True)
			if submittable:
				doc.submit()


def make_print_format():
	for name, html in (("Cedolino Italia", CEDOLINO_HTML), ("Libro Unico Italia", LUL_HTML)):
		_print_format(name, html)


def _print_format(name: str, html: str):
	if frappe.db.exists("Print Format", name):
		doc = frappe.get_doc("Print Format", name)
		doc.html = html
		doc.save(ignore_permissions=True)
		return
	frappe.get_doc(
		{
			"doctype": "Print Format",
			"name": name,
			"doc_type": "Salary Slip",
			"module": "Payroll",
			"standard": "No",
			"custom_format": 1,
			"print_format_type": "Jinja",
			"html": html,
			"margin_top": 12,
			"margin_bottom": 12,
			"margin_left": 14,
			"margin_right": 14,
		}
	).insert(ignore_permissions=True)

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
]


def setup():
	make_custom_fields()
	make_components()
	frappe.get_single("Italy Payroll Settings").save(ignore_permissions=True)


def uninstall():
	delete_custom_fields(get_custom_fields())


def make_custom_fields(update=True):
	create_custom_fields(get_custom_fields(), update=update)


def get_custom_fields():
	return {
		"Employee": [
			{"fieldname": "it_section", "fieldtype": "Section Break", "label": "Paghe Italia", "insert_after": "bank_ac_no", "collapsible": 1},
			{"fieldname": "it_codice_fiscale", "fieldtype": "Data", "label": "Codice fiscale", "insert_after": "it_section"},
			{"fieldname": "it_mensilita", "fieldtype": "Select", "label": "Mensilità annue", "options": "12\n13\n14", "default": "13", "insert_after": "it_codice_fiscale"},
			{"fieldname": "it_tempo_determinato", "fieldtype": "Check", "label": "Contratto a tempo determinato", "insert_after": "it_mensilita"},
			{"fieldname": "it_cb", "fieldtype": "Column Break", "insert_after": "it_tempo_determinato"},
			{"fieldname": "it_addizionali_pct", "fieldtype": "Float", "label": "Addizionali regionale + comunale (%)", "insert_after": "it_cb", "description": "Somma delle due aliquote del comune e della regione di residenza"},
			{"fieldname": "it_altre_detrazioni", "fieldtype": "Currency", "label": "Altre detrazioni annue (€)", "insert_after": "it_addizionali_pct", "description": "Familiari a carico e altre detrazioni comunicate dal lavoratore"},
		],
		"Salary Slip": [
			{"fieldname": "it_section", "fieldtype": "Section Break", "label": "Paghe Italia", "insert_after": "net_pay", "collapsible": 1},
			{"fieldname": "it_imponibile_fiscale", "fieldtype": "Currency", "label": "Imponibile fiscale del mese", "read_only": 1, "no_copy": 1, "insert_after": "it_section"},
			{"fieldname": "it_irpef_trattenuta", "fieldtype": "Currency", "label": "IRPEF trattenuta", "read_only": 1, "no_copy": 1, "insert_after": "it_imponibile_fiscale"},
			{"fieldname": "it_giorni", "fieldtype": "Float", "label": "Giorni del periodo", "read_only": 1, "no_copy": 1, "insert_after": "it_irpef_trattenuta"},
			{"fieldname": "it_addizionali_anno", "fieldtype": "Currency", "label": "Addizionali dell'anno (saldo)", "read_only": 1, "no_copy": 1, "insert_after": "it_giorni"},
		],
	}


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
				"is_tax_applicable": 1 if kind == "Earning" and "somma esente" not in name else 0,
			}
		)
		doc.insert(ignore_permissions=True, ignore_mandatory=True, ignore_if_duplicate=True)

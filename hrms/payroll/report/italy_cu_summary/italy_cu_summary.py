# Copyright (c) 2026, TiTech Digital. GPL v3.
"""Prospetto annuale per dipendente, da cui il consulente prepara la Certificazione Unica (CU). Non è la CU e non la trasmette."""

import frappe
from frappe import _
from frappe.utils import flt

from hrms.regional.italy import slip as it

COLUMNS = [
	("employee", "Employee", "Link", "Employee", 110),
	("employee_name", "Employee Name", "Data", None, 150),
	("tax_code", "Tax code (codice fiscale)", "Data", None, 150),
	("gross", "Gross pay", "Currency", None, 110),
	("inps", "INPS employee", "Currency", None, 100),
	("taxable", "Taxable income", "Currency", None, 110),
	("irpef", "Income tax (IRPEF) withheld", "Currency", None, 120),
	("reg", "Regional surcharge withheld", "Currency", None, 120),
	("com_saldo", "Municipal surcharge balance withheld", "Currency", None, 130),
	("com_acconto", "Municipal surcharge advance withheld", "Currency", None, 130),
	("bonus", "Tax-wedge bonus paid", "Currency", None, 110),
	("ti", "Integrative treatment paid", "Currency", None, 110),
	("exempt", "Tax-free business trip allowance", "Currency", None, 110),
	("recovered", "Recovered (bonus and integrative treatment)", "Currency", None, 130),
	("tfr", "TFR accrual", "Currency", None, 100),
]


def execute(filters=None):
	filters = filters or {}
	year = int(filters.get("year"))
	columns = [{"fieldname": f, "label": _(l), "fieldtype": t, "options": o, "width": w} for f, l, t, o, w in COLUMNS]
	slips = frappe.get_all(
		"Salary Slip",
		filters={"docstatus": 1, "company": filters.get("company"), "start_date": (">=", f"{year}-01-01"), "end_date": ("<=", f"{year}-12-31")},
		fields=["name", "employee", "employee_name", "gross_pay", "it_imponibile_fiscale", "it_irpef_trattenuta", "it_f24_add_reg", "it_f24_add_com_saldo", "it_f24_add_com_acconto"],
	)
	codes = {r.name: r.get("it_codice_fiscale") for r in frappe.get_all("Employee", fields=["name", "it_codice_fiscale"])}
	by = {}
	for s in slips:
		d = by.setdefault(s.employee, {k: 0.0 for k in ("gross", "inps", "taxable", "irpef", "reg", "com_saldo", "com_acconto", "bonus", "ti", "exempt", "recovered", "tfr")})
		d.update({"employee": s.employee, "employee_name": s.employee_name, "tax_code": codes.get(s.employee) or ""})
		d["gross"] += flt(s.gross_pay)
		d["taxable"] += flt(s.it_imponibile_fiscale)
		d["irpef"] += flt(s.it_irpef_trattenuta)
		d["reg"] += flt(s.it_f24_add_reg)
		d["com_saldo"] += flt(s.it_f24_add_com_saldo)
		d["com_acconto"] += flt(s.it_f24_add_com_acconto)
		for table, comp, key in (("deductions", it.INPS, "inps"), ("earnings", it.BONUS, "bonus"), ("earnings", it.TI, "ti"), ("earnings", it.TRASF, "exempt"),
				("deductions", it.RECUP, "recovered"), ("employer_contributions", it.E_TFR, "tfr")):
			for r in frappe.get_all("Salary Detail", filters={"parent": s.name, "parentfield": table, "salary_component": comp}, fields=["amount"]):
				d[key] += flt(r.amount)
	return columns, sorted(by.values(), key=lambda r: r["employee_name"] or "")

# Copyright (c) 2026, TiTech Digital. GPL v3.
"""Riepilogo paghe per il consulente del lavoro: una riga per cedolino, esportabile in CSV/Excel."""

import frappe
from frappe import _
from frappe.utils import flt

from hrms.regional.italy import slip as it

COLUMNS = [
	("employee", "Employee", "Link", "Employee", 110),
	("employee_name", "Employee Name", "Data", None, 150),
	("tax_code", "Tax code (codice fiscale)", "Data", None, 150),
	("period", "Period", "Data", None, 100),
	("gross", "Gross pay", "Currency", None, 100),
	("inps_emp", "INPS employee", "Currency", None, 100),
	("taxable", "Taxable income", "Currency", None, 110),
	("irpef", "Income tax (IRPEF) withheld", "Currency", None, 110),
	("bonus", "Tax-wedge bonus", "Currency", None, 100),
	("surch", "Surcharges", "Currency", None, 100),
	("net", "Net pay", "Currency", None, 100),
	("inps_er", "INPS employer", "Currency", None, 100),
	("other_er", "Other employer contributions", "Currency", None, 110),
	("inail", "INAIL", "Currency", None, 90),
	("tfr", "TFR accrual", "Currency", None, 100),
	("cost", "Total employer cost", "Currency", None, 120),
]


def execute(filters=None):
	filters = filters or {}
	columns = [
		{"fieldname": f, "label": _(l), "fieldtype": t, "options": o, "width": w} for f, l, t, o, w in COLUMNS
	]
	cond = {"docstatus": ("<", 2), "company": filters.get("company"), "start_date": (">=", filters.get("from_date")), "end_date": ("<=", filters.get("to_date"))}
	if filters.get("employee"):
		cond["employee"] = filters["employee"]
	slips = frappe.get_all(
		"Salary Slip",
		filters=cond,
		fields=["name", "employee", "employee_name", "start_date", "gross_pay", "net_pay", "it_imponibile_fiscale", "it_irpef_trattenuta"],
		order_by="start_date, employee_name",
	)
	codes = {
		r.name: r.get("it_codice_fiscale")
		for r in frappe.get_all("Employee", fields=["name", "it_codice_fiscale"])
	}
	data = []
	for s in slips:
		amounts = {}
		for table in ("earnings", "deductions", "employer_contributions"):
			for r in frappe.get_all("Salary Detail", filters={"parent": s.name, "parentfield": table}, fields=["salary_component", "amount"]):
				amounts[(table, r.salary_component)] = flt(r.amount)
		d = lambda c: amounts.get(("deductions", c), 0.0)
		e = lambda c: amounts.get(("employer_contributions", c), 0.0)
		inps_er, other, inail, tfr = e(it.E_INPS), e(it.E_ALTRI), e(it.E_INAIL), e(it.E_TFR)
		data.append(
			{
				"employee": s.employee,
				"employee_name": s.employee_name,
				"tax_code": codes.get(s.employee) or "",
				"period": s.start_date.strftime("%Y-%m") if s.start_date else "",
				"gross": flt(s.gross_pay),
				"inps_emp": d(it.INPS),
				"taxable": flt(s.it_imponibile_fiscale),
				"irpef": flt(s.it_irpef_trattenuta),
				"bonus": amounts.get(("earnings", it.BONUS), 0.0),
				"surch": d(it.ADD),
				"net": flt(s.net_pay),
				"inps_er": inps_er,
				"other_er": other,
				"inail": inail,
				"tfr": tfr,
				"cost": flt(s.gross_pay) - amounts.get(("earnings", it.BONUS), 0.0) + inps_er + other + inail + tfr,
			}
		)
	return columns, data

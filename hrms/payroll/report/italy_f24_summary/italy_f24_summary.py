# Copyright (c) 2026, TiTech Digital. GPL v3.
"""Prospetto per il modello F24 (ritenute e addizionali trattenute in busta paga), mese per mese.

È un prospetto di lavoro per il consulente: non è il modello F24 e non lo trasmette. I contributi INPS e INAIL non sono qui: si versano in F24
con gli importi della denuncia UniEmens, che prepara il consulente. I codici tributo vanno controllati ogni anno sulle tabelle dell'Agenzia delle Entrate."""

import frappe
from frappe import _
from frappe.utils import flt

from hrms.regional.italy import slip as it

# (codice, descrizione, campo del cedolino)
CODES = [
	("1001", "Ritenute su redditi di lavoro dipendente (IRPEF)", "it_irpef_trattenuta"),
	("3802", "Addizionale regionale all'IRPEF trattenuta dal sostituto", "it_f24_add_reg"),
	("3848", "Addizionale comunale all'IRPEF trattenuta dal sostituto: saldo", "it_f24_add_com_saldo"),
	("3847", "Addizionale comunale all'IRPEF trattenuta dal sostituto: acconto", "it_f24_add_com_acconto"),
]


def execute(filters=None):
	filters = filters or {}
	columns = [
		{"fieldname": "period", "label": _("Payroll month"), "fieldtype": "Data", "width": 110},
		{"fieldname": "due", "label": _("Payment due by"), "fieldtype": "Data", "width": 120},
		{"fieldname": "code", "label": _("Tax code (F24)"), "fieldtype": "Data", "width": 100},
		{"fieldname": "description", "label": _("Description"), "fieldtype": "Data", "width": 420},
		{"fieldname": "amount", "label": _("Amount"), "fieldtype": "Currency", "width": 120},
	]
	slips = frappe.get_all(
		"Salary Slip",
		filters={"docstatus": 1, "company": filters.get("company"), "start_date": (">=", filters.get("from_date")), "end_date": ("<=", filters.get("to_date"))},
		fields=["name", "start_date"] + sorted({c[2] for c in CODES}),
		order_by="start_date",
	)
	bonus_ti = {}
	for s in slips:
		for r in frappe.get_all("Salary Detail", filters={"parent": s.name, "parentfield": "earnings", "salary_component": ("in", [it.BONUS, it.TI])}, fields=["amount"]):
			bonus_ti[s.start_date.strftime("%Y-%m")] = bonus_ti.get(s.start_date.strftime("%Y-%m"), 0.0) + flt(r.amount)
	periods = sorted({s.start_date.strftime("%Y-%m") for s in slips})
	data = []
	for per in periods:
		y, m = int(per[:4]), int(per[5:])
		due = "16/%02d/%d" % ((m % 12) + 1, y + (1 if m == 12 else 0))
		for code, desc, field in CODES:
			amount = sum(flt(s.get(field)) for s in slips if s.start_date.strftime("%Y-%m") == per)
			if amount:
				data.append({"period": per, "due": due, "code": code, "description": _(desc), "amount": amount})
		if bonus_ti.get(per):
			data.append({"period": per, "due": due, "code": "", "description": _("Bonus and integrative treatment paid in the payslips: to be offset in the F24 (credit code to be confirmed with the consultant)"), "amount": bonus_ti[per]})
	return columns, data

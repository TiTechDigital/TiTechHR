# Copyright (c) 2026, TiTech Digital. GPL v3.
import frappe
from frappe import _
from frappe.model.document import Document


class TiTechHRLicense(Document):
	pass


def check_employee_limit(doc, method=None):
	"""Piano gratuito: massimo N dipendenti attivi (N = Free employee limit, 5 di default).

	Il piano a pagamento non ha limite: si fattura in base ai dipendenti attivi.
	"""
	if doc.get("status") != "Active":
		return
	lic = frappe.get_cached_doc("TiTech HR License")
	if lic.plan != "Free":
		return
	limit = int(lic.free_employee_limit if lic.free_employee_limit is not None else 5)
	filters = {"status": "Active"}
	if not doc.is_new():
		filters["name"] = ("!=", doc.name)
	if frappe.db.count("Employee", filters) >= limit:
		frappe.throw(
			_("The Free plan allows up to {0} active employees. To add more, contact TiTech Digital to move to the Paid plan.").format(limit),
			title=_("Plan limit reached"),
		)

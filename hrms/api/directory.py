# Copyright (c) 2026, TiTech Digital and contributors
# For license information, please see license.txt

"""The employee directory that TiTech HR shares with TiTechERP: active employees, name, role, department, company.

Nothing else leaves TiTech HR through this method (no pay, no tax code, no bank details, no contacts). Only a user
with the role "Employee Directory Reader" can call it; that user is created for TiTechERP and has no desk access.
"""

import frappe

ROLE = "Employee Directory Reader"


@frappe.whitelist()
def get_employee_directory():
	frappe.only_for(ROLE)
	return frappe.get_all(
		"Employee",
		filters={"status": "Active"},
		fields=["name", "employee_name", "designation", "department", "company"],
		order_by="employee_name asc",
		limit_page_length=0,
	)


def ensure_role():
	if not frappe.db.exists("Role", ROLE):
		frappe.get_doc({"doctype": "Role", "role_name": ROLE, "desk_access": 0, "is_custom": 1}).insert(
			ignore_permissions=True
		)


def setup_reader(email="erp-directory@titechdigital.it"):
	"""Create the user TiTechERP signs in as and give it API credentials. Returns (api_key, api_secret)."""
	ensure_role()
	existing = frappe.db.get_value("User", {"email": email})  # in newer Frappe versions a user's name is not the e-mail
	if not existing:
		user = frappe.get_doc(
			{
				"doctype": "User",
				"email": email,
				"first_name": "ERP Directory",
				"send_welcome_email": 0,
				"user_type": "Website User",
				"roles": [{"role": ROLE}],
			}
		)
		user.insert(ignore_permissions=True)
	else:
		user = frappe.get_doc("User", existing)
		if ROLE not in [r.role for r in user.roles]:
			user.append("roles", {"role": ROLE})
			user.save(ignore_permissions=True)
	user.reload()
	secret = frappe.generate_hash(length=32)
	user.api_key = user.api_key or frappe.generate_hash(length=15)
	user.api_secret = secret
	user.save(ignore_permissions=True)
	frappe.db.commit()
	return user.api_key, secret


# ---- Tell TiTechERP right away when the employee list changes ----------------------------------------------------
# Only a signal goes out (no employee data in it). TiTechERP then asks for the list through get_employee_directory.

WATCHED = ("employee_name", "designation", "department", "company", "status")
ERP_METHOD = "/api/method/erpnext.erpnext_integrations.hr_directory.hr_changed"


def employee_changed(doc, method=None):
	"""Employee hook: after_insert, on_update, after_delete."""
	if method == "on_update" and not doc.flags.in_insert:
		if not any(doc.has_value_changed(field) for field in WATCHED):
			return
	if not frappe.db.get_single_value("ERP Directory Link", "enabled"):
		return
	frappe.enqueue(
		"hrms.api.directory.notify_erp",
		queue="short",
		job_id=f"notify_erp_directory_{frappe.local.site}",
		deduplicate=True,
		enqueue_after_commit=True,
	)


def notify_erp():
	"""Send the signal. Never raises into a save: the hourly copy on the ERP side catches anything missed."""
	import requests

	from frappe.utils import now_datetime

	link = frappe.get_single("ERP Directory Link")
	if not link.enabled:
		return "Not enabled."
	try:
		response = requests.post(
			link.erp_url.rstrip("/") + ERP_METHOD,
			headers={
				"Authorization": f"token {link.api_key}:{link.get_password('api_secret', raise_exception=False) or ''}",
				"Accept": "application/json",
			},
			timeout=15,
			allow_redirects=False,
		)
		if response.status_code != 200:
			raise ValueError(f"TiTechERP answered with error {response.status_code}.")
		result = "TiTechERP was told to update its employee list."
	except Exception as e:
		result = f"Signal failed: {str(e)[:200]}"
		frappe.log_error(title="ERP Directory signal failed")
	link.db_set({"last_notified": now_datetime(), "last_result": result}, update_modified=False)
	frappe.db.commit()
	return result


@frappe.whitelist()
def pass_now():
	frappe.only_for("System Manager")
	result = notify_erp()
	if result.startswith("Signal failed") or result == "Not enabled.":
		frappe.throw(result)
	return result

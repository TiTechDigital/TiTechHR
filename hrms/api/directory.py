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
	if not frappe.db.exists("User", email):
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
		user = frappe.get_doc("User", email)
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

# Copyright (c) 2026, TiTech Digital and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document


class ERPDirectoryLink(Document):
	def validate(self):
		url = (self.erp_url or "").strip().rstrip("/")
		self.erp_url = url
		if self.enabled:
			if not url:
				frappe.throw(_("Enter the address of TiTechERP."))
			if not url.startswith("https://") and not frappe.conf.get("allow_insecure_erp_directory"):
				frappe.throw(_("The TiTechERP address must start with https://"))
			if not self.api_key or not self.get_password("api_secret", raise_exception=False):
				frappe.throw(_("Enter the API key and the API secret of the TiTechERP notifier user."))

// Copyright (c) 2026, TiTech Digital. GPL v3.
frappe.query_reports["Italy CU Summary"] = {
	filters: [
		{ fieldname: "company", label: __("Company"), fieldtype: "Link", options: "Company", default: frappe.defaults.get_user_default("Company"), reqd: 1 },
		{ fieldname: "year", label: __("Year"), fieldtype: "Int", default: new Date().getFullYear() - 1, reqd: 1 },
	],
};

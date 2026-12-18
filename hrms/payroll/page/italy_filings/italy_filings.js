// Copyright (c) 2026, TiTech Digital. GPL v3.
frappe.pages["italy-filings"].on_page_load = function (wrapper) {
	const page = frappe.ui.make_app_page({ parent: wrapper, title: __("Italy payroll filings"), single_column: true });
	const body = $(page.main);
	body.html(
		`<div class="p-4" style="max-width:720px">
			<p class="text-muted">${__("Files for the monthly obligations, built from the submitted payslips. They are DRAFTS: check them with the official control tool and send them with the company's own credentials (or through an authorised intermediary).")}</p>
			<div id="fld"></div>
			<div class="mt-3" style="display:flex;gap:8px;flex-wrap:wrap">
				<button class="btn btn-primary" id="b-f24">${__("Download F24 file")}</button>
				<button class="btn btn-default" id="b-uni">${__("Download UniEmens file")}</button>
				<button class="btn btn-default" id="b-cu">${__("Download CU file (annual)")}</button>
			</div>
		</div>`
	);
	const mk = (df) => frappe.ui.form.make_control({ df, parent: body.find("#fld"), render_input: true });
	const company = mk({ fieldname: "company", label: __("Company"), fieldtype: "Link", options: "Company", reqd: 1, default: frappe.defaults.get_user_default("Company") });
	const month = mk({ fieldname: "month", label: __("Month (YYYY-MM)"), fieldtype: "Data", reqd: 1, default: frappe.datetime.add_months(frappe.datetime.get_today(), -1).slice(0, 7) });
	const pay = mk({ fieldname: "pay", label: __("Payment date (DD-MM-YYYY) - F24 only"), fieldtype: "Data", description: __("Usually the 16th of the following month") });
	const year = mk({ fieldname: "year", label: __("CU year of the income (YYYY)"), fieldtype: "Data", default: String(new Date().getFullYear() - 1), description: __("Use the income year: 2026 gives the CU issued in 2027") });
	const sign = mk({ fieldname: "sign", label: __("CU signature date (DD-MM-YYYY)"), fieldtype: "Data" });
	[company, month, pay, year, sign].forEach((c) => c.refresh());
	const go = (kind) => {
		const q = new URLSearchParams({ kind, company: company.get_value(), month: month.get_value(), versamento: pay.get_value() || "" });
		window.open(frappe.urllib.get_full_url("/api/method/hrms.regional.italy.filings.download?" + q.toString()));
	};
	body.find("#b-f24").on("click", () => go("f24"));
	body.find("#b-uni").on("click", () => go("uniemens"));
	body.find("#b-cu").on("click", () => {
		const q = new URLSearchParams({ company: company.get_value(), year: year.get_value(), data_firma: sign.get_value() || "" });
		window.open(frappe.urllib.get_full_url("/api/method/hrms.regional.italy.filings.download_cu?" + q.toString()));
	});
};

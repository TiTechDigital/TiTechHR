frappe.ui.form.on("ERP Directory Link", {
	refresh(frm) {
		frm.add_custom_button(__("Pass Employees To ERP Now"), async () => {
			const r = await frappe.xcall("hrms.api.directory.pass_now");
			frappe.show_alert({ message: r, indicator: "green" });
			frm.reload_doc();
		});
	},
});

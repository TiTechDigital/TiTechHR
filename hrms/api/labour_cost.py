# Copyright (c) 2026, TiTech Digital and contributors
# For license information, please see license.txt

"""What one hour of work costs the company, on average, in one department.

TiTechERP asks for it to say whether an order earns money. Two rounded numbers leave TiTech HR: this cost, and the hours the
department works in an average week. No names, no pay, nothing about one person. It is off until an administrator turns it on
in "ERP Directory Link", and it stays silent when the department has fewer than three people, because then the average would
tell what somebody earns.
"""

import frappe
from frappe.utils import cint, flt, nowdate
from frappe.utils.nestedset import get_descendants_of

from hrms.api.directory import ROLE

MIN_PEOPLE = 3
DAYS_WORKED = 220  # in a year, after weekends, public holidays, paid leave and some sickness
STEP = 0.5  # rounding, in euro: when somebody joins or leaves, the difference must not reveal their pay


def hour_cost(people: list[dict], p: dict) -> float | None:
	"""Yearly cost of these people divided by the hours they really work, rounded to 50 cents.

	Each person: monthly (gross pay), months (13 or 14 salaries), weekly_hours. `p` has the company's rates.
	"""
	people = [x for x in people if flt(x["monthly"]) > 0 and flt(x["weekly_hours"]) > 0]
	if len(people) < MIN_PEOPLE:
		return None
	on_top = (flt(p.get("inps_employer_rate")) + flt(p.get("employer_other_rate")) + flt(p.get("inail_rate"))) / 100
	severance = (1 - flt(p.get("tfr_fund_contribution")) / 100) / (flt(p.get("tfr_divisor")) or 13.5)
	cost = sum(flt(x["monthly"]) * x["months"] for x in people) * (1 + on_top + severance)
	hours = sum(flt(x["weekly_hours"]) / 5 * DAYS_WORKED for x in people)
	return round(cost / hours / STEP) * STEP


def week_hours(people: list[dict]) -> int | None:
	"""Hours they all really work in an average week: contract hours, less holidays, leave and some sickness."""
	if len(people) < MIN_PEOPLE:
		return None
	return round(sum(flt(x["weekly_hours"]) for x in people) / 5 * DAYS_WORKED / 52)


def _people(department: str) -> list[dict]:
	departments = [department, *get_descendants_of("Department", department)]
	out = []
	for e in frappe.get_all(
		"Employee",
		filters={"status": "Active", "department": ["in", departments]},
		fields=["name", "company", "it_mensilita", "it_orario_settimanale", "it_part_time_pct"],
		limit_page_length=0,
	):
		monthly = frappe.db.get_value(
			"Salary Structure Assignment",
			{"employee": e.name, "docstatus": 1, "from_date": ["<=", nowdate()]},
			"base",
			order_by="from_date desc",
		)
		share = flt(e.it_part_time_pct) / 100 if 0 < flt(e.it_part_time_pct) < 100 else 1
		out.append(
			{
				"monthly": flt(monthly),
				"months": cint(e.it_mensilita) or 13,
				"weekly_hours": (flt(e.it_orario_settimanale) or 40) * share,
			}
		)
	return out


@frappe.whitelist()
def get_labour_cost():
	"""{"hour_cost": 21.5, "week_hours": 102}. Without a cost, "reason" is "off", "no_rates" or "too_few"."""
	frappe.only_for(ROLE)
	link = frappe.get_single("ERP Directory Link")
	if not link.share_labour_cost or not link.labour_department:
		return {"hour_cost": None, "week_hours": None, "reason": "off"}

	from hrms.regional.italy.slip import params_for_company

	people = _people(link.labour_department)
	hours = week_hours(people)
	company = frappe.db.get_value("Department", link.labour_department, "company")
	rates = params_for_company(company)
	if not flt(rates.get("inps_employer_rate")):
		# Without the employer's contributions the cost would look much lower than it is: better no figure than a wrong one.
		return {"hour_cost": None, "week_hours": hours, "reason": "no_rates"}
	value = hour_cost(people, rates)
	return {"hour_cost": value, "week_hours": hours, **({} if value else {"reason": "too_few"})}

"""The hourly cost of a department. The calculation needs no site: pytest hrms/tests/test_labour_cost.py"""

import unittest

from hrms.api.labour_cost import hour_cost, week_hours

RATES = {"inps_employer_rate": 30, "employer_other_rate": 0, "inail_rate": 0, "tfr_divisor": 13.5, "tfr_fund_contribution": 0}


def person(monthly=1700, months=14, weekly_hours=40):
	return {"monthly": monthly, "months": months, "weekly_hours": weekly_hours}


class TestLabourCost(unittest.TestCase):
	def test_average(self):
		# 1700 x 14 x (1 + 0.30 + 1/13.5) / (8 x 220) = 18.58
		self.assertEqual(hour_cost([person()] * 3, RATES), 18.5)

	def test_silent_for_fewer_than_three_paid_people(self):
		self.assertIsNone(hour_cost([person()] * 2, RATES))
		self.assertIsNone(hour_cost([person(), person(), person(monthly=0)], RATES))
		self.assertIsNone(hour_cost([], RATES))

	def test_part_time_weighs_by_hours(self):
		full, half = person(2000), person(1000, weekly_hours=20)
		self.assertEqual(hour_cost([full, full, half], RATES), hour_cost([full] * 3, RATES))

	def test_rounding_hides_one_new_salary(self):
		before = hour_cost([person()] * 8, RATES)
		self.assertEqual(before, hour_cost([person()] * 8 + [person(1800)], RATES))

	def test_week_hours_leave_out_holidays(self):
		# 2.5 people x 8 hours x 220 days / 52 weeks = 84.6
		self.assertEqual(week_hours([person(), person(), person(weekly_hours=20)]), 85)
		self.assertIsNone(week_hours([person()] * 2))

<div align="center">
	<img src=".github/titech-hr-logo.png" height="80px" width="80px" alt="TiTech HR">
	<h2>TiTech HR</h2>
	<p>HR and payroll software by <a href="https://www.titechdigital.it">TiTech Digital</a></p>
</div>

## What it is

TiTech HR has everything you need to drive excellence within the company. It's a complete HRMS solution with over 13 different modules right from Employee Management, Onboarding, Leaves, to Payroll, Taxation, and more!

TiTech HR is the HR side of the TiTech suite: it installs on the same system as TiTechERP and shares employees, companies and accounting with it.

## Key features

- **Employee Lifecycle**: From onboarding employees, managing promotions and transfers, all the way to documenting feedback with exit interviews, make life easier for employees throughout their life cycle.
- **Leave and Attendance**: Configure leave policies, pull regional holidays with a click, check-in and check-out with geolocation capturing, track leave balances and attendance with reports.
- **Expense Claims and Advances**: Manage employee advances, claim expenses, configure multi-level approval workflows, all this with seamless integration with ERPNext accounting.
- **Performance Management**: Track goals, align goals with key result areas (KRAs), enable employees to evaluate themselves, make managing appraisal cycles easy.
- **Payroll & Taxation**: Create salary structures, configure income tax slabs, run standard payroll, accommodate additional salaries and off cycle payments, view income breakup on salary slips and so much more.
- **TiTech HR Mobile App**: Apply for and approve leaves on the go, check-in and check-out, access employee profile right from the mobile app.

## Install

TiTech HR is an app for a bench with TiTechERP. On the bench server:

```bash
bench get-app https://github.com/TiTechDigital/TiTechHR
bench --site <your-site> install-app hrms
bench --site <your-site> migrate
```

For the production setup on AWS (image build, server, backups) see [deploy/README.md](deploy/README.md).

## Contributing and support

Questions and requests: info@titechdigital.it. Security: see [SECURITY.md](SECURITY.md).

## Licence

GNU General Public License v3. See [license.txt](license.txt) and [NOTICE.md](NOTICE.md).

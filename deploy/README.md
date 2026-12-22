# TiTech HR on AWS

Status: written, **not yet exercised**. Rehearse on a staging server first.

TiTech HR is an app that needs the ERP base on the same site, so the server runs one bench with **TiTechERP + TiTech HR** (see `apps.json`). It follows the same model as the TiTechERP production setup (Docker image built from `frappe_docker`, MariaDB and Redis in containers, Caddy for HTTPS, backups to S3). The details of the AWS account side are in `ERPTiTech/deploy/RUNBOOK.md`; this page lists what is specific to TiTech HR.

## One-time AWS setup
1. Region eu-central-1 (Frankfurt). A new EC2 Ubuntu instance, separate from the TiTechERP production one. At least 8 GiB of RAM (the image build and MariaDB need it) and an encrypted EBS volume of 60 GiB or more. Attach an Elastic IP.
2. Security group: inbound 80 and 443 from anywhere, **no inbound 22**; reach the server with AWS Systems Manager Session Manager. Instance role: `AmazonSSMManagedInstanceCore`, read on the ECR repository and write on the backup bucket.
3. An address Let's Encrypt accepts: AWS hostnames are refused, so use `<ip-with-dashes>.sslip.io` for a test and your own domain (for example `hr.titechdigital.it`, record A to the Elastic IP) before real customers.
4. A private S3 bucket for backups (versioned, encrypted, lifecycle rule) and daily AWS Backup snapshots of the volume.
5. CloudWatch alarms: disk, CPU and a health check on `https://<domain>/api/method/ping`.

## First start (on the server, through Session Manager, as root)
```bash
git clone https://github.com/TiTechDigital/TiTechHR /opt/titechhr-src/TiTechHR
FRAPPE_DOCKER_REF=<same commit as the TiTechERP image> \
  /opt/titechhr-src/TiTechHR/deploy/bootstrap-server.sh <public-hostname>
```
The script installs Docker, builds the image with `apps.json` (TiTechERP and TiTech HR at the current commits), starts the stack, creates the site with `erpnext` and `hrms` and waits for HTTPS. The admin password is typed on the server and never stored in Git.

## Live notifications (socket.io)
The realtime service checks each sign-in against the public address, which cannot answer it here (it asks for a password first), so every browser is refused with `Unauthorized`. Point it at the backend container instead, once per server. The setting stays in the `sites` volume, so image updates keep it.
```bash
docker exec -w /home/frappe/frappe-bench titechhr-backend-1 bash -c \
  'bench set-config -g webserver_host backend && bench set-config -gp webserver_port 8000'
docker restart titechhr-websocket-1
```

## Updates
`deploy.sh <image-tag> <site> <domain> <backup-bucket>` (run by SSM or by a workflow, same as TiTechERP): backup to S3, switch image, `bench migrate`, health check; on failure the code returns to the previous tag (the database is not restored automatically).

## Before real data
- [ ] Backup and restore rehearsed on a throwaway site.
- [ ] HTTPS works and HTTP redirects to it.
- [ ] Admin password changed; no real payroll data until backups are proven.
- [ ] Health alarm tested once.

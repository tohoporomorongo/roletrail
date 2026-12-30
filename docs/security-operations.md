# Roletrail release security

Main requires a PR, CI and resolved review threads. Production requires the owner to approve each deployment. A sole maintainer can approve the deployment they initiated. Add an independent reviewer and disable self-review once a second maintainer is available.

## Host upgrade

The v2 workflow and release command must be upgraded together. Use a maintenance window with no pending jobs. Save the old host files and a verified backup first. Install GitHub CLI with support for attestation verification and --source-digest in /usr/local/lib/roletrail/gh. Install infra/release.sh as /usr/local/sbin/roletrail-release owned by root, mode 0755. The host checks both signed image digests against the current main SHA before migration. Revoke the deployment key if verification or access to the host is compromised.

Copy the personal Compose file and infra/{personal.sh,schema.sql,runtime-role.sql} to the installation. Run bash infra/personal.sh upgrade-db before activating the new API. It generates a separate password and backs up the database. Existing data and schema ownership stay with career. Only images supporting CAREER_DB_USER work with the new Compose settings. For the first rollback to a legacy image, restore the old Compose file and recreate only the API and AI services. Keep the new role for a later retry.

## Local encrypted backups

On the single Ubuntu host, install age. Create /etc/roletrail with mode 0700 as root. Run age-keygen -o /etc/roletrail/backup.key once. Save the output of age-keygen -y /etc/roletrail/backup.key as /etc/roletrail/backup.pub. Protect the private key with mode 0600. The backup command uses encryption when this directory exists and fails if either key is missing. Without this directory the local development backup retains the original dump format.

Install infra/roletrail-backup.{service,timer} into /etc/systemd/system and enable the timer with systemctl enable --now roletrail-backup.timer. Check systemctl status roletrail-backup.service after each drill. Monitor disk use. No archives are automatically deleted.

For recovery, decrypt with age -d -i /etc/roletrail/backup.key ARCHIVE.dump.age and pipe the output to pg_restore in an isolated database. Preserve the original .env.personal separately for the AI key secret. The archive, decryption key and database share a failure domain. This setup cannot recover from host loss.

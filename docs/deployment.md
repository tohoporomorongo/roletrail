# Roletrail releases

Push a feature branch and open a pull request to main. The separate checks run on pull requests. A push to main reuses formatting, lint, type checking, tests and build workflows. The Deploy Roletrail workflow publishes two private GHCR images tagged with the commit SHA, then serializes activation on Lightsail. Run the workflow manually on main to retry. Check the Actions job summary and deployment logs before retrying.

## Initial setup

Use the existing [private installation](personal.md) on Ubuntu x86_64 with its original project name and Docker Compose v2. Verify the server host key independently and save it in known_hosts. Run the setup from a trusted checkout. Never commit the Lightsail login key or upload it to GitHub.

1. Authenticate GitHub CLI as a repository administrator. Create the production environment in GitHub Actions with a single deployment branch rule for main. Limit write access and protect main. Verify that the two GHCR packages are private and the repository can publish and read them.
2. Run `bash infra/setup-release.sh SERVER_IPV4 PATH_TO_LIGHTSAIL_PEM`. The script needs the default Ubuntu user's passwordless sudo access. It installs the release script and a restricted SSH key and stores the dedicated key and pinned host entry in the production environment. It refuses to replace existing credentials. Revoke access by removing only the roletrail-actions entry in authorized_keys and deleting the two environment secrets.
3. Merge the reviewed changes. The first successful deployment captures the locally built images for rollback. Monitor the Actions run, check both health endpoints and verify the private dashboard through the existing SSH tunnel.

## Operations

The server accepts a SHA, actor and temporary registry token on standard input. Only the API (including React) and AI images change. The deployment keeps the existing database, Redis, monitoring, Compose files and secrets on the host. Apply changes to those files separately. To update the forced command, review and reinstall infra/release.sh as root at /usr/local/sbin/roletrail-release.

Every deployment creates a local logical backup under ~/roletrail/.personal-backups and checks its archive catalog. Copy backups off-host and monitor disk usage for old dumps and images. Schema SQL comes from the API image and runs in a transaction. Keep migrations backward compatible. Failed activation restores both previous images and leaves the updated database in place. A single host can briefly interrupt requests. For a database recovery follow the [private restore procedure](personal.md). To revert a functional regression, revert the application change via a reviewed pull request while retaining compatible migrations.

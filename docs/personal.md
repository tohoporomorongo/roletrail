# Roletrail for one owner

This setup runs on a single Linux host with Docker Engine, Docker Compose v2, Bash and OpenSSL. PostgreSQL holds applications, events, chat and PDFs in a dedicated persistent volume. Only the API binds a host port, on 127.0.0.1:3030. Redis and both internal service ports stay on the Compose network. PostgreSQL has no host port.

Use this for one person with trusted PDFs. Public signup, email reset, billing, external file storage and legacy APIs are off. There is no antivirus in this configuration. Do not expose the API to the Internet. Access it through SSH. A fresh installation starts empty and never imports your Mac database automatically.

## First deployment over SSH

From the project root on the Mac run `bash infra/deploy-personal.sh user@host` with an optional SSH port as the second argument. Use a Linux server with Docker Compose and permission to operate Docker. The command checks for an existing installation, transfers the source archive, verifies its checksum, builds on the server and prompts for owner credentials. It also starts monitoring and prints a tunnel command. If installation stops after upload, resume from the failed step in ~/roletrail on the server. The manual steps below are an alternative.

## Install

Copy the deployment archive to your server. Replace user@host with your SSH destination.

```sh
scp roletrail-personal.tar.gz user@host:~/
ssh user@host
mkdir -p ~/roletrail
tar -xzf ~/roletrail-personal.tar.gz -C ~/roletrail
cd ~/roletrail
bash infra/personal.sh init
```

Enter the owner email. Save a private copy of the generated `.env.personal` separately from the database. Set PERSONAL_TIME_ZONE to an IANA zone such as Asia/Tbilisi. In this private installation, the owner can choose OpenAI or Anthropic in Settings and save a personal API key there. The API encrypts the key before storing it in PostgreSQL. Keep the encryption secret unchanged across updates. Alternatively, configure PERSONAL_OPENAI_KEY or PERSONAL_ANTHROPIC_KEY on the server. Manual tracking works without a key.

```sh
bash infra/personal.sh up
bash infra/personal.sh owner
bash infra/personal.sh status
```

The owner command asks twice for a 12–128 character password without echoing it. It will not overwrite an existing account. From a terminal on your Mac, keep the following tunnel running while you use [Roletrail](http://127.0.0.1:3030/roletrail/).

```sh
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:3030:127.0.0.1:3030 user@host
```

## Monitoring

[Enable Prometheus and Grafana](monitoring.md) with `bash infra/personal.sh monitor` after the stack is running. Forward port 3031 separately. Request logs are available with `bash infra/personal.sh logs` even without the dashboard.

## Operate

- Run `bash infra/personal.sh reset` on the server to replace the owner password and revoke previous sessions.
- Run `bash infra/personal.sh backup` before updates and copy the resulting private dump from .personal-backups to protected off-host storage. It contains personal data and session hashes. The backup command checks the dump catalog. Schedule regular backups separately.
- For updates, extract the new archive in the same directory, preserve .env.personal and run `bash infra/personal.sh up`. This applies infra/schema.sql in a transaction. Run owner only on first setup.
- Run `bash infra/personal.sh stop` to stop the stack while preserving the volume. Do not remove the volume.
- To restore into a fresh, empty PostgreSQL volume on a separate recovery host, install the same archive, copy the matching .env.personal, and place a copy of the dump at backup.dump. Do not run init or owner again.

```sh
docker compose -p roletrail-personal --env-file .env.personal -f compose.personal.yaml up -d --wait db
docker compose -p roletrail-personal --env-file .env.personal -f compose.personal.yaml exec -T db pg_restore -U career -d career_assistant --exit-on-error --single-transaction < backup.dump
bash infra/personal.sh up
bash infra/personal.sh reset
```

Confirm sign-in, application counts and at least one PDF before retiring the previous host.
